import { useEffect, useState } from 'react';
import { BookOpen, CheckCircle2, Clock, Database, FileCheck2, Lock, Send, Trophy, XCircle } from 'lucide-react';
import { EXAMS } from '../data/exams';
import { TRANSLATIONS } from '../i18n';
import { apiJson } from '../utils/api';

export default function DashboardView({
  user,
  onUserUpdate,
  settings,
  onSettingsUpdate,
  allowedExamCodes,
  onAllowedExamsUpdate,
  dailyQuota,
  onQuotaUpdate,
  lang,
  onSelectExam,
}) {
  const t = TRANSLATIONS[lang] || TRANSLATIONS.en;
  const [data, setData] = useState({
    completedAssignments: 0,
    totalSubmissions: 0,
    attempts: [],
    recentSubmissions: [],
    dailyQuota: dailyQuota || null,
    allowedExamCodes: allowedExamCodes || null,
  });

  useEffect(() => {
    apiJson('/api/student/dashboard')
      .then((res) => {
        if (res.ok) {
          setData({
            completedAssignments: res.completedAssignments || 0,
            totalSubmissions: res.totalSubmissions || 0,
            attempts: res.attempts || [],
            recentSubmissions: res.recentSubmissions || [],
            dailyQuota: res.dailyQuota || null,
            allowedExamCodes: res.allowedExamCodes || null,
          });
          if (res.user) onUserUpdate?.(res.user);
          if (res.settings) onSettingsUpdate?.(res.settings);
          if (res.dailyQuota) onQuotaUpdate?.(res.dailyQuota);
          if (res.allowedExamCodes) onAllowedExamsUpdate?.(res.allowedExamCodes);
        }
      })
      .catch(() => {});
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const quota = data.dailyQuota || dailyQuota;
  const isAdmin = user?.role === 'admin';
  const effectiveAllowed = isAdmin
    ? EXAMS.map((e) => e.code)
    : data.allowedExamCodes || allowedExamCodes || [];
  const visibleExams = EXAMS.filter((e) => effectiveAllowed.includes(e.code));

  const bestScore = data.attempts.length
    ? Math.max(...data.attempts.map((a) => Number(a.totalScore || 0)))
    : 0;

  const quotaLabel =
    isAdmin || !quota || quota.baseLimit === 0
      ? `${quota?.usedToday ?? 0} / ∞`
      : `${quota.usedToday} / ${quota.effectiveLimit}`;

  const cards = [
    { label: t.totalAssignments, value: visibleExams.length, icon: FileCheck2, color: 'text-emerald-400' },
    { label: lang === 'vi' ? 'Lượt làm hôm nay' : 'Attempts Today', value: quotaLabel, icon: Clock, color: quota?.isExhausted && !isAdmin ? 'text-rose-400' : 'text-amber-400' },
    { label: t.completedAssignments, value: data.completedAssignments, icon: CheckCircle2, color: 'text-violet-400' },
    { label: lang === 'vi' ? 'Điểm cao nhất' : 'Best Score', value: `${bestScore}/10`, icon: Trophy, color: 'text-sky-400' },
  ];

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            {lang === 'vi' ? `Xin chào, ${user?.fullName || user?.username}` : `Welcome, ${user?.fullName || user?.username}`}
          </h1>
          <p className="text-xs text-[hsl(var(--muted-foreground))] mt-1 flex items-center gap-2 flex-wrap">
            <span>{settings?.contestTitle || t.overviewSubtitle}</span>
            <span>•</span>
            <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[hsl(var(--primary))]">
              <Database className="w-3 h-3" />
              DB riêng: {user?.dbName}
            </span>
          </p>
        </div>
        {user?.assignedExamCode && (
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-[hsl(var(--primary)/0.35)] bg-[hsl(var(--primary)/0.1)] text-xs font-semibold">
            <BookOpen className="w-3.5 h-3.5 text-[hsl(var(--primary))]" />
            <span>Mã đề phân công: Đề {user.assignedExamCode}</span>
          </div>
        )}
      </div>

      {!isAdmin && settings && !settings.isExamOpen && (
        <div className="p-4 rounded-xl border border-amber-500/35 bg-amber-500/10 text-amber-400 text-xs flex items-center gap-2.5">
          <Lock className="w-4 h-4 shrink-0" />
          <span>Phòng thi hiện đang tạm đóng. Bạn vẫn có thể xem thông tin, nhưng chưa thể bắt đầu làm bài cho đến khi giám thị mở phòng.</span>
        </div>
      )}

      {!isAdmin && quota?.isExhausted && (
        <div className="p-4 rounded-xl border border-rose-500/35 bg-rose-500/10 text-rose-400 text-xs flex items-center gap-2.5">
          <Lock className="w-4 h-4 shrink-0" />
          <span>
            Bạn đã sử dụng hết lượt làm bài hôm nay (<strong>{quota.usedToday}/{quota.effectiveLimit}</strong> lượt). Vui lòng liên hệ quản trị viên (Admin) nếu cần cấp thêm lượt.
          </span>
        </div>
      )}

      {/* 4 Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <div key={c.label} className="rounded-xl border bg-[hsl(var(--card))] p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs text-[hsl(var(--muted-foreground))]">
                <Icon className={`w-3.5 h-3.5 ${c.color}`} />
                <span>{c.label}</span>
              </div>
              <div className="text-2xl font-bold">{c.value}</div>
            </div>
          );
        })}
      </div>

      {/* Available Exams */}
      <div className="rounded-xl border bg-[hsl(var(--card))] p-5 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-semibold text-sm">
            <Clock className="w-4 h-4 text-rose-400" />
            <span>{t.upcomingDeadlines}</span>
          </div>
          <span className="text-[11px] text-[hsl(var(--muted-foreground))]">
            Mỗi lần bắt đầu sẽ tự động làm mới hoàn toàn DB cá nhân
          </span>
        </div>

        <div className="space-y-2">
          {visibleExams.length === 0 ? (
            <div className="py-8 px-4 text-center rounded-xl border border-dashed text-xs text-[hsl(var(--muted-foreground))]">
              Hiện chưa có đề thi nào được quản trị viên mở cho tài khoản của bạn.
            </div>
          ) : (
            visibleExams.map((exam) => {
              const isAssigned = user?.assignedExamCode === exam.code;
              const duration = settings?.durationMinutes || exam.durationMinutes;
              return (
                <button
                  key={exam.code}
                  onClick={() => onSelectExam(exam.code)}
                  className={`w-full text-left px-4 py-3 rounded-xl border bg-[hsl(var(--background)/0.5)] hover:border-[hsl(var(--primary)/0.6)] flex items-center justify-between gap-4 transition ${
                    isAssigned ? 'border-[hsl(var(--primary)/0.5)] ring-1 ring-[hsl(var(--primary)/0.2)]' : ''
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-xs sm:text-sm truncate flex items-center gap-2">
                      <span>
                        [{exam.label}] - {exam.title}
                      </span>
                      {isAssigned && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[hsl(var(--primary)/0.18)] text-[hsl(var(--primary))]">
                          Được phân công
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-[hsl(var(--muted-foreground))] mt-0.5 font-mono">
                      {exam.code.startsWith('25') ? 'IT004.2025-2026' : 'IT004.2024-2025'} • {exam.logicalDb} • DB của bạn: {user?.dbName}
                    </div>
                  </div>
                  <span className="shrink-0 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-rose-500/15 text-rose-400 border border-rose-500/25">
                    {duration} min
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Recent Exam Attempts */}
      <div className="rounded-xl border bg-[hsl(var(--card))] p-5 space-y-3">
        <div>
          <h2 className="font-semibold text-sm">{lang === 'vi' ? 'Lịch sử các lượt làm bài của bạn' : 'Your Exam Attempts'}</h2>
          <p className="text-xs text-[hsl(var(--muted-foreground))]">
            {lang === 'vi' ? 'Điểm và bài nộp được lưu trực tiếp trên máy chủ' : 'Scores and submissions are saved on the server'}
          </p>
        </div>

        {data.attempts.length === 0 ? (
          <div className="py-8 text-center text-xs text-[hsl(var(--muted-foreground))]">{t.noRecentSubmissions}</div>
        ) : (
          <div className="divide-y border rounded-xl overflow-hidden">
            {data.attempts.slice(0, 10).map((att) => (
              <div
                key={att.id}
                className="px-4 py-2.5 flex items-center justify-between text-xs gap-3 flex-wrap"
              >
                <div className="flex items-center gap-2.5">
                  {att.status === 'in_progress' ? (
                    <Clock className="w-4 h-4 text-amber-400 shrink-0" />
                  ) : att.totalScore >= 5 ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  ) : (
                    <XCircle className="w-4 h-4 text-rose-400 shrink-0" />
                  )}
                  <div>
                    <span className="font-semibold">Đề {att.examCode}</span>
                    <span className="ml-2 text-[11px] text-[hsl(var(--muted-foreground))]">
                      ({att.mode === 'exam' ? 'Chế độ thi' : 'Luyện tập'})
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-mono font-bold text-sm">
                    {att.totalScore}/{att.maxScore} đ
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                      att.status === 'in_progress'
                        ? 'bg-amber-500/15 text-amber-400'
                        : 'bg-emerald-500/15 text-emerald-400'
                    }`}
                  >
                    {att.status === 'in_progress' ? 'Đang làm' : 'Đã nộp'}
                  </span>
                  <span className="font-mono text-[11px] text-[hsl(var(--muted-foreground))]">
                    {new Date(att.startedAt).toLocaleString(lang === 'vi' ? 'vi-VN' : 'en-US')}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
