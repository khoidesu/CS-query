import { useState } from 'react';
import { AlertCircle, Calendar, Clock, Loader2, Play } from 'lucide-react';
import { EXAMS } from '../data/exams';
import { TRANSLATIONS } from '../i18n';

export default function AssignmentDetailView({
  user,
  settings,
  dailyQuota,
  examCode,
  lang,
  onStartExam,
}) {
  const t = TRANSLATIONS[lang] || TRANSLATIONS.en;
  const exam = EXAMS.find((e) => e.code === examCode) || EXAMS[0];
  const isAdmin = user?.role === 'admin';
  const isVi = lang === 'vi';

  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState('');

  const duration = settings?.durationMinutes || exam.durationMinutes;
  const examMode = settings?.defaultExamMode === 'practice' ? 'practice' : 'exam';
  const roomClosed = !isAdmin && settings && !settings.isExamOpen;
  const quotaExhausted = !isAdmin && Boolean(dailyQuota?.isExhausted);
  const isDisabled = starting || roomClosed || quotaExhausted;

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

  const statusText = roomClosed
    ? isVi
      ? 'Phòng thi đang đóng'
      : 'Assignment is closed'
    : quotaExhausted
    ? isVi
      ? 'Đã hết lượt làm bài hôm nay'
      : 'No attempts remaining today'
    : isVi
    ? 'Bài thi đang mở'
    : 'Assignment is open';

  const statusTone = roomClosed || quotaExhausted ? 'text-zinc-400' : 'text-emerald-400';

  const modeLabel =
    examMode === 'practice'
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
    : t.startAssignment;

  return (
    <div className="w-full max-w-6xl mx-auto">
      {/* Minimalist Single Hero Card */}
      <div className="rounded-2xl border border-black/[0.08] dark:border-white/[0.07] bg-white dark:bg-gradient-to-br dark:from-[#191926] dark:via-[#14141f] dark:to-[#111119] p-6 sm:p-8 shadow-sm dark:shadow-[0_16px_48px_rgba(0,0,0,0.45)]">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-6">
          {/* Left Content */}
          <div className="space-y-3.5 min-w-0">
            {/* Subtle Status Line */}
            <div className={`inline-flex items-center gap-1.5 text-xs font-medium ${statusTone}`}>
              <Clock className="w-3.5 h-3.5 shrink-0" />
              <span>{statusText}</span>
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
            </div>

            {/* Subtle Muted Note Line */}
            <p className="text-xs text-[hsl(var(--muted-foreground))] pt-1">{noteText}</p>

            {startError && (
              <div className="pt-1 text-xs text-rose-400 flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{startError}</span>
              </div>
            )}
          </div>

          {/* Right Primary Lavender Button */}
          <div className="shrink-0 md:pt-1">
            <button
              onClick={handleBegin}
              disabled={isDisabled}
              className={`w-full md:w-auto min-w-[196px] inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl text-sm font-semibold transition ${
                isDisabled
                  ? 'bg-[#6e5ca8]/55 text-zinc-900/70 dark:text-[#120d1f]/75 cursor-not-allowed'
                  : 'bg-[#a88bfa] hover:bg-[#b59cfc] active:scale-[0.99] text-[#120d1f] shadow-[0_6px_24px_rgba(168,139,250,0.24)]'
              }`}
            >
              {starting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
              <span>{ctaLabel}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
