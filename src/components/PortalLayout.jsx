import { useEffect, useState } from 'react';
import {
  ChevronRight,
  Command,
  FolderOpen,
  Gauge,
  GraduationCap,
  KeyRound,
  LogOut,
  Moon,
  Search,
  Shield,
  Sun,
  Wifi,
  X,
} from 'lucide-react';
import CoffeeLogo from './CoffeeLogo';
import { EXAMS } from '../data/exams';
import { TRANSLATIONS } from '../i18n';
import { apiJson } from '../utils/api';

export default function PortalLayout({
  user,
  settings,
  allowedExamCodes = [],
  activeNav, // 'dashboard' | 'classes' | 'network' | 'admin'
  breadcrumbs = [],
  theme,
  onToggleTheme,
  lang,
  onToggleLang,
  onNavigate,
  onSelectExam,
  onOpenDataFiles,
  onLogout,
  children,
}) {
  const t = TRANSLATIONS[lang] || TRANSLATIONS.en;
  const [showCommand, setShowCommand] = useState(false);
  const [query, setQuery] = useState('');
  const [showChangePw, setShowChangePw] = useState(false);
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [pwStatus, setPwStatus] = useState(null);
  const [pwSaving, setPwSaving] = useState(false);

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowCommand((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const navItems = [
    ...(user?.role === 'admin'
      ? [{ id: 'admin', label: lang === 'vi' ? 'Quản trị hệ thống' : 'Admin Panel', icon: Shield }]
      : []),
    { id: 'dashboard', label: t.dashboard, icon: Gauge },
    { id: 'classes', label: t.classes, icon: GraduationCap },
    { id: 'network', label: t.networkCheck, icon: Wifi },
  ];

  const filteredExams = EXAMS.filter((ex) => {
    if (user?.role !== 'admin' && !allowedExamCodes.includes(ex.code)) {
      return false;
    }
    return (
      ex.label.toLowerCase().includes(query.toLowerCase()) ||
      ex.title.toLowerCase().includes(query.toLowerCase()) ||
      ex.logicalDb.toLowerCase().includes(query.toLowerCase())
    );
  });

  const initials = (user?.fullName || user?.username || 'U')
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setPwStatus(null);
    if (pwForm.newPassword.length < 4) {
      setPwStatus({ ok: false, msg: 'Mật khẩu mới phải có ít nhất 4 ký tự.' });
      return;
    }
    if (pwForm.newPassword !== pwForm.confirm) {
      setPwStatus({ ok: false, msg: 'Xác nhận mật khẩu không khớp.' });
      return;
    }
    setPwSaving(true);
    try {
      const res = await apiJson('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({
          currentPassword: pwForm.currentPassword,
          newPassword: pwForm.newPassword,
        }),
      });
      if (!res.ok) {
        setPwStatus({ ok: false, msg: res.error || 'Không thể đổi mật khẩu.' });
      } else {
        setPwStatus({ ok: true, msg: 'Đã đổi mật khẩu thành công!' });
        setPwForm({ currentPassword: '', newPassword: '', confirm: '' });
      }
    } finally {
      setPwSaving(false);
    }
  };

  return (
    <div className="min-h-screen flex bg-[hsl(var(--background))] text-[hsl(var(--foreground))]">
      {/* Left Sidebar */}
      <aside className="w-64 shrink-0 border-r bg-[hsl(var(--card))] flex flex-col justify-between">
        <div>
          <div className="h-14 px-4 flex items-center gap-2.5 border-b">
            <CoffeeLogo className="w-7 h-7" />
            <div className="min-w-0">
              <div className="font-bold text-base tracking-tight leading-tight">CS Query</div>
              <div className="text-[10px] text-[hsl(var(--muted-foreground))] truncate">
                {user?.role === 'admin' ? 'Admin Console' : 'SQL Exam Portal'}
              </div>
            </div>
          </div>

          <div className="p-3 space-y-1">
            <div className="px-2.5 py-1.5 text-[10px] font-semibold tracking-wider text-[hsl(var(--muted-foreground))] uppercase">
              {user?.role === 'admin' ? (lang === 'vi' ? 'QUẢN LÝ & HỌC TẬP' : 'MANAGE & STUDY') : t.study}
            </div>
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeNav === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => onNavigate(item.id)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition ${
                    isActive
                      ? 'bg-[hsl(var(--primary)/0.14)] text-[hsl(var(--foreground))] border border-[hsl(var(--primary)/0.25)]'
                      : 'text-[hsl(var(--muted-foreground))] hover:bg-[hsl(var(--muted))] hover:text-[hsl(var(--foreground))]'
                  }`}
                >
                  <Icon className={`w-4 h-4 ${isActive ? 'text-[hsl(var(--primary))]' : ''}`} />
                  <span>{item.label}</span>
                </button>
              );
            })}

            <div className="pt-3 mt-3 border-t">
              <button
                onClick={() => onOpenDataFiles(null)}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-[hsl(var(--muted-foreground))] hover:bg-[hsl(var(--muted))] hover:text-[hsl(var(--foreground))] transition"
              >
                <FolderOpen className="w-4 h-4 text-[hsl(var(--primary))]" />
                <span>{t.dataFiles}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Bottom User Profile & Logout */}
        <div className="p-3 border-t space-y-2.5">
          <div className="p-2.5 rounded-xl bg-[hsl(var(--muted)/0.35)] space-y-2">
            <div className="flex items-center gap-2.5">
              <div
                className={`w-8 h-8 rounded-full font-bold text-xs flex items-center justify-center shrink-0 ${
                  user?.role === 'admin'
                    ? 'bg-amber-500/20 text-amber-400'
                    : 'bg-rose-500/20 text-rose-400'
                }`}
              >
                {initials}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold truncate">{user?.fullName || user?.username}</div>
                <div className="text-[10px] text-[hsl(var(--muted-foreground))] truncate font-mono">
                  {user?.username} • {user?.role === 'admin' ? 'ADMIN' : user?.assignedExamCode ? `Đề ${user.assignedExamCode}` : 'Thí sinh'}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => {
                  setPwStatus(null);
                  setShowChangePw(true);
                }}
                className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1 rounded-lg border bg-[hsl(var(--card))] hover:bg-[hsl(var(--muted))] text-[11px] font-medium transition"
              >
                <KeyRound className="w-3 h-3" />
                <span>Đổi MK</span>
              </button>
              <button
                onClick={onLogout}
                className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1 rounded-lg border border-rose-500/30 text-rose-400 hover:bg-rose-500/10 text-[11px] font-medium transition"
              >
                <LogOut className="w-3 h-3" />
                <span>Đăng xuất</span>
              </button>
            </div>
          </div>
          <div className="flex items-center justify-between px-2 text-[10px] text-[hsl(var(--muted-foreground))]">
            <span>© 2026 CS Query</span>
            <span className="font-mono">Multi-User v3.0</span>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Utility Bar */}
        <header className="h-14 px-6 border-b bg-[hsl(var(--background))] flex items-center justify-between gap-4 shrink-0">
          <nav className="flex items-center gap-1.5 text-xs text-[hsl(var(--muted-foreground))] min-w-0">
            <button onClick={() => onNavigate(user?.role === 'admin' ? 'admin' : 'dashboard')} className="hover:text-[hsl(var(--foreground))]">
              {user?.role === 'admin' ? 'Admin' : t.students}
            </button>
            {breadcrumbs.map((bc, i) => (
              <span key={i} className="flex items-center gap-1.5 min-w-0">
                <ChevronRight className="w-3.5 h-3.5 shrink-0 opacity-60" />
                {bc.onClick ? (
                  <button onClick={bc.onClick} className="hover:text-[hsl(var(--foreground))] truncate">
                    {bc.label}
                  </button>
                ) : (
                  <span className="text-[hsl(var(--foreground))] font-medium truncate">{bc.label}</span>
                )}
              </span>
            ))}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            {settings && (
              <span
                className={`hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${
                  settings.isExamOpen
                    ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/25'
                    : 'bg-amber-500/10 text-amber-400 border-amber-500/25'
                }`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${settings.isExamOpen ? 'bg-emerald-400' : 'bg-amber-400'}`} />
                {settings.isExamOpen ? `Phòng thi mở (${settings.durationMinutes}p)` : 'Phòng thi đóng'}
              </span>
            )}

            <button
              onClick={() => setShowCommand(true)}
              className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg border bg-[hsl(var(--card))] text-xs text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] hover:bg-[hsl(var(--muted))] transition"
            >
              <Command className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Command</span>
              <kbd className="px-1.5 py-0.5 rounded bg-[hsl(var(--muted))] font-mono text-[10px]">⌘K</kbd>
            </button>

            <button
              onClick={onToggleTheme}
              className="p-2 rounded-lg border bg-[hsl(var(--card))] hover:bg-[hsl(var(--muted))] transition"
              title="Toggle Light / Dark theme"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              onClick={onToggleLang}
              className="px-2.5 py-1.5 rounded-lg border bg-[hsl(var(--card))] hover:bg-[hsl(var(--muted))] text-xs font-semibold transition"
              title="Switch English / Tiếng Việt"
            >
              {lang.toUpperCase()}
            </button>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-6 sm:p-8">{children}</main>
      </div>

      {/* Command Palette Modal (⌘K) */}
      {showCommand && (
        <div className="fixed inset-0 z-50 flex items-start justify-center pt-20 bg-black/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-2xl border bg-[hsl(var(--card))] shadow-2xl overflow-hidden">
            <div className="flex items-center gap-2.5 px-4 py-3 border-b">
              <Search className="w-4 h-4 text-[hsl(var(--muted-foreground))]" />
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t.commandPlaceholder}
                className="flex-1 bg-transparent text-sm outline-none"
              />
              <button onClick={() => setShowCommand(false)} className="p-1 rounded hover:bg-[hsl(var(--muted))]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-80 overflow-y-auto p-2 space-y-1 text-xs">
              <div className="px-2.5 py-1 text-[10px] font-semibold text-[hsl(var(--muted-foreground))] uppercase">
                Navigation
              </div>
              {navItems.map((item) => (
                <button
                  key={item.id}
                  onClick={() => {
                    onNavigate(item.id);
                    setShowCommand(false);
                  }}
                  className="w-full text-left px-3 py-2 rounded-lg hover:bg-[hsl(var(--muted))] flex items-center gap-2"
                >
                  <item.icon className="w-3.5 h-3.5 text-[hsl(var(--primary))]" />
                  <span>{item.label}</span>
                </button>
              ))}
              <div className="px-2.5 pt-2 pb-1 text-[10px] font-semibold text-[hsl(var(--muted-foreground))] uppercase">
                2024–2025 Exams
              </div>
              {filteredExams.map((ex) => (
                <button
                  key={ex.code}
                  onClick={() => {
                    onSelectExam(ex.code);
                    setShowCommand(false);
                  }}
                  className="w-full text-left px-3 py-2 rounded-lg hover:bg-[hsl(var(--muted))] flex items-center justify-between"
                >
                  <span>
                    <strong>{ex.label}</strong> — {ex.title}
                  </span>
                  <span className="font-mono text-[11px] text-[hsl(var(--muted-foreground))]">{ex.logicalDb}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Change Password Modal */}
      {showChangePw && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <form
            onSubmit={handleChangePassword}
            className="w-full max-w-sm rounded-2xl border bg-[hsl(var(--card))] p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[hsl(var(--primary))]" />
                Đổi mật khẩu ({user?.username})
              </h3>
              <button type="button" onClick={() => setShowChangePw(false)} className="p-1 rounded hover:bg-[hsl(var(--muted))]">
                <X className="w-4 h-4" />
              </button>
            </div>

            {pwStatus && (
              <div
                className={`p-2.5 rounded-xl text-xs border ${
                  pwStatus.ok
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                    : 'bg-rose-500/10 border-rose-500/30 text-rose-400'
                }`}
              >
                {pwStatus.msg}
              </div>
            )}

            <div className="space-y-2.5 text-xs">
              <div>
                <label className="block font-medium mb-1">Mật khẩu hiện tại</label>
                <input
                  type="password"
                  required
                  value={pwForm.currentPassword}
                  onChange={(e) => setPwForm((f) => ({ ...f, currentPassword: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border bg-[hsl(var(--background))] outline-none focus:border-[hsl(var(--primary))]"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Mật khẩu mới</label>
                <input
                  type="password"
                  required
                  value={pwForm.newPassword}
                  onChange={(e) => setPwForm((f) => ({ ...f, newPassword: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border bg-[hsl(var(--background))] outline-none focus:border-[hsl(var(--primary))]"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Nhập lại mật khẩu mới</label>
                <input
                  type="password"
                  required
                  value={pwForm.confirm}
                  onChange={(e) => setPwForm((f) => ({ ...f, confirm: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border bg-[hsl(var(--background))] outline-none focus:border-[hsl(var(--primary))]"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowChangePw(false)}
                className="px-3 py-1.5 rounded-lg border text-xs hover:bg-[hsl(var(--muted))]"
              >
                Đóng
              </button>
              <button
                type="submit"
                disabled={pwSaving}
                className="px-4 py-1.5 rounded-lg bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] text-xs font-semibold hover:opacity-90 disabled:opacity-50"
              >
                {pwSaving ? 'Đang lưu...' : 'Lưu mật khẩu'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
