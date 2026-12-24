import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  Power,
  RefreshCw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Wifi,
  X,
} from 'lucide-react';
import { apiJson } from '../utils/api';

/**
 * Hình 8 (Trang 5): Browser confirmation popup
 * "This site is trying to open Safe Exam Browser."
 */
export function SebOpenDialog({
  open,
  launchInfo,
  launching,
  onConfirmOpen,
  onOpenRealSeb,
  onCancel,
}) {
  const [alwaysAllow, setAlwaysAllow] = useState(false);

  if (!open || !launchInfo) return null;

  const isSimulatedMode = launchInfo.sebExecutionMode === 'simulated' && Boolean(launchInfo.handoffToken);
  const hostDisplay = launchInfo.host || window.location.host;
  const originDisplay = launchInfo.origin || window.location.origin;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-[2px] p-4">
      <div className="w-full max-w-[470px] rounded-xl bg-[#202124] text-[#e8eaed] border border-[#3c4043] shadow-[0_24px_64px_rgba(0,0,0,0.65)] overflow-hidden font-sans">
        <div className="px-6 pt-5 pb-4 space-y-3.5">
          <h3 className="text-[17px] font-semibold tracking-[-0.01em] text-white">
            This site is trying to open Safe Exam Browser.
          </h3>

          <p className="text-[13px] text-[#bdc1c6] leading-relaxed">
            {originDisplay} wants to open this application.
          </p>

          <label className="flex items-start gap-2.5 text-[12.5px] text-[#bdc1c6] cursor-pointer select-none pt-0.5">
            <input
              type="checkbox"
              checked={alwaysAllow}
              onChange={(e) => setAlwaysAllow(e.target.checked)}
              className="mt-0.5 w-4 h-4 rounded border-[#5f6368] bg-transparent accent-[#8ab4f8]"
            />
            <span>
              Always allow <strong className="font-medium text-[#e8eaed]">{hostDisplay}</strong> to open links of this type in the associated app
            </span>
          </label>
        </div>

        <div className="px-6 pb-5 pt-2 flex items-center justify-end gap-2.5">
          <button
            type="button"
            disabled={launching}
            onClick={() => onConfirmOpen(alwaysAllow)}
            className="px-5 py-2 rounded-lg text-[13px] font-medium bg-[#35363a] hover:bg-[#43454a] text-[#e8eaed] border border-[#5f6368] transition inline-flex items-center gap-2 disabled:opacity-60"
          >
            {launching && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>Open</span>
          </button>
          <button
            type="button"
            disabled={launching}
            onClick={onCancel}
            className="px-5 py-2 rounded-lg text-[13px] font-medium bg-[#292a2d] hover:bg-[#35363a] text-[#8ab4f8] border border-[#3c4043] transition"
          >
            Cancel
          </button>
        </div>

        {/* Subtle footer for real SEB fallback / .seb download */}
        <div className="px-6 py-2.5 bg-[#17181b] border-t border-[#2f3136] flex items-center justify-between gap-2 flex-wrap text-[11px] text-[#9aa0a6]">
          <span>
            {isSimulatedMode
              ? 'Chế độ giả lập SEB đang bật (tự động đăng nhập trong trình duyệt)'
              : 'Đang dùng chế độ Safe Exam Browser thật (ứng dụng trên máy)'}
          </span>
          <div className="flex items-center gap-3">
            {isSimulatedMode && launchInfo.sebUrl && (
              <button
                type="button"
                onClick={onOpenRealSeb}
                className="text-[#8ab4f8] hover:underline inline-flex items-center gap-1"
              >
                <ExternalLink className="w-3 h-3" />
                <span>Mở SEB thật</span>
              </button>
            )}
            {launchInfo.configDownloadUrl && (
              <a
                href={launchInfo.configDownloadUrl}
                className="text-[#8ab4f8] hover:underline inline-flex items-center gap-1"
              >
                <Download className="w-3 h-3" />
                <span>Tải tệp .seb</span>
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Transition splash while SEB auto-logs in and authenticates the session (Trang 5 - Bước 3).
 */
export function SebTransitionOverlay({ open, examCode, message }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#0f1018]/95 backdrop-blur-md p-6 text-white">
      <div className="max-w-sm w-full rounded-2xl border border-white/10 bg-[#181926] p-7 text-center space-y-4 shadow-2xl">
        <div className="w-14 h-14 rounded-2xl bg-[#6d5ce7]/20 border border-[#a88bfa]/35 text-[#a88bfa] flex items-center justify-center mx-auto">
          <ShieldCheck className="w-7 h-7" />
        </div>
        <div className="space-y-1">
          <h3 className="text-base font-bold">Safe Exam Browser</h3>
          <p className="text-xs text-zinc-400">
            {message || `Đang xác thực phiên SEB & tự động đăng nhập vào Đề ${examCode || ''}...`}
          </p>
        </div>
        <div className="flex items-center justify-center gap-2 text-xs text-[#a88bfa] pt-1">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Vui lòng giữ nguyên cửa sổ</span>
        </div>
      </div>
    </div>
  );
}

/**
 * Trang 5: Modal tải Safe Exam Browser kèm phiên bản tối thiểu
 */
export function SebDownloadModal({ open, minWinVersion = '3.10.3', minMacVersion = '3.7.2', onClose }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4">
      <div className="max-w-lg w-full rounded-2xl border bg-[hsl(var(--card))] shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b flex items-center justify-between">
          <div className="flex items-center gap-2 font-semibold text-sm">
            <Shield className="w-4 h-4 text-[hsl(var(--primary))]" />
            <span>Tải Safe Exam Browser (SEB)</span>
          </div>
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-[hsl(var(--muted))]">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 space-y-4 text-xs">
          <div className="p-3.5 rounded-xl border border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-300 space-y-1">
            <div className="font-semibold">Phiên bản SEB tối thiểu</div>
            <p className="text-[11.5px] leading-relaxed text-[hsl(var(--foreground)/0.85)]">
              Theo cấu hình hiện tại của CS Query, phiên bản SEB tối thiểu là{' '}
              <strong className="font-mono">{minWinVersion}</strong> trên Windows và{' '}
              <strong className="font-mono">{minMacVersion}</strong> trên macOS. Hãy cài đặt hoặc cập nhật trước ngày thi.
            </p>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <a
              href="https://safeexambrowser.org/download_en.html#Windows"
              target="_blank"
              rel="noreferrer"
              className="p-4 rounded-xl border hover:border-[hsl(var(--primary))] bg-[hsl(var(--background)/0.5)] transition space-y-1.5"
            >
              <div className="font-semibold text-sm flex items-center justify-between">
                <span>SEB cho Windows</span>
                <ExternalLink className="w-3.5 h-3.5 text-[hsl(var(--muted-foreground))]" />
              </div>
              <p className="text-[11px] text-[hsl(var(--muted-foreground))]">
                Windows 10 / 11 (64-bit) • Tối thiểu v{minWinVersion}
              </p>
            </a>

            <a
              href="https://safeexambrowser.org/download_en.html#macOS"
              target="_blank"
              rel="noreferrer"
              className="p-4 rounded-xl border hover:border-[hsl(var(--primary))] bg-[hsl(var(--background)/0.5)] transition space-y-1.5"
            >
              <div className="font-semibold text-sm flex items-center justify-between">
                <span>SEB cho macOS</span>
                <ExternalLink className="w-3.5 h-3.5 text-[hsl(var(--muted-foreground))]" />
              </div>
              <p className="text-[11px] text-[hsl(var(--muted-foreground))]">
                macOS 12+ (Apple Silicon / Intel) • Tối thiểu v{minMacVersion}
              </p>
            </a>
          </div>

          <ol className="list-decimal list-inside space-y-1 text-[hsl(var(--muted-foreground))] leading-relaxed">
            <li>Tải và cài đặt bản Safe Exam Browser phù hợp với máy tính của bạn.</li>
            <li>Quay lại trang chi tiết bài thi này trên trình duyệt thường.</li>
            <li>Bấm nút <strong>Mở bằng Safe Exam Browser</strong> rồi chọn <strong>Open</strong> khi trình duyệt hỏi xác nhận.</li>
          </ol>
        </div>
        <div className="px-5 py-3 border-t flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] text-xs font-semibold"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Trang 14: Xác nhận thoát Safe Exam Browser sau khi nộp bài (KHÔNG cần mật khẩu)
 */
export function SebQuitConfirmModal({ open, exiting, hasDownloadedReminder = true, onConfirm, onCancel }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4">
      <div className="max-w-md w-full rounded-2xl border bg-[hsl(var(--card))] p-6 space-y-4 shadow-2xl">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center shrink-0">
            <LogOut className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <h3 className="font-bold text-sm">Thoát Safe Exam Browser?</h3>
            <p className="text-xs text-[hsl(var(--muted-foreground))] leading-relaxed">
              Phiên thi đã được xác nhận hợp lệ để thoát — ở bước này bạn <strong>không cần nhập mật khẩu thoát</strong>.
            </p>
          </div>
        </div>

        {hasDownloadedReminder && (
          <div className="p-3 rounded-xl border border-amber-500/30 bg-amber-500/10 text-[11.5px] text-amber-800 dark:text-amber-300 leading-relaxed">
            Lưu ý: Nếu cần lưu bản bài làm (<code>.sql</code> / <code>.zip</code>), hãy tải ngay trong SEB trước khi thoát vì trình duyệt thường có thể không có dữ liệu đã lưu trong SEB.
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={exiting}
            onClick={onCancel}
            className="px-4 py-2 rounded-xl border text-xs font-medium hover:bg-[hsl(var(--muted))]"
          >
            Ở lại SEB
          </button>
          <button
            type="button"
            disabled={exiting}
            onClick={onConfirm}
            className="px-4 py-2 rounded-xl bg-rose-500 hover:bg-rose-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60"
          >
            {exiting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Power className="w-3.5 h-3.5" />}
            <span>Thoát Safe Exam Browser</span>
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Trang 14 & 16: Popup yêu cầu mật khẩu thoát SEB khi cố thoát trước khi nộp bài
 */
export function SebQuitPasswordModal({ open, onSuccess, onCancel }) {
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setPassword('');
      setError('');
    }
  }, [open]);

  if (!open) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!password.trim()) {
      setError('Vui lòng nhập mật khẩu thoát SEB.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const res = await apiJson('/api/seb/verify-quit-password', {
        method: 'POST',
        body: JSON.stringify({ password: password.trim() }),
      });
      if (!res.ok) {
        setError(res.error || 'Mật khẩu thoát SEB không chính xác.');
        return;
      }
      onSuccess?.();
    } catch (err) {
      setError(err.message || 'Lỗi xác thực mật khẩu thoát.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[55] flex items-center justify-center bg-black/75 backdrop-blur-xs p-4">
      <form
        onSubmit={handleSubmit}
        className="max-w-md w-full rounded-2xl border bg-[hsl(var(--card))] p-6 space-y-4 shadow-2xl"
      >
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-400 flex items-center justify-center shrink-0">
            <KeyRound className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <h3 className="font-bold text-sm">SEB yêu cầu mật khẩu thoát</h3>
            <p className="text-xs text-[hsl(var(--muted-foreground))] leading-relaxed">
              Bạn đang đóng ứng dụng trực tiếp hoặc chưa nộp toàn bài. Nếu cần thoát trước khi nộp bài, hãy báo giám thị để được hỗ trợ.
            </p>
          </div>
        </div>

        <div className="p-3 rounded-xl border bg-[hsl(var(--muted)/0.3)] text-[11px] text-[hsl(var(--muted-foreground))]">
          Mật khẩu thoát do giảng viên đặt hoặc hệ thống tự tạo. <strong>Không nhập mật khẩu đăng nhập CS Query.</strong>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-medium block">Mật khẩu thoát SEB (Quit Password)</label>
          <input
            type="password"
            autoFocus
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Nhập mật khẩu thoát từ giám thị..."
            className="w-full px-3.5 py-2.5 rounded-xl border bg-[hsl(var(--background))] text-xs font-mono outline-none focus:border-[hsl(var(--primary))]"
          />
          {error && (
            <p className="text-[11.5px] text-rose-400 flex items-center gap-1.5 pt-0.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>{error}</span>
            </p>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-xl border text-xs font-medium hover:bg-[hsl(var(--muted))]"
          >
            Quay lại bài thi
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-black text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60"
          >
            {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>Xác nhận thoát</span>
          </button>
        </div>
      </form>
    </div>
  );
}

/**
 * Trang 16: Thông báo "Phiên SEB không còn hợp lệ"
 */
export function SebSessionInvalidModal({ open, message, onClose }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
      <div className="max-w-md w-full rounded-2xl border border-rose-500/35 bg-[hsl(var(--card))] p-6 space-y-4 shadow-2xl text-center">
        <div className="w-12 h-12 rounded-2xl bg-rose-500/15 text-rose-400 flex items-center justify-center mx-auto">
          <ShieldAlert className="w-6 h-6" />
        </div>
        <div className="space-y-1.5">
          <h3 className="font-bold text-base">Phiên SEB không còn hợp lệ</h3>
          <p className="text-xs text-[hsl(var(--muted-foreground))] leading-relaxed">
            {message || 'Bài đã mở ở phiên khác hoặc giảng viên đã đặt lại phiên. Vui lòng báo giám thị trước khi thoát, sau đó mở lại bài bằng SEB từ trang chi tiết trên trình duyệt thường.'}
          </p>
        </div>
        <button
          onClick={onClose}
          className="w-full px-4 py-2.5 rounded-xl bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] text-xs font-semibold"
        >
          Đã hiểu & Thoát phiên SEB
        </button>
      </div>
    </div>
  );
}

/**
 * Authentic Safe Exam Browser bottom taskbar (shown in simulated SEB mode).
 */
export function SebTaskbar({ sebSession, hasActiveAttempt, onRequestQuit }) {
  const [clock, setClock] = useState(() =>
    new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
  );

  useEffect(() => {
    const id = setInterval(() => {
      setClock(new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }));
    }, 15000);
    return () => clearInterval(id);
  }, []);

  if (!sebSession?.active || !sebSession?.simulated) return null;

  return (
    <div className="fixed bottom-0 inset-x-0 h-9 z-40 bg-[#14151e] border-t border-white/10 px-3 flex items-center justify-between text-[11px] text-zinc-300 select-none">
      <div className="flex items-center gap-2.5 min-w-0">
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#6d5ce7]/25 border border-[#a88bfa]/35 text-[#c4b5fd] font-semibold">
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>Safe Exam Browser</span>
        </span>
        <span className="hidden sm:inline font-mono text-[10.5px] text-zinc-400">
          v{sebSession.version || '3.10.3'}
        </span>
        <span className="inline-flex items-center gap-1 text-emerald-400 font-medium">
          <CheckCircle2 className="w-3 h-3" />
          <span className="hidden md:inline">Phiên SEB đã xác thực</span>
        </span>
        {sebSession.examCode && (
          <span className="px-1.5 py-0.5 rounded bg-white/5 text-zinc-300 font-mono text-[10.5px]">
            Đề {sebSession.examCode}
          </span>
        )}
      </div>

      <div className="flex items-center gap-3 shrink-0">
        <button
          type="button"
          onClick={() => window.location.reload()}
          title="Tải lại trang"
          className="p-1 rounded hover:bg-white/10 text-zinc-400 hover:text-white transition"
        >
          <RefreshCw className="w-3.5 h-3.5" />
        </button>
        <span className="inline-flex items-center gap-1 text-emerald-400" title="Kết nối ổn định">
          <Wifi className="w-3.5 h-3.5" />
        </span>
        <span className="font-mono text-zinc-300">{clock}</span>
        <button
          type="button"
          onClick={onRequestQuit}
          title={hasActiveAttempt ? 'Thoát SEB (yêu cầu mật khẩu giám thị)' : 'Thoát Safe Exam Browser'}
          className="inline-flex items-center gap-1 px-2 py-1 rounded bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-rose-300 font-medium transition"
        >
          {hasActiveAttempt ? <Lock className="w-3 h-3" /> : <Power className="w-3 h-3" />}
          <span className="hidden sm:inline">Thoát SEB</span>
        </button>
      </div>
    </div>
  );
}
