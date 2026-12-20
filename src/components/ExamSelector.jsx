import { useState } from 'react';
import {
  Activity,
  Clock,
  Database,
  FileCode2,
  FolderOpen,
  Maximize2,
  Moon,
  Play,
  ShieldCheck,
  Sparkles,
  Sun,
} from 'lucide-react';
import CoffeeLogo from './CoffeeLogo';
import { EXAMS } from '../data/exams';

export default function ExamSelector({
  theme,
  onToggleTheme,
  health,
  onCheckHealth,
  onStartExam,
  onOpenDataFiles,
}) {
  const [examMode, setExamMode] = useState('exam'); // 'exam' | 'practice'
  const [filterDb, setFilterDb] = useState('ALL');

  const filteredExams = EXAMS.filter((e) => (filterDb === 'ALL' ? true : e.logicalDb === filterDb));

  return (
    <div className="min-h-screen flex flex-col bg-grid-pattern">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b bg-[hsl(var(--background)/0.88)] backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <CoffeeLogo className="w-9 h-9" />
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-lg tracking-tight">CS Query</span>
                <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-[hsl(var(--primary)/0.12)] text-[hsl(var(--primary))]">
                  Local Practice • Không cần đăng nhập
                </span>
              </div>
              <p className="text-xs text-[hsl(var(--muted-foreground))] hidden sm:block">
                SQLite chạy tạm trên trình duyệt — mỗi máy một dữ liệu riêng
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              onClick={onCheckHealth}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border bg-[hsl(var(--card))] text-xs font-medium hover:bg-[hsl(var(--muted))] transition"
              title="Kiểm tra SQLite trên trình duyệt"
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  health?.ok ? 'bg-emerald-500 shadow-[0_0_8px_#10b981]' : 'bg-rose-500'
                }`}
              />
              <Activity className="w-3.5 h-3.5 text-[hsl(var(--muted-foreground))]" />
              <span className="hidden md:inline">
                {health?.ok
                  ? `SQLite • ${health.latencyMs}ms`
                  : 'Chưa khởi tạo được SQLite'}
              </span>
            </button>

            <button
              onClick={() => onOpenDataFiles(null)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border bg-[hsl(var(--card))] text-xs font-medium hover:bg-[hsl(var(--muted))] transition"
            >
              <FolderOpen className="w-3.5 h-3.5 text-[hsl(var(--primary))]" />
              <span>File dữ liệu (.sql)</span>
            </button>

            <button
              onClick={onToggleTheme}
              className="p-2 rounded-xl border bg-[hsl(var(--card))] hover:bg-[hsl(var(--muted))] transition"
              title={theme === 'dark' ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
            >
              {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-8 space-y-8">
        {/* Banner + Mode Configuration */}
        <section className="rounded-2xl border bg-[hsl(var(--card))] p-6 shadow-sm">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="space-y-2 max-w-2xl">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-[hsl(var(--primary)/0.12)] text-[hsl(var(--primary))]">
                <Sparkles className="w-3.5 h-3.5" />
                Đề thi thực hành HK1 2024–2025 • UIT
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
                Chọn mã đề và bắt đầu làm bài SQL
              </h1>
              <p className="text-sm text-[hsl(var(--muted-foreground))]">
                Mỗi mã đề dùng một cơ sở dữ liệu SQLite riêng trên trình duyệt của bạn. Bảng không được tạo sẵn — bạn tự viết CREATE TABLE và khóa. Hệ thống chỉ tự chèn dữ liệu mẫu vào bảng đã có.
              </p>
            </div>

            {/* Settings Panel */}
            <div className="p-3 rounded-xl border bg-[hsl(var(--muted)/0.35)] space-y-2 shrink-0 min-w-[240px]">
              <div className="text-xs font-semibold text-[hsl(var(--muted-foreground))] uppercase tracking-wider">
                Chế độ làm bài
              </div>
              <div className="flex flex-col gap-1.5">
                <button
                  onClick={() => setExamMode('exam')}
                  className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium border text-left transition ${
                    examMode === 'exam'
                      ? 'bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] border-transparent shadow-sm'
                      : 'bg-[hsl(var(--card))] hover:bg-[hsl(var(--muted))]'
                  }`}
                >
                  <Maximize2 className="w-3.5 h-3.5 shrink-0" />
                  <div>
                    <div>Thi thật (Giám sát)</div>
                    <div className="text-[10px] opacity-80">Fullscreen + Ghost Tracer 3/3</div>
                  </div>
                </button>
                <button
                  onClick={() => setExamMode('practice')}
                  className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium border text-left transition ${
                    examMode === 'practice'
                      ? 'bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] border-transparent shadow-sm'
                      : 'bg-[hsl(var(--card))] hover:bg-[hsl(var(--muted))]'
                  }`}
                >
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  <div>
                    <div>Luyện tập tự do</div>
                    <div className="text-[10px] opacity-80">Không bắt buộc Fullscreen</div>
                  </div>
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Filter Tabs */}
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div className="inline-flex p-1 rounded-xl border bg-[hsl(var(--card))]">
            {[
              { key: 'ALL', label: 'Tất cả mã đề (6)' },
              { key: 'QLPT', label: 'QLPT — Phòng trọ (101, 102, 201, 202)' },
              { key: 'QLKB', label: 'QLKB — Khám bệnh (301, 302)' },
            ].map((tab) => (
              <button
                key={tab.key}
                onClick={() => setFilterDb(tab.key)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition ${
                  filterDb === tab.key
                    ? 'bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] shadow-xs'
                    : 'text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <span className="text-xs text-[hsl(var(--muted-foreground))]">
            Mỗi bài có thể chuyển qua lại giữa CSDL mẫu và CSDL trống ngay trong thanh công cụ.
          </span>
        </div>

        {/* Exam Cards Grid */}
        <section className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredExams.map((exam) => (
            <div
              key={exam.code}
              className="group rounded-2xl border bg-[hsl(var(--card))] p-5 flex flex-col justify-between gap-4 hover:border-[hsl(var(--primary)/0.6)] hover:shadow-lg transition"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="px-2.5 py-1 rounded-lg text-xs font-bold bg-[hsl(var(--primary)/0.14)] text-[hsl(var(--primary))]">
                    {exam.label}
                  </span>
                  <span className="font-mono text-[11px] px-2 py-0.5 rounded-md border bg-[hsl(var(--muted)/0.5)] text-[hsl(var(--muted-foreground))]">
                    {exam.logicalDb} • {exam.dbId}
                  </span>
                </div>

                <div>
                  <h2 className="font-bold text-base leading-snug">{exam.title}</h2>
                  <p className="text-xs text-[hsl(var(--muted-foreground))] mt-0.5">{exam.semester}</p>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {exam.tables.map((t) => (
                    <span
                      key={t.name}
                      className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-[hsl(var(--muted))] text-[hsl(var(--foreground))]"
                    >
                      {t.name}
                    </span>
                  ))}
                </div>

                <div className="pt-2 border-t space-y-1 text-xs text-[hsl(var(--muted-foreground))]">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5" /> {exam.durationMinutes} phút • {exam.questions.length} câu (10 điểm)
                    </span>
                    <span className="font-mono text-[11px]">{exam.dataFile}</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  onClick={() => onStartExam(exam.code, { examMode })}
                  className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] text-xs font-semibold hover:opacity-90 transition shadow-sm"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  Bắt đầu làm bài
                </button>
                <button
                  onClick={() =>
                    onOpenDataFiles(
                      exam.code.startsWith('1')
                        ? 'de101_data'
                        : exam.code.startsWith('2')
                        ? 'de201_data'
                        : 'de301_data'
                    )
                  }
                  className="px-3 py-2.5 rounded-xl border text-xs font-medium hover:bg-[hsl(var(--muted))] transition"
                  title="Xem & copy file dữ liệu SQL"
                >
                  <FileCode2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </section>
      </main>
    </div>
  );
}
