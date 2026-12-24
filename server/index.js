import './loadEnv.js';
import express from 'express';
import cors from 'cors';
import sql from 'mssql';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import { REFERENCE_SOLUTIONS } from './referenceSolutions.js';
import { evaluateQuestion, formatCellValue, runTriggerBehavioralTest } from './grader.js';
import { buildSebConfigXml, parseSebUserAgent, validateSebClient } from './seb.js';
import {
  VALID_EXAM_CODES,
  QUESTION_POINTS,
  addViolation,
  buildScoresCsv,
  consumeSebHandoffToken,
  createAttempt,
  createSebLaunchToken,
  createSession,
  createUser,
  deleteAttemptById,
  deleteSession,
  deleteUserById,
  deleteUserSessions,
  findUserById,
  findUserByUsername,
  finishAttempt,
  getActiveAttemptForUser,
  getAdminAttemptDetail,
  getAdminOverviewStats,
  getAllowedExamsForUser,
  getAttemptById,
  getExamSettings,
  getLatestFinishedAttemptForExam,
  getSebLaunchByConfigToken,
  getSessionContext,
  getSessionUser,
  getSqliteDbPath,
  getStudentDashboardData,
  getSubmissionsForAttempt,
  getUserDailyQuota,
  grantDailyAttempts,
  grantDailyAttemptsAllStudents,
  hasSubmittedAttempt,
  listAdminAttempts,
  listAllStudentRows,
  listAllUsersWithStats,
  purgeExpiredSessions,
  rotateExamForUserOnLogin,
  sanitizeUser,
  setDailyLimitForUser,
  shuffleExamAssignments,
  updateExamSettings,
  updateUser,
  upsertSubmission,
  verifyPassword,
} from './db.js';
import {
  EXAM_DB_MAP,
  autoSeedUserDb,
  cleanupAllStudentDatabases,
  dropUserDatabaseAndLogin,
  ensureRefDatabase,
  ensureUserDatabaseExists,
  getAdminPool,
  getStudentPool,
  listSqlServerDatabases,
  preprocessStudentBatch,
  prewarmAllDatabases,
  recreateUserDatabase,
  splitBatches,
} from './mssqlManager.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

const app = express();
app.set('trust proxy', 1);
app.use(cors());
app.use(express.json({ limit: '5mb' }));

// Periodically purge expired sessions
setInterval(() => {
  try {
    purgeExpiredSessions();
  } catch {
    // ignore
  }
}, 15 * 60 * 1000).unref();

// --- Auth Middleware ---

function extractToken(req) {
  const auth = req.headers.authorization || '';
  if (auth.startsWith('Bearer ')) {
    return auth.slice(7).trim();
  }
  if (typeof req.query?.token === 'string' && req.query.token.trim()) {
    return req.query.token.trim();
  }
  return null;
}

function getPublicOrigin(req) {
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'http').split(',')[0].trim();
  const host = String(req.headers['x-forwarded-host'] || req.get('host') || 'localhost:3001').split(',')[0].trim();
  return { proto, host, origin: `${proto}://${host}` };
}

function formatSebClientInfo(seb) {
  if (!seb || !seb.active) return { active: false };
  return {
    active: true,
    examCode: seb.examCode || null,
    simulated: Boolean(seb.simulated),
    version: seb.version || null,
    quitUrl: seb.quitToken ? `/api/seb/quit/${seb.quitToken}` : null,
  };
}

function requireAuth(req, res, next) {
  const token = extractToken(req);
  if (!token) {
    return res.status(401).json({ ok: false, error: 'Chưa đăng nhập hoặc thiếu phiên xác thực.' });
  }
  const ctx = getSessionContext(token);
  if (!ctx) {
    return res.status(401).json({
      ok: false,
      error: 'Phiên đăng nhập đã hết hạn hoặc tài khoản đã đăng nhập trên thiết bị khác.',
    });
  }
  if (ctx.revoked) {
    return res.status(401).json({
      ok: false,
      code: ctx.isSeb ? 'SEB_SESSION_INVALID' : 'SESSION_REVOKED',
      error: ctx.isSeb
        ? 'Phiên SEB không còn hợp lệ. Bài đã mở ở phiên khác hoặc giảng viên đã đặt lại phiên.'
        : 'Phiên đăng nhập đã bị thu hồi bởi quản trị viên.',
    });
  }
  req.authToken = token;
  req.user = ctx.user;
  req.seb = ctx.seb || { active: false };
  next();
}

function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ ok: false, error: 'Chỉ quản trị viên (Admin) mới có quyền thực hiện thao tác này.' });
  }
  next();
}

// --- SQL Formatting & Grading Helpers ---

function getSqlErrorHint(message = '') {
  const m = message.toLowerCase();
  if (m.includes('incorrect syntax near')) {
    return 'Kiểm tra kỹ vị trí dòng báo lỗi, dấu phẩy, từ khóa SELECT/FROM/WHERE và đảm bảo dấu ngoặc đơn () được đóng đầy đủ.';
  }
  if (m.includes('invalid object name')) {
    return 'Tên bảng không tồn tại trong CSDL hiện tại hoặc viết sai chính tả tên bảng. Kiểm tra lại trong tab Lược đồ.';
  }
  if (m.includes('invalid column name')) {
    return 'Tên cột không có trong bảng hoặc viết sai tên đại diện (alias) của bảng.';
  }
  if (m.includes('conversion failed when converting')) {
    return 'Sai kiểu dữ liệu khi so sánh. Chuỗi ngày tháng nên viết theo dạng YYYY-MM-DD hoặc YYYYMMDD.';
  }
  if (m.includes('subquery returned more than 1 value')) {
    return "Câu truy vấn con đứng sau dấu '=' trả về nhiều hơn 1 dòng. Hãy thay '=' bằng 'IN' hoặc lọc lại để chỉ trả về 1 dòng.";
  }
  if (m.includes('ambiguous column name')) {
    return 'Tên cột xuất hiện ở nhiều bảng trong phép JOIN. Hãy ghi rõ TenBang.TenCot hoặc alias.TenCot.';
  }
  if (m.includes('timeout')) {
    return 'Câu lệnh chạy quá thời gian. Kiểm tra lại điều kiện JOIN hoặc WHERE để tránh tích Đề-các quá lớn.';
  }
  if (m.includes('permission was denied') || m.includes('server principal') || m.includes('not able to access the database')) {
    return 'Tài khoản thí sinh chỉ có quyền thao tác trong cơ sở dữ liệu riêng của mình.';
  }
  return null;
}

// ============================================================
// PUBLIC ROUTES
// ============================================================

app.get('/api/public/info', (_req, res) => {
  const settings = getExamSettings();
  res.json({
    ok: true,
    contestTitle: settings.contestTitle,
    isExamOpen: settings.isExamOpen,
    durationMinutes: settings.durationMinutes,
  });
});

app.get('/api/health', async (_req, res) => {
  const t0 = Date.now();
  try {
    const pool = await getAdminPool('master');
    const result = await pool.request().query(`
      SELECT @@SERVERNAME AS serverName, @@VERSION AS version;
      SELECT COUNT(*) AS userDbCount FROM sys.databases WHERE name LIKE 'CQ_U_%';
      SELECT COUNT(*) AS refDbCount FROM sys.databases WHERE name LIKE 'CQ_REF_%';
    `);
    res.json({
      ok: true,
      latencyMs: Date.now() - t0,
      serverName: result.recordsets?.[0]?.[0]?.serverName,
      version: result.recordsets?.[0]?.[0]?.version?.split('\n')[0],
      userDbCount: result.recordsets?.[1]?.[0]?.userDbCount ?? 0,
      refDbCount: result.recordsets?.[2]?.[0]?.refDbCount ?? 0,
      sqliteOk: true,
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message, latencyMs: Date.now() - t0, sqliteOk: true });
  }
});

// ============================================================
// AUTH ROUTES
// ============================================================

app.post('/api/auth/login', (req, res) => {
  try {
    const { username, password } = req.body || {};
    if (!username || !password) {
      return res.status(400).json({ ok: false, error: 'Vui lòng nhập tên đăng nhập (MSSV) và mật khẩu.' });
    }

    const user = findUserByUsername(username);
    if (!user || !verifyPassword(password, user.password_hash)) {
      return res.status(401).json({ ok: false, error: 'Sai tên đăng nhập hoặc mật khẩu.' });
    }
    if (!user.is_active) {
      return res.status(403).json({ ok: false, error: 'Tài khoản này đang bị khóa. Vui lòng liên hệ giám thị/Admin.' });
    }

    const settings = getExamSettings();
    let effectiveUser = user;
    let rotatedExam = null;
    if (user.role === 'student' && settings.rotateExamOnLogin) {
      const rot = rotateExamForUserOnLogin(user.id, settings);
      if (rot.rotated && rot.user) {
        effectiveUser = rot.user;
        rotatedExam = {
          from: rot.previousExamCode,
          to: rot.newExamCode,
          grantedAttempt: rot.grantedAttempt,
        };
      }
    }

    const enforceSingleSession = effectiveUser.role === 'student' && settings.singleSessionOnly;
    const session = createSession(effectiveUser.id, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'] || '',
      ttlHours: effectiveUser.role === 'admin' ? 24 : 8,
      singleSession: enforceSingleSession,
    });

    res.json({
      ok: true,
      token: session.token,
      expiresAt: session.expiresAt,
      user: sanitizeUser(effectiveUser),
      settings,
      allowedExamCodes: getAllowedExamsForUser(effectiveUser, settings),
      dailyQuota: getUserDailyQuota(effectiveUser.id),
      rotatedExam,
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.post('/api/auth/logout', requireAuth, (req, res) => {
  deleteSession(req.authToken);
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  const settings = getExamSettings();
  const activeAttempt = getActiveAttemptForUser(req.user.id);
  res.json({
    ok: true,
    user: sanitizeUser(req.user),
    settings,
    allowedExamCodes: getAllowedExamsForUser(req.user, settings),
    activeAttempt,
    dailyQuota: getUserDailyQuota(req.user.id),
    seb: formatSebClientInfo(req.seb),
  });
});

// ============================================================
// SAFE EXAM BROWSER (SEB) LAUNCH, CONFIG & SESSION ROUTES
// ============================================================

app.post('/api/seb/launch', requireAuth, (req, res) => {
  try {
    const { examCode } = req.body || {};
    if (!EXAM_DB_MAP[examCode]) {
      return res.status(400).json({ ok: false, error: `Mã đề không hợp lệ: ${examCode}` });
    }
    const settings = getExamSettings();
    const isAdmin = req.user.role === 'admin';
    const allowed = getAllowedExamsForUser(req.user, settings);
    if (!isAdmin && !allowed.includes(examCode)) {
      return res.status(403).json({
        ok: false,
        error: `Bạn không có quyền mở Đề ${examCode}.`,
      });
    }

    const launch = createSebLaunchToken(req.user.id, examCode, { ttlMinutes: 10 });
    const { proto, host, origin } = getPublicOrigin(req);
    const sebScheme = proto === 'https' ? 'sebs' : 'seb';
    const sebUrl = `${sebScheme}://${host}/api/seb/config/${launch.configToken}`;
    const configDownloadUrl = `/api/seb/config/${launch.configToken}?download=1`;
    const allowSimulated = settings.sebExecutionMode === 'simulated' || isAdmin;

    res.json({
      ok: true,
      examCode: launch.examCode,
      sebUrl,
      configDownloadUrl,
      host,
      origin,
      expiresAt: launch.expiresAt,
      ttlMinutes: launch.ttlMinutes,
      sebExecutionMode: settings.sebExecutionMode,
      allowSimulated,
      minWinVersion: settings.sebMinWinVersion,
      minMacVersion: settings.sebMinMacVersion,
      handoffToken: allowSimulated ? launch.handoffToken : undefined,
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.get('/api/seb/config/:configToken', (req, res) => {
  try {
    const found = getSebLaunchByConfigToken(req.params.configToken);
    if (!found) {
      return res.status(404).type('text/plain; charset=utf-8').send('Liên kết cấu hình Safe Exam Browser không tồn tại.');
    }
    if (found.expired) {
      return res.status(410).type('text/plain; charset=utf-8').send('Liên kết cấu hình Safe Exam Browser đã hết hạn (quá 10 phút) hoặc đã được sử dụng.');
    }

    const { row } = found;
    const settings = getExamSettings({ includeSecrets: true });
    const { origin } = getPublicOrigin(req);
    const startUrl = `${origin}/?seb_handoff=${encodeURIComponent(row.handoff_token)}&exam=${encodeURIComponent(row.exam_code)}`;
    const quitUrl = `${origin}/api/seb/quit/${encodeURIComponent(row.quit_token)}`;

    const xml = buildSebConfigXml({
      startUrl,
      quitUrl,
      quitPassword: settings.sebQuitPassword,
      allowDownloads: true,
      examLabel: `CS Query - De ${row.exam_code}`,
    });

    res.setHeader('Content-Type', 'application/seb');
    res.setHeader('Content-Disposition', `attachment; filename="CSQuery_De${row.exam_code}.seb"`);
    res.setHeader('Cache-Control', 'no-store');
    res.send(xml);
  } catch (err) {
    res.status(500).type('text/plain; charset=utf-8').send(err.message);
  }
});

app.post('/api/seb/exchange', (req, res) => {
  try {
    const { handoffToken, simulated = false } = req.body || {};
    if (!handoffToken) {
      return res.status(400).json({ ok: false, code: 'SEB_TOKEN_INVALID', error: 'Thiếu mã xác thực phiên SEB.' });
    }

    const settings = getExamSettings();
    const ua = req.headers['user-agent'] || '';
    const parsedUa = parseSebUserAgent(ua);
    let isSimulated = Boolean(simulated);
    let sebVersion = null;

    if (parsedUa.isSebUa) {
      // Real Safe Exam Browser client -> enforce minimum version
      const check = validateSebClient(ua, {
        minWinVersion: settings.sebMinWinVersion,
        minMacVersion: settings.sebMinMacVersion,
      });
      if (!check.ok) {
        return res.status(403).json({
          ok: false,
          code: check.code,
          error: check.error,
          currentVersion: check.parsed?.version || null,
          minVersion: check.minVersion || null,
        });
      }
      isSimulated = false;
      sebVersion = check.parsed.version;
    } else if (isSimulated) {
      if (settings.sebExecutionMode !== 'simulated') {
        // Allow admin to still test simulated mode only if token belongs to admin — checked below
        // For strict real mode, verify after lookup or reject non-admin
      }
      sebVersion = `${settings.sebMinWinVersion} (Giả lập)`;
    } else {
      return res.status(403).json({
        ok: false,
        code: 'SEB_CLIENT_REQUIRED',
        error: 'Liên kết này chỉ được phép mở bằng ứng dụng Safe Exam Browser (SEB).',
      });
    }

    const result = consumeSebHandoffToken(handoffToken, {
      ipAddress: req.ip,
      userAgent: ua,
      simulated: isSimulated,
      sebVersion,
    });

    if (!result.ok) {
      return res.status(403).json(result);
    }

    if (isSimulated && settings.sebExecutionMode !== 'simulated' && result.user?.role !== 'admin') {
      deleteSession(result.token);
      return res.status(403).json({
        ok: false,
        code: 'SEB_CLIENT_REQUIRED',
        error: 'Ca thi hiện yêu cầu mở bằng ứng dụng Safe Exam Browser thật đã cài trên máy.',
      });
    }

    const allowedExamCodes = getAllowedExamsForUser(result.user, settings);
    res.json({
      ok: true,
      token: result.token,
      expiresAt: result.expiresAt,
      user: sanitizeUser(result.user),
      settings,
      allowedExamCodes,
      dailyQuota: getUserDailyQuota(result.user.id),
      seb: formatSebClientInfo(result.seb),
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.post('/api/seb/verify-quit-password', requireAuth, (req, res) => {
  try {
    const { password = '' } = req.body || {};
    const settings = getExamSettings({ includeSecrets: true });
    if (String(password).trim() !== String(settings.sebQuitPassword || '').trim()) {
      return res.status(403).json({
        ok: false,
        error: 'Mật khẩu thoát SEB không chính xác. Không nhập mật khẩu đăng nhập CS Query — vui lòng liên hệ giám thị.',
      });
    }
    if (req.seb?.active) {
      deleteSession(req.authToken);
    }
    res.json({ ok: true, message: 'Xác thực mật khẩu thoát SEB thành công.' });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.post('/api/seb/exit', requireAuth, (req, res) => {
  try {
    const activeAttempt = getActiveAttemptForUser(req.user.id);
    if (activeAttempt && req.user.role !== 'admin') {
      return res.status(403).json({
        ok: false,
        code: 'SEB_QUIT_PASSWORD_REQUIRED',
        error: 'Bạn đang trong lượt làm bài chưa nộp. Vui lòng nộp toàn bài hoặc nhập mật khẩu thoát SEB từ giám thị.',
      });
    }
    const quitUrl = req.seb?.quitToken ? `/api/seb/quit/${req.seb.quitToken}` : null;
    if (req.seb?.active) {
      deleteSession(req.authToken);
    }
    res.json({ ok: true, quitUrl });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.get('/api/seb/quit/:quitToken', (_req, res) => {
  res.type('text/html; charset=utf-8').send(`<!doctype html>
<html lang="vi">
<head><meta charset="utf-8"><title>Đã thoát Safe Exam Browser</title></head>
<body style="font-family:system-ui,sans-serif;background:#111119;color:#e5e7eb;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0">
  <div style="text-align:center;max-width:420px;padding:32px;border-radius:16px;border:1px solid rgba(255,255,255,.1);background:#181825">
    <h2 style="margin:0 0 8px">Đã kết thúc phiên Safe Exam Browser</h2>
    <p style="font-size:14px;color:#9ca3af;margin:0">Nếu ứng dụng Safe Exam Browser không tự đóng, bạn có thể đóng cửa sổ này ngay bây giờ.</p>
  </div>
</body>
</html>`);
});

app.post('/api/auth/change-password', requireAuth, (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    if (!currentPassword || !newPassword) {
      return res.status(400).json({ ok: false, error: 'Vui lòng nhập đầy đủ mật khẩu hiện tại và mật khẩu mới.' });
    }
    if (String(newPassword).trim().length < 4) {
      return res.status(400).json({ ok: false, error: 'Mật khẩu mới phải có ít nhất 4 ký tự.' });
    }
    if (!verifyPassword(currentPassword, req.user.password_hash)) {
      return res.status(400).json({ ok: false, error: 'Mật khẩu hiện tại không chính xác.' });
    }
    updateUser(req.user.id, { password: String(newPassword).trim() });
    res.json({ ok: true, message: 'Đã đổi mật khẩu thành công.' });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// ============================================================
// STUDENT EXAM & SQL EXECUTION ROUTES (ISOLATED PER USER)
// ============================================================

app.get('/api/student/dashboard', requireAuth, (req, res) => {
  try {
    const settings = getExamSettings();
    const data = getStudentDashboardData(req.user.id);
    const dailyQuota = getUserDailyQuota(req.user.id);
    res.json({
      ok: true,
      user: sanitizeUser(req.user),
      settings,
      allowedExamCodes: getAllowedExamsForUser(req.user, settings),
      dailyQuota,
      seb: formatSebClientInfo(req.seb),
      ...data,
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.get('/api/student/exams/:examCode/latest-attempt', requireAuth, (req, res) => {
  try {
    const { examCode } = req.params;
    if (!EXAM_DB_MAP[examCode]) {
      return res.status(400).json({ ok: false, error: `Mã đề không hợp lệ: ${examCode}` });
    }
    const latest = getLatestFinishedAttemptForExam(req.user.id, examCode);
    res.json({ ok: true, latest });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

/**
 * Starts a fresh exam attempt for the authenticated user.
 * ALWAYS drops and recreates the user's personal SQL Server database from scratch
 * so old tables/data/triggers from any previous exam are 100% wiped.
 */
app.post('/api/exams/start', requireAuth, async (req, res) => {
  try {
    const { examCode, mode = 'exam' } = req.body || {};
    if (!EXAM_DB_MAP[examCode]) {
      return res.status(400).json({ ok: false, error: `Mã đề không hợp lệ: ${examCode}` });
    }

    const settings = getExamSettings();
    const isAdmin = req.user.role === 'admin';

    if (!isAdmin && !settings.isExamOpen) {
      return res.status(403).json({
        ok: false,
        error: 'Phòng thi hiện đang đóng. Vui lòng đợi quản trị viên mở phòng thi.',
      });
    }

    const allowedForUser = getAllowedExamsForUser(req.user, settings);
    if (!isAdmin && !allowedForUser.includes(examCode)) {
      return res.status(403).json({
        ok: false,
        error: `Bạn không có quyền truy cập Đề ${examCode}. Quản trị viên chưa mở mã đề này cho tài khoản của bạn.`,
      });
    }

    if (!isAdmin && settings.sebMode === 'required' && !req.seb?.active) {
      return res.status(403).json({
        ok: false,
        code: 'SEB_REQUIRED',
        error: 'Bài thi này bắt buộc làm trong Safe Exam Browser (SEB). Vui lòng bấm "Mở bằng Safe Exam Browser" trên trang chi tiết bài thi.',
      });
    }

    if (!isAdmin && !settings.allowRetake && hasSubmittedAttempt(req.user.id, examCode)) {
      return res.status(403).json({
        ok: false,
        error: `Bạn đã nộp bài cho mã đề ${examCode} và hệ thống không cho phép thi lại. Liên hệ giám thị nếu cần mở lại.`,
      });
    }

    if (!isAdmin) {
      const quota = getUserDailyQuota(req.user.id);
      if (quota.isExhausted) {
        return res.status(403).json({
          ok: false,
          code: 'DAILY_LIMIT_REACHED',
          dailyQuota: quota,
          error: `Bạn đã hết lượt làm bài hôm nay (${quota.usedToday}/${quota.effectiveLimit} lượt). Vui lòng liên hệ quản trị viên (Admin) để được cấp thêm lượt.`,
        });
      }
    }

    // Chế độ Exam Mode / Free Practice do Admin cấu hình toàn hệ thống; thí sinh không được tự chọn
    const effectiveMode = settings.defaultExamMode === 'practice' ? 'practice' : 'exam';

    // Wipe and recreate ONLY this student's isolated database completely empty
    const targetDb = await recreateUserDatabase(req.user, examCode, { empty: true });
    // Ensure reference DB is ready for schema viewing & grading
    await ensureRefDatabase(examCode);

    const attempt = createAttempt({
      userId: req.user.id,
      examCode,
      mode: effectiveMode,
      dbName: targetDb,
      durationMinutes: settings.durationMinutes,
    });

    res.json({
      ok: true,
      attempt,
      database: targetDb,
      settings,
      dailyQuota: getUserDailyQuota(req.user.id),
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.get('/api/data-files', requireAuth, async (req, res) => {
  try {
    const allowedCodes = getAllowedExamsForUser(req.user);
    const files = [
      { id: 'de101_data', examCodes: ['101', '102'], name: 'DE101_102_DuLieu.sql', folder: 'Du lieu', path: 'Du lieu/DE101_102_DuLieu.sql', desc: 'Dữ liệu mẫu cho Đề 101 & Đề 102 (QLPT)' },
      { id: 'de201_data', examCodes: ['201', '202'], name: 'DE201_202_DuLieu.sql', folder: 'Du lieu', path: 'Du lieu/DE201_202_DuLieu.sql', desc: 'Dữ liệu mẫu cho Đề 201 & Đề 202 (QLPT có LoaiPT)' },
      { id: 'de301_data', examCodes: ['301', '302'], name: 'DE301_302_DuLieu.sql', folder: 'Du lieu', path: 'Du lieu/DE301_302_DuLieu.sql', desc: 'Dữ liệu mẫu cho Đề 301 & Đề 302 (QLKB)' },
      { id: 'de101_schema', examCodes: ['101', '102'], name: 'DE101_102_Schema.sql', folder: 'data/schemas', path: 'data/schemas/DE101_102_Schema.sql', desc: 'DDL tạo bảng cho Đề 101 & Đề 102' },
      { id: 'de201_schema', examCodes: ['201', '202'], name: 'DE201_202_Schema.sql', folder: 'data/schemas', path: 'data/schemas/DE201_202_Schema.sql', desc: 'DDL tạo bảng cho Đề 201 & Đề 202' },
      { id: 'de301_schema', examCodes: ['301', '302'], name: 'DE301_302_Schema.sql', folder: 'data/schemas', path: 'data/schemas/DE301_302_Schema.sql', desc: 'DDL tạo bảng cho Đề 301 & Đề 302' },
      { id: 'de25_101_data', examCodes: ['25101', '25102'], name: 'DE25_101_102_DuLieu.sql', folder: 'Du lieu', path: 'Du lieu/DE25_101_102_DuLieu.sql', desc: 'Dữ liệu mẫu cho Đề 101 & 102 HK1 2025–2026 (QLRESORT)' },
      { id: 'de25_101_schema', examCodes: ['25101', '25102'], name: 'DE25_101_102_Schema.sql', folder: 'data/schemas', path: 'data/schemas/DE25_101_102_Schema.sql', desc: 'DDL tạo bảng cho Đề 101 & 102 HK1 2025–2026 (QLRESORT)' },
    ].filter((f) => f.examCodes.some((c) => allowedCodes.includes(c)));
    const items = await Promise.all(
      files.map(async (f) => ({
        ...f,
        content: await fs.readFile(path.join(ROOT_DIR, f.path), 'utf8'),
      }))
    );
    res.json({ ok: true, files: items });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.get('/api/schema/:examCode', requireAuth, async (req, res) => {
  try {
    const { examCode } = req.params;
    if (!EXAM_DB_MAP[examCode]) {
      return res.status(400).json({ ok: false, error: `Mã đề không hợp lệ: ${examCode}` });
    }
    if (!getAllowedExamsForUser(req.user).includes(examCode)) {
      return res.status(403).json({ ok: false, error: `Bạn không có quyền xem lược đồ của Đề ${examCode}.` });
    }
    const scope = req.query.scope === 'user' ? 'user' : 'ref';
    const rowLimit = req.query.limit === 'all' ? 200 : 3;

    const targetDb =
      scope === 'user'
        ? await ensureUserDatabaseExists(req.user)
        : await ensureRefDatabase(examCode);
    const pool = await getAdminPool(targetDb);

    const tablesRes = await pool.request().query(`
      SELECT t.object_id, t.name AS tableName
      FROM sys.tables t
      WHERE t.is_ms_shipped = 0
      ORDER BY t.name;
    `);

    const colsRes = await pool.request().query(`
      SELECT
        OBJECT_NAME(c.object_id) AS tableName,
        c.column_id,
        c.name AS columnName,
        tp.name AS dataType,
        c.max_length,
        c.precision,
        c.scale,
        c.is_nullable
      FROM sys.columns c
      JOIN sys.types tp ON c.user_type_id = tp.user_type_id
      JOIN sys.tables t ON c.object_id = t.object_id
      WHERE t.is_ms_shipped = 0
      ORDER BY tableName, c.column_id;
    `);

    const constraintsRes = await pool.request().query(`
      SELECT
        OBJECT_NAME(kc.parent_object_id) AS tableName,
        kc.name AS constraintName,
        kc.type_desc AS constraintType,
        STRING_AGG(COL_NAME(ic.object_id, ic.column_id), ', ') WITHIN GROUP (ORDER BY ic.key_ordinal) AS columns
      FROM sys.key_constraints kc
      JOIN sys.index_columns ic ON kc.parent_object_id = ic.object_id AND kc.unique_index_id = ic.index_id
      GROUP BY kc.parent_object_id, kc.name, kc.type_desc
      UNION ALL
      SELECT
        OBJECT_NAME(fk.parent_object_id) AS tableName,
        fk.name AS constraintName,
        'FOREIGN_KEY_CONSTRAINT' AS constraintType,
        STRING_AGG(COL_NAME(fkc.parent_object_id, fkc.parent_column_id) + ' -> ' + OBJECT_NAME(fk.referenced_object_id) + '(' + COL_NAME(fk.referenced_object_id, fkc.referenced_column_id) + ')', ', ') AS columns
      FROM sys.foreign_keys fk
      JOIN sys.foreign_key_columns fkc ON fk.object_id = fkc.constraint_object_id
      GROUP BY fk.parent_object_id, fk.referenced_object_id, fk.name
      UNION ALL
      SELECT
        OBJECT_NAME(cc.parent_object_id) AS tableName,
        cc.name AS constraintName,
        'CHECK_CONSTRAINT' AS constraintType,
        cc.definition AS columns
      FROM sys.check_constraints cc;
    `);

    const objectsRes = await pool.request().query(`
      SELECT
        o.type_desc AS objectType,
        o.name AS objectName,
        OBJECT_NAME(o.parent_object_id) AS parentTable,
        m.definition
      FROM sys.objects o
      LEFT JOIN sys.sql_modules m ON o.object_id = m.object_id
      WHERE o.is_ms_shipped = 0
        AND o.type IN ('V', 'FN', 'IF', 'TF', 'P', 'TR')
      ORDER BY o.type_desc, o.name;
    `);

    const pkSet = new Set();
    const fkMap = new Map();
    const constraintsByTable = new Map();

    for (const c of constraintsRes.recordset) {
      if (!constraintsByTable.has(c.tableName)) constraintsByTable.set(c.tableName, []);
      constraintsByTable.get(c.tableName).push(c);
      if (c.constraintType === 'PRIMARY_KEY_CONSTRAINT' && c.columns) {
        c.columns.split(',').forEach((col) => pkSet.add(`${c.tableName}.${col.trim()}`));
      }
      if (c.constraintType === 'FOREIGN_KEY_CONSTRAINT' && c.columns) {
        c.columns.split(',').forEach((entry) => {
          const [col] = entry.split('->').map((s) => s.trim());
          fkMap.set(`${c.tableName}.${col}`, entry.trim());
        });
      }
    }

    const tables = [];
    for (const t of tablesRes.recordset) {
      const tableCols = colsRes.recordset
        .filter((c) => c.tableName === t.tableName)
        .map((c) => {
          let typeLabel = c.dataType;
          if (['char', 'varchar'].includes(c.dataType)) {
            typeLabel = `${c.dataType}(${c.max_length === -1 ? 'max' : c.max_length})`;
          } else if (['nchar', 'nvarchar'].includes(c.dataType)) {
            typeLabel = `${c.dataType}(${c.max_length === -1 ? 'max' : c.max_length / 2})`;
          }
          return {
            name: c.columnName,
            type: typeLabel,
            nullable: c.is_nullable,
            isPk: pkSet.has(`${t.tableName}.${c.columnName}`),
            fkInfo: fkMap.get(`${t.tableName}.${c.columnName}`) || null,
          };
        });

      const countRes = await pool.request().query(`SELECT COUNT(*) AS cnt FROM [${t.tableName}]`);
      const totalRows = countRes.recordset[0]?.cnt ?? 0;

      const sampleReq = pool.request();
      sampleReq.arrayRowMode = true;
      const sampleRes = await sampleReq.query(`SELECT TOP (${rowLimit}) * FROM [${t.tableName}]`);
      const sampleCols = (sampleRes.recordset?.columns || []).map((col) => col.name);
      const sampleRows = (sampleRes.recordset || []).map((row) => row.map(formatCellValue));

      tables.push({
        name: t.tableName,
        totalRows,
        columns: tableCols,
        constraints: constraintsByTable.get(t.tableName) || [],
        sample: {
          columns: sampleCols,
          rows: sampleRows,
        },
      });
    }

    const objects = {
      views: objectsRes.recordset.filter((o) => o.objectType === 'VIEW'),
      functions: objectsRes.recordset.filter((o) => o.objectType.includes('FUNCTION')),
      procedures: objectsRes.recordset.filter((o) => o.objectType === 'SQL_STORED_PROCEDURE'),
      triggers: objectsRes.recordset.filter((o) => o.objectType === 'SQL_TRIGGER'),
    };

    res.json({
      ok: true,
      database: scope === 'user' ? req.user.db_name : EXAM_DB_MAP[examCode].db,
      logicalDb: EXAM_DB_MAP[examCode].logicalDb,
      scope,
      tables,
      objects,
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.post('/api/prepare/:examCode', requireAuth, async (req, res) => {
  try {
    const { examCode } = req.params;
    if (!EXAM_DB_MAP[examCode]) {
      return res.status(400).json({ ok: false, error: `Mã đề không hợp lệ: ${examCode}` });
    }
    if (!getAllowedExamsForUser(req.user).includes(examCode)) {
      return res.status(403).json({ ok: false, error: `Bạn không có quyền truy cập Đề ${examCode}.` });
    }
    const result = await autoSeedUserDb(req.user, examCode, { createMissingTables: true });
    res.json({ ok: true, database: req.user.db_name, ...result });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.post('/api/execute', requireAuth, async (req, res) => {
  const t0 = Date.now();
  try {
    const { examCode, questionId = null, sql: sqlInput = '', attemptId = null, isSubmit = false } = req.body || {};
    if (!EXAM_DB_MAP[examCode]) {
      return res.status(400).json({ ok: false, error: { message: `Mã đề không hợp lệ: ${examCode}` } });
    }
    if (!sqlInput.trim()) {
      return res.status(400).json({ ok: false, error: { message: 'Vui lòng nhập câu lệnh SQL trước khi thực thi.' } });
    }

    // Verify attempt belongs to this user if supplied
    let activeAttempt = null;
    if (attemptId) {
      activeAttempt = getAttemptById(attemptId);
      if (!activeAttempt || activeAttempt.userId !== req.user.id) {
        return res.status(403).json({ ok: false, error: { message: 'Phiên làm bài không hợp lệ.' } });
      }
      if (activeAttempt.status !== 'in_progress') {
        return res.status(403).json({ ok: false, error: { message: 'Bài thi này đã được nộp và khóa lại.' } });
      }
    }

    const matchesActiveAttempt = Boolean(activeAttempt && activeAttempt.examCode === examCode);
    if (!matchesActiveAttempt && !getAllowedExamsForUser(req.user).includes(examCode)) {
      return res.status(403).json({ ok: false, error: { message: `Bạn không có quyền làm Đề ${examCode}.` } });
    }

    const targetDb = await ensureUserDatabaseExists(req.user);
    const allNotices = [];

    // For Câu 2 & 3, auto-ensure missing tables + auto-seed sample data in THIS student's personal DB
    if (questionId && questionId !== '1') {
      const prep = await autoSeedUserDb(req.user, examCode, { createMissingTables: true });
      if (prep.seededTables.length > 0) {
        allNotices.push(`Đã tự động nạp dữ liệu mẫu vào: ${prep.seededTables.join(', ')}.`);
      }
    }

    // Helper to execute student SQL batches on either a pool or an active transaction
    const executeStudentBatches = async (requestFactory) => {
      const batches = splitBatches(sqlInput);
      let rowsAffected = 0;
      let cols = null;
      let rows = [];
      let executed = 0;

      for (const rawBatch of batches) {
        const { cleaned, notices } = preprocessStudentBatch(rawBatch, targetDb);
        allNotices.push(...notices);
        if (!cleaned) continue;

        const request = requestFactory();
        request.arrayRowMode = true;
        request.on('info', (info) => {
          if (info?.message) allNotices.push(info.message);
        });

        const result = await request.batch(cleaned);
        executed += 1;

        if (Array.isArray(result.rowsAffected)) {
          rowsAffected += result.rowsAffected.reduce((sum, n) => sum + (n > 0 ? n : 0), 0);
        }

        if (result.recordsets && result.recordsets.length > 0) {
          const lastIdx = result.recordsets.length - 1;
          const rs = result.recordsets[lastIdx];
          const colsMeta = rs?.columns || [];
          cols = colsMeta.map((c) => c.name || '(No column name)');
          rows = (rs || []).map((row) => row.map(formatCellValue));
        }
      }
      return { rowsAffected, cols, rows, executed };
    };

    const checkRule = REFERENCE_SOLUTIONS[examCode]?.checks?.[questionId] || null;
    const isTriggerQuestion = checkRule?.type === 'trigger';
    const isDdlQuestion = questionId === '1' || Boolean(checkRule);
    let totalRowsAffected = 0;
    let lastColumns = null;
    let lastRows = [];
    let batchesExecuted = 0;
    let testResult = null;
    let alreadyValidSkipped = false;

    // Với Câu 1 (tạo bảng) và Câu 2 (CHECK / TRIGGER):
    // 1) Khi bấm Submit: kiểm tra thật trên CSDL hiện tại — nếu bảng/CHECK/Trigger đã đạt đủ yêu cầu & test case -> chỉ chấm & nộp bài, không chạy lại (tránh lỗi 2714).
    // 2) Khi Execute hoặc Submit mà chưa đạt:
    //    - Câu 1 & Câu 2 (CHECK): chạy trong SQL Server Transaction, kiểm tra đủ bảng/cột/PK/FK hoặc chạy test case biên & dữ liệu sai bằng SAVEPOINT. Đúng mới COMMIT, sai thì ROLLBACK.
    //    - Câu 2.3 (TRIGGER): kiểm tra cú pháp & bảng/sự kiện trong Transaction -> tạm commit để chạy test hành vi thật (tránh xung đột ROLLBACK trong trigger) -> nếu test hành vi sai thì tự động DROP TRIGGER vừa tạo để không lưu trigger lỗi vào CSDL.
    if (isDdlQuestion) {
      const checkAdminPool = await getAdminPool(targetDb);

      if (isSubmit) {
        const preEval = await evaluateQuestion({
          examCode,
          questionId,
          adminDbPool: checkAdminPool,
          studentColumns: null,
          studentRows: [],
        });

        if (preEval?.passed) {
          alreadyValidSkipped = true;
          testResult = preEval;
          allNotices.push(
            questionId === '1'
              ? 'Các bảng hợp lệ đã được tạo từ trước — hệ thống đã kiểm tra lược đồ hiện tại và chấm bài.'
              : 'Ràng buộc / Trigger hợp lệ đã được tạo từ trước — hệ thống đã kiểm tra và chấm bài.'
          );
        }
      }

      if (!alreadyValidSkipped) {
        let beforeTriggerNames = new Set();
        if (isTriggerQuestion) {
          const beforeRes = await checkAdminPool
            .request()
            .input('tbl', sql.NVarChar, checkRule.table)
            .query(`SELECT name FROM sys.triggers WHERE OBJECT_NAME(parent_id) = @tbl;`);
          beforeTriggerNames = new Set(beforeRes.recordset.map((r) => r.name));
        }

        const studentPool = await getStudentPool(req.user);
        const tx = new sql.Transaction(studentPool);
        let txBegun = false;
        let txFinished = false;

        try {
          await tx.begin();
          txBegun = true;

          const execOut = await executeStudentBatches(() => new sql.Request(tx));
          totalRowsAffected = execOut.rowsAffected;
          lastColumns = execOut.cols;
          lastRows = execOut.rows;
          batchesExecuted = execOut.executed;

          testResult = await evaluateQuestion({
            examCode,
            questionId,
            transaction: tx,
            studentColumns: lastColumns,
            studentRows: lastRows,
            skipTriggerBehavior: isTriggerQuestion,
          });

          if (!testResult || testResult.passed) {
            await tx.commit();
            txFinished = true;

            if (isTriggerQuestion) {
              // Run real behavioral trigger tests outside tx so ROLLBACK inside trigger executes natively
              const behaviorResult = await runTriggerBehavioralTest(checkRule, checkAdminPool);
              testResult = behaviorResult;

              if (!behaviorResult.passed) {
                const afterRes = await checkAdminPool
                  .request()
                  .input('tbl', sql.NVarChar, checkRule.table)
                  .query(`SELECT name FROM sys.triggers WHERE OBJECT_NAME(parent_id) = @tbl;`);
                for (const r of afterRes.recordset) {
                  if (!beforeTriggerNames.has(r.name)) {
                    const safeName = String(r.name).replace(/\]/g, ']]');
                    await checkAdminPool.request().batch(`DROP TRIGGER IF EXISTS [dbo].[${safeName}];`);
                  }
                }
                allNotices.push(
                  'Trigger chưa đạt kiểm thử hành vi nên hệ thống đã xóa khỏi CSDL để bạn sửa và chạy lại.'
                );
              }
            } else if (questionId === '1') {
              const seeded = await autoSeedUserDb(req.user, examCode, { createMissingTables: false });
              if (seeded.seededTables.length > 0) {
                allNotices.push(`Đã tự động nạp dữ liệu mẫu vào các bảng vừa tạo: ${seeded.seededTables.join(', ')}.`);
              }
            }
          } else {
            await tx.rollback();
            txFinished = true;
            allNotices.push(
              'Kết quả chưa đạt yêu cầu nên hệ thống đã hoàn tác (không lưu bảng/ràng buộc vào CSDL) để bạn sửa và chạy lại.'
            );
          }
        } catch (txErr) {
          if (txBegun && !txFinished) {
            try {
              await tx.rollback();
            } catch {
              // ignore if SQL Server already aborted the transaction
            }
          }
          throw txErr;
        }
      } else if (questionId === '1') {
        const seeded = await autoSeedUserDb(req.user, examCode, { createMissingTables: false });
        if (seeded.seededTables.length > 0) {
          allNotices.push(`Đã tự động nạp dữ liệu mẫu vào các bảng: ${seeded.seededTables.join(', ')}.`);
        }
      }
    } else {
      // Câu 3 (SELECT) hoặc câu lệnh tự do: chạy trực tiếp trên restricted student pool
      const studentPool = await getStudentPool(req.user);
      const execOut = await executeStudentBatches(() => studentPool.request());
      totalRowsAffected = execOut.rowsAffected;
      lastColumns = execOut.cols;
      lastRows = execOut.rows;
      batchesExecuted = execOut.executed;

      if (questionId) {
        const adminDbPool = await getAdminPool(targetDb);
        testResult = await evaluateQuestion({
          examCode,
          questionId,
          adminDbPool,
          studentColumns: lastColumns,
          studentRows: lastRows,
        });
      }
    }

    let submissionSaved = null;
    if (isSubmit && activeAttempt && questionId) {
      const passed = testResult ? Boolean(testResult.passed) : true;
      submissionSaved = upsertSubmission({
        attemptId: activeAttempt.id,
        userId: req.user.id,
        examCode,
        questionId,
        sqlCode: sqlInput,
        passed,
        message: testResult?.message || 'Đã nộp câu',
      });
    }

    res.json({
      ok: true,
      durationMs: Date.now() - t0,
      database: targetDb,
      batchesExecuted,
      isDql: lastColumns !== null,
      columns: lastColumns || [],
      rows: lastRows,
      rowsAffected: totalRowsAffected,
      notices: [...new Set(allNotices)],
      testResult,
      submission: submissionSaved,
    });
  } catch (err) {
    const firstErr = err.precedingErrors?.[0] || err;
    const message = firstErr.message || err.message || 'Lỗi thực thi SQL';

    // If the student clicked Submit and their SQL errored, still record the submission as failed (0 pts) in SQLite
    let submissionSaved = null;
    try {
      const { examCode, questionId, sql: sqlInput, attemptId, isSubmit } = req.body || {};
      if (isSubmit && attemptId && questionId) {
        const activeAttempt = getAttemptById(attemptId);
        if (activeAttempt && activeAttempt.userId === req.user.id && activeAttempt.status === 'in_progress') {
          submissionSaved = upsertSubmission({
            attemptId: activeAttempt.id,
            userId: req.user.id,
            examCode,
            questionId,
            sqlCode: sqlInput || '',
            passed: false,
            message: `Lỗi SQL: ${message}`,
          });
        }
      }
    } catch {
      // ignore
    }

    res.json({
      ok: false,
      durationMs: Date.now() - t0,
      database: req.user?.db_name || null,
      error: {
        message,
        lineNumber: firstErr.lineNumber || null,
        number: firstErr.number || null,
        hint: getSqlErrorHint(message),
      },
      submission: submissionSaved,
    });
  }
});

app.post('/api/reset/:examCode', requireAuth, async (req, res) => {
  try {
    const { examCode } = req.params;
    if (!EXAM_DB_MAP[examCode]) {
      return res.status(400).json({ ok: false, error: `Mã đề không hợp lệ: ${examCode}` });
    }
    const empty = req.body?.empty !== false;
    const targetDb = await recreateUserDatabase(req.user, examCode, { empty });
    res.json({ ok: true, database: targetDb });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.post('/api/attempts/:attemptId/violation', requireAuth, (req, res) => {
  try {
    const attempt = getAttemptById(req.params.attemptId);
    if (!attempt || attempt.userId !== req.user.id) {
      return res.status(404).json({ ok: false, error: 'Không tìm thấy lượt thi.' });
    }
    if (attempt.status !== 'in_progress') {
      return res.json({ ok: true, attempt });
    }
    const updated = addViolation(attempt.id, req.body?.reason || 'Vi phạm quy chế');
    res.json({ ok: true, attempt: updated });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.post('/api/attempts/:attemptId/finish', requireAuth, (req, res) => {
  try {
    const attempt = getAttemptById(req.params.attemptId);
    if (!attempt || attempt.userId !== req.user.id) {
      return res.status(404).json({ ok: false, error: 'Không tìm thấy lượt thi.' });
    }
    const { status = 'submitted', lockReason = '', unsubmittedDrafts = {} } = req.body || {};
    const finalized = finishAttempt(attempt.id, { status, lockReason, unsubmittedDrafts });
    res.json({ ok: true, attempt: finalized, submissions: getSubmissionsForAttempt(finalized.id) });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.post('/api/export-zip', requireAuth, async (req, res) => {
  try {
    const { examCode = 'exam', items = [] } = req.body || {};
    const zip = new JSZip();
    for (const item of items) {
      zip.file(item.filename, item.content);
    }
    const buffer = await zip.generateAsync({ type: 'nodebuffer' });
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="CSQuery_${req.user.username}_DE${examCode}.zip"`);
    res.send(buffer);
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// ============================================================
// ADMIN ROUTES
// ============================================================

app.get('/api/admin/overview', requireAuth, requireAdmin, async (_req, res) => {
  try {
    const stats = getAdminOverviewStats();
    const settings = getExamSettings({ includeSecrets: true });
    let sqlStatus = { ok: false, databases: [], userDbCount: 0, refDbCount: 0, error: null };
    try {
      const dbs = await listSqlServerDatabases();
      sqlStatus = {
        ok: true,
        databases: dbs,
        userDbCount: dbs.filter((d) => d.name.startsWith('CQ_U_')).length,
        refDbCount: dbs.filter((d) => d.name.startsWith('CQ_REF_')).length,
        error: null,
      };
    } catch (err) {
      sqlStatus.error = err.message;
    }

    res.json({
      ok: true,
      stats,
      settings,
      sqlStatus,
      sqliteDbPath: getSqliteDbPath(),
      questionPoints: QUESTION_POINTS,
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.get('/api/admin/settings', requireAuth, requireAdmin, (_req, res) => {
  res.json({
    ok: true,
    settings: getExamSettings({ includeSecrets: true }),
  });
});

app.put('/api/admin/settings', requireAuth, requireAdmin, (req, res) => {
  try {
    const settings = updateExamSettings(req.body || {});
    res.json({ ok: true, settings });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.get('/api/admin/users', requireAuth, requireAdmin, async (_req, res) => {
  try {
    const users = listAllUsersWithStats();
    let existingDbSet = new Set();
    try {
      const dbs = await listSqlServerDatabases();
      existingDbSet = new Set(dbs.map((d) => d.name.toUpperCase()));
    } catch {
      // SQL Server may be offline; still return SQLite user list
    }

    res.json({
      ok: true,
      users: users.map((u) => ({
        ...u,
        dbExists: existingDbSet.has(u.dbName.toUpperCase()),
      })),
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.post('/api/admin/users', requireAuth, requireAdmin, (req, res) => {
  try {
    const { username, fullName, password, role = 'student', assignedExamCode = null } = req.body || {};
    const { user, plainPassword } = createUser({
      username,
      fullName,
      password,
      role,
      assignedExamCode,
    });
    res.json({
      ok: true,
      user: sanitizeUser(user),
      plainPassword,
    });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

app.post('/api/admin/users/bulk', requireAuth, requireAdmin, (req, res) => {
  try {
    const { rows = [], defaultExamCode = null, randomExamCodes = false } = req.body || {};
    if (!Array.isArray(rows) || rows.length === 0) {
      return res.status(400).json({ ok: false, error: 'Danh sách tài khoản trống.' });
    }
    const created = [];
    const skipped = [];

    rows.forEach((raw, idx) => {
      try {
        const username = raw.username || raw.mssv;
        const fullName = raw.fullName || raw.name || username;
        const password = raw.password || '';
        let assignedExamCode = raw.assignedExamCode || raw.examCode || defaultExamCode || null;
        if (randomExamCodes && !assignedExamCode) {
          assignedExamCode = VALID_EXAM_CODES[idx % VALID_EXAM_CODES.length];
        }
        const { user, plainPassword } = createUser({
          username,
          fullName,
          password,
          role: 'student',
          assignedExamCode,
        });
        created.push({
          ...sanitizeUser(user),
          plainPassword,
        });
      } catch (err) {
        skipped.push({
          username: raw.username || raw.mssv || `#${idx + 1}`,
          reason: err.message,
        });
      }
    });

    res.json({ ok: true, created, skipped });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.patch('/api/admin/users/:id', requireAuth, requireAdmin, (req, res) => {
  try {
    const targetId = Number(req.params.id);
    const existing = findUserById(targetId);
    if (!existing) {
      return res.status(404).json({ ok: false, error: 'Không tìm thấy tài khoản.' });
    }
    if (existing.id === req.user.id && req.body?.isActive === false) {
      return res.status(400).json({ ok: false, error: 'Không thể tự khóa tài khoản Admin đang đăng nhập.' });
    }
    const updated = updateUser(targetId, req.body || {});
    res.json({ ok: true, user: sanitizeUser(updated) });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

app.delete('/api/admin/users/:id', requireAuth, requireAdmin, async (req, res) => {
  try {
    const targetId = Number(req.params.id);
    const existing = findUserById(targetId);
    if (!existing) {
      return res.status(404).json({ ok: false, error: 'Không tìm thấy tài khoản.' });
    }
    if (existing.id === req.user.id) {
      return res.status(400).json({ ok: false, error: 'Không thể tự xóa tài khoản Admin đang đăng nhập.' });
    }
    if (existing.role === 'admin') {
      return res.status(400).json({ ok: false, error: 'Không thể xóa tài khoản quản trị viên.' });
    }

    deleteUserById(targetId);
    let dbDropError = null;
    try {
      await dropUserDatabaseAndLogin(existing);
    } catch (err) {
      dbDropError = err.message;
    }

    res.json({ ok: true, deletedUsername: existing.username, dbDropError });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.post('/api/admin/users/:id/reset-db', requireAuth, requireAdmin, async (req, res) => {
  try {
    const user = findUserById(Number(req.params.id));
    if (!user) return res.status(404).json({ ok: false, error: 'Không tìm thấy tài khoản.' });
    const dbName = await recreateUserDatabase(user, null, { empty: true });
    res.json({ ok: true, database: dbName });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.post('/api/admin/users/shuffle-exams', requireAuth, requireAdmin, (req, res) => {
  try {
    const { examCodes = [], onlyUnassigned = false } = req.body || {};
    const result = shuffleExamAssignments({ examCodes, onlyUnassigned });
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

app.post('/api/admin/users/grant-attempts-all', requireAuth, requireAdmin, (req, res) => {
  try {
    const amount = Number(req.body?.amount ?? 1);
    const result = grantDailyAttemptsAllStudents(amount);
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

app.post('/api/admin/users/:id/grant-attempts', requireAuth, requireAdmin, (req, res) => {
  try {
    const userId = Number(req.params.id);
    const dailyQuota =
      req.body?.targetLimit !== undefined
        ? setDailyLimitForUser(userId, req.body.targetLimit)
        : grantDailyAttempts(userId, Number(req.body?.amount ?? 1));
    res.json({ ok: true, dailyQuota });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

app.post('/api/admin/users/:id/kick', requireAuth, requireAdmin, (req, res) => {
  try {
    const user = findUserById(Number(req.params.id));
    if (!user) return res.status(404).json({ ok: false, error: 'Không tìm thấy tài khoản.' });
    deleteUserSessions(user.id);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.get('/api/admin/attempts', requireAuth, requireAdmin, (req, res) => {
  try {
    const { examCode = '', status = '', search = '', limit = '300' } = req.query;
    const attempts = listAdminAttempts({ examCode, status, search, limit });
    res.json({ ok: true, attempts });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.get('/api/admin/attempts/:id', requireAuth, requireAdmin, (req, res) => {
  try {
    const detail = getAdminAttemptDetail(req.params.id);
    if (!detail) return res.status(404).json({ ok: false, error: 'Không tìm thấy lượt thi.' });
    res.json({ ok: true, attempt: detail });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.delete('/api/admin/attempts/:id', requireAuth, requireAdmin, (req, res) => {
  try {
    deleteAttemptById(req.params.id);
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

app.get('/api/admin/export-scores', requireAuth, requireAdmin, (req, res) => {
  try {
    const examCode = typeof req.query.examCode === 'string' ? req.query.examCode : '';
    const csv = buildScoresCsv({ examCode });
    const stamp = new Date().toISOString().slice(0, 10);
    const filename = `BangDiem_CSQuery_${examCode ? `DE${examCode}_` : ''}${stamp}.csv`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(csv);
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.get('/api/admin/databases', requireAuth, requireAdmin, async (_req, res) => {
  try {
    const databases = await listSqlServerDatabases();
    res.json({ ok: true, databases });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.post('/api/admin/databases/prewarm', requireAuth, requireAdmin, async (_req, res) => {
  try {
    const students = listAllStudentRows();
    const result = await prewarmAllDatabases(students);
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.post('/api/admin/databases/cleanup', requireAuth, requireAdmin, async (_req, res) => {
  try {
    const dropped = await cleanupAllStudentDatabases();
    res.json({ ok: true, dropped, count: dropped.length });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Serve built static app in production if dist/ exists
const distDir = path.join(ROOT_DIR, 'dist');
try {
  await fs.access(distDir);
  app.use(express.static(distDir));
  app.get('/{*splat}', (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
} catch {
  // Dev mode uses Vite dev server
}

const PORT = Number(process.env.PORT || 3001);
const HOST = process.env.HOST || '0.0.0.0';
const server = app.listen(PORT, HOST, () => {
  console.log(`CS Query Multi-User API listening on http://${HOST}:${PORT}`);
  console.log(`SQLite accounts & exams DB: ${getSqliteDbPath()}`);
});

function gracefulShutdown(signal) {
  console.log(`\n[Server] Nhận tín hiệu ${signal}, đang đóng kết nối an toàn...`);
  server.close(() => {
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 5000).unref();
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
