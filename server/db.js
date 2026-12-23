import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

export const VALID_EXAM_CODES = ['101', '102', '201', '202', '301', '302', '25101', '25102'];

export const QUESTION_POINTS = {
  '1': 3,
  '2.1': 0.5,
  '2.2': 0.5,
  '2.3': 1,
  '3.1': 1,
  '3.2': 1,
  '3.3': 1,
  '3.4': 1,
  '3.5': 1,
};

export const QUESTION_IDS = Object.keys(QUESTION_POINTS);
export const MAX_EXAM_SCORE = Object.values(QUESTION_POINTS).reduce((a, b) => a + b, 0);

const DB_PATH = process.env.SQLITE_DB_PATH
  ? path.resolve(process.env.SQLITE_DB_PATH)
  : path.join(ROOT_DIR, 'data', 'exam.db');

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

export const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  PRAGMA busy_timeout = 5000;

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL,
    full_name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('admin', 'student')),
    assigned_exam_code TEXT,
    db_name TEXT UNIQUE NOT NULL,
    sql_login TEXT UNIQUE NOT NULL,
    sql_password TEXT NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    last_login_at TEXT
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    ip_address TEXT,
    user_agent TEXT,
    is_seb INTEGER NOT NULL DEFAULT 0,
    seb_exam_code TEXT,
    seb_simulated INTEGER NOT NULL DEFAULT 0,
    seb_quit_token TEXT,
    seb_version TEXT,
    revoked_reason TEXT,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

  CREATE TABLE IF NOT EXISTS seb_launch_tokens (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    config_token TEXT UNIQUE NOT NULL,
    handoff_token TEXT UNIQUE NOT NULL,
    quit_token TEXT UNIQUE NOT NULL,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    exam_code TEXT NOT NULL,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    consumed_at TEXT,
    revoked INTEGER NOT NULL DEFAULT 0
  );

  CREATE INDEX IF NOT EXISTS idx_seb_launch_user ON seb_launch_tokens(user_id, created_at DESC);

  CREATE TABLE IF NOT EXISTS exam_settings (
    id INTEGER PRIMARY KEY CHECK(id = 1),
    contest_title TEXT NOT NULL DEFAULT 'Kỳ thi thử thực hành Cơ sở dữ liệu (SQL)',
    is_exam_open INTEGER NOT NULL DEFAULT 1,
    duration_minutes INTEGER NOT NULL DEFAULT 75,
    allow_practice_mode INTEGER NOT NULL DEFAULT 1,
    default_exam_mode TEXT NOT NULL DEFAULT 'exam',
    allow_retake INTEGER NOT NULL DEFAULT 1,
    enforce_assigned_exam INTEGER NOT NULL DEFAULT 1,
    single_session_only INTEGER NOT NULL DEFAULT 1,
    max_violations INTEGER NOT NULL DEFAULT 3,
    daily_attempt_limit INTEGER NOT NULL DEFAULT 1,
    allowed_exam_codes TEXT NOT NULL DEFAULT '["101","102","201","202","301","302","25101","25102"]',
    seb_mode TEXT NOT NULL DEFAULT 'required',
    seb_execution_mode TEXT NOT NULL DEFAULT 'simulated',
    seb_min_win_version TEXT NOT NULL DEFAULT '3.10.3',
    seb_min_mac_version TEXT NOT NULL DEFAULT '3.7.2',
    seb_quit_password TEXT NOT NULL DEFAULT 'SEB@2026',
    auto_assign_enabled INTEGER NOT NULL DEFAULT 0,
    auto_assign_interval_hours INTEGER NOT NULL DEFAULT 2,
    auto_assign_exam_pool TEXT NOT NULL DEFAULT '["101","102","201","202","301","302","25101","25102"]',
    auto_assign_mode TEXT NOT NULL DEFAULT 'per_student',
    auto_assign_grant_attempts INTEGER NOT NULL DEFAULT 1,
    auto_assign_last_run_at TEXT,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS auto_assign_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    trigger_source TEXT NOT NULL,
    interval_hours INTEGER NOT NULL,
    mode TEXT NOT NULL,
    exam_pool_json TEXT NOT NULL,
    updated_users_count INTEGER NOT NULL DEFAULT 0,
    granted_attempts INTEGER NOT NULL DEFAULT 0,
    distribution_json TEXT NOT NULL DEFAULT '{}',
    executed_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_auto_assign_logs_time ON auto_assign_logs(executed_at DESC);

  CREATE TABLE IF NOT EXISTS user_daily_bonuses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    quota_date TEXT NOT NULL,
    extra_attempts INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL,
    UNIQUE(user_id, quota_date)
  );

  CREATE INDEX IF NOT EXISTS idx_daily_bonuses_user_date ON user_daily_bonuses(user_id, quota_date);

  CREATE TABLE IF NOT EXISTS attempts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    exam_code TEXT NOT NULL,
    mode TEXT NOT NULL CHECK(mode IN ('exam', 'practice')),
    status TEXT NOT NULL CHECK(status IN ('in_progress', 'submitted', 'auto_submitted')),
    db_name TEXT NOT NULL,
    started_at TEXT NOT NULL,
    attempt_date TEXT,
    submitted_at TEXT,
    duration_minutes INTEGER NOT NULL DEFAULT 75,
    violations_count INTEGER NOT NULL DEFAULT 0,
    violations_json TEXT NOT NULL DEFAULT '[]',
    total_score REAL NOT NULL DEFAULT 0,
    max_score REAL NOT NULL DEFAULT 10,
    lock_reason TEXT
  );

  CREATE INDEX IF NOT EXISTS idx_attempts_user ON attempts(user_id, started_at DESC);
  CREATE INDEX IF NOT EXISTS idx_attempts_exam ON attempts(exam_code, status);

  CREATE TABLE IF NOT EXISTS submissions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    attempt_id INTEGER NOT NULL REFERENCES attempts(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    exam_code TEXT NOT NULL,
    question_id TEXT NOT NULL,
    sql_code TEXT NOT NULL,
    passed INTEGER NOT NULL DEFAULT 0,
    score REAL NOT NULL DEFAULT 0,
    message TEXT,
    submitted_at TEXT NOT NULL,
    UNIQUE(attempt_id, question_id)
  );

  CREATE INDEX IF NOT EXISTS idx_submissions_attempt ON submissions(attempt_id);
`);

// --- Date / Timezone Helper (Asia/Ho_Chi_Minh so daily quota resets at 00:00 VN time) ---

const QUOTA_TZ = process.env.QUOTA_TIMEZONE || 'Asia/Ho_Chi_Minh';
const dateKeyFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: QUOTA_TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function getDateKey(dateInput = new Date()) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) return dateKeyFormatter.format(new Date());
  return dateKeyFormatter.format(d); // YYYY-MM-DD
}

function runMigrations() {
  const settingsCols = new Set(db.prepare(`PRAGMA table_info(exam_settings)`).all().map((c) => c.name));
  if (!settingsCols.has('daily_attempt_limit')) {
    db.exec(`ALTER TABLE exam_settings ADD COLUMN daily_attempt_limit INTEGER NOT NULL DEFAULT 1;`);
  }
  if (!settingsCols.has('allowed_exam_codes')) {
    db.exec(`ALTER TABLE exam_settings ADD COLUMN allowed_exam_codes TEXT NOT NULL DEFAULT '["101","102","201","202","301","302","25101","25102"]';`);
  }
  if (!settingsCols.has('default_exam_mode')) {
    db.exec(`ALTER TABLE exam_settings ADD COLUMN default_exam_mode TEXT NOT NULL DEFAULT 'exam';`);
  }
  if (!settingsCols.has('seb_mode')) {
    db.exec(`ALTER TABLE exam_settings ADD COLUMN seb_mode TEXT NOT NULL DEFAULT 'required';`);
  }
  if (!settingsCols.has('seb_execution_mode')) {
    db.exec(`ALTER TABLE exam_settings ADD COLUMN seb_execution_mode TEXT NOT NULL DEFAULT 'simulated';`);
  }
  if (!settingsCols.has('seb_min_win_version')) {
    db.exec(`ALTER TABLE exam_settings ADD COLUMN seb_min_win_version TEXT NOT NULL DEFAULT '3.10.3';`);
  }
  if (!settingsCols.has('seb_min_mac_version')) {
    db.exec(`ALTER TABLE exam_settings ADD COLUMN seb_min_mac_version TEXT NOT NULL DEFAULT '3.7.2';`);
  }
  if (!settingsCols.has('seb_quit_password')) {
    db.exec(`ALTER TABLE exam_settings ADD COLUMN seb_quit_password TEXT NOT NULL DEFAULT 'SEB@2026';`);
  }
  if (!settingsCols.has('auto_assign_enabled')) {
    db.exec(`ALTER TABLE exam_settings ADD COLUMN auto_assign_enabled INTEGER NOT NULL DEFAULT 0;`);
  }
  if (!settingsCols.has('auto_assign_interval_hours')) {
    db.exec(`ALTER TABLE exam_settings ADD COLUMN auto_assign_interval_hours INTEGER NOT NULL DEFAULT 2;`);
  }
  if (!settingsCols.has('auto_assign_exam_pool')) {
    db.exec(`ALTER TABLE exam_settings ADD COLUMN auto_assign_exam_pool TEXT NOT NULL DEFAULT '["101","102","201","202","301","302","25101","25102"]';`);
  }
  if (!settingsCols.has('auto_assign_mode')) {
    db.exec(`ALTER TABLE exam_settings ADD COLUMN auto_assign_mode TEXT NOT NULL DEFAULT 'per_student';`);
  }
  if (!settingsCols.has('auto_assign_grant_attempts')) {
    db.exec(`ALTER TABLE exam_settings ADD COLUMN auto_assign_grant_attempts INTEGER NOT NULL DEFAULT 1;`);
  }
  if (!settingsCols.has('auto_assign_last_run_at')) {
    db.exec(`ALTER TABLE exam_settings ADD COLUMN auto_assign_last_run_at TEXT;`);
  }

  const sessionCols = new Set(db.prepare(`PRAGMA table_info(sessions)`).all().map((c) => c.name));
  if (!sessionCols.has('is_seb')) {
    db.exec(`ALTER TABLE sessions ADD COLUMN is_seb INTEGER NOT NULL DEFAULT 0;`);
  }
  if (!sessionCols.has('seb_exam_code')) {
    db.exec(`ALTER TABLE sessions ADD COLUMN seb_exam_code TEXT;`);
  }
  if (!sessionCols.has('seb_simulated')) {
    db.exec(`ALTER TABLE sessions ADD COLUMN seb_simulated INTEGER NOT NULL DEFAULT 0;`);
  }
  if (!sessionCols.has('seb_quit_token')) {
    db.exec(`ALTER TABLE sessions ADD COLUMN seb_quit_token TEXT;`);
  }
  if (!sessionCols.has('seb_version')) {
    db.exec(`ALTER TABLE sessions ADD COLUMN seb_version TEXT;`);
  }
  if (!sessionCols.has('revoked_reason')) {
    db.exec(`ALTER TABLE sessions ADD COLUMN revoked_reason TEXT;`);
  }

  const attemptCols = new Set(db.prepare(`PRAGMA table_info(attempts)`).all().map((c) => c.name));
  if (!attemptCols.has('attempt_date')) {
    db.exec(`ALTER TABLE attempts ADD COLUMN attempt_date TEXT;`);
  }
  db.exec(`CREATE INDEX IF NOT EXISTS idx_attempts_user_date ON attempts(user_id, attempt_date);`);

  // Backfill attempt_date for any existing rows
  const missingDateRows = db.prepare(`SELECT id, started_at FROM attempts WHERE attempt_date IS NULL`).all();
  const updStmt = db.prepare(`UPDATE attempts SET attempt_date = ? WHERE id = ?`);
  for (const r of missingDateRows) {
    updStmt.run(getDateKey(r.started_at), r.id);
  }
}

runMigrations();

// --- Password & Identifier Helpers ---

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password, storedHash) {
  if (!storedHash || typeof storedHash !== 'string') return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hexHash] = parts;
  const derived = crypto.scryptSync(String(password), salt, 64);
  const expected = Buffer.from(hexHash, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function generateRandomPassword(length = 8) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  const bytes = crypto.randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return out;
}

export function generateSqlPassword() {
  // Always meets SQL Server strong password policy (upper, lower, digit, symbol, >= 18 chars)
  return `Cq#${crypto.randomBytes(8).toString('hex')}A9!`;
}

export function normalizeUsername(raw) {
  return String(raw || '').trim();
}

export function buildSqlIdentifiers(username) {
  const clean = String(username || '')
    .trim()
    .replace(/[^A-Za-z0-9]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 32);
  const base = clean || 'USER';
  const hashSuffix = crypto.createHash('sha1').update(String(username).toLowerCase()).digest('hex').slice(0, 6);
  const dbName = `CQ_U_${base.toUpperCase()}_${hashSuffix.toUpperCase()}`;
  const sqlLogin = `cq_u_${base.toLowerCase()}_${hashSuffix.toLowerCase()}`;
  return { dbName, sqlLogin };
}

export function sanitizeUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    fullName: row.full_name,
    role: row.role,
    assignedExamCode: row.assigned_exam_code || null,
    dbName: row.db_name,
    isActive: Boolean(row.is_active),
    createdAt: row.created_at,
    lastLoginAt: row.last_login_at,
  };
}

// --- Seed defaults ---

function ensureDefaults() {
  const now = new Date().toISOString();
  db.prepare(`
    INSERT OR IGNORE INTO exam_settings (id, updated_at) VALUES (1, ?)
  `).run(now);

  const existingAdmin = db.prepare(`SELECT id FROM users WHERE role = 'admin' LIMIT 1`).get();
  if (!existingAdmin) {
    const adminUsername = normalizeUsername(process.env.ADMIN_USERNAME || 'admin');
    const adminPassword = process.env.ADMIN_PASSWORD || 'Admin@123';
    const { dbName, sqlLogin } = buildSqlIdentifiers(adminUsername);
    db.prepare(`
      INSERT INTO users (username, full_name, password_hash, role, assigned_exam_code, db_name, sql_login, sql_password, is_active, created_at)
      VALUES (?, ?, ?, 'admin', NULL, ?, ?, ?, 1, ?)
    `).run(
      adminUsername,
      'Quản trị viên (Admin)',
      hashPassword(adminPassword),
      dbName,
      sqlLogin,
      generateSqlPassword(),
      now
    );
    console.log(`[SQLite] Đã khởi tạo tài khoản Admin mặc định -> username: "${adminUsername}" | password: "${adminPassword}"`);
  }
}

ensureDefaults();

// --- Settings ---

function parseAllowedExamCodes(raw) {
  try {
    const parsed = JSON.parse(raw || '[]');
    if (Array.isArray(parsed)) {
      return VALID_EXAM_CODES.filter((code) => parsed.includes(code));
    }
  } catch {
    // fallback
  }
  return [...VALID_EXAM_CODES];
}

export function getExamSettings({ includeSecrets = false } = {}) {
  const row = db.prepare(`SELECT * FROM exam_settings WHERE id = 1`).get();
  const sebMode = ['off', 'recommended', 'required'].includes(row.seb_mode) ? row.seb_mode : 'off';
  const sebExecutionMode = row.seb_execution_mode === 'real' ? 'real' : 'simulated';
  const out = {
    contestTitle: row.contest_title,
    isExamOpen: Boolean(row.is_exam_open),
    durationMinutes: row.duration_minutes,
    defaultExamMode: row.default_exam_mode === 'practice' ? 'practice' : 'exam',
    allowPracticeMode: row.default_exam_mode === 'practice',
    allowRetake: Boolean(row.allow_retake),
    enforceAssignedExam: Boolean(row.enforce_assigned_exam),
    singleSessionOnly: Boolean(row.single_session_only),
    maxViolations: row.max_violations,
    dailyAttemptLimit: Number(row.daily_attempt_limit ?? 1),
    allowedExamCodes: parseAllowedExamCodes(row.allowed_exam_codes),
    sebMode,
    sebExecutionMode,
    sebMinWinVersion: row.seb_min_win_version || '3.10.3',
    sebMinMacVersion: row.seb_min_mac_version || '3.7.2',
    hasSebQuitPassword: Boolean(row.seb_quit_password),
    autoAssignEnabled: Boolean(row.auto_assign_enabled),
    autoAssignIntervalHours: Number(row.auto_assign_interval_hours || 2),
    autoAssignExamPool: parseAllowedExamCodes(row.auto_assign_exam_pool),
    autoAssignMode: row.auto_assign_mode === 'same_for_all' ? 'same_for_all' : 'per_student',
    autoAssignGrantAttempts: Number(row.auto_assign_grant_attempts ?? 1),
    autoAssignLastRunAt: row.auto_assign_last_run_at || null,
    updatedAt: row.updated_at,
  };
  if (includeSecrets) {
    out.sebQuitPassword = row.seb_quit_password || 'SEB@2026';
  }
  return out;
}

export function getAllowedExamsForUser(userRow, settings = getExamSettings()) {
  if (!userRow) return [];
  if (userRow.role === 'admin') return [...VALID_EXAM_CODES];

  const globalAllowed = Array.isArray(settings?.allowedExamCodes)
    ? VALID_EXAM_CODES.filter((c) => settings.allowedExamCodes.includes(c))
    : [...VALID_EXAM_CODES];

  const rawAssigned = userRow.assigned_exam_code || userRow.assignedExamCode || null;
  const assigned = rawAssigned && VALID_EXAM_CODES.includes(String(rawAssigned)) ? String(rawAssigned) : null;
  if (assigned) {
    if (settings?.enforceAssignedExam) {
      return [assigned];
    }
    return globalAllowed.includes(assigned) ? globalAllowed : [...globalAllowed, assigned];
  }
  return globalAllowed;
}

export function updateExamSettings(patch = {}) {
  const cur = getExamSettings({ includeSecrets: true });
  const nextAllowed = Array.isArray(patch.allowedExamCodes)
    ? VALID_EXAM_CODES.filter((c) => patch.allowedExamCodes.includes(c))
    : cur.allowedExamCodes;

  const nextMode =
    patch.defaultExamMode === 'practice' || patch.defaultExamMode === 'exam'
      ? patch.defaultExamMode
      : cur.defaultExamMode;

  const nextSebMode = ['off', 'recommended', 'required'].includes(patch.sebMode)
    ? patch.sebMode
    : cur.sebMode;

  const nextSebExec =
    patch.sebExecutionMode === 'real' || patch.sebExecutionMode === 'simulated'
      ? patch.sebExecutionMode
      : cur.sebExecutionMode;

  const nextSebMinWin =
    typeof patch.sebMinWinVersion === 'string' && /^\d+(\.\d+){1,3}$/.test(patch.sebMinWinVersion.trim())
      ? patch.sebMinWinVersion.trim()
      : cur.sebMinWinVersion;

  const nextSebMinMac =
    typeof patch.sebMinMacVersion === 'string' && /^\d+(\.\d+){1,3}$/.test(patch.sebMinMacVersion.trim())
      ? patch.sebMinMacVersion.trim()
      : cur.sebMinMacVersion;

  const nextSebQuitPassword =
    typeof patch.sebQuitPassword === 'string' && patch.sebQuitPassword.trim()
      ? patch.sebQuitPassword.trim().slice(0, 64)
      : cur.sebQuitPassword || 'SEB@2026';

  const ALLOWED_INTERVALS = [1, 2, 3, 4, 6, 8, 12, 24];
  const rawInterval = Number(patch.autoAssignIntervalHours);
  const nextAutoInterval = ALLOWED_INTERVALS.includes(rawInterval)
    ? rawInterval
    : cur.autoAssignIntervalHours || 2;

  const nextAutoPool = Array.isArray(patch.autoAssignExamPool)
    ? VALID_EXAM_CODES.filter((c) => patch.autoAssignExamPool.includes(c))
    : cur.autoAssignExamPool;

  const nextAutoMode =
    patch.autoAssignMode === 'same_for_all' || patch.autoAssignMode === 'per_student'
      ? patch.autoAssignMode
      : cur.autoAssignMode;

  const nextAutoGrant =
    patch.autoAssignGrantAttempts !== undefined && Number.isFinite(Number(patch.autoAssignGrantAttempts))
      ? Math.max(0, Math.min(20, Math.round(Number(patch.autoAssignGrantAttempts))))
      : cur.autoAssignGrantAttempts;

  const next = {
    contestTitle: typeof patch.contestTitle === 'string' && patch.contestTitle.trim() ? patch.contestTitle.trim() : cur.contestTitle,
    isExamOpen: typeof patch.isExamOpen === 'boolean' ? patch.isExamOpen : cur.isExamOpen,
    durationMinutes: Number.isFinite(Number(patch.durationMinutes))
      ? Math.max(5, Math.min(240, Math.round(Number(patch.durationMinutes))))
      : cur.durationMinutes,
    defaultExamMode: nextMode,
    allowPracticeMode: nextMode === 'practice',
    allowRetake: typeof patch.allowRetake === 'boolean' ? patch.allowRetake : cur.allowRetake,
    enforceAssignedExam: typeof patch.enforceAssignedExam === 'boolean' ? patch.enforceAssignedExam : cur.enforceAssignedExam,
    singleSessionOnly: typeof patch.singleSessionOnly === 'boolean' ? patch.singleSessionOnly : cur.singleSessionOnly,
    maxViolations: Number.isFinite(Number(patch.maxViolations))
      ? Math.max(1, Math.min(20, Math.round(Number(patch.maxViolations))))
      : cur.maxViolations,
    dailyAttemptLimit:
      patch.dailyAttemptLimit !== undefined && Number.isFinite(Number(patch.dailyAttemptLimit))
        ? Math.max(0, Math.min(100, Math.round(Number(patch.dailyAttemptLimit))))
        : cur.dailyAttemptLimit,
    allowedExamCodes: nextAllowed,
    sebMode: nextSebMode,
    sebExecutionMode: nextSebExec,
    sebMinWinVersion: nextSebMinWin,
    sebMinMacVersion: nextSebMinMac,
    sebQuitPassword: nextSebQuitPassword,
    autoAssignEnabled:
      typeof patch.autoAssignEnabled === 'boolean' ? patch.autoAssignEnabled : cur.autoAssignEnabled,
    autoAssignIntervalHours: nextAutoInterval,
    autoAssignExamPool: nextAutoPool.length > 0 ? nextAutoPool : [...VALID_EXAM_CODES],
    autoAssignMode: nextAutoMode,
    autoAssignGrantAttempts: nextAutoGrant,
    updatedAt: new Date().toISOString(),
  };

  db.prepare(`
    UPDATE exam_settings
    SET contest_title = ?,
        is_exam_open = ?,
        duration_minutes = ?,
        default_exam_mode = ?,
        allow_practice_mode = ?,
        allow_retake = ?,
        enforce_assigned_exam = ?,
        single_session_only = ?,
        max_violations = ?,
        daily_attempt_limit = ?,
        allowed_exam_codes = ?,
        seb_mode = ?,
        seb_execution_mode = ?,
        seb_min_win_version = ?,
        seb_min_mac_version = ?,
        seb_quit_password = ?,
        auto_assign_enabled = ?,
        auto_assign_interval_hours = ?,
        auto_assign_exam_pool = ?,
        auto_assign_mode = ?,
        auto_assign_grant_attempts = ?,
        updated_at = ?
    WHERE id = 1
  `).run(
    next.contestTitle,
    next.isExamOpen ? 1 : 0,
    next.durationMinutes,
    next.defaultExamMode,
    next.allowPracticeMode ? 1 : 0,
    next.allowRetake ? 1 : 0,
    next.enforceAssignedExam ? 1 : 0,
    next.singleSessionOnly ? 1 : 0,
    next.maxViolations,
    next.dailyAttemptLimit,
    JSON.stringify(next.allowedExamCodes),
    next.sebMode,
    next.sebExecutionMode,
    next.sebMinWinVersion,
    next.sebMinMacVersion,
    next.sebQuitPassword,
    next.autoAssignEnabled ? 1 : 0,
    next.autoAssignIntervalHours,
    JSON.stringify(next.autoAssignExamPool),
    next.autoAssignMode,
    next.autoAssignGrantAttempts,
    next.updatedAt
  );
  return getExamSettings({ includeSecrets: true });
}

// --- Daily Attempt Quota & Admin Bonus ---

export function getUserDailyQuota(userId, dateKey = getDateKey()) {
  const settings = getExamSettings();
  const baseLimit = Number(settings.dailyAttemptLimit ?? 0);
  const usedRow = db
    .prepare(`SELECT COUNT(*) AS cnt FROM attempts WHERE user_id = ? AND attempt_date = ?`)
    .get(Number(userId), dateKey);
  const bonusRow = db
    .prepare(`SELECT extra_attempts FROM user_daily_bonuses WHERE user_id = ? AND quota_date = ?`)
    .get(Number(userId), dateKey);

  const usedToday = Number(usedRow?.cnt || 0);
  const bonusAttempts = Number(bonusRow?.extra_attempts || 0);
  const effectiveLimit = baseLimit === 0 ? 0 : Math.max(0, baseLimit + bonusAttempts);
  const remainingToday = baseLimit === 0 ? null : Math.max(0, effectiveLimit - usedToday);

  return {
    date: dateKey,
    baseLimit,
    bonusAttempts,
    effectiveLimit,
    usedToday,
    remainingToday,
    isExhausted: baseLimit > 0 && usedToday >= effectiveLimit,
  };
}

export function setDailyLimitForUser(userId, targetLimit, dateKey = getDateKey()) {
  const user = findUserById(userId);
  if (!user) throw new Error('Không tìm thấy tài khoản.');
  const target = Math.round(Number(targetLimit));
  if (!Number.isFinite(target) || target < 0 || target > 200) {
    throw new Error('Số lượt/ngày phải từ 0 đến 200.');
  }
  const settings = getExamSettings();
  const baseLimit = Number(settings.dailyAttemptLimit ?? 0);
  if (baseLimit === 0) {
    throw new Error('Hệ thống đang đặt không giới hạn lượt/ngày (0). Hãy đặt giới hạn mặc định > 0 trước.');
  }
  const extra = target - baseLimit;
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO user_daily_bonuses (user_id, quota_date, extra_attempts, updated_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(user_id, quota_date) DO UPDATE SET
      extra_attempts = excluded.extra_attempts,
      updated_at = excluded.updated_at
  `).run(user.id, dateKey, extra, now);

  return getUserDailyQuota(user.id, dateKey);
}

export function grantDailyAttempts(userId, amount = 1, dateKey = getDateKey()) {
  const user = findUserById(userId);
  if (!user) throw new Error('Không tìm thấy tài khoản.');
  const delta = Math.round(Number(amount));
  if (!Number.isFinite(delta) || delta === 0) {
    throw new Error('Số lượt thêm phải là số nguyên khác 0.');
  }
  const settings = getExamSettings();
  const baseLimit = Number(settings.dailyAttemptLimit ?? 0);
  const now = new Date().toISOString();
  const existing = db
    .prepare(`SELECT extra_attempts FROM user_daily_bonuses WHERE user_id = ? AND quota_date = ?`)
    .get(user.id, dateKey);
  const minExtra = baseLimit > 0 ? -baseLimit : 0;
  const nextExtra = Math.max(minExtra, Math.min(200, Number(existing?.extra_attempts || 0) + delta));

  db.prepare(`
    INSERT INTO user_daily_bonuses (user_id, quota_date, extra_attempts, updated_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(user_id, quota_date) DO UPDATE SET
      extra_attempts = excluded.extra_attempts,
      updated_at = excluded.updated_at
  `).run(user.id, dateKey, nextExtra, now);

  return getUserDailyQuota(user.id, dateKey);
}

export function grantDailyAttemptsAllStudents(amount = 1, dateKey = getDateKey()) {
  const delta = Math.round(Number(amount));
  if (!Number.isFinite(delta) || delta === 0) {
    throw new Error('Số lượt thêm phải là số nguyên khác 0.');
  }
  const students = db.prepare(`SELECT id FROM users WHERE role = 'student' AND is_active = 1`).all();
  for (const s of students) {
    grantDailyAttempts(s.id, delta, dateKey);
  }
  return { count: students.length, date: dateKey, delta };
}

// --- Users ---

export function findUserByUsername(username) {
  return db.prepare(`SELECT * FROM users WHERE LOWER(username) = LOWER(?)`).get(normalizeUsername(username)) || null;
}

export function findUserById(id) {
  return db.prepare(`SELECT * FROM users WHERE id = ?`).get(Number(id)) || null;
}

export function createUser({ username, fullName, password, role = 'student', assignedExamCode = null, isActive = true }) {
  const cleanUser = normalizeUsername(username);
  if (!cleanUser || cleanUser.length < 2 || cleanUser.length > 40) {
    throw new Error('Tên đăng nhập/MSSV phải dài từ 2 đến 40 ký tự.');
  }
  if (!/^[A-Za-z0-9._-]+$/.test(cleanUser)) {
    throw new Error('Tên đăng nhập/MSSV chỉ được chứa chữ, số, dấu chấm, gạch ngang hoặc gạch dưới.');
  }
  const cleanName = String(fullName || cleanUser).trim();
  const cleanRole = role === 'admin' ? 'admin' : 'student';
  const cleanExam = assignedExamCode && VALID_EXAM_CODES.includes(String(assignedExamCode))
    ? String(assignedExamCode)
    : null;
  const rawPass = password && String(password).trim() ? String(password).trim() : generateRandomPassword(8);
  const { dbName, sqlLogin } = buildSqlIdentifiers(cleanUser);
  const now = new Date().toISOString();

  const existing = findUserByUsername(cleanUser);
  if (existing) {
    throw new Error(`Tài khoản "${cleanUser}" đã tồn tại.`);
  }

  const res = db.prepare(`
    INSERT INTO users (username, full_name, password_hash, role, assigned_exam_code, db_name, sql_login, sql_password, is_active, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    cleanUser,
    cleanName,
    hashPassword(rawPass),
    cleanRole,
    cleanExam,
    dbName,
    sqlLogin,
    generateSqlPassword(),
    isActive ? 1 : 0,
    now
  );

  const created = findUserById(res.lastInsertRowid);
  return { user: created, plainPassword: rawPass };
}

export function updateUser(id, patch = {}) {
  const user = findUserById(id);
  if (!user) throw new Error('Không tìm thấy tài khoản.');

  const fullName = typeof patch.fullName === 'string' && patch.fullName.trim() ? patch.fullName.trim() : user.full_name;
  let assignedExamCode = user.assigned_exam_code;
  if (patch.assignedExamCode !== undefined) {
    if (patch.assignedExamCode === null || patch.assignedExamCode === '') {
      assignedExamCode = null;
    } else if (VALID_EXAM_CODES.includes(String(patch.assignedExamCode))) {
      assignedExamCode = String(patch.assignedExamCode);
    } else {
      throw new Error(`Mã đề không hợp lệ: ${patch.assignedExamCode}`);
    }
  }
  const isActive = typeof patch.isActive === 'boolean' ? (patch.isActive ? 1 : 0) : user.is_active;
  const passwordHash =
    typeof patch.password === 'string' && patch.password.trim()
      ? hashPassword(patch.password.trim())
      : user.password_hash;

  db.prepare(`
    UPDATE users
    SET full_name = ?, assigned_exam_code = ?, is_active = ?, password_hash = ?
    WHERE id = ?
  `).run(fullName, assignedExamCode, isActive, passwordHash, user.id);

  if (isActive === 0) {
    deleteUserSessions(user.id);
  }
  return findUserById(user.id);
}

export function deleteUserById(id) {
  const user = findUserById(id);
  if (!user) throw new Error('Không tìm thấy tài khoản.');
  db.prepare(`DELETE FROM users WHERE id = ?`).run(user.id);
  return user;
}

export function listAllUsersWithStats() {
  const todayKey = getDateKey();
  const settings = getExamSettings();
  const baseLimit = Number(settings.dailyAttemptLimit ?? 0);

  const rows = db.prepare(`
    SELECT
      u.*,
      (SELECT COUNT(*) FROM attempts a WHERE a.user_id = u.id) AS attempts_count,
      (SELECT COUNT(*) FROM attempts a WHERE a.user_id = u.id AND a.attempt_date = ?) AS attempts_today,
      COALESCE((SELECT b.extra_attempts FROM user_daily_bonuses b WHERE b.user_id = u.id AND b.quota_date = ?), 0) AS bonus_today,
      (SELECT COUNT(*) FROM sessions s WHERE s.user_id = u.id AND s.expires_at > ?) AS active_sessions,
      (SELECT a.id FROM attempts a WHERE a.user_id = u.id ORDER BY a.started_at DESC LIMIT 1) AS latest_attempt_id,
      (SELECT a.exam_code FROM attempts a WHERE a.user_id = u.id ORDER BY a.started_at DESC LIMIT 1) AS latest_exam_code,
      (SELECT a.status FROM attempts a WHERE a.user_id = u.id ORDER BY a.started_at DESC LIMIT 1) AS latest_status,
      (SELECT a.total_score FROM attempts a WHERE a.user_id = u.id ORDER BY a.started_at DESC LIMIT 1) AS latest_score,
      (SELECT a.violations_count FROM attempts a WHERE a.user_id = u.id ORDER BY a.started_at DESC LIMIT 1) AS latest_violations,
      (SELECT a.started_at FROM attempts a WHERE a.user_id = u.id ORDER BY a.started_at DESC LIMIT 1) AS latest_started_at,
      (SELECT MAX(a.total_score) FROM attempts a WHERE a.user_id = u.id) AS best_score
    FROM users u
    ORDER BY CASE WHEN u.role = 'admin' THEN 0 ELSE 1 END, u.created_at DESC, u.username ASC
  `).all(todayKey, todayKey, new Date().toISOString());

  return rows.map((r) => {
    const usedToday = Number(r.attempts_today || 0);
    const bonusAttempts = Number(r.bonus_today || 0);
    const effectiveLimit = baseLimit === 0 ? 0 : Math.max(0, baseLimit + bonusAttempts);
    return {
      ...sanitizeUser(r),
      attemptsCount: r.attempts_count || 0,
      activeSessions: r.active_sessions || 0,
      dailyQuota: {
        date: todayKey,
        baseLimit,
        bonusAttempts,
        effectiveLimit,
        usedToday,
        remainingToday: baseLimit === 0 ? null : Math.max(0, effectiveLimit - usedToday),
        isExhausted: baseLimit > 0 && usedToday >= effectiveLimit,
      },
      latestAttempt: r.latest_attempt_id
        ? {
            id: r.latest_attempt_id,
            examCode: r.latest_exam_code,
            status: r.latest_status,
            totalScore: Number(r.latest_score || 0),
            violationsCount: r.latest_violations || 0,
            startedAt: r.latest_started_at,
          }
        : null,
      bestScore: r.best_score !== null && r.best_score !== undefined ? Number(r.best_score) : null,
    };
  });
}

export function listAllStudentRows() {
  return db.prepare(`SELECT * FROM users WHERE role = 'student' ORDER BY username ASC`).all();
}

/**
 * Randomly and evenly assigns exam codes from `examCodes` across active students (Fisher-Yates shuffle).
 */
export function shuffleExamAssignments({ examCodes = [], onlyUnassigned = false } = {}) {
  const pool = [...new Set(examCodes.map(String))].filter((c) => VALID_EXAM_CODES.includes(c));
  if (pool.length === 0) {
    throw new Error('Vui lòng chọn ít nhất 1 mã đề hợp lệ để trộn.');
  }

  const students = onlyUnassigned
    ? db
        .prepare(`SELECT id, username FROM users WHERE role = 'student' AND is_active = 1 AND (assigned_exam_code IS NULL OR assigned_exam_code = '') ORDER BY id ASC`)
        .all()
    : db
        .prepare(`SELECT id, username FROM users WHERE role = 'student' AND is_active = 1 ORDER BY id ASC`)
        .all();

  if (students.length === 0) {
    return { updatedCount: 0, distribution: {} };
  }

  // Fisher-Yates shuffle of students so distribution is both random and balanced
  const shuffled = [...students];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }

  const upd = db.prepare(`UPDATE users SET assigned_exam_code = ? WHERE id = ?`);
  const distribution = {};
  shuffled.forEach((stu, idx) => {
    const code = pool[idx % pool.length];
    upd.run(code, stu.id);
    distribution[code] = (distribution[code] || 0) + 1;
  });

  return { updatedCount: shuffled.length, distribution };
}

// --- Scheduled Auto-Assign Random Exam + Grant Attempts ---

export function runAutoAssignRound({
  triggerSource = 'cron',
  examPool = null,
  mode = null,
  grantAttempts = null,
} = {}) {
  const settings = getExamSettings();
  const rawPool = Array.isArray(examPool) && examPool.length > 0 ? examPool : settings.autoAssignExamPool;
  const pool = [...new Set((rawPool || []).map(String))].filter((c) => VALID_EXAM_CODES.includes(c));
  const finalPool = pool.length > 0 ? pool : [...VALID_EXAM_CODES];
  const effectiveMode =
    mode === 'same_for_all' || mode === 'per_student' ? mode : settings.autoAssignMode || 'per_student';
  const effectiveGrant =
    grantAttempts !== null && grantAttempts !== undefined && Number.isFinite(Number(grantAttempts))
      ? Math.max(0, Math.min(20, Math.round(Number(grantAttempts))))
      : Math.max(0, Math.min(20, Number(settings.autoAssignGrantAttempts ?? 1)));

  const students = db
    .prepare(`SELECT id, username, assigned_exam_code FROM users WHERE role = 'student' AND is_active = 1 ORDER BY id ASC`)
    .all();

  const updUser = db.prepare(`UPDATE users SET assigned_exam_code = ? WHERE id = ?`);
  const distribution = {};
  const dateKey = getDateKey();
  const nowIso = new Date().toISOString();

  // If same_for_all, choose 1 random exam (avoiding immediately repeating the last same_for_all exam when pool > 1)
  let sharedExamCode = null;
  if (effectiveMode === 'same_for_all') {
    const lastLog = db
      .prepare(`SELECT distribution_json FROM auto_assign_logs WHERE mode = 'same_for_all' ORDER BY id DESC LIMIT 1`)
      .get();
    let prevShared = null;
    if (lastLog?.distribution_json) {
      try {
        const keys = Object.keys(JSON.parse(lastLog.distribution_json));
        if (keys.length === 1) prevShared = keys[0];
      } catch {
        // ignore
      }
    }
    const candidates = finalPool.length > 1 && prevShared ? finalPool.filter((c) => c !== prevShared) : finalPool;
    sharedExamCode = candidates[crypto.randomInt(candidates.length)];
  }

  for (const stu of students) {
    let chosenCode = sharedExamCode;
    if (!chosenCode) {
      const candidates =
        finalPool.length > 1 && stu.assigned_exam_code
          ? finalPool.filter((c) => c !== stu.assigned_exam_code)
          : finalPool;
      chosenCode = candidates[crypto.randomInt(candidates.length)];
    }

    updUser.run(chosenCode, stu.id);
    distribution[chosenCode] = (distribution[chosenCode] || 0) + 1;

    if (effectiveGrant > 0) {
      grantDailyAttempts(stu.id, effectiveGrant, dateKey);
    }
  }

  db.prepare(`UPDATE exam_settings SET auto_assign_last_run_at = ?, updated_at = ? WHERE id = 1`).run(nowIso, nowIso);

  const ins = db.prepare(`
    INSERT INTO auto_assign_logs (
      trigger_source, interval_hours, mode, exam_pool_json,
      updated_users_count, granted_attempts, distribution_json, executed_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    triggerSource === 'manual' ? 'manual' : 'cron',
    settings.autoAssignIntervalHours || 2,
    effectiveMode,
    JSON.stringify(finalPool),
    students.length,
    effectiveGrant,
    JSON.stringify(distribution),
    nowIso
  );

  const log = formatAutoAssignLogRow(
    db.prepare(`SELECT * FROM auto_assign_logs WHERE id = ?`).get(ins.lastInsertRowid)
  );

  return {
    ok: true,
    updatedUsersCount: students.length,
    grantedAttempts: effectiveGrant,
    distribution,
    executedAt: nowIso,
    log,
  };
}

function formatAutoAssignLogRow(row) {
  if (!row) return null;
  let examPool = [];
  let distribution = {};
  try {
    examPool = JSON.parse(row.exam_pool_json || '[]');
  } catch {
    examPool = [];
  }
  try {
    distribution = JSON.parse(row.distribution_json || '{}');
  } catch {
    distribution = {};
  }
  return {
    id: row.id,
    triggerSource: row.trigger_source,
    intervalHours: row.interval_hours,
    mode: row.mode,
    examPool,
    updatedUsersCount: row.updated_users_count,
    grantedAttempts: row.granted_attempts,
    distribution,
    executedAt: row.executed_at,
  };
}

export function listAutoAssignLogs(limit = 20) {
  return db
    .prepare(`SELECT * FROM auto_assign_logs ORDER BY id DESC LIMIT ?`)
    .all(Math.max(1, Math.min(100, Number(limit) || 20)))
    .map(formatAutoAssignLogRow);
}

// --- Sessions & Safe Exam Browser (SEB) ---

export function createSession(
  userId,
  {
    ipAddress = '',
    userAgent = '',
    ttlHours = 12,
    singleSession = false,
    isSeb = false,
    sebExamCode = null,
    sebSimulated = false,
    sebQuitToken = null,
    sebVersion = null,
  } = {}
) {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttlHours * 3600 * 1000).toISOString();
  const token = crypto.randomBytes(32).toString('hex');

  if (isSeb) {
    // Opening a new SEB session invalidates any previous SEB session for this user (Page 5 & 16)
    db.prepare(`
      UPDATE sessions
      SET revoked_reason = 'SEB_REPLACED'
      WHERE user_id = ? AND is_seb = 1 AND revoked_reason IS NULL
    `).run(userId);
  } else if (singleSession) {
    // Normal login only kicks previous non-SEB sessions; or kick all non-revoked normal sessions
    db.prepare(`DELETE FROM sessions WHERE user_id = ? AND is_seb = 0`).run(userId);
  }

  db.prepare(`
    INSERT INTO sessions (
      token, user_id, ip_address, user_agent,
      is_seb, seb_exam_code, seb_simulated, seb_quit_token, seb_version, revoked_reason,
      created_at, expires_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)
  `).run(
    token,
    userId,
    String(ipAddress || ''),
    String(userAgent || '').slice(0, 250),
    isSeb ? 1 : 0,
    sebExamCode ? String(sebExamCode) : null,
    sebSimulated ? 1 : 0,
    sebQuitToken || null,
    sebVersion || null,
    now.toISOString(),
    expiresAt
  );

  db.prepare(`UPDATE users SET last_login_at = ? WHERE id = ?`).run(now.toISOString(), userId);
  return { token, expiresAt };
}

export function getSessionContext(token) {
  if (!token) return null;
  const nowIso = new Date().toISOString();
  const row = db.prepare(`
    SELECT
      u.*,
      s.expires_at AS session_expires_at,
      s.is_seb AS session_is_seb,
      s.seb_exam_code AS session_seb_exam_code,
      s.seb_simulated AS session_seb_simulated,
      s.seb_quit_token AS session_seb_quit_token,
      s.seb_version AS session_seb_version,
      s.revoked_reason AS session_revoked_reason
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.token = ?
  `).get(token);

  if (!row) return null;
  if (row.session_revoked_reason) {
    return {
      revoked: true,
      isSeb: Boolean(row.session_is_seb),
      reason: row.session_revoked_reason,
    };
  }
  if (row.session_expires_at <= nowIso || !row.is_active) return null;

  return {
    revoked: false,
    user: row,
    seb: row.session_is_seb
      ? {
          active: true,
          examCode: row.session_seb_exam_code || null,
          simulated: Boolean(row.session_seb_simulated),
          quitToken: row.session_seb_quit_token || null,
          version: row.session_seb_version || null,
        }
      : { active: false },
  };
}

export function getSessionUser(token) {
  const ctx = getSessionContext(token);
  if (!ctx || ctx.revoked) return null;
  return ctx.user;
}

export function deleteSession(token) {
  if (!token) return;
  db.prepare(`DELETE FROM sessions WHERE token = ?`).run(token);
}

export function deleteUserSessions(userId) {
  db.prepare(`UPDATE sessions SET revoked_reason = 'KICKED_BY_ADMIN' WHERE user_id = ? AND is_seb = 1 AND revoked_reason IS NULL`).run(Number(userId));
  db.prepare(`DELETE FROM sessions WHERE user_id = ? AND is_seb = 0`).run(Number(userId));
  db.prepare(`UPDATE seb_launch_tokens SET revoked = 1 WHERE user_id = ? AND consumed_at IS NULL`).run(Number(userId));
}

export function purgeExpiredSessions() {
  const nowIso = new Date().toISOString();
  db.prepare(`DELETE FROM sessions WHERE expires_at <= ?`).run(nowIso);
  db.prepare(`DELETE FROM seb_launch_tokens WHERE expires_at <= ?`).run(nowIso);
}

export function createSebLaunchToken(userId, examCode, { ttlMinutes = 10 } = {}) {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttlMinutes * 60 * 1000).toISOString();
  const configToken = crypto.randomBytes(24).toString('hex');
  const handoffToken = crypto.randomBytes(24).toString('hex');
  const quitToken = crypto.randomBytes(16).toString('hex');

  // Revoke any older unconsumed launch links for this user
  db.prepare(`
    UPDATE seb_launch_tokens
    SET revoked = 1
    WHERE user_id = ? AND consumed_at IS NULL AND revoked = 0
  `).run(Number(userId));

  db.prepare(`
    INSERT INTO seb_launch_tokens (config_token, handoff_token, quit_token, user_id, exam_code, created_at, expires_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(configToken, handoffToken, quitToken, Number(userId), String(examCode), now.toISOString(), expiresAt);

  return {
    configToken,
    handoffToken,
    quitToken,
    examCode: String(examCode),
    expiresAt,
    ttlMinutes,
  };
}

export function getSebLaunchByConfigToken(configToken) {
  if (!configToken) return null;
  const nowIso = new Date().toISOString();
  const row = db.prepare(`
    SELECT t.*, u.username, u.full_name, u.is_active
    FROM seb_launch_tokens t
    JOIN users u ON u.id = t.user_id
    WHERE t.config_token = ?
  `).get(String(configToken));
  if (!row || !row.is_active) return null;
  if (row.revoked || row.consumed_at || row.expires_at <= nowIso) {
    return { expired: true, row };
  }
  return { expired: false, row };
}

export function consumeSebHandoffToken(
  handoffToken,
  { ipAddress = '', userAgent = '', simulated = false, sebVersion = null } = {}
) {
  if (!handoffToken) return { ok: false, code: 'SEB_TOKEN_INVALID', error: 'Liên kết mở SEB không hợp lệ.' };
  const nowIso = new Date().toISOString();
  const row = db.prepare(`
    SELECT t.*, u.id AS u_id, u.is_active
    FROM seb_launch_tokens t
    JOIN users u ON u.id = t.user_id
    WHERE t.handoff_token = ?
  `).get(String(handoffToken));

  if (!row || !row.is_active) {
    return { ok: false, code: 'SEB_TOKEN_INVALID', error: 'Liên kết mở Safe Exam Browser không tồn tại hoặc tài khoản đã bị khóa.' };
  }
  if (row.revoked) {
    return { ok: false, code: 'SEB_SESSION_INVALID', error: 'Liên kết SEB này đã bị vô hiệu hóa vì bạn vừa tạo phiên mới hoặc giảng viên đã đặt lại phiên.' };
  }
  if (row.consumed_at) {
    return { ok: false, code: 'SEB_TOKEN_USED', error: 'Liên kết mở bài SEB này đã được sử dụng. Vui lòng quay lại trình duyệt thường để mở lại bài thi.' };
  }
  if (row.expires_at <= nowIso) {
    return { ok: false, code: 'SEB_TOKEN_EXPIRED', error: 'Liên kết mở Safe Exam Browser đã hết hạn (quá 10 phút). Vui lòng quay lại trình duyệt thường và bấm Mở bằng SEB lại.' };
  }

  db.prepare(`UPDATE seb_launch_tokens SET consumed_at = ? WHERE id = ?`).run(nowIso, row.id);

  const user = findUserById(row.user_id);
  const session = createSession(row.user_id, {
    ipAddress,
    userAgent,
    ttlHours: 6,
    isSeb: true,
    sebExamCode: row.exam_code,
    sebSimulated: simulated,
    sebQuitToken: row.quit_token,
    sebVersion: sebVersion || (simulated ? '3.10.3 (Simulated)' : null),
  });

  return {
    ok: true,
    token: session.token,
    expiresAt: session.expiresAt,
    user,
    seb: {
      active: true,
      examCode: row.exam_code,
      simulated: Boolean(simulated),
      quitToken: row.quit_token,
      version: sebVersion || (simulated ? '3.10.3 (Simulated)' : null),
    },
  };
}

export function getLatestFinishedAttemptForExam(userId, examCode) {
  const row = db.prepare(`
    SELECT * FROM attempts
    WHERE user_id = ? AND exam_code = ? AND status IN ('submitted', 'auto_submitted')
    ORDER BY COALESCE(submitted_at, started_at) DESC
    LIMIT 1
  `).get(Number(userId), String(examCode));
  if (!row) return null;
  const attempt = formatAttemptRow(row);
  const submissions = getSubmissionsForAttempt(attempt.id);
  return { attempt, submissions };
}

// --- Attempts & Submissions ---

export function finalizeOpenAttemptsForUser(userId, reason = 'Chuyển sang lượt làm bài mới.') {
  const now = new Date().toISOString();
  db.prepare(`
    UPDATE attempts
    SET status = 'auto_submitted',
        submitted_at = COALESCE(submitted_at, ?),
        lock_reason = COALESCE(lock_reason, ?)
    WHERE user_id = ? AND status = 'in_progress'
  `).run(now, reason, Number(userId));
}

export function createAttempt({ userId, examCode, mode = 'exam', dbName, durationMinutes = 75 }) {
  finalizeOpenAttemptsForUser(userId, 'Tự động đóng lượt thi trước khi bắt đầu lượt mới.');
  const now = new Date();
  const nowIso = now.toISOString();
  const attemptDate = getDateKey(now);
  const res = db.prepare(`
    INSERT INTO attempts (user_id, exam_code, mode, status, db_name, started_at, attempt_date, duration_minutes, max_score)
    VALUES (?, ?, ?, 'in_progress', ?, ?, ?, ?, ?)
  `).run(
    Number(userId),
    String(examCode),
    mode === 'practice' ? 'practice' : 'exam',
    dbName,
    nowIso,
    attemptDate,
    durationMinutes,
    MAX_EXAM_SCORE
  );

  return getAttemptById(res.lastInsertRowid);
}

export function getAttemptById(attemptId) {
  const row = db.prepare(`SELECT * FROM attempts WHERE id = ?`).get(Number(attemptId));
  if (!row) return null;
  return formatAttemptRow(row);
}

export function getActiveAttemptForUser(userId, examCode = null) {
  const row = examCode
    ? db.prepare(`SELECT * FROM attempts WHERE user_id = ? AND exam_code = ? AND status = 'in_progress' ORDER BY started_at DESC LIMIT 1`).get(Number(userId), String(examCode))
    : db.prepare(`SELECT * FROM attempts WHERE user_id = ? AND status = 'in_progress' ORDER BY started_at DESC LIMIT 1`).get(Number(userId));
  return row ? formatAttemptRow(row) : null;
}

export function hasSubmittedAttempt(userId, examCode) {
  const row = db.prepare(`
    SELECT id FROM attempts
    WHERE user_id = ? AND exam_code = ? AND status IN ('submitted', 'auto_submitted')
    LIMIT 1
  `).get(Number(userId), String(examCode));
  return Boolean(row);
}

export function formatAttemptRow(row) {
  let violations = [];
  try {
    violations = JSON.parse(row.violations_json || '[]');
  } catch {
    violations = [];
  }
  return {
    id: row.id,
    userId: row.user_id,
    examCode: row.exam_code,
    mode: row.mode,
    status: row.status,
    dbName: row.db_name,
    startedAt: row.started_at,
    submittedAt: row.submitted_at,
    durationMinutes: row.duration_minutes,
    violationsCount: row.violations_count,
    violations,
    totalScore: Number(row.total_score || 0),
    maxScore: Number(row.max_score || MAX_EXAM_SCORE),
    lockReason: row.lock_reason,
  };
}

export function upsertSubmission({ attemptId, userId, examCode, questionId, sqlCode, passed, message = '' }) {
  const points = passed ? (QUESTION_POINTS[String(questionId)] ?? 0) : 0;
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO submissions (attempt_id, user_id, exam_code, question_id, sql_code, passed, score, message, submitted_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(attempt_id, question_id) DO UPDATE SET
      sql_code = excluded.sql_code,
      passed = excluded.passed,
      score = excluded.score,
      message = excluded.message,
      submitted_at = excluded.submitted_at
  `).run(
    Number(attemptId),
    Number(userId),
    String(examCode),
    String(questionId),
    String(sqlCode || ''),
    passed ? 1 : 0,
    points,
    String(message || ''),
    now
  );

  const sumRow = db.prepare(`SELECT COALESCE(SUM(score), 0) AS total FROM submissions WHERE attempt_id = ?`).get(Number(attemptId));
  const totalScore = Math.round(Number(sumRow?.total || 0) * 100) / 100;
  db.prepare(`UPDATE attempts SET total_score = ? WHERE id = ?`).run(totalScore, Number(attemptId));
  return { score: points, totalScore, submittedAt: now };
}

export function addViolation(attemptId, reason) {
  const attempt = getAttemptById(attemptId);
  if (!attempt) throw new Error('Không tìm thấy lượt thi.');
  const nextList = [
    ...attempt.violations,
    {
      id: attempt.violations.length + 1,
      reason: String(reason || 'Vi phạm quy chế'),
      time: new Date().toLocaleTimeString('vi-VN'),
      at: new Date().toISOString(),
    },
  ];
  db.prepare(`
    UPDATE attempts
    SET violations_count = ?, violations_json = ?
    WHERE id = ?
  `).run(nextList.length, JSON.stringify(nextList), Number(attemptId));
  return getAttemptById(attemptId);
}

export function finishAttempt(attemptId, { status = 'submitted', lockReason = '', unsubmittedDrafts = {} } = {}) {
  const attempt = getAttemptById(attemptId);
  if (!attempt) throw new Error('Không tìm thấy lượt thi.');

  const existingSubs = db.prepare(`SELECT question_id FROM submissions WHERE attempt_id = ?`).all(attempt.id);
  const existingSet = new Set(existingSubs.map((s) => s.question_id));
  const now = new Date().toISOString();

  // Save any drafted answers that were never clicked "Submit" so the teacher can still inspect them
  for (const [qId, code] of Object.entries(unsubmittedDrafts || {})) {
    if (!existingSet.has(qId) && typeof code === 'string' && code.trim()) {
      db.prepare(`
        INSERT OR IGNORE INTO submissions (attempt_id, user_id, exam_code, question_id, sql_code, passed, score, message, submitted_at)
        VALUES (?, ?, ?, ?, ?, 0, 0, ?, ?)
      `).run(attempt.id, attempt.userId, attempt.examCode, qId, code, 'Lưu tự động từ bản nháp khi kết thúc bài thi', now);
    }
  }

  const finalStatus = status === 'auto_submitted' ? 'auto_submitted' : 'submitted';
  db.prepare(`
    UPDATE attempts
    SET status = ?,
        submitted_at = COALESCE(submitted_at, ?),
        lock_reason = ?
    WHERE id = ?
  `).run(finalStatus, now, String(lockReason || ''), attempt.id);

  return getAttemptById(attempt.id);
}

export function getSubmissionsForAttempt(attemptId) {
  return db.prepare(`
    SELECT * FROM submissions
    WHERE attempt_id = ?
    ORDER BY question_id ASC
  `).all(Number(attemptId)).map((s) => ({
    id: s.id,
    attemptId: s.attempt_id,
    questionId: s.question_id,
    sqlCode: s.sql_code,
    passed: Boolean(s.passed),
    score: Number(s.score || 0),
    message: s.message || '',
    submittedAt: s.submitted_at,
  }));
}

export function getStudentDashboardData(userId) {
  const attempts = db.prepare(`
    SELECT * FROM attempts
    WHERE user_id = ?
    ORDER BY started_at DESC
    LIMIT 30
  `).all(Number(userId)).map(formatAttemptRow);

  const recentSubmissions = db.prepare(`
    SELECT * FROM submissions
    WHERE user_id = ?
    ORDER BY submitted_at DESC
    LIMIT 12
  `).all(Number(userId)).map((s) => ({
    id: s.id,
    attemptId: s.attempt_id,
    examCode: s.exam_code,
    questionId: s.question_id,
    passed: Boolean(s.passed),
    score: Number(s.score || 0),
    submittedAt: s.submitted_at,
  }));

  const completedExams = new Set(
    attempts.filter((a) => a.status !== 'in_progress').map((a) => a.examCode)
  );
  const totalSubmissionsRow = db.prepare(`SELECT COUNT(*) AS cnt FROM submissions WHERE user_id = ?`).get(Number(userId));

  return {
    completedAssignments: completedExams.size,
    totalSubmissions: totalSubmissionsRow?.cnt || 0,
    attempts,
    recentSubmissions,
  };
}

export function listAdminAttempts({ examCode = '', status = '', search = '', limit = 200 } = {}) {
  const where = [];
  const params = [];

  if (examCode) {
    where.push('a.exam_code = ?');
    params.push(String(examCode));
  }
  if (status) {
    where.push('a.status = ?');
    params.push(String(status));
  }
  if (search) {
    where.push('(LOWER(u.username) LIKE ? OR LOWER(u.full_name) LIKE ?)');
    const like = `%${String(search).trim().toLowerCase()}%`;
    params.push(like, like);
  }

  const whereClause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = db.prepare(`
    SELECT
      a.*,
      u.username,
      u.full_name,
      u.role AS user_role,
      (SELECT COUNT(*) FROM submissions s WHERE s.attempt_id = a.id) AS submitted_questions,
      (SELECT COUNT(*) FROM submissions s WHERE s.attempt_id = a.id AND s.passed = 1) AS passed_questions
    FROM attempts a
    JOIN users u ON u.id = a.user_id
    ${whereClause}
    ORDER BY a.started_at DESC
    LIMIT ?
  `).all(...params, Math.min(1000, Math.max(1, Number(limit) || 200)));

  return rows.map((r) => ({
    ...formatAttemptRow(r),
    username: r.username,
    fullName: r.full_name,
    userRole: r.user_role,
    submittedQuestions: r.submitted_questions || 0,
    passedQuestions: r.passed_questions || 0,
  }));
}

export function getAdminAttemptDetail(attemptId) {
  const row = db.prepare(`
    SELECT a.*, u.username, u.full_name, u.assigned_exam_code
    FROM attempts a
    JOIN users u ON u.id = a.user_id
    WHERE a.id = ?
  `).get(Number(attemptId));
  if (!row) return null;
  return {
    ...formatAttemptRow(row),
    username: row.username,
    fullName: row.full_name,
    assignedExamCode: row.assigned_exam_code,
    submissions: getSubmissionsForAttempt(row.id),
  };
}

export function deleteAttemptById(attemptId) {
  const row = db.prepare(`SELECT id FROM attempts WHERE id = ?`).get(Number(attemptId));
  if (!row) throw new Error('Không tìm thấy lượt thi.');
  db.prepare(`DELETE FROM attempts WHERE id = ?`).run(Number(attemptId));
}

export function getAdminOverviewStats() {
  const now = new Date().toISOString();
  const totalStudents = db.prepare(`SELECT COUNT(*) AS cnt FROM users WHERE role = 'student'`).get().cnt;
  const activeStudents = db.prepare(`SELECT COUNT(*) AS cnt FROM users WHERE role = 'student' AND is_active = 1`).get().cnt;
  const onlineSessions = db.prepare(`SELECT COUNT(DISTINCT s.user_id) AS cnt FROM sessions s JOIN users u ON u.id = s.user_id WHERE u.role = 'student' AND s.expires_at > ?`).get(now).cnt;
  const inProgressAttempts = db.prepare(`SELECT COUNT(*) AS cnt FROM attempts a JOIN users u ON u.id = a.user_id WHERE u.role = 'student' AND a.status = 'in_progress'`).get().cnt;
  const submittedAttempts = db.prepare(`SELECT COUNT(*) AS cnt FROM attempts a JOIN users u ON u.id = a.user_id WHERE u.role = 'student' AND a.status != 'in_progress'`).get().cnt;
  const avgScoreRow = db.prepare(`SELECT AVG(a.total_score) AS avg_score FROM attempts a JOIN users u ON u.id = a.user_id WHERE u.role = 'student' AND a.status != 'in_progress'`).get();

  return {
    totalStudents,
    activeStudents,
    onlineSessions,
    inProgressAttempts,
    submittedAttempts,
    averageScore: avgScoreRow?.avg_score !== null && avgScoreRow?.avg_score !== undefined
      ? Math.round(Number(avgScoreRow.avg_score) * 100) / 100
      : 0,
  };
}

export function buildScoresCsv({ examCode = '' } = {}) {
  const attempts = listAdminAttempts({ examCode, limit: 1000 });
  const escapeCsv = (val) => {
    const str = String(val ?? '');
    if (/[",\n\r]/.test(str)) return `"${str.replace(/"/g, '""')}"`;
    return str;
  };

  const headers = [
    'MSSV',
    'HoTen',
    'MaDe',
    'CheDo',
    'TrangThai',
    ...QUESTION_IDS.map((q) => `Cau_${q}`),
    'TongDiem',
    'ViPham',
    'BatDau',
    'NopBai',
    'GhiChu',
  ];

  const lines = [headers.join(',')];
  for (const a of attempts) {
    const subs = getSubmissionsForAttempt(a.id);
    const subMap = new Map(subs.map((s) => [s.questionId, s]));
    const row = [
      a.username,
      a.fullName,
      a.examCode,
      a.mode,
      a.status,
      ...QUESTION_IDS.map((q) => {
        const s = subMap.get(q);
        return s ? s.score : 0;
      }),
      a.totalScore,
      a.violationsCount,
      a.startedAt,
      a.submittedAt || '',
      a.lockReason || '',
    ];
    lines.push(row.map(escapeCsv).join(','));
  }

  return '\uFEFF' + lines.join('\r\n');
}

export function getSqliteDbPath() {
  return DB_PATH;
}
