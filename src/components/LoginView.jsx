import { useEffect, useState } from 'react';
import { AlertCircle, Globe, Loader2, Moon, Sun } from 'lucide-react';
import { apiJson, setAuthToken } from '../utils/api';
import CursorWave from './CursorWave';

const WAVE_SHAPES = ['circle', 'square', 'triangle'];
const DARK_WAVE_COLORS = ['#a88bfa', '#818cf8', '#c084fc', '#38bdf8', '#6366f1'];
const LIGHT_WAVE_COLORS = ['#7c3aed', '#6366f1', '#a855f7', '#0284c7', '#8b5cf6'];

function GlowingAppIcon() {
  return (
    <div className="relative w-12 h-12 mx-auto rounded-xl overflow-hidden shadow-[0_0_28px_rgba(56,189,248,0.45)] border border-sky-300/30 bg-gradient-to-br from-[#0ea5e9] via-[#1d4ed8] to-[#0b1544] flex items-center justify-center">
      <div
        className="absolute inset-0 opacity-80"
        style={{
          background:
            'radial-gradient(circle at 50% 35%, rgba(125,211,252,0.85) 0%, rgba(37,99,235,0.4) 48%, rgba(15,23,42,0.9) 100%)',
        }}
      />
      <svg viewBox="0 0 36 36" fill="none" className="relative w-8 h-8 drop-shadow-[0_0_10px_rgba(186,230,253,0.95)]">
        {/* Steaming SQL coffee cup / database mark */}
        <path
          d="M14.5 7.5c1.6 1.5 1.6 3.5 0 5M19 6.5c1.8 1.6 1.8 3.8 0 5.4M23 8c1.3 1.2 1.3 2.8 0 4"
          stroke="#e0f2fe"
          strokeWidth="1.7"
          strokeLinecap="round"
        />
        <ellipse cx="17.5" cy="15.5" rx="8.5" ry="2.8" stroke="#ffffff" strokeWidth="1.8" fill="rgba(186,230,253,0.22)" />
        <path
          d="M9 15.5v7.5c0 2.6 3.8 4.5 8.5 4.5s8.5-1.9 8.5-4.5v-7.5"
          stroke="#ffffff"
          strokeWidth="1.8"
          fill="rgba(56,189,248,0.18)"
        />
        <path d="M9 19.5c0 1.6 3.8 2.8 8.5 2.8s8.5-1.2 8.5-2.8" stroke="#bae6fd" strokeWidth="1.4" opacity="0.85" />
        <path
          d="M26 17.2h1.6a2.6 2.6 0 0 1 0 5.2H26"
          stroke="#ffffff"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}

export default function LoginView({ theme, onToggleTheme, lang, onToggleLang, onLoginSuccess, notice }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [publicInfo, setPublicInfo] = useState(null);

  const isDark = theme === 'dark';
  const isVi = lang === 'vi';

  useEffect(() => {
    fetch('/api/public/info')
      .then((r) => r.json())
      .then((d) => {
        if (d.ok) setPublicInfo(d);
      })
      .catch(() => {});
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!username.trim() || !password) {
      setError(isVi ? 'Vui lòng nhập tên đăng nhập/MSSV và mật khẩu.' : 'Please enter your username and password.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const data = await apiJson('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username: username.trim(), password }),
        skipAuthRedirect: true,
      });
      if (!data.ok) {
        setError(data.error || (isVi ? 'Đăng nhập thất bại.' : 'Sign in failed.'));
        return;
      }
      setAuthToken(data.token);
      onLoginSuccess(data);
    } catch (err) {
      setError(isVi ? `Không thể kết nối máy chủ: ${err.message}` : `Cannot reach server: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const statCards = [
    {
      label: isVi ? 'LỚP HỌC' : 'CLASSES',
      value: '120+',
      sub: isVi ? 'lớp đang hoạt động' : 'active cohorts',
    },
    {
      label: isVi ? 'BÀI TẬP SQL' : 'SQL EXERCISES',
      value: '2.4k',
      sub: isVi ? 'được giao & thực hành' : 'assigned & practiced',
    },
    {
      label: isVi ? 'TRỰC TIẾP' : 'LIVE',
      value: 'Real-time',
      sub: isVi ? 'kết quả & phản hồi' : 'results & feedback',
    },
  ];

  return (
    <div
      className={`relative min-h-screen w-full overflow-hidden flex flex-col justify-center transition-colors ${
        isDark ? 'bg-[#0b0b10] text-zinc-100' : 'bg-[#f6f6fb] text-zinc-900'
      }`}
    >
      {/* Ambient Glowing Radial Orbs + Interactive Cursor Wave Background */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        {/* Top-left subtle violet haze */}
        <div
          className="absolute -top-28 -left-24 w-[520px] h-[520px] rounded-full blur-3xl"
          style={{
            background: isDark
              ? 'radial-gradient(circle, rgba(124,92,255,0.16) 0%, rgba(124,92,255,0.04) 45%, transparent 72%)'
              : 'radial-gradient(circle, rgba(139,92,246,0.16) 0%, rgba(139,92,246,0.03) 50%, transparent 72%)',
          }}
        />
        {/* Upper-center soft floating purple orb */}
        <div
          className="absolute top-[18%] left-[37%] w-[260px] h-[260px] rounded-full blur-3xl"
          style={{
            background: isDark
              ? 'radial-gradient(circle, rgba(147,120,255,0.22) 0%, rgba(147,120,255,0.04) 55%, transparent 75%)'
              : 'radial-gradient(circle, rgba(167,139,250,0.2) 0%, transparent 72%)',
          }}
        />
        {/* Bottom-right rich violet glow behind the login card */}
        <div
          className="absolute -bottom-36 -right-24 w-[680px] h-[680px] rounded-full blur-3xl"
          style={{
            background: isDark
              ? 'radial-gradient(circle, rgba(139,105,255,0.28) 0%, rgba(99,70,220,0.12) 42%, transparent 72%)'
              : 'radial-gradient(circle, rgba(139,92,246,0.22) 0%, rgba(167,139,250,0.08) 45%, transparent 72%)',
          }}
        />
        {/* Interactive Cursor Wave Grid */}
        <div className="absolute inset-0">
          <CursorWave
            cellSize={40}
            influenceRadiusVmin={28}
            attackTime={0.2}
            releaseTime={0.55}
            idleScale={0.14}
            minPeakScale={0.9}
            maxPeakScale={2.25}
            burstSpeed={1150}
            burstThickness={180}
            shapes={WAVE_SHAPES}
            colors={isDark ? DARK_WAVE_COLORS : LIGHT_WAVE_COLORS}
            opacity={isDark ? 0.65 : 0.4}
          />
        </div>
      </div>

      {/* Top-Right Minimal Floating Controls (Language Globe + Theme Moon/Sun) */}
      <div className="fixed top-5 right-6 z-20 flex items-center gap-2">
        <button
          type="button"
          onClick={onToggleLang}
          title={isVi ? 'Switch to English' : 'Chuyển sang Tiếng Việt'}
          className={`p-2 rounded-full transition ${
            isDark
              ? 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06]'
              : 'text-zinc-500 hover:text-zinc-900 hover:bg-black/[0.06]'
          }`}
        >
          <Globe className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={onToggleTheme}
          title="Toggle Light / Dark theme"
          className={`p-2 rounded-full transition ${
            isDark
              ? 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06]'
              : 'text-zinc-500 hover:text-zinc-900 hover:bg-black/[0.06]'
          }`}
        >
          {isDark ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4 text-amber-500" />}
        </button>
      </div>

      {/* Main Split Container */}
      <main className="relative z-10 w-full max-w-[1260px] mx-auto px-6 sm:px-10 lg:px-14 py-14">
        <div className="grid grid-cols-1 lg:grid-cols-12 items-center gap-12 lg:gap-10">
          {/* LEFT HERO SECTION */}
          <div className="lg:col-span-7 space-y-6">
            {/* Eyebrow badge */}
            <div className="flex items-center gap-3 flex-wrap">
              <span
                className={`inline-flex items-center px-3 py-1 rounded-full text-[10px] font-semibold tracking-[0.16em] uppercase border ${
                  isDark
                    ? 'bg-[#251d3a]/80 text-[#c4b5fd] border-[#a78bfa]/20'
                    : 'bg-violet-100 text-violet-700 border-violet-200'
                }`}
              >
                CS QUERY
              </span>
              <span
                className={`text-[10px] font-semibold tracking-[0.2em] uppercase ${
                  isDark ? 'text-zinc-400' : 'text-zinc-500'
                }`}
              >
                PLATFORM
              </span>
              {publicInfo && !publicInfo.isExamOpen && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/15 text-amber-400 border border-amber-500/30">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                  {isVi ? 'Phòng thi đang tạm đóng' : 'Exam room closed'}
                </span>
              )}
            </div>

            {/* Headline */}
            <div className="space-y-3.5 max-w-xl">
              <h1 className="text-3xl sm:text-4xl lg:text-[42px] font-bold tracking-tight leading-[1.14]">
                {isVi
                  ? 'Nền tảng SQL dành cho giảng viên và sinh viên.'
                  : 'An SQL platform for instructors and students.'}
              </h1>
              <p className={`text-sm sm:text-[15px] leading-relaxed ${isDark ? 'text-zinc-400' : 'text-zinc-600'}`}>
                {isVi
                  ? 'Không gian hiện đại, mượt mà để học tập, thực hành và thi cơ sở dữ liệu cùng nhau.'
                  : 'A seamless, modern space to learn, practice, and ship database skills together.'}
              </p>
            </div>

            {/* 3 Glass Stat Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 pt-2 max-w-xl">
              {statCards.map((card) => (
                <div
                  key={card.label}
                  className={`rounded-xl px-4 py-3.5 border backdrop-blur-md transition ${
                    isDark
                      ? 'border-white/[0.08] bg-white/[0.025] hover:border-white/[0.14]'
                      : 'border-zinc-200/90 bg-white/75 shadow-xs hover:border-violet-300'
                  }`}
                >
                  <div
                    className={`text-[10px] font-semibold tracking-[0.14em] uppercase ${
                      isDark ? 'text-zinc-400' : 'text-zinc-500'
                    }`}
                  >
                    {card.label}
                  </div>
                  <div className="text-xl font-bold tracking-tight mt-1">{card.value}</div>
                  <div className={`text-[11px] mt-0.5 ${isDark ? 'text-zinc-500' : 'text-zinc-500'}`}>{card.sub}</div>
                </div>
              ))}
            </div>
          </div>

          {/* RIGHT LOGIN CARD */}
          <div className="lg:col-span-5 flex justify-center lg:justify-end">
            <form
              onSubmit={handleSubmit}
              className={`w-full max-w-[392px] rounded-2xl border p-7 sm:p-8 backdrop-blur-xl space-y-6 ${
                isDark
                  ? 'border-white/[0.08] bg-[#121218]/90 shadow-[0_24px_80px_rgba(0,0,0,0.65)]'
                  : 'border-zinc-200/90 bg-white/92 shadow-[0_20px_60px_rgba(79,70,229,0.10)]'
              }`}
            >
              {/* Centered App Icon & Title */}
              <div className="text-center space-y-3.5">
                <GlowingAppIcon />
                <h2 className="text-lg font-semibold tracking-tight">
                  {isVi ? 'Chào mừng trở lại' : 'Welcome back'}
                </h2>
              </div>

              {/* Alerts */}
              {notice && (
                <div className="p-3 rounded-xl border border-amber-500/35 bg-amber-500/10 text-amber-400 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{notice}</span>
                </div>
              )}

              {error && (
                <div className="p-3 rounded-xl border border-rose-500/35 bg-rose-500/10 text-rose-400 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {/* Form Fields */}
              <div className="space-y-4">
                <div>
                  <label
                    className={`block text-xs font-medium mb-1.5 ${isDark ? 'text-zinc-200' : 'text-zinc-700'}`}
                  >
                    {isVi ? 'Email hoặc Tên đăng nhập (MSSV)' : 'Email or Username'}
                  </label>
                  <input
                    type="text"
                    autoFocus
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder={isVi ? '25520918 hoặc admin' : 'cs@query.dev'}
                    className={`w-full px-3.5 py-2.5 rounded-lg border text-sm outline-none transition ${
                      isDark
                        ? 'bg-[#17171f] border-white/[0.09] text-zinc-100 placeholder:text-zinc-500 focus:border-[#a78bfa]/70 focus:ring-2 focus:ring-[#a78bfa]/20'
                        : 'bg-zinc-50 border-zinc-200 text-zinc-900 placeholder:text-zinc-400 focus:border-violet-500 focus:ring-2 focus:ring-violet-500/15'
                    }`}
                  />
                  <p className={`text-[11px] mt-1.5 ${isDark ? 'text-zinc-500' : 'text-zinc-500'}`}>
                    {isVi ? 'Sử dụng tài khoản/MSSV được cấp để đăng nhập.' : 'Use your issued email to sign in.'}
                  </p>
                </div>

                <div>
                  <label
                    className={`block text-xs font-medium mb-1.5 ${isDark ? 'text-zinc-200' : 'text-zinc-700'}`}
                  >
                    {isVi ? 'Mật khẩu' : 'Password'}
                  </label>
                  <input
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className={`w-full px-3.5 py-2.5 rounded-lg border text-sm outline-none transition ${
                      isDark
                        ? 'bg-[#17171f] border-white/[0.09] text-zinc-100 placeholder:text-zinc-500 focus:border-[#a78bfa]/70 focus:ring-2 focus:ring-[#a78bfa]/20'
                        : 'bg-zinc-50 border-zinc-200 text-zinc-900 placeholder:text-zinc-400 focus:border-violet-500 focus:ring-2 focus:ring-violet-500/15'
                    }`}
                  />
                  <p className={`text-[11px] mt-1.5 ${isDark ? 'text-zinc-500' : 'text-zinc-500'}`}>
                    {isVi ? 'Nhập mật khẩu được cấp cho ca thi.' : 'Minimum 6 characters.'}
                  </p>
                </div>
              </div>

              {/* Primary Lavender Continue Button */}
              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 rounded-lg bg-[#a88bfa] hover:bg-[#b59cfc] active:scale-[0.99] text-[#120d1f] font-semibold text-sm transition disabled:opacity-60 inline-flex items-center justify-center gap-2 shadow-[0_6px_24px_rgba(168,139,250,0.28)]"
              >
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>
                  {loading
                    ? isVi
                      ? 'Đang đăng nhập...'
                      : 'Signing in...'
                    : isVi
                    ? 'Tiếp tục'
                    : 'Continue'}
                </span>
              </button>
            </form>
          </div>
        </div>
      </main>
    </div>
  );
}
