import { useState } from 'react';
import { ArrowRight, Calendar, ChevronDown, ChevronUp } from 'lucide-react';
import { EXAMS } from '../data/exams';
import { TRANSLATIONS } from '../i18n';

const CLASS_GROUPS = [
  {
    id: '2025-2026',
    code: 'IT004.2025-2026',
    badge: 'HK1 - 2025-2026',
    match: (ex) => ex.code.startsWith('25'),
  },
  {
    id: '2024-2025',
    code: 'IT004.2024-2025',
    badge: 'HK1 - 2024-2025',
    match: (ex) => !ex.code.startsWith('25'),
  },
];

export default function ClassesView({ user, settings, allowedExamCodes = [], lang, onSelectExam }) {
  const t = TRANSLATIONS[lang] || TRANSLATIONS.en;
  const [expanded, setExpanded] = useState({ '2025-2026': true, '2024-2025': true });
  const isAdmin = user?.role === 'admin';
  const duration = settings?.durationMinutes || 75;
  const visibleExams = isAdmin ? EXAMS : EXAMS.filter((e) => allowedExamCodes.includes(e.code));

  const groups = CLASS_GROUPS.map((g) => ({
    ...g,
    exams: visibleExams.filter(g.match),
  })).filter((g) => g.exams.length > 0);

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{t.classesTitle}</h1>
        <p className="text-xs text-[hsl(var(--muted-foreground))] mt-1">
          {groups.length} {lang === 'vi' ? 'lớp' : groups.length === 1 ? 'class' : 'classes'}
        </p>
      </div>

      {groups.length === 0 ? (
        <div className="py-12 px-4 text-center rounded-2xl border border-dashed text-xs text-[hsl(var(--muted-foreground))]">
          Hiện chưa có đề thi nào được quản trị viên mở cho tài khoản của bạn.
        </div>
      ) : (
        <div className="space-y-4">
          {groups.map((group) => {
            const isOpen = !!expanded[group.id];
            return (
              <div key={group.id} className="rounded-2xl border bg-[hsl(var(--card))] overflow-hidden">
                <button
                  onClick={() => setExpanded((prev) => ({ ...prev, [group.id]: !prev[group.id] }))}
                  className="w-full px-5 py-4 flex items-center justify-between hover:bg-[hsl(var(--muted)/0.3)] transition text-left"
                >
                  <div className="flex items-center gap-3.5">
                    <div className="w-1 h-10 rounded-full bg-[hsl(var(--primary))]" />
                    <div>
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <span className="font-bold text-sm">{group.code}</span>
                        <span className="px-2 py-0.5 rounded-md bg-[hsl(var(--muted))] text-[11px] font-mono text-[hsl(var(--muted-foreground))]">
                          {group.badge}
                        </span>
                      </div>
                      <p className="text-xs text-[hsl(var(--muted-foreground))] mt-0.5">
                        {lang === 'vi'
                          ? `Khoa Hệ thống Thông tin • ${group.exams.length} đề thi thực hành Cơ sở dữ liệu`
                          : `Faculty of Information Systems • ${group.exams.length} Database Practical Exams`}
                      </p>
                    </div>
                  </div>
                  <div className="w-8 h-8 rounded-full bg-[hsl(var(--primary)/0.18)] text-[hsl(var(--primary))] flex items-center justify-center shrink-0">
                    {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                  </div>
                </button>

                {isOpen && (
                  <div className="px-5 pb-5 pt-1 space-y-2.5">
                    {group.exams.map((exam) => {
                      const isAssigned = user?.assignedExamCode === exam.code;
                      return (
                        <button
                          key={exam.code}
                          onClick={() => onSelectExam(exam.code)}
                          className={`w-full text-left px-4 py-3.5 rounded-xl border bg-[hsl(var(--background)/0.55)] hover:border-[hsl(var(--primary)/0.6)] flex items-center justify-between gap-4 transition group ${
                            isAssigned ? 'border-[hsl(var(--primary)/0.5)]' : ''
                          }`}
                        >
                          <div className="space-y-1 min-w-0">
                            <div className="flex items-center gap-2.5 flex-wrap">
                              <span className="font-semibold text-sm">
                                [{exam.label}] - {exam.title}
                              </span>
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-500/20 text-rose-400 border border-rose-500/25">
                                {t.examBadge}
                              </span>
                              {isAssigned && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[hsl(var(--primary)/0.18)] text-[hsl(var(--primary))]">
                                  Mã đề của bạn
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-3 text-xs text-[hsl(var(--muted-foreground))] flex-wrap">
                              <span className="inline-flex items-center gap-1.5">
                                <Calendar className="w-3.5 h-3.5" />
                                {group.badge} • {duration} {lang === 'vi' ? 'phút' : 'mins'}
                              </span>
                              <span className="font-mono text-[11px]">
                                {exam.logicalDb} • {exam.dataFile}
                              </span>
                            </div>
                          </div>

                          <ArrowRight className="w-4 h-4 text-[hsl(var(--muted-foreground))] group-hover:text-[hsl(var(--primary))] group-hover:translate-x-0.5 transition shrink-0" />
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
