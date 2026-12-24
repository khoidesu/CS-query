import { useEffect, useState } from 'react';
import JSZip from 'jszip';
import {
  AlertCircle,
  Archive,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  FileCode2,
  Loader2,
  LogOut,
  Play,
  RotateCcw,
  Shield,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { EXAMS } from '../data/exams';
import { TRANSLATIONS } from '../i18n';
import { apiJson } from '../utils/api';
import { SebDownloadModal } from './SebModals';

export default function AssignmentDetailView({
  user,
  settings,
  dailyQuota,
  examCode,
  lang,
  sebSession,
  lastFinishedVersion = 0,
  justSubmittedExamCode = null,
  onStartExam,
  onLaunchSeb,
  onRequestQuitSeb,
}) {
  const t = TRANSLATIONS[lang] || TRANSLATIONS.en;
  const exam = EXAMS.find((e) => e.code === examCode) || EXAMS[0];
  const isAdmin = user?.role === 'admin';
  const isVi = lang === 'vi';

  const [starting, setStarting] = useState(false);
  const [openingSeb, setOpeningSeb] = useState(false);
  const [startError, setStartError] = useState('');
  const [showSebDownload, setShowSebDownload] = useState(false);

  // Latest finished attempt for Hình 24 (Xem lại bài làm / Tải bài làm của bạn)
  const [latestFinished, setLatestFinished] = useState(null);
  const [showReviewModal, setShowReviewModal] = useState(false);
  const [showDownloadMenu, setShowDownloadMenu] = useState(false);

  useEffect(() => {
    let active = true;
    apiJson(`/api/student/exams/${exam.code}/latest-attempt`)
      .then((res) => {
        if (active && res.ok) {
          setLatestFinished(res.latest || null);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [exam.code, lastFinishedVersion, sebSession?.active]);

  const duration = settings?.durationMinutes || exam.durationMinutes;
  const examMode = settings?.defaultExamMode === 'practice' ? 'practice' : 'exam';
  const sebMode = settings?.sebMode || 'off'; // 'off' | 'recommended' | 'required'
  const isInSeb = Boolean(sebSession?.active);
  const sebRequiredHere = sebMode === 'required' && !isInSeb;
  const sebRecommendedHere = sebMode === 'recommended' && !isInSeb;

  const roomClosed = !isAdmin && settings && !settings.isExamOpen;
  const quotaExhausted = !isAdmin && Boolean(dailyQuota?.isExhausted);
  const retakeBlocked = !isAdmin && settings?.allowRetake === false && Boolean(latestFinished);
  const isStartDisabled = starting || roomClosed || quotaExhausted || retakeBlocked;

  // Show Hình 24 post-submit card layout when just submitted OR (has finished attempt and cannot start again)
  const showPostSubmitActions =
    Boolean(latestFinished) &&
    (justSubmittedExamCode === exam.code || quotaExhausted || retakeBlocked || isInSeb);

  const handleBegin = async () => {
    setStarting(true);
    setStartError('');
    try {
      await onStartExam(exam.code, { examMode });
    } catch (err) {
      setStartError(err.message || (isVi ? 'Không thể khởi tạo phiên thi.' : 'Unable to start exam session.'));
    } finally {
      setStarting(false);
    }
  };

  const handleOpenSeb = async () => {
    setOpeningSeb(true);
    setStartError('');
    try {
      await onLaunchSeb?.(exam.code);
    } catch (err) {
      setStartError(err.message || 'Không thể tạo liên kết mở Safe Exam Browser.');
    } finally {
      setOpeningSeb(false);
    }
  };

  const buildCombinedSql = () => {
    const subMap = {};
    for (const s of latestFinished?.submissions || []) {
      subMap[s.questionId] = s;
    }
    const lines = [
      `-- CS Query — Bài làm đã nộp`,
      `-- Thí sinh: ${user?.fullName || ''} (${user?.username || ''})`,
      `-- Mã đề: ${exam.label} — ${exam.title}`,
      `-- Điểm: ${latestFinished?.attempt?.totalScore ?? 0}/10`,
      `-- Thời gian nộp: ${latestFinished?.attempt?.submittedAt ? new Date(latestFinished.attempt.submittedAt).toLocaleString('vi-VN') : ''}`,
      '',
    ];
    for (const q of exam.questions) {
      const sub = subMap[q.id];
      lines.push(`-- ==================================================`);
      lines.push(`-- Câu ${q.code}: ${q.title} (${q.points} điểm)`);
      lines.push(`-- ==================================================`);
      if (sub?.sqlCode?.trim()) {
        lines.push(sub.sqlCode.trim());
      } else {
        lines.push(`-- Thiết bị này chưa lưu bản code đã nộp.`);
      }
      lines.push('');
    }
    return lines.join('\n');
  };

  const handleDownloadSql = () => {
    const content = buildCombinedSql();
    const blob = new Blob([content], { type: 'text/sql;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${user?.username || 'bailam'}_De${exam.code}.sql`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setShowDownloadMenu(false);
  };

  const handleDownloadZip = async () => {
    const zip = new JSZip();
    const subMap = {};
    for (const s of latestFinished?.submissions || []) {
      subMap[s.questionId] = s;
    }
    for (const q of exam.questions) {
      const sub = subMap[q.id];
      const safeId = q.code.replace(/[^A-Za-z0-9_.-]/g, '_');
      const body = sub?.sqlCode?.trim()
        ? sub.sqlCode.trim()
        : `-- Thiết bị này chưa lưu bản code đã nộp.\n`;
      zip.file(`Cau_${safeId}.sql`, body);
    }
    zip.file(`ALL_De${exam.code}.sql`, buildCombinedSql());
    const blob = await zip.generateAsync({ type: 'blob' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${user?.username || 'bailam'}_De${exam.code}.zip`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setShowDownloadMenu(false);
  };

  const statusText = roomClosed
    ? isVi
      ? 'Phòng thi đang đóng'
      : 'Assignment is closed'
    : justSubmittedExamCode === exam.code
    ? isVi
      ? 'Đã nộp bài thành công'
      : 'Submitted successfully'
    : quotaExhausted
    ? isVi
      ? 'Đã hết lượt làm bài hôm nay'
      : 'No attempts remaining today'
    : retakeBlocked
    ? isVi
      ? 'Đã hoàn thành lượt thi'
      : 'Attempt completed'
    : isVi
    ? 'Đang diễn ra'
    : 'In progress';

  const statusTone =
    roomClosed || quotaExhausted
      ? 'text-zinc-600 dark:text-zinc-400 bg-zinc-500/10 border-zinc-500/20'
      : 'text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/25';

  const modeLabel = isInSeb
    ? isVi
      ? 'Safe Exam Browser (SEB)'
      : 'Safe Exam Browser (SEB)'
    : examMode === 'practice'
    ? isVi
      ? 'Luyện tập tự do'
      : 'Free Practice'
    : isVi
    ? 'Chế độ Thi (Fullscreen)'
    : 'Exam Mode (Fullscreen)';

  const noteText = roomClosed
    ? isVi
      ? 'Phòng thi hiện đang tạm đóng. Vui lòng đợi quản trị viên mở phòng thi.'
      : 'This assignment is currently closed. Please wait for your instructor to open it.'
    : quotaExhausted
    ? isVi
      ? `Bạn đã sử dụng hết ${dailyQuota.usedToday}/${dailyQuota.effectiveLimit} lượt làm bài hôm nay. Liên hệ quản trị viên để được cấp thêm lượt.`
      : `You have used all ${dailyQuota.usedToday}/${dailyQuota.effectiveLimit} attempts today. Contact your instructor for more.`
    : isInSeb
    ? isVi
      ? 'Phiên Safe Exam Browser đã được xác thực. Kiểm tra tên bài và bấm Bắt đầu làm bài — không cần bật toàn màn hình lần nữa.'
      : 'Safe Exam Browser session verified. No browser fullscreen prompt required.'
    : isVi
    ? 'Mỗi lần bắt đầu làm bài sẽ tự động xóa và tạo mới cơ sở dữ liệu riêng sạch sẽ cho bạn.'
    : 'Starting an attempt automatically creates a clean, isolated database for your session.';

  const ctaLabel = starting
    ? isVi
      ? 'Đang khởi tạo...'
      : 'Starting...'
    : roomClosed
    ? isVi
      ? 'Phòng thi đóng'
      : 'Closed'
    : quotaExhausted
    ? isVi
      ? 'Hết lượt hôm nay'
      : 'Limit Reached'
    : retakeBlocked
    ? isVi
      ? 'Đã nộp bài'
      : 'Submitted'
    : justSubmittedExamCode === exam.code
    ? isVi
      ? 'Làm lại bài thi'
      : 'Start New Attempt'
    : t.startAssignment;

  return (
    <div className="w-full max-w-6xl mx-auto space-y-4">
      {/* Main Hero Card (Matches Hình 6, Hình 7 & Hình 24) */}
      <div className="rounded-2xl border border-black/[0.08] dark:border-white/[0.07] bg-white dark:bg-gradient-to-br dark:from-[#191926] dark:via-[#14141f] dark:to-[#111119] p-6 sm:p-8 shadow-sm dark:shadow-[0_16px_48px_rgba(0,0,0,0.45)] space-y-6">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-6">
          {/* Left Content */}
          <div className="space-y-3.5 min-w-0 flex-1">
            {/* Status badges */}
            <div className="flex items-center gap-2.5 flex-wrap">
              <div className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${statusTone}`}>
                <Clock className="w-3.5 h-3.5 shrink-0" />
                <span>{statusText}</span>
              </div>

              {isInSeb && (
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-[#6d5ce7]/12 text-[#5b46e0] dark:text-[#a88bfa] border border-[#6d5ce7]/30 dark:border-[#a88bfa]/30">
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    SEB đã xác thực {sebSession.version ? `(v${sebSession.version})` : ''}
                  </span>
                </div>
              )}
            </div>

            {/* Big Bold Exam Title */}
            <h1 className="text-2xl sm:text-[28px] font-bold tracking-tight leading-tight">
              {exam.label} — {exam.title}
            </h1>

            {/* Compact Single Metadata Row */}
            <div className="flex items-center gap-x-5 gap-y-2 text-xs text-[hsl(var(--muted-foreground))] flex-wrap pt-0.5">
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-[#a88bfa]" />
                <span>
                  {isVi ? `Thời lượng: ${duration} phút` : `Duration: ${duration} minutes`}
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-[hsl(var(--muted-foreground))]" />
                <span>
                  {modeLabel} • {t.questionsCount}
                </span>
              </span>
              {!isAdmin && dailyQuota && dailyQuota.baseLimit > 0 && (
                <span className={quotaExhausted ? 'text-rose-400 font-medium' : ''}>
                  {isVi
                    ? `Lượt hôm nay: ${dailyQuota.usedToday}/${dailyQuota.effectiveLimit}`
                    : `Attempts today: ${dailyQuota.usedToday}/${dailyQuota.effectiveLimit}`}
                </span>
              )}
              {latestFinished && (
                <span className="text-emerald-400 font-medium">
                  Điểm gần nhất: {latestFinished.attempt.totalScore}/10
                </span>
              )}
            </div>

            {/* Subtle Muted Note Line */}
            <p className="text-xs text-[hsl(var(--muted-foreground))] pt-0.5 leading-relaxed">{noteText}</p>

            {startError && (
              <div className="pt-1 text-xs text-rose-400 flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{startError}</span>
              </div>
            )}
          </div>

          {/* Right Action Column */}
          <div className="shrink-0 md:pt-1 flex flex-col gap-2.5 w-full md:w-[224px]">
            {/* Primary Start Button: shown when NOT blocked by SEB required, or when already inside SEB & can start */}
            {(!sebRequiredHere || isAdmin) && (!showPostSubmitActions || (!isStartDisabled && justSubmittedExamCode !== exam.code)) && (
                <button
                  onClick={handleBegin}
                  disabled={isStartDisabled}
                  className={`w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl text-sm font-semibold transition ${
                    sebRequiredHere && isAdmin
                      ? 'border border-dashed border-black/15 dark:border-white/15 bg-black/[0.03] dark:bg-white/5 hover:bg-black/[0.06] dark:hover:bg-white/10 text-[hsl(var(--foreground))] text-xs py-2.5'
                      : isStartDisabled
                      ? 'bg-[#6e5ca8]/55 text-white/80 dark:text-[#120d1f]/75 cursor-not-allowed'
                      : 'bg-[#6d5ce7] hover:bg-[#5f4ed8] dark:bg-[#a88bfa] dark:hover:bg-[#b59cfc] active:scale-[0.99] text-white dark:text-[#120d1f] shadow-[0_6px_24px_rgba(109,92,231,0.24)]'
                  }`}
                >
                {starting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
                <span>{sebRequiredHere && isAdmin ? 'Admin: Vào không cần SEB' : ctaLabel}</span>
              </button>
            )}

            {/* Hình 24 (Trang 14): Post-submit buttons — Xem lại bài làm + Tải bài làm của bạn */}
            {latestFinished && (showPostSubmitActions || justSubmittedExamCode === exam.code) && (
              <>
                <button
                  type="button"
                  onClick={() => setShowReviewModal(true)}
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#6d5ce7] hover:bg-[#7c6cf0] text-white text-sm font-semibold transition shadow-[0_6px_20px_rgba(109,92,231,0.28)]"
                >
                  <Play className="w-4 h-4" />
                  <span>Xem lại bài làm</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowDownloadMenu(true)}
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl border border-black/10 dark:border-white/15 bg-white/80 dark:bg-white/5 hover:bg-black/5 dark:hover:bg-white/10 text-xs font-semibold transition"
                >
                  <Download className="w-4 h-4" />
                  <span>Tải bài làm của bạn</span>
                </button>

                {!isStartDisabled && justSubmittedExamCode === exam.code && (!sebRequiredHere || isAdmin) && (
                  <button
                    type="button"
                    onClick={handleBegin}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl border border-dashed text-xs font-medium text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] hover:bg-[hsl(var(--muted)/0.4)] transition"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Làm lại bài thi</span>
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        {/* HÌNH 7 (Trang 5): Safe Exam Browser Callout Box when SEB is required/recommended and not yet inside SEB */}
        {(sebRequiredHere || sebRecommendedHere) && (
          <div className="rounded-xl border border-amber-300 dark:border-amber-500/40 bg-amber-50/95 dark:bg-amber-500/[0.08] p-4 sm:p-5 space-y-3.5">
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-1 text-xs">
                <div className="font-bold text-amber-950 dark:text-amber-200 text-[13px]">
                  {sebRequiredHere
                    ? 'Bài thi này bắt buộc làm trong Safe Exam Browser'
                    : 'Bài thi này khuyến nghị làm trong Safe Exam Browser'}
                </div>
                <p className="text-amber-900/80 dark:text-amber-200/75 leading-relaxed">
                  Cài bản Safe Exam Browser mới nhất (Windows, macOS hoặc iPad), sau đó bấm nút bên dưới. Bài thi sẽ mở trong Safe Exam Browser và tự đăng nhập. Link này dành riêng cho bạn và hết hạn sau 10 phút.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 flex-wrap">
              <button
                type="button"
                disabled={openingSeb || roomClosed}
                onClick={handleOpenSeb}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#6d5ce7] hover:bg-[#7b6bf0] active:scale-[0.99] text-white text-xs font-semibold shadow-[0_4px_16px_rgba(109,92,231,0.32)] transition disabled:opacity-50"
              >
                {openingSeb ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Shield className="w-3.5 h-3.5" />}
                <span>Mở bằng Safe Exam Browser</span>
              </button>

              <button
                type="button"
                onClick={() => setShowSebDownload(true)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-black/15 dark:border-white/15 bg-white dark:bg-white/5 hover:bg-zinc-50 dark:hover:bg-white/10 text-xs font-semibold text-zinc-800 dark:text-zinc-200 transition"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Tải Safe Exam Browser</span>
              </button>
            </div>

            <div className="text-[11px] text-amber-900/75 dark:text-amber-200/65 flex items-center gap-x-4 gap-y-1 flex-wrap pt-0.5">
              <span>
                Phiên bản SEB tối thiểu: <strong className="font-mono">Windows {settings?.sebMinWinVersion || '3.10.3'}</strong> •{' '}
                <strong className="font-mono">macOS {settings?.sebMinMacVersion || '3.7.2'}</strong>
              </span>
              <span>• Không chia sẻ liên kết hoặc tệp .seb</span>
            </div>
          </div>
        )}

        {/* HÌNH 24 (Trang 14): Bottom-right "Thoát Safe Exam Browser" button when inside SEB */}
        {isInSeb && (
          <div className="pt-3 border-t border-black/[0.06] dark:border-white/[0.07] flex items-center justify-between gap-3 flex-wrap">
            <p className="text-[11.5px] text-[hsl(var(--muted-foreground))]">
              {latestFinished
                ? 'Nếu cần lưu bản bài làm (.sql / .zip), hãy tải ngay trong SEB trước khi thoát.'
                : 'Bạn đang ở trong phiên Safe Exam Browser đã xác thực.'}
            </p>
            <button
              type="button"
              onClick={onRequestQuitSeb}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-black/15 dark:border-white/15 bg-white/90 dark:bg-white/5 hover:bg-rose-500/10 hover:border-rose-500/40 hover:text-rose-400 text-xs font-semibold transition"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Thoát Safe Exam Browser</span>
            </button>
          </div>
        )}
      </div>

      {/* Download Format Picker Modal (Trang 14: .sql / .zip) */}
      {showDownloadMenu && latestFinished && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4">
          <div className="max-w-md w-full rounded-2xl border bg-[hsl(var(--card))] p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="font-bold text-sm flex items-center gap-2">
                <Download className="w-4 h-4 text-[hsl(var(--primary))]" />
                <span>Tải bài làm đã nộp ({exam.label})</span>
              </div>
              <button onClick={() => setShowDownloadMenu(false)} className="p-1 rounded-lg hover:bg-[hsl(var(--muted))]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[hsl(var(--muted-foreground))] leading-relaxed">
              Chọn định dạng tệp tải về từ bản SQL đã nộp gần nhất của bạn. Nếu đang dùng SEB, hãy đợi tải xong rồi mới thoát.
            </p>
            <div className="grid sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={handleDownloadSql}
                className="flex flex-col items-center gap-1.5 p-4 rounded-xl border hover:border-[hsl(var(--primary))] bg-[hsl(var(--primary)/0.08)] transition text-center"
              >
                <FileCode2 className="w-5 h-5 text-[hsl(var(--primary))]" />
                <span className="text-xs font-semibold">Tải file .sql</span>
                <span className="text-[10.5px] text-[hsl(var(--muted-foreground))]">Gom tất cả các câu vào 1 tệp</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadZip}
                className="flex flex-col items-center gap-1.5 p-4 rounded-xl border hover:border-[hsl(var(--primary))] bg-[hsl(var(--background)/0.5)] transition text-center"
              >
                <Archive className="w-5 h-5 text-[hsl(var(--primary))]" />
                <span className="text-xs font-semibold">Tải file .zip</span>
                <span className="text-[10.5px] text-[hsl(var(--muted-foreground))]">Tách file SQL theo từng câu</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Review Submitted Work Modal (Trang 14: Xem lại bài làm) */}
      {showReviewModal && latestFinished && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4">
          <div className="max-w-3xl w-full max-h-[84vh] rounded-2xl border bg-[hsl(var(--card))] shadow-2xl flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b flex items-center justify-between">
              <div>
                <h3 className="font-bold text-sm">
                  Xem lại bài làm — {exam.label} ({exam.title})
                </h3>
                <p className="text-[11px] text-[hsl(var(--muted-foreground))]">
                  Điểm: <strong className="text-emerald-400">{latestFinished.attempt.totalScore}/10</strong> • Nộp lúc{' '}
                  {latestFinished.attempt.submittedAt
                    ? new Date(latestFinished.attempt.submittedAt).toLocaleString('vi-VN')
                    : '—'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowReviewModal(false);
                    setShowDownloadMenu(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium hover:bg-[hsl(var(--muted))]"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Tải code</span>
                </button>
                <button onClick={() => setShowReviewModal(false)} className="p-1.5 rounded-lg hover:bg-[hsl(var(--muted))]">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-3">
              {exam.questions.map((q) => {
                const sub = (latestFinished.submissions || []).find((s) => s.questionId === q.id);
                return (
                  <div key={q.id} className="rounded-xl border bg-[hsl(var(--background)/0.5)] overflow-hidden">
                    <div className="px-4 py-2.5 border-b flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold">
                        Câu {q.code}. {q.title} ({q.points}đ)
                      </span>
                      {sub ? (
                        <span
                          className={`inline-flex items-center gap-1 font-semibold ${
                            sub.passed ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {sub.passed ? <CheckCircle2 className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
                          <span>
                            {sub.passed ? `Đạt (${sub.score}đ)` : 'Chưa đạt (0đ)'}
                          </span>
                        </span>
                      ) : (
                        <span className="text-[hsl(var(--muted-foreground))]">Chưa nộp</span>
                      )}
                    </div>
                    <div className="p-3.5">
                      {sub?.sqlCode ? (
                        <pre className="text-xs font-mono whitespace-pre-wrap break-words text-[hsl(var(--foreground))]">
                          {sub.sqlCode}
                        </pre>
                      ) : (
                        <p className="text-xs italic text-[hsl(var(--muted-foreground))]">
                          Không có câu lệnh SQL được nộp cho câu này.
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* SEB Download Modal (Trang 5) */}
      <SebDownloadModal
        open={showSebDownload}
        minWinVersion={settings?.sebMinWinVersion || '3.10.3'}
        minMacVersion={settings?.sebMinMacVersion || '3.7.2'}
        onClose={() => setShowSebDownload(false)}
      />
    </div>
  );
}
