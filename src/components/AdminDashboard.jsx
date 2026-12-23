import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Clock,
  Database,
  Download,
  Eye,
  Flame,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Settings,
  Shield,
  Shuffle,
  Trash2,
  Unlock,
  Upload,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { EXAMS } from '../data/exams';
import { apiJson, getAuthToken } from '../utils/api';

const EXAM_CODES = EXAMS.map((e) => e.code);

export default function AdminDashboard({ onSettingsUpdated }) {
  const [tab, setTab] = useState('overview'); // 'overview' | 'users' | 'attempts' | 'databases'
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState(null);

  // Data states
  const [overview, setOverview] = useState(null);
  const [settingsForm, setSettingsForm] = useState(null);
  const [savingSettings, setSavingSettings] = useState(false);
  const [users, setUsers] = useState([]);
  const [attempts, setAttempts] = useState([]);
  const [databases, setDatabases] = useState([]);

  // Filters
  const [userSearch, setUserSearch] = useState('');
  const [attemptSearch, setAttemptSearch] = useState('');
  const [attemptExamFilter, setAttemptExamFilter] = useState('');
  const [attemptStatusFilter, setAttemptStatusFilter] = useState('');

  // Modals
  const [showCreateUser, setShowCreateUser] = useState(false);
  const [createForm, setCreateForm] = useState({ username: '', fullName: '', password: '', assignedExamCode: '' });
  const [showBulkModal, setShowBulkModal] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [bulkExamCode, setBulkExamCode] = useState('');
  const [bulkRandomExam, setBulkRandomExam] = useState(false);
  const [bulkResult, setBulkResult] = useState(null);
  const [recentCreatedCreds, setRecentCreatedCreds] = useState([]);

  const [selectedAttemptDetail, setSelectedAttemptDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [dbActionBusy, setDbActionBusy] = useState(false);
  const [limitDrafts, setLimitDrafts] = useState({});
  const [bulkGrantAmount, setBulkGrantAmount] = useState('1');
  const [showShuffleModal, setShowShuffleModal] = useState(false);
  const [shufflePool, setShufflePool] = useState(['25101', '25102']);
  const [shuffleOnlyUnassigned, setShuffleOnlyUnassigned] = useState(false);
  const [shuffling, setShuffling] = useState(false);
  const [schedulerStatus, setSchedulerStatus] = useState(null);
  const [runningAutoAssignNow, setRunningAutoAssignNow] = useState(false);

  const showToast = useCallback((text, type = 'success') => {
    setToast({ text, type });
    setTimeout(() => setToast(null), 3200);
  }, []);

  const loadOverview = useCallback(async () => {
    const res = await apiJson('/api/admin/overview');
    if (res.ok) {
      setOverview(res);
      setSettingsForm(res.settings);
      if (res.scheduler) setSchedulerStatus(res.scheduler);
      setDatabases(res.sqlStatus?.databases || []);
      onSettingsUpdated?.(res.settings);
    }
  }, [onSettingsUpdated]);

  const loadUsers = useCallback(async () => {
    const res = await apiJson('/api/admin/users');
    if (res.ok) {
      setUsers(res.users || []);
      setLimitDrafts({});
    }
  }, []);

  const loadAttempts = useCallback(async () => {
    const params = new URLSearchParams();
    if (attemptExamFilter) params.set('examCode', attemptExamFilter);
    if (attemptStatusFilter) params.set('status', attemptStatusFilter);
    if (attemptSearch.trim()) params.set('search', attemptSearch.trim());
    const res = await apiJson(`/api/admin/attempts?${params.toString()}`);
    if (res.ok) setAttempts(res.attempts || []);
  }, [attemptExamFilter, attemptStatusFilter, attemptSearch]);

  const refreshAll = useCallback(async () => {
    setLoading(true);
    try {
      await Promise.all([loadOverview(), loadUsers(), loadAttempts()]);
    } finally {
      setLoading(false);
    }
  }, [loadOverview, loadUsers, loadAttempts]);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  useEffect(() => {
    if (tab === 'attempts') {
      loadAttempts();
    }
  }, [tab, loadAttempts]);

  // --- Handlers ---

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    if (!settingsForm) return;
    setSavingSettings(true);
    try {
      const payload = {
        ...settingsForm,
        durationMinutes: Number(settingsForm.durationMinutes) || 75,
        maxViolations: Number(settingsForm.maxViolations) || 3,
        dailyAttemptLimit:
          settingsForm.dailyAttemptLimit === '' || settingsForm.dailyAttemptLimit === null
            ? 1
            : Math.max(0, Number(settingsForm.dailyAttemptLimit)),
      };
      const res = await apiJson('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        setSettingsForm(res.settings);
        if (res.scheduler) setSchedulerStatus(res.scheduler);
        onSettingsUpdated?.(res.settings);
        showToast('Đã lưu cấu hình phòng thi!');
        loadUsers();
      } else {
        showToast(res.error || 'Lỗi lưu cấu hình', 'error');
      }
    } finally {
      setSavingSettings(false);
    }
  };

  const handleRunAutoAssignNow = async () => {
    setRunningAutoAssignNow(true);
    try {
      const res = await apiJson('/api/admin/auto-assign/run-now', { method: 'POST' });
      if (res.ok) {
        if (res.status) setSchedulerStatus(res.status);
        const distText = Object.entries(res.distribution || {})
          .map(([k, v]) => `Đề ${k}: ${v}`)
          .join(', ');
        showToast(
          `Đã giao đề random cho ${res.updatedUsersCount} tài khoản (+${res.grantedAttempts} lượt)${distText ? ` — ${distText}` : ''}`
        );
        loadUsers();
        loadOverview();
      } else {
        showToast(res.error || 'Lỗi khi chạy giao đề tự động', 'error');
      }
    } finally {
      setRunningAutoAssignNow(false);
    }
  };

  const handleCreateUser = async (e) => {
    e.preventDefault();
    const res = await apiJson('/api/admin/users', {
      method: 'POST',
      body: JSON.stringify({
        username: createForm.username,
        fullName: createForm.fullName || createForm.username,
        password: createForm.password,
        assignedExamCode: createForm.assignedExamCode || null,
      }),
    });
    if (!res.ok) {
      showToast(res.error || 'Không thể tạo tài khoản', 'error');
      return;
    }
    setRecentCreatedCreds((prev) => [
      {
        username: res.user.username,
        fullName: res.user.fullName,
        password: res.plainPassword,
        assignedExamCode: res.user.assignedExamCode || '',
        dbName: res.user.dbName,
      },
      ...prev,
    ]);
    setCreateForm({ username: '', fullName: '', password: '', assignedExamCode: '' });
    setShowCreateUser(false);
    showToast(`Đã tạo tài khoản ${res.user.username} (MK: ${res.plainPassword})`);
    loadUsers();
    loadOverview();
  };

  const handleBulkImport = async () => {
    const lines = bulkText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) {
      showToast('Vui lòng nhập ít nhất 1 dòng danh sách sinh viên.', 'error');
      return;
    }

    const rows = lines.map((line) => {
      const parts = line.split(/[,;\t]+/).map((p) => p.trim());
      return {
        username: parts[0] || '',
        fullName: parts[1] || parts[0] || '',
        password: parts[2] || '',
        assignedExamCode: parts[3] || '',
      };
    });

    const res = await apiJson('/api/admin/users/bulk', {
      method: 'POST',
      body: JSON.stringify({
        rows,
        defaultExamCode: bulkExamCode || null,
        randomExamCodes: bulkRandomExam,
      }),
    });
    if (!res.ok) {
      showToast(res.error || 'Lỗi import danh sách', 'error');
      return;
    }

    setBulkResult(res);
    if (res.created?.length) {
      const creds = res.created.map((u) => ({
        username: u.username,
        fullName: u.fullName,
        password: u.plainPassword,
        assignedExamCode: u.assignedExamCode || '',
        dbName: u.dbName,
      }));
      setRecentCreatedCreds((prev) => [...creds, ...prev]);
    }
    showToast(`Đã tạo ${res.created?.length || 0} tài khoản (bỏ qua ${res.skipped?.length || 0}).`);
    loadUsers();
    loadOverview();
  };

  const downloadCredentialsCsv = (list) => {
    if (!list.length) return;
    const esc = (v) => {
      const s = String(v ?? '');
      return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const header = 'MSSV,HoTen,MatKhau,MaDe,DatabaseRieng';
    const rows = list.map((c) =>
      [c.username, c.fullName, c.password, c.assignedExamCode || 'TuDo', c.dbName].map(esc).join(',')
    );
    const blob = new Blob(['\uFEFF' + [header, ...rows].join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `TaiKhoan_ThiSinh_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleToggleActive = async (u) => {
    const res = await apiJson(`/api/admin/users/${u.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive: !u.isActive }),
    });
    if (res.ok) {
      showToast(u.isActive ? `Đã khóa tài khoản ${u.username}` : `Đã mở khóa tài khoản ${u.username}`);
      loadUsers();
    } else {
      showToast(res.error || 'Thao tác thất bại', 'error');
    }
  };

  const handleAssignExam = async (u, code) => {
    const res = await apiJson(`/api/admin/users/${u.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ assignedExamCode: code || null }),
    });
    if (res.ok) {
      showToast(`Đã cập nhật mã đề cho ${u.username}`);
      loadUsers();
    } else {
      showToast(res.error || 'Lỗi cập nhật mã đề', 'error');
    }
  };

  const handleResetPassword = async (u) => {
    const nextPw = window.prompt(`Nhập mật khẩu mới cho ${u.username} (${u.fullName}):`);
    if (!nextPw || !nextPw.trim()) return;
    const res = await apiJson(`/api/admin/users/${u.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ password: nextPw.trim() }),
    });
    if (res.ok) {
      showToast(`Đã đặt lại mật khẩu cho ${u.username}`);
    } else {
      showToast(res.error || 'Lỗi đổi mật khẩu', 'error');
    }
  };

  const handleKickUser = async (u) => {
    const res = await apiJson(`/api/admin/users/${u.id}/kick`, { method: 'POST' });
    if (res.ok) {
      showToast(`Đã đăng xuất tất cả phiên của ${u.username}`);
      loadUsers();
    }
  };

  const handleSetUserLimit = async (u, rawValue) => {
    const trimmed = String(rawValue ?? '').trim();
    if (trimmed === '') {
      setLimitDrafts((prev) => {
        const next = { ...prev };
        delete next[u.id];
        return next;
      });
      return;
    }
    const target = Math.round(Number(trimmed));
    if (!Number.isFinite(target) || target < 0 || target > 200) {
      showToast('Số lượt/ngày phải từ 0 đến 200.', 'error');
      setLimitDrafts((prev) => {
        const next = { ...prev };
        delete next[u.id];
        return next;
      });
      return;
    }
    const currentEffective = u.dailyQuota?.effectiveLimit ?? 1;
    if (target === currentEffective) {
      setLimitDrafts((prev) => {
        const next = { ...prev };
        delete next[u.id];
        return next;
      });
      return;
    }
    const res = await apiJson(`/api/admin/users/${u.id}/grant-attempts`, {
      method: 'POST',
      body: JSON.stringify({ targetLimit: target, amount: target - currentEffective }),
    });
    if (res.ok) {
      const q = res.dailyQuota;
      showToast(`Đã đặt giới hạn hôm nay của ${u.username}: ${q.usedToday}/${q.effectiveLimit} lượt`);
      await loadUsers();
    } else {
      showToast(res.error || 'Không thể cập nhật lượt làm bài', 'error');
    }
  };

  const handleGrantAttempts = async (u, amount) => {
    const res = await apiJson(`/api/admin/users/${u.id}/grant-attempts`, {
      method: 'POST',
      body: JSON.stringify({ amount }),
    });
    if (res.ok) {
      const q = res.dailyQuota;
      showToast(
        `Đã ${amount > 0 ? `cấp thêm +${amount}` : `giảm ${amount}`} lượt hôm nay cho ${u.username} (${q.usedToday}/${q.effectiveLimit || '∞'} lượt)`
      );
      loadUsers();
    } else {
      showToast(res.error || 'Không thể cập nhật lượt làm bài', 'error');
    }
  };

  const handleShuffleExams = async () => {
    if (shufflePool.length === 0) {
      showToast('Vui lòng chọn ít nhất 1 mã đề để trộn.', 'error');
      return;
    }
    setShuffling(true);
    try {
      const res = await apiJson('/api/admin/users/shuffle-exams', {
        method: 'POST',
        body: JSON.stringify({ examCodes: shufflePool, onlyUnassigned: shuffleOnlyUnassigned }),
      });
      if (res.ok) {
        const summary = Object.entries(res.distribution || {})
          .map(([k, v]) => `Đề ${k}: ${v}`)
          .join(', ');
        showToast(`Đã trộn & gán ngẫu nhiên đề cho ${res.updatedCount} thí sinh (${summary || 'không có thí sinh'})`);
        setShowShuffleModal(false);
        loadUsers();
      } else {
        showToast(res.error || 'Không thể trộn đề', 'error');
      }
    } finally {
      setShuffling(false);
    }
  };

  const handleGrantAllStudents = async () => {
    const amount = Number(String(bulkGrantAmount).trim());
    if (!Number.isFinite(amount) || amount === 0) {
      showToast('Số lượt phải là số nguyên khác 0.', 'error');
      return;
    }
    const res = await apiJson('/api/admin/users/grant-attempts-all', {
      method: 'POST',
      body: JSON.stringify({ amount }),
    });
    if (res.ok) {
      showToast(`Đã cấp ${amount > 0 ? `+${amount}` : amount} lượt hôm nay cho ${res.count} thí sinh.`);
      loadUsers();
    } else {
      showToast(res.error || 'Không thể cấp lượt hàng loạt', 'error');
    }
  };

  const handleResetUserDb = async (u) => {
    if (!window.confirm(`Xóa và tạo mới hoàn toàn CSDL ${u.dbName} của thí sinh ${u.username}?`)) return;
    const res = await apiJson(`/api/admin/users/${u.id}/reset-db`, { method: 'POST' });
    if (res.ok) {
      showToast(`Đã làm mới CSDL ${res.database}`);
      loadUsers();
      loadOverview();
    } else {
      showToast(res.error || 'Lỗi reset DB', 'error');
    }
  };

  const handleDeleteUser = async (u) => {
    if (!window.confirm(`Xóa vĩnh viễn tài khoản ${u.username}, toàn bộ lượt thi và CSDL ${u.dbName}?`)) return;
    const res = await apiJson(`/api/admin/users/${u.id}`, { method: 'DELETE' });
    if (res.ok) {
      showToast(`Đã xóa tài khoản ${u.username}`);
      loadUsers();
      loadOverview();
      loadAttempts();
    } else {
      showToast(res.error || 'Không thể xóa tài khoản', 'error');
    }
  };

  const handleViewAttempt = async (attemptId) => {
    setDetailLoading(true);
    try {
      const res = await apiJson(`/api/admin/attempts/${attemptId}`);
      if (res.ok) setSelectedAttemptDetail(res.attempt);
      else showToast(res.error || 'Không tải được chi tiết bài làm', 'error');
    } finally {
      setDetailLoading(false);
    }
  };

  const handleDeleteAttempt = async (attemptId) => {
    if (!window.confirm('Xóa lượt thi này khỏi bảng điểm? (Giúp thí sinh có thể thi lại nếu bật chế độ thi 1 lần)')) return;
    const res = await apiJson(`/api/admin/attempts/${attemptId}`, { method: 'DELETE' });
    if (res.ok) {
      showToast('Đã xóa lượt thi');
      loadAttempts();
      loadOverview();
      loadUsers();
    }
  };

  const handleExportScores = () => {
    const token = getAuthToken();
    const qs = new URLSearchParams({ token });
    if (attemptExamFilter) qs.set('examCode', attemptExamFilter);
    window.open(`/api/admin/export-scores?${qs.toString()}`, '_blank');
  };

  const handlePrewarmDbs = async () => {
    if (!window.confirm('Tạo sẵn 6 CSDL đáp án và tạo sẵn CSDL trống cho toàn bộ thí sinh đang hoạt động? (Nên chạy trước giờ thi 5-10 phút)')) return;
    setDbActionBusy(true);
    try {
      const res = await apiJson('/api/admin/databases/prewarm', { method: 'POST' });
      if (res.ok) {
        showToast(`Đã chuẩn bị sẵn ${res.preparedRefs?.length || 0} DB đáp án & ${res.preparedUsers?.length || 0} DB thí sinh!`);
        loadOverview();
        loadUsers();
      } else {
        showToast(res.error || 'Lỗi chuẩn bị DB', 'error');
      }
    } finally {
      setDbActionBusy(false);
    }
  };

  const handleCleanupDbs = async () => {
    if (!window.confirm('Xóa toàn bộ CSDL làm bài (CQ_U_*) trên SQL Server Docker để giải phóng RAM/ổ cứng? (Tài khoản và bảng điểm trong SQLite vẫn được giữ nguyên!)')) return;
    setDbActionBusy(true);
    try {
      const res = await apiJson('/api/admin/databases/cleanup', { method: 'POST' });
      if (res.ok) {
        showToast(`Đã dọn sạch ${res.count || 0} CSDL thí sinh trên SQL Server.`);
        loadOverview();
        loadUsers();
      } else {
        showToast(res.error || 'Lỗi dọn dẹp DB', 'error');
      }
    } finally {
      setDbActionBusy(false);
    }
  };

  const filteredUsers = users.filter((u) => {
    if (!userSearch.trim()) return true;
    const q = userSearch.trim().toLowerCase();
    return (
      u.username.toLowerCase().includes(q) ||
      u.fullName.toLowerCase().includes(q) ||
      u.dbName.toLowerCase().includes(q)
    );
  });

  const stats = overview?.stats || {};

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2.5">
            <Shield className="w-6 h-6 text-[hsl(var(--primary))]" />
            <span>Quản trị kỳ thi (Admin)</span>
          </h1>
          <p className="text-xs text-[hsl(var(--muted-foreground))] mt-1">
            Quản lý tài khoản thí sinh (SQLite), cơ sở dữ liệu cô lập (SQL Server Docker), phòng thi & bảng điểm
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={handleExportScores}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border bg-[hsl(var(--card))] hover:bg-[hsl(var(--muted))] text-xs font-semibold transition"
          >
            <Download className="w-3.5 h-3.5 text-emerald-400" />
            <span>Xuất bảng điểm CSV</span>
          </button>
          <button
            onClick={refreshAll}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] text-xs font-semibold hover:opacity-90 disabled:opacity-50 transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Làm mới</span>
          </button>
        </div>
      </div>

      {/* Toast */}
      {toast && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-medium flex items-center justify-between ${
            toast.type === 'error'
              ? 'border-rose-500/35 bg-rose-500/10 text-rose-400'
              : 'border-emerald-500/35 bg-emerald-500/10 text-emerald-400'
          }`}
        >
          <span>{toast.text}</span>
          <button onClick={() => setToast(null)}>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex items-center gap-1.5 border-b pb-2 overflow-x-auto">
        {[
          { id: 'overview', label: 'Tổng quan & Phòng thi', icon: Settings },
          { id: 'users', label: `Tài khoản thí sinh (${users.filter((u) => u.role === 'student').length})`, icon: Users },
          { id: 'attempts', label: `Bài thi & Điểm (${attempts.length})`, icon: ClipboardList },
          { id: 'databases', label: `SQL Server DB (${overview?.sqlStatus?.userDbCount ?? 0})`, icon: Database },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition shrink-0 ${
                active
                  ? 'bg-[hsl(var(--primary)/0.14)] text-[hsl(var(--primary))] border border-[hsl(var(--primary)/0.3)]'
                  : 'text-[hsl(var(--muted-foreground))] hover:bg-[hsl(var(--muted))] hover:text-[hsl(var(--foreground))]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* ==================== TAB 1: OVERVIEW & SETTINGS ==================== */}
      {tab === 'overview' && (
        <div className="space-y-6">
          {/* KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
            {[
              { label: 'Tổng thí sinh', value: stats.totalStudents ?? 0, sub: `${stats.activeStudents ?? 0} đang mở`, color: 'text-sky-400' },
              { label: 'Đang online', value: stats.onlineSessions ?? 0, sub: 'phiên hoạt động', color: 'text-emerald-400' },
              { label: 'Đang làm bài', value: stats.inProgressAttempts ?? 0, sub: 'lượt đang thi', color: 'text-amber-400' },
              { label: 'Đã nộp bài', value: stats.submittedAttempts ?? 0, sub: 'lượt hoàn thành', color: 'text-violet-400' },
              { label: 'Điểm trung bình', value: `${stats.averageScore ?? 0}/10`, sub: 'các bài đã nộp', color: 'text-rose-400' },
            ].map((k) => (
              <div key={k.label} className="rounded-xl border bg-[hsl(var(--card))] p-4 space-y-1.5">
                <div className="text-[11px] text-[hsl(var(--muted-foreground))]">{k.label}</div>
                <div className={`text-2xl font-bold font-mono ${k.color}`}>{k.value}</div>
                <div className="text-[10px] text-[hsl(var(--muted-foreground))]">{k.sub}</div>
              </div>
            ))}
          </div>

          {/* Exam Settings Form */}
          {settingsForm && (
            <form onSubmit={handleSaveSettings} className="rounded-2xl border bg-[hsl(var(--card))] p-5 space-y-5">
              <div className="flex items-center justify-between flex-wrap gap-2 border-b pb-3.5">
                <div>
                  <h2 className="font-bold text-sm">Cấu hình ca thi & Quy chế phòng thi</h2>
                  <p className="text-xs text-[hsl(var(--muted-foreground))]">
                    Thay đổi có hiệu lực ngay lập tức với tất cả thí sinh
                  </p>
                </div>
                <button
                  type="submit"
                  disabled={savingSettings}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] text-xs font-semibold hover:opacity-90 disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{savingSettings ? 'Đang lưu...' : 'Lưu cấu hình'}</span>
                </button>
              </div>

              <div className="grid md:grid-cols-2 gap-4 text-xs">
                <div className="space-y-1.5 md:col-span-2">
                  <label className="font-semibold block">Tên kỳ thi hiển thị ở trang đăng nhập</label>
                  <input
                    type="text"
                    value={settingsForm.contestTitle}
                    onChange={(e) => setSettingsForm((s) => ({ ...s, contestTitle: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border bg-[hsl(var(--background))] outline-none focus:border-[hsl(var(--primary))]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="font-semibold block">Thời lượng làm bài (phút)</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={5}
                      max={240}
                      value={settingsForm.durationMinutes}
                      onChange={(e) =>
                        setSettingsForm((s) => ({
                          ...s,
                          durationMinutes: e.target.value === '' ? '' : Number(e.target.value),
                        }))
                      }
                      className="w-28 px-3 py-2 rounded-xl border bg-[hsl(var(--background))] font-mono outline-none focus:border-[hsl(var(--primary))]"
                    />
                    {[45, 75, 90].map((m) => (
                      <button
                        type="button"
                        key={m}
                        onClick={() => setSettingsForm((s) => ({ ...s, durationMinutes: m }))}
                        className={`px-3 py-2 rounded-xl border font-mono transition ${
                          Number(settingsForm.durationMinutes) === m
                            ? 'border-[hsl(var(--primary))] bg-[hsl(var(--primary)/0.14)] text-[hsl(var(--primary))] font-semibold'
                            : 'hover:bg-[hsl(var(--muted))]'
                        }`}
                      >
                        {m} phút
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="font-semibold block">Số lần cảnh báo tối đa (thoát fullscreen / đổi tab)</label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={settingsForm.maxViolations}
                    onChange={(e) =>
                      setSettingsForm((s) => ({
                        ...s,
                        maxViolations: e.target.value === '' ? '' : Number(e.target.value),
                      }))
                    }
                    className="w-28 px-3 py-2 rounded-xl border bg-[hsl(var(--background))] font-mono outline-none focus:border-[hsl(var(--primary))]"
                  />
                </div>

                <div className="space-y-1.5 md:col-span-2">
                  <label className="font-semibold block">
                    Giới hạn số lượt làm bài mỗi ngày / thí sinh (mặc định 1 lượt; nhập 0 = không giới hạn)
                  </label>
                  <div className="flex items-center gap-2 flex-wrap">
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={settingsForm.dailyAttemptLimit ?? 1}
                      onChange={(e) =>
                        setSettingsForm((s) => ({
                          ...s,
                          dailyAttemptLimit: e.target.value === '' ? '' : Math.max(0, Number(e.target.value)),
                        }))
                      }
                      className="w-28 px-3 py-2 rounded-xl border bg-[hsl(var(--background))] font-mono outline-none focus:border-[hsl(var(--primary))]"
                    />
                    {[
                      { val: 1, label: '1 lượt/ngày' },
                      { val: 2, label: '2 lượt/ngày' },
                      { val: 3, label: '3 lượt/ngày' },
                      { val: 5, label: '5 lượt/ngày' },
                      { val: 0, label: 'Không giới hạn' },
                    ].map((opt) => (
                      <button
                        type="button"
                        key={opt.val}
                        onClick={() => setSettingsForm((s) => ({ ...s, dailyAttemptLimit: opt.val }))}
                        className={`px-3 py-2 rounded-xl border transition ${
                          Number(settingsForm.dailyAttemptLimit ?? 1) === opt.val
                            ? 'border-[hsl(var(--primary))] bg-[hsl(var(--primary)/0.14)] text-[hsl(var(--primary))] font-semibold'
                            : 'hover:bg-[hsl(var(--muted))]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  <p className="text-[11px] text-[hsl(var(--muted-foreground))]">
                    Tự động reset lúc 00:00 mỗi ngày (giờ Việt Nam). Admin có thể xem và cấp thêm lượt riêng cho từng thí sinh ở tab <strong>Tài khoản thí sinh</strong>.
                  </p>
                </div>

                {/* Global Exam Mode Selector (Admin-only control) */}
                <div className="space-y-2 md:col-span-2 pt-2 border-t">
                  <div>
                    <label className="font-semibold block">Chế độ làm bài áp dụng cho tất cả bài thi</label>
                    <p className="text-[11px] text-[hsl(var(--muted-foreground))] mt-0.5">
                      Admin chọn cố định cho toàn bộ ca thi; thí sinh chỉ bấm bắt đầu và vào thẳng chế độ này.
                    </p>
                  </div>
                  <div className="grid sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setSettingsForm((s) => ({ ...s, defaultExamMode: 'exam' }))}
                      className={`p-3.5 rounded-xl border text-left transition ${
                        (settingsForm.defaultExamMode || 'exam') === 'exam'
                          ? 'border-[hsl(var(--primary))] bg-[hsl(var(--primary)/0.12)]'
                          : 'bg-[hsl(var(--background)/0.4)] hover:bg-[hsl(var(--muted)/0.3)]'
                      }`}
                    >
                      <div className="font-semibold text-xs flex items-center justify-between">
                        <span>Chế độ Thi (Exam Mode)</span>
                        {(settingsForm.defaultExamMode || 'exam') === 'exam' && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] bg-[hsl(var(--primary)/0.2)] text-[hsl(var(--primary))]">
                            Đang chọn
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-[hsl(var(--muted-foreground))] mt-1">
                        Bắt buộc toàn màn hình (Fullscreen) + giám sát chuyển tab / rời cửa sổ.
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setSettingsForm((s) => ({ ...s, defaultExamMode: 'practice' }))}
                      className={`p-3.5 rounded-xl border text-left transition ${
                        settingsForm.defaultExamMode === 'practice'
                          ? 'border-[hsl(var(--primary))] bg-[hsl(var(--primary)/0.12)]'
                          : 'bg-[hsl(var(--background)/0.4)] hover:bg-[hsl(var(--muted)/0.3)]'
                      }`}
                    >
                      <div className="font-semibold text-xs flex items-center justify-between">
                        <span>Luyện tập tự do (Free Practice)</span>
                        {settingsForm.defaultExamMode === 'practice' && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] bg-[hsl(var(--primary)/0.2)] text-[hsl(var(--primary))]">
                            Đang chọn
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-[hsl(var(--muted-foreground))] mt-1">
                        Không khóa Fullscreen và không đếm vi phạm — phù hợp ôn tập trước kỳ thi.
                      </div>
                    </button>
                  </div>
                </div>

                {/* Safe Exam Browser (SEB) Configuration */}
                <div className="space-y-3 md:col-span-2 pt-3 border-t">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <div>
                      <label className="font-semibold flex items-center gap-1.5">
                        <Shield className="w-4 h-4 text-[#a88bfa]" />
                        <span>Cấu hình Safe Exam Browser (SEB)</span>
                      </label>
                      <p className="text-[11px] text-[hsl(var(--muted-foreground))] mt-0.5">
                        Thiết lập yêu cầu trình duyệt khóa thi SEB, phiên bản tối thiểu và mật khẩu thoát cho giám thị (theo quy trình thi thực hành chuẩn).
                      </p>
                    </div>
                  </div>

                  <div className="grid sm:grid-cols-3 gap-2.5">
                    {[
                      {
                        value: 'off',
                        title: 'Tắt SEB',
                        desc: 'Thi trực tiếp trên trình duyệt thường (Chrome / Edge / Firefox).',
                      },
                      {
                        value: 'recommended',
                        title: 'Khuyến nghị dùng SEB',
                        desc: 'Hiện khung mở SEB, nhưng vẫn cho phép vào bằng trình duyệt thường.',
                      },
                      {
                        value: 'required',
                        title: 'Bắt buộc dùng SEB',
                        desc: 'Khóa nút thi thường; thí sinh chỉ được mở qua Safe Exam Browser.',
                      },
                    ].map((item) => {
                      const active = (settingsForm.sebMode || 'off') === item.value;
                      return (
                        <button
                          key={item.value}
                          type="button"
                          onClick={() => setSettingsForm((s) => ({ ...s, sebMode: item.value }))}
                          className={`p-3 rounded-xl border text-left transition ${
                            active
                              ? 'border-[hsl(var(--primary))] bg-[hsl(var(--primary)/0.12)]'
                              : 'bg-[hsl(var(--background)/0.4)] hover:bg-[hsl(var(--muted)/0.3)]'
                          }`}
                        >
                          <div className="font-semibold text-xs flex items-center justify-between">
                            <span>{item.title}</span>
                            {active && (
                              <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-[hsl(var(--primary)/0.2)] text-[hsl(var(--primary))]">
                                Đang bật
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-[hsl(var(--muted-foreground))] mt-1">{item.desc}</div>
                        </button>
                      );
                    })}
                  </div>

                  {(settingsForm.sebMode || 'off') !== 'off' && (
                    <div className="rounded-xl border bg-[hsl(var(--background)/0.45)] p-4 space-y-3.5">
                      <div className="grid sm:grid-cols-2 gap-2.5">
                        {[
                          {
                            value: 'simulated',
                            title: 'Giả lập SEB trong trình duyệt (Thi thử / Demo)',
                            desc: 'Hiện popup xác nhận mở SEB, tự động đăng nhập, khung taskbar SEB & mật khẩu thoát mà không cần cài phần mềm SEB (vẫn có link mở SEB thật).',
                          },
                          {
                            value: 'real',
                            title: 'Ứng dụng Safe Exam Browser thật (sebs://)',
                            desc: 'Bắt buộc mở bằng ứng dụng SEB đã cài trên máy tính, kiểm tra User-Agent & phiên bản tối thiểu.',
                          },
                        ].map((modeOpt) => {
                          const active = (settingsForm.sebExecutionMode || 'simulated') === modeOpt.value;
                          return (
                            <button
                              key={modeOpt.value}
                              type="button"
                              onClick={() => setSettingsForm((s) => ({ ...s, sebExecutionMode: modeOpt.value }))}
                              className={`p-3 rounded-xl border text-left transition ${
                                active
                                  ? 'border-amber-500/60 bg-amber-500/10'
                                  : 'bg-[hsl(var(--card))] hover:bg-[hsl(var(--muted)/0.3)]'
                              }`}
                            >
                              <div className="font-semibold text-xs flex items-center justify-between gap-2">
                                <span>{modeOpt.title}</span>
                                {active && (
                                  <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-amber-500/20 text-amber-400 shrink-0">
                                    Đang dùng
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-[hsl(var(--muted-foreground))] mt-1">{modeOpt.desc}</div>
                            </button>
                          );
                        })}
                      </div>

                      <div className="grid sm:grid-cols-3 gap-3">
                        <div>
                          <label className="text-[11px] font-medium block mb-1">SEB tối thiểu (Windows)</label>
                          <input
                            value={settingsForm.sebMinWinVersion || '3.10.3'}
                            onChange={(e) => setSettingsForm((s) => ({ ...s, sebMinWinVersion: e.target.value }))}
                            placeholder="3.10.3"
                            className="w-full px-3 py-1.5 rounded-lg border bg-[hsl(var(--background))] font-mono text-xs outline-none focus:border-[hsl(var(--primary))]"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-medium block mb-1">SEB tối thiểu (macOS)</label>
                          <input
                            value={settingsForm.sebMinMacVersion || '3.7.2'}
                            onChange={(e) => setSettingsForm((s) => ({ ...s, sebMinMacVersion: e.target.value }))}
                            placeholder="3.7.2"
                            className="w-full px-3 py-1.5 rounded-lg border bg-[hsl(var(--background))] font-mono text-xs outline-none focus:border-[hsl(var(--primary))]"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-medium block mb-1">Mật khẩu thoát SEB (Giám thị)</label>
                          <div className="flex items-center gap-1.5">
                            <input
                              value={settingsForm.sebQuitPassword || ''}
                              onChange={(e) => setSettingsForm((s) => ({ ...s, sebQuitPassword: e.target.value }))}
                              placeholder="SEB@2026"
                              className="w-full px-3 py-1.5 rounded-lg border bg-[hsl(var(--background))] font-mono text-xs outline-none focus:border-[hsl(var(--primary))]"
                            />
                            <button
                              type="button"
                              title="Tạo mật khẩu ngẫu nhiên"
                              onClick={() => {
                                const rnd = `SEB@${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
                                setSettingsForm((s) => ({ ...s, sebQuitPassword: rnd }));
                              }}
                              className="p-1.5 rounded-lg border hover:bg-[hsl(var(--muted))] shrink-0"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Scheduled Auto-Assign Random Exam (node-cron) */}
                <div className="space-y-3 md:col-span-2 pt-3 border-t">
                  <div className="flex items-center justify-between flex-wrap gap-3">
                    <div>
                      <label className="font-semibold flex items-center gap-1.5">
                        <Clock className="w-4 h-4 text-sky-400" />
                        <span>Tự động giao đề ngẫu nhiên định kỳ (node-cron)</span>
                      </label>
                      <p className="text-[11px] text-[hsl(var(--muted-foreground))] mt-0.5">
                        Cứ sau mỗi chu kỳ giờ cố định (mặc định 2 tiếng), hệ thống tự động chọn đề random cho tất cả thí sinh đang hoạt động và cộng thêm lượt làm bài cho đợt đó.
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={runningAutoAssignNow}
                        onClick={handleRunAutoAssignNow}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-sky-500/40 bg-sky-500/10 hover:bg-sky-500/20 text-sky-400 text-[11px] font-semibold transition disabled:opacity-50"
                      >
                        {runningAutoAssignNow ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Shuffle className="w-3.5 h-3.5" />
                        )}
                        <span>Giao ngay 1 đợt</span>
                      </button>

                      <label
                        className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border cursor-pointer text-xs font-semibold transition ${
                          settingsForm.autoAssignEnabled
                            ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-400'
                            : 'bg-[hsl(var(--background)/0.5)] text-[hsl(var(--muted-foreground))]'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={Boolean(settingsForm.autoAssignEnabled)}
                          onChange={(e) =>
                            setSettingsForm((s) => ({ ...s, autoAssignEnabled: e.target.checked }))
                          }
                          className="accent-emerald-500 w-4 h-4"
                        />
                        <span>{settingsForm.autoAssignEnabled ? 'Đang bật' : 'Đang tắt'}</span>
                      </label>
                    </div>
                  </div>

                  {/* Live Cron Status Bar */}
                  {schedulerStatus && (
                    <div className="rounded-xl border bg-[hsl(var(--background)/0.45)] px-3.5 py-2.5 flex items-center justify-between flex-wrap gap-2 text-[11px]">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full font-semibold ${
                            schedulerStatus.enabled && schedulerStatus.running
                              ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                              : 'bg-zinc-500/15 text-zinc-400 border border-zinc-500/25'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              schedulerStatus.enabled && schedulerStatus.running ? 'bg-emerald-400 animate-pulse' : 'bg-zinc-400'
                            }`}
                          />
                          {schedulerStatus.enabled && schedulerStatus.running ? 'Cron đang hoạt động' : 'Cron đang tạm tắt'}
                        </span>
                        <span className="font-mono text-[hsl(var(--muted-foreground))]">
                          {schedulerStatus.cronExpression} ({schedulerStatus.timezone})
                        </span>
                      </div>
                      <div className="flex items-center gap-3 flex-wrap text-[hsl(var(--muted-foreground))]">
                        {schedulerStatus.nextRunAt && (
                          <span>
                            Đợt kế tiếp:{' '}
                            <strong className="text-[hsl(var(--foreground))]">
                              {new Date(schedulerStatus.nextRunAt).toLocaleString('vi-VN')}
                            </strong>
                          </span>
                        )}
                        {schedulerStatus.lastRunAt && (
                          <span>
                            Gần nhất:{' '}
                            <strong className="text-[hsl(var(--foreground))]">
                              {new Date(schedulerStatus.lastRunAt).toLocaleString('vi-VN')}
                            </strong>
                          </span>
                        )}
                      </div>
                    </div>
                  )}

                  <div className="rounded-xl border bg-[hsl(var(--background)/0.45)] p-4 space-y-3.5">
                    <div className="grid sm:grid-cols-3 gap-3">
                      <div>
                        <label className="text-[11px] font-medium block mb-1">Chu kỳ tự động giao đề</label>
                        <select
                          value={settingsForm.autoAssignIntervalHours || 2}
                          onChange={(e) =>
                            setSettingsForm((s) => ({ ...s, autoAssignIntervalHours: Number(e.target.value) }))
                          }
                          className="w-full px-3 py-1.5 rounded-lg border bg-[hsl(var(--background))] text-xs outline-none focus:border-[hsl(var(--primary))]"
                        >
                          {[1, 2, 3, 4, 6, 8, 12, 24].map((h) => (
                            <option key={h} value={h}>
                              Mỗi {h} tiếng {h === 2 ? '(mặc định)' : ''}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="text-[11px] font-medium block mb-1">Cộng thêm lượt làm bài / đợt</label>
                        <input
                          type="number"
                          min={0}
                          max={20}
                          value={settingsForm.autoAssignGrantAttempts ?? 1}
                          onChange={(e) =>
                            setSettingsForm((s) => ({ ...s, autoAssignGrantAttempts: Number(e.target.value) }))
                          }
                          className="w-full px-3 py-1.5 rounded-lg border bg-[hsl(var(--background))] font-mono text-xs outline-none focus:border-[hsl(var(--primary))]"
                        />
                      </div>

                      <div>
                        <label className="text-[11px] font-medium block mb-1">Kiểu random mã đề</label>
                        <select
                          value={settingsForm.autoAssignMode || 'per_student'}
                          onChange={(e) =>
                            setSettingsForm((s) => ({ ...s, autoAssignMode: e.target.value }))
                          }
                          className="w-full px-3 py-1.5 rounded-lg border bg-[hsl(var(--background))] text-xs outline-none focus:border-[hsl(var(--primary))]"
                        >
                          <option value="per_student">Mỗi thí sinh 1 đề random riêng</option>
                          <option value="same_for_all">Cùng 1 đề random cho tất cả</option>
                        </select>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <span className="text-[11px] font-medium">
                          Bộ đề nguồn dùng để random ({(settingsForm.autoAssignExamPool || []).length}/{EXAM_CODES.length})
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setSettingsForm((s) => ({ ...s, autoAssignExamPool: [...EXAM_CODES] }))
                            }
                            className="px-2 py-0.5 rounded border hover:bg-[hsl(var(--muted))] text-[10.5px]"
                          >
                            Tất cả
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setSettingsForm((s) => ({ ...s, autoAssignExamPool: ['25101', '25102'] }))
                            }
                            className="px-2 py-0.5 rounded border hover:bg-[hsl(var(--muted))] text-[10.5px]"
                          >
                            Chỉ 2025–2026
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {EXAMS.map((ex) => {
                          const pool = settingsForm.autoAssignExamPool || EXAM_CODES;
                          const checked = pool.includes(ex.code);
                          return (
                            <label
                              key={ex.code}
                              className={`px-2.5 py-1.5 rounded-lg border cursor-pointer inline-flex items-center gap-1.5 text-[11px] font-mono transition ${
                                checked
                                  ? 'border-sky-500/60 bg-sky-500/15 text-[hsl(var(--foreground))] font-semibold'
                                  : 'bg-[hsl(var(--card))] text-[hsl(var(--muted-foreground))]'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) => {
                                  setSettingsForm((s) => {
                                    const prev = s.autoAssignExamPool || [];
                                    const next = e.target.checked
                                      ? [...new Set([...prev, ex.code])]
                                      : prev.filter((c) => c !== ex.code);
                                    return { ...s, autoAssignExamPool: next };
                                  });
                                }}
                                className="accent-sky-500 w-3.5 h-3.5"
                              />
                              <span>{ex.code}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>

                    {schedulerStatus?.logs?.length > 0 && (
                      <div className="pt-2 border-t space-y-1.5">
                        <div className="text-[11px] font-semibold text-[hsl(var(--muted-foreground))]">
                          Lịch sử giao đề gần đây
                        </div>
                        <div className="max-h-32 overflow-y-auto space-y-1">
                          {schedulerStatus.logs.slice(0, 5).map((log) => (
                            <div
                              key={log.id}
                              className="px-2.5 py-1.5 rounded-lg bg-[hsl(var(--card))] border text-[11px] flex items-center justify-between gap-2 flex-wrap"
                            >
                              <div className="flex items-center gap-2 flex-wrap">
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                    log.triggerSource === 'cron'
                                      ? 'bg-emerald-500/15 text-emerald-400'
                                      : 'bg-sky-500/15 text-sky-400'
                                  }`}
                                >
                                  {log.triggerSource === 'cron' ? 'Tự động' : 'Thủ công'}
                                </span>
                                <span className="font-mono text-[hsl(var(--muted-foreground))]">
                                  {new Date(log.executedAt).toLocaleString('vi-VN')}
                                </span>
                                <span>
                                  <strong>{log.updatedUsersCount}</strong> TK • <strong>+{log.grantedAttempts}</strong> lượt
                                </span>
                              </div>
                              <span className="font-mono text-[10.5px] text-[hsl(var(--muted-foreground))]">
                                {Object.entries(log.distribution || {})
                                  .map(([k, v]) => `${k}:${v}`)
                                  .join(' · ') || '—'}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Allowed Exam Codes Picker */}
                <div className="space-y-2 md:col-span-2 pt-2 border-t">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <div>
                      <label className="font-semibold block">
                        Các mã đề được phép hiển thị cho thí sinh ({(settingsForm.allowedExamCodes || []).length}/{EXAM_CODES.length})
                      </label>
                      <p className="text-[11px] text-[hsl(var(--muted-foreground))] mt-0.5">
                        Thí sinh chưa phân công (Tự do) chỉ nhìn thấy các mã đề được bật bên dưới (Admin vẫn luôn thấy đủ {EXAM_CODES.length} đề). Nếu thí sinh đã được gán mã đề riêng và bật "Bắt buộc đúng mã đề phân công", thí sinh sẽ luôn thấy đúng duy nhất mã đề được gán (kể cả khi đề đó đang ẩn khỏi danh sách chung).
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSettingsForm((s) => ({ ...s, allowedExamCodes: [...EXAM_CODES] }))}
                        className="px-2.5 py-1 rounded-lg border hover:bg-[hsl(var(--muted))] text-[11px] font-medium"
                      >
                        Chọn tất cả
                      </button>
                      <button
                        type="button"
                        onClick={() => setSettingsForm((s) => ({ ...s, allowedExamCodes: [] }))}
                        className="px-2.5 py-1 rounded-lg border hover:bg-[hsl(var(--muted))] text-[11px] font-medium text-rose-400"
                      >
                        Ẩn tất cả
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {EXAMS.map((ex) => {
                      const currentList = settingsForm.allowedExamCodes || [];
                      const checked = currentList.includes(ex.code);
                      return (
                        <label
                          key={ex.code}
                          className={`px-3 py-2.5 rounded-xl border cursor-pointer flex items-center gap-2 transition ${
                            checked
                              ? 'border-[hsl(var(--primary))] bg-[hsl(var(--primary)/0.12)] text-[hsl(var(--foreground))] font-semibold'
                              : 'bg-[hsl(var(--background)/0.4)] text-[hsl(var(--muted-foreground))] hover:bg-[hsl(var(--muted)/0.3)]'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              setSettingsForm((s) => {
                                const prev = s.allowedExamCodes || [];
                                const next = e.target.checked
                                  ? [...new Set([...prev, ex.code])]
                                  : prev.filter((c) => c !== ex.code);
                                return { ...s, allowedExamCodes: next };
                              });
                            }}
                            className="accent-[hsl(var(--primary))] w-4 h-4"
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-mono">Đề {ex.code}</div>
                            <div className="text-[10px] text-[hsl(var(--muted-foreground))] truncate">{ex.logicalDb}</div>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs pt-1">
                {[
                  {
                    key: 'isExamOpen',
                    title: 'Mở phòng thi',
                    desc: 'Tắt để khóa nút bắt đầu làm bài của thí sinh ngoài khung giờ 75–90 phút.',
                  },
                  {
                    key: 'enforceAssignedExam',
                    title: 'Bắt buộc đúng mã đề phân công',
                    desc: 'Nếu thí sinh có mã đề phân công, chỉ được mở đúng mã đề đó.',
                  },
                  {
                    key: 'allowRetake',
                    title: 'Cho phép thi lại nhiều lần',
                    desc: 'Tắt để mỗi thí sinh chỉ nộp bài 1 lần/mã đề (mỗi lần làm lại vẫn xóa sạch DB cũ).',
                  },
                  {
                    key: 'singleSessionOnly',
                    title: 'Chống đăng nhập nhiều máy',
                    desc: 'Đăng nhập trên máy mới sẽ tự động đá phiên đăng nhập cũ.',
                  },
                ].map((opt) => (
                  <label
                    key={opt.key}
                    className={`p-3.5 rounded-xl border cursor-pointer flex items-start gap-3 transition ${
                      settingsForm[opt.key]
                        ? 'border-[hsl(var(--primary)/0.45)] bg-[hsl(var(--primary)/0.07)]'
                        : 'bg-[hsl(var(--background)/0.4)] hover:bg-[hsl(var(--muted)/0.3)]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(settingsForm[opt.key])}
                      onChange={(e) => setSettingsForm((s) => ({ ...s, [opt.key]: e.target.checked }))}
                      className="mt-0.5 accent-[hsl(var(--primary))] w-4 h-4"
                    />
                    <div>
                      <div className="font-semibold">{opt.title}</div>
                      <div className="text-[11px] text-[hsl(var(--muted-foreground))] mt-0.5">{opt.desc}</div>
                    </div>
                  </label>
                ))}
              </div>
            </form>
          )}
        </div>
      )}

      {/* ==================== TAB 2: USERS ==================== */}
      {tab === 'users' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-4 h-4 text-[hsl(var(--muted-foreground))] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Tìm theo MSSV, họ tên, tên DB..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border bg-[hsl(var(--card))] text-xs outline-none focus:border-[hsl(var(--primary))]"
              />
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {recentCreatedCreds.length > 0 && (
                <button
                  onClick={() => downloadCredentialsCsv(recentCreatedCreds)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 text-emerald-400 text-xs font-semibold hover:bg-emerald-500/20"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Tải CSV MK vừa tạo ({recentCreatedCreds.length})</span>
                </button>
              )}
              <div className="inline-flex items-center rounded-xl border border-amber-500/35 bg-amber-500/10 overflow-hidden">
                <input
                  type="number"
                  min={-50}
                  max={50}
                  value={bulkGrantAmount}
                  onChange={(e) => setBulkGrantAmount(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleGrantAllStudents();
                  }}
                  title="Số lượt muốn cộng thêm cho cả lớp hôm nay"
                  className="w-12 px-2 py-2 bg-transparent text-center font-mono text-xs font-semibold text-amber-400 outline-none border-r border-amber-500/30"
                />
                <button
                  onClick={handleGrantAllStudents}
                  className="inline-flex items-center gap-1 px-2.5 py-2 text-amber-400 hover:bg-amber-500/20 text-xs font-semibold transition"
                  title="Cộng số lượt này cho tất cả thí sinh đang mở"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>lượt cả lớp</span>
                </button>
              </div>
              <button
                onClick={() => setShowShuffleModal(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-violet-500/35 bg-violet-500/10 text-violet-400 hover:bg-violet-500/20 text-xs font-semibold"
                title="Chia đều & trộn ngẫu nhiên các mã đề đã chọn cho thí sinh (Ca 3)"
              >
                <Shuffle className="w-3.5 h-3.5" />
                <span>Trộn đề ngẫu nhiên</span>
              </button>
              <button
                onClick={() => {
                  setBulkResult(null);
                  setShowBulkModal(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border bg-[hsl(var(--card))] hover:bg-[hsl(var(--muted))] text-xs font-semibold"
              >
                <Upload className="w-3.5 h-3.5 text-sky-400" />
                <span>Import hàng loạt</span>
              </button>
              <button
                onClick={() => setShowCreateUser(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] text-xs font-semibold hover:opacity-90"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tạo tài khoản</span>
              </button>
            </div>
          </div>

          <div className="rounded-2xl border bg-[hsl(var(--card))] overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b bg-[hsl(var(--muted)/0.35)] text-[11px] text-[hsl(var(--muted-foreground))]">
                  <th className="px-4 py-3 font-semibold">MSSV / Tài khoản</th>
                  <th className="px-4 py-3 font-semibold">Họ tên</th>
                  <th className="px-4 py-3 font-semibold">Mã đề</th>
                  <th className="px-4 py-3 font-semibold">Lượt hôm nay</th>
                  <th className="px-4 py-3 font-semibold">CSDL riêng</th>
                  <th className="px-4 py-3 font-semibold">Trạng thái</th>
                  <th className="px-4 py-3 font-semibold">Điểm / Lượt</th>
                  <th className="px-4 py-3 font-semibold text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {filteredUsers.map((u) => (
                  <tr key={u.id} className="hover:bg-[hsl(var(--muted)/0.2)]">
                    <td className="px-4 py-3 font-mono font-semibold">
                      <div className="flex items-center gap-2">
                        <span>{u.username}</span>
                        {u.role === 'admin' && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-400 text-[10px]">ADMIN</span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3">{u.fullName}</td>
                    <td className="px-4 py-3">
                      {u.role === 'admin' ? (
                        <span className="text-[hsl(var(--muted-foreground))]">Tất cả</span>
                      ) : (
                        <select
                          value={u.assignedExamCode || ''}
                          onChange={(e) => handleAssignExam(u, e.target.value)}
                          className="px-2 py-1 rounded-lg border bg-[hsl(var(--background))] text-xs font-mono outline-none"
                        >
                          <option value="">Tự do</option>
                          {EXAM_CODES.map((c) => (
                            <option key={c} value={c}>
                              Đề {c}
                            </option>
                          ))}
                        </select>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {u.role === 'admin' ? (
                        <span className="text-[hsl(var(--muted-foreground))] font-mono text-[11px]">Không giới hạn</span>
                      ) : u.dailyQuota?.baseLimit === 0 ? (
                        <span className="px-2 py-0.5 rounded-md font-mono text-[11px] bg-[hsl(var(--muted))]">
                          {u.dailyQuota?.usedToday ?? 0} / ∞
                        </span>
                      ) : (
                        (() => {
                          const currentLim = u.dailyQuota?.effectiveLimit ?? 1;
                          const draftVal = limitDrafts[u.id] !== undefined ? limitDrafts[u.id] : String(currentLim);
                          const isDirty = limitDrafts[u.id] !== undefined && String(draftVal).trim() !== String(currentLim);
                          return (
                            <div className="flex items-center gap-1">
                              <span
                                className={`font-mono font-semibold text-xs ${
                                  u.dailyQuota?.isExhausted ? 'text-rose-400' : 'text-[hsl(var(--foreground))]'
                                }`}
                              >
                                {u.dailyQuota?.usedToday ?? 0} /
                              </span>
                              <button
                                type="button"
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => handleGrantAttempts(u, -1)}
                                disabled={currentLim <= 0}
                                title="Giảm 1 lượt hôm nay"
                                className="w-5 h-6 rounded-md border hover:bg-[hsl(var(--muted))] disabled:opacity-40 text-xs font-bold flex items-center justify-center"
                              >
                                −
                              </button>
                              <input
                                type="text"
                                inputMode="numeric"
                                value={draftVal}
                                onChange={(e) => {
                                  const cleaned = e.target.value.replace(/[^0-9]/g, '').slice(0, 3);
                                  setLimitDrafts((prev) => ({ ...prev, [u.id]: cleaned }));
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    handleSetUserLimit(u, draftVal);
                                  } else if (e.key === 'Escape') {
                                    setLimitDrafts((prev) => {
                                      const next = { ...prev };
                                      delete next[u.id];
                                      return next;
                                    });
                                  }
                                }}
                                title="Gõ số lượt cho phép hôm nay rồi nhấn Enter hoặc bấm Lưu"
                                className={`w-12 px-1.5 py-0.5 rounded-md border font-mono text-xs font-semibold text-center outline-none focus:border-[hsl(var(--primary))] ${
                                  u.dailyQuota?.isExhausted
                                    ? 'border-rose-500/45 bg-rose-500/10 text-rose-400'
                                    : 'bg-[hsl(var(--background))]'
                                }`}
                              />
                              <button
                                type="button"
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => handleGrantAttempts(u, 1)}
                                title="Cộng nhanh +1 lượt hôm nay"
                                className="w-5 h-6 rounded-md border border-emerald-500/35 bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20 text-xs font-bold flex items-center justify-center"
                              >
                                +
                              </button>
                              {isDirty && (
                                <button
                                  type="button"
                                  onClick={() => handleSetUserLimit(u, draftVal)}
                                  className="px-1.5 py-0.5 rounded-md bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] text-[10px] font-semibold hover:opacity-90"
                                >
                                  Lưu
                                </button>
                              )}
                            </div>
                          );
                        })()
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px]">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`w-2 h-2 rounded-full ${u.dbExists ? 'bg-emerald-400' : 'bg-zinc-500'}`}
                          title={u.dbExists ? 'Đã khởi tạo trên SQL Server' : 'Chưa tạo (sẽ tự tạo khi vào thi)'}
                        />
                        <span>{u.dbName}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                            u.isActive ? 'bg-emerald-500/15 text-emerald-400' : 'bg-rose-500/15 text-rose-400'
                          }`}
                        >
                          {u.isActive ? 'Mở' : 'Đã khóa'}
                        </span>
                        {u.activeSessions > 0 && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-sky-500/15 text-sky-400">
                            Online
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono">
                      {u.latestAttempt ? (
                        <div>
                          <span className="font-bold">{u.latestAttempt.totalScore}/10</span>
                          <span className="text-[10px] text-[hsl(var(--muted-foreground))] ml-1.5">
                            (Đề {u.latestAttempt.examCode} • {u.attemptsCount} lượt)
                          </span>
                        </div>
                      ) : (
                        <span className="text-[hsl(var(--muted-foreground))]">Chưa thi</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          onClick={() => handleResetPassword(u)}
                          title="Đặt lại mật khẩu"
                          className="p-1.5 rounded-lg border hover:bg-[hsl(var(--muted))]"
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleResetUserDb(u)}
                          title="Xóa & tạo mới DB của thí sinh này"
                          className="p-1.5 rounded-lg border hover:bg-[hsl(var(--muted))] text-sky-400"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                        {u.role !== 'admin' && (
                          <>
                            <button
                              onClick={() => handleKickUser(u)}
                              title="Đăng xuất phiên hiện tại"
                              className="p-1.5 rounded-lg border hover:bg-[hsl(var(--muted))] text-amber-400"
                            >
                              <LogOut className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleToggleActive(u)}
                              title={u.isActive ? 'Khóa tài khoản' : 'Mở khóa tài khoản'}
                              className="p-1.5 rounded-lg border hover:bg-[hsl(var(--muted))]"
                            >
                              {u.isActive ? <Lock className="w-3.5 h-3.5 text-rose-400" /> : <Unlock className="w-3.5 h-3.5 text-emerald-400" />}
                            </button>
                            <button
                              onClick={() => handleDeleteUser(u)}
                              title="Xóa tài khoản & DB"
                              className="p-1.5 rounded-lg border border-rose-500/30 hover:bg-rose-500/15 text-rose-400"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {filteredUsers.length === 0 && (
                  <tr>
                    <td colSpan={8} className="px-4 py-10 text-center text-[hsl(var(--muted-foreground))]">
                      Không tìm thấy tài khoản nào. Hãy bấm "Tạo tài khoản" hoặc "Import hàng loạt".
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ==================== TAB 3: ATTEMPTS & GRADES ==================== */}
      {tab === 'attempts' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[200px] max-w-xs">
              <Search className="w-4 h-4 text-[hsl(var(--muted-foreground))] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={attemptSearch}
                onChange={(e) => setAttemptSearch(e.target.value)}
                placeholder="Tìm MSSV hoặc họ tên..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border bg-[hsl(var(--card))] text-xs outline-none focus:border-[hsl(var(--primary))]"
              />
            </div>

            <select
              value={attemptExamFilter}
              onChange={(e) => setAttemptExamFilter(e.target.value)}
              className="px-3 py-2 rounded-xl border bg-[hsl(var(--card))] text-xs outline-none"
            >
              <option value="">Tất cả mã đề</option>
              {EXAM_CODES.map((c) => (
                <option key={c} value={c}>
                  Đề {c}
                </option>
              ))}
            </select>

            <select
              value={attemptStatusFilter}
              onChange={(e) => setAttemptStatusFilter(e.target.value)}
              className="px-3 py-2 rounded-xl border bg-[hsl(var(--card))] text-xs outline-none"
            >
              <option value="">Tất cả trạng thái</option>
              <option value="in_progress">Đang làm bài</option>
              <option value="submitted">Đã nộp</option>
              <option value="auto_submitted">Tự động nộp</option>
            </select>

            <button
              onClick={loadAttempts}
              className="px-3 py-2 rounded-xl border bg-[hsl(var(--card))] hover:bg-[hsl(var(--muted))] text-xs font-medium"
            >
              Lọc
            </button>
          </div>

          <div className="rounded-2xl border bg-[hsl(var(--card))] overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b bg-[hsl(var(--muted)/0.35)] text-[11px] text-[hsl(var(--muted-foreground))]">
                  <th className="px-4 py-3 font-semibold">MSSV</th>
                  <th className="px-4 py-3 font-semibold">Họ tên</th>
                  <th className="px-4 py-3 font-semibold">Mã đề</th>
                  <th className="px-4 py-3 font-semibold">Trạng thái</th>
                  <th className="px-4 py-3 font-semibold">Câu đạt</th>
                  <th className="px-4 py-3 font-semibold">Tổng điểm</th>
                  <th className="px-4 py-3 font-semibold">Vi phạm</th>
                  <th className="px-4 py-3 font-semibold">Thời gian</th>
                  <th className="px-4 py-3 font-semibold text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {attempts.map((a) => (
                  <tr key={a.id} className="hover:bg-[hsl(var(--muted)/0.2)]">
                    <td className="px-4 py-3 font-mono font-semibold">{a.username}</td>
                    <td className="px-4 py-3">{a.fullName}</td>
                    <td className="px-4 py-3 font-mono">
                      Đề {a.examCode}{' '}
                      <span className="text-[10px] text-[hsl(var(--muted-foreground))]">
                        ({a.mode === 'exam' ? 'Thi' : 'Luyện'})
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                          a.status === 'in_progress'
                            ? 'bg-amber-500/15 text-amber-400'
                            : a.status === 'auto_submitted'
                            ? 'bg-rose-500/15 text-rose-400'
                            : 'bg-emerald-500/15 text-emerald-400'
                        }`}
                      >
                        {a.status === 'in_progress'
                          ? 'Đang thi'
                          : a.status === 'auto_submitted'
                          ? 'Tự nộp'
                          : 'Đã nộp'}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono">
                      {a.passedQuestions}/{a.submittedQuestions} nộp
                    </td>
                    <td className="px-4 py-3 font-mono font-bold text-sm">
                      <span className={a.totalScore >= 5 ? 'text-emerald-400' : 'text-rose-400'}>
                        {a.totalScore}/{a.maxScore}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono">
                      {a.violationsCount > 0 ? (
                        <span className="inline-flex items-center gap-1 text-amber-400 font-semibold">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          {a.violationsCount}
                        </span>
                      ) : (
                        <span className="text-[hsl(var(--muted-foreground))]">0</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-[11px] font-mono text-[hsl(var(--muted-foreground))]">
                      <div>Bắt đầu: {new Date(a.startedAt).toLocaleTimeString('vi-VN')}</div>
                      {a.submittedAt && <div>Nộp: {new Date(a.submittedAt).toLocaleTimeString('vi-VN')}</div>}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          onClick={() => handleViewAttempt(a.id)}
                          disabled={detailLoading}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border hover:bg-[hsl(var(--muted))] font-medium"
                        >
                          <Eye className="w-3.5 h-3.5 text-sky-400" />
                          <span>Chi tiết</span>
                        </button>
                        <button
                          onClick={() => handleDeleteAttempt(a.id)}
                          title="Xóa lượt thi"
                          className="p-1.5 rounded-lg border border-rose-500/30 hover:bg-rose-500/15 text-rose-400"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {attempts.length === 0 && (
                  <tr>
                    <td colSpan={9} className="px-4 py-10 text-center text-[hsl(var(--muted-foreground))]">
                      Chưa có lượt thi nào phù hợp bộ lọc.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ==================== TAB 4: SQL SERVER DATABASES ==================== */}
      {tab === 'databases' && (
        <div className="space-y-4">
          <div className="rounded-2xl border bg-[hsl(var(--card))] p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Database className="w-4 h-4 text-[hsl(var(--primary))]" />
                <span className="font-bold text-sm">Quản trị SQL Server Docker & SQLite</span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                    overview?.sqlStatus?.ok
                      ? 'bg-emerald-500/15 text-emerald-400'
                      : 'bg-rose-500/15 text-rose-400'
                  }`}
                >
                  {overview?.sqlStatus?.ok ? 'SQL Server Online' : 'SQL Server Offline'}
                </span>
              </div>
              <p className="text-xs text-[hsl(var(--muted-foreground))]">
                SQLite lưu tài khoản & bảng điểm: <code className="font-mono">{overview?.sqliteDbPath}</code>
              </p>
              {overview?.sqlStatus?.error && (
                <p className="text-xs text-rose-400">Lỗi kết nối SQL Server: {overview.sqlStatus.error}</p>
              )}
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                onClick={handlePrewarmDbs}
                disabled={dbActionBusy}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-500/15 border border-sky-500/35 text-sky-400 hover:bg-sky-500/25 text-xs font-semibold disabled:opacity-50"
              >
                {dbActionBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Flame className="w-3.5 h-3.5" />}
                <span>Chuẩn bị sẵn DB trước giờ thi</span>
              </button>
              <button
                onClick={handleCleanupDbs}
                disabled={dbActionBusy}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-500/15 border border-rose-500/35 text-rose-400 hover:bg-rose-500/25 text-xs font-semibold disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Dọn sạch toàn bộ DB thí sinh (CQ_U_*)</span>
              </button>
            </div>
          </div>

          <div className="rounded-2xl border bg-[hsl(var(--card))] overflow-hidden">
            <div className="px-4 py-3 border-b bg-[hsl(var(--muted)/0.35)] text-xs font-semibold flex items-center justify-between">
              <span>Danh sách Database CS Query trên SQL Server ({databases.length})</span>
              <span className="text-[11px] font-normal text-[hsl(var(--muted-foreground))]">
                CQ_REF_* = DB đáp án chuẩn • CQ_U_* = DB cô lập của từng thí sinh
              </span>
            </div>
            <div className="divide-y max-h-[420px] overflow-y-auto text-xs">
              {databases.map((d) => (
                <div key={d.name} className="px-4 py-2.5 flex items-center justify-between font-mono">
                  <div className="flex items-center gap-2.5">
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                        d.name.startsWith('CQ_REF_')
                          ? 'bg-violet-500/15 text-violet-400'
                          : 'bg-emerald-500/15 text-emerald-400'
                      }`}
                    >
                      {d.name.startsWith('CQ_REF_') ? 'REF' : 'USER'}
                    </span>
                    <span>{d.name}</span>
                  </div>
                  <div className="flex items-center gap-3 text-[11px] text-[hsl(var(--muted-foreground))]">
                    <span>{d.state}</span>
                    <span>{new Date(d.createdAt).toLocaleString('vi-VN')}</span>
                  </div>
                </div>
              ))}
              {databases.length === 0 && (
                <div className="px-4 py-8 text-center text-[hsl(var(--muted-foreground))]">
                  Chưa có database nào trên SQL Server (hoặc SQL Server chưa chạy).
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL: SHUFFLE / RANDOM ASSIGN EXAMS ==================== */}
      {showShuffleModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-2xl border bg-[hsl(var(--card))] p-5 shadow-2xl space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm flex items-center gap-2">
                <Shuffle className="w-4 h-4 text-violet-400" />
                Trộn & phân bổ đề thi ngẫu nhiên
              </h3>
              <button onClick={() => setShowShuffleModal(false)} className="p-1 rounded hover:bg-[hsl(var(--muted))]">
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-[hsl(var(--muted-foreground))]">
              Chọn các mã đề muốn đưa vào bộ trộn. Hệ thống sẽ xáo trộn ngẫu nhiên và chia đều số lượng thí sinh vào từng mã đề.
            </p>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {EXAMS.map((ex) => {
                const checked = shufflePool.includes(ex.code);
                return (
                  <label
                    key={ex.code}
                    className={`px-2.5 py-2 rounded-xl border cursor-pointer flex items-center gap-2 transition ${
                      checked
                        ? 'border-violet-500 bg-violet-500/15 font-semibold'
                        : 'bg-[hsl(var(--background)/0.4)] hover:bg-[hsl(var(--muted)/0.3)]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) =>
                        setShufflePool((prev) =>
                          e.target.checked ? [...new Set([...prev, ex.code])] : prev.filter((c) => c !== ex.code)
                        )
                      }
                      className="accent-violet-500"
                    />
                    <div className="min-w-0">
                      <div className="font-mono text-[11px] truncate">{ex.code}</div>
                      <div className="text-[10px] text-[hsl(var(--muted-foreground))] truncate">{ex.logicalDb}</div>
                    </div>
                  </label>
                );
              })}
            </div>

            <label className="flex items-center gap-2 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={shuffleOnlyUnassigned}
                onChange={(e) => setShuffleOnlyUnassigned(e.target.checked)}
                className="accent-violet-500"
              />
              <span>Chỉ trộn cho các thí sinh chưa có mã đề (đang để Tự do)</span>
            </label>

            <div className="flex justify-end gap-2 pt-2 border-t">
              <button onClick={() => setShowShuffleModal(false)} className="px-3.5 py-2 rounded-xl border hover:bg-[hsl(var(--muted))]">
                Hủy
              </button>
              <button
                onClick={handleShuffleExams}
                disabled={shuffling || shufflePool.length === 0}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-violet-500 text-white font-semibold hover:bg-violet-600 disabled:opacity-50"
              >
                <Shuffle className="w-3.5 h-3.5" />
                <span>{shuffling ? 'Đang trộn...' : 'Trộn & Gán đề ngay'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL: CREATE SINGLE USER ==================== */}
      {showCreateUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <form
            onSubmit={handleCreateUser}
            className="w-full max-w-md rounded-2xl border bg-[hsl(var(--card))] p-5 shadow-2xl space-y-4 text-xs"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm">Tạo tài khoản thí sinh mới</h3>
              <button type="button" onClick={() => setShowCreateUser(false)} className="p-1 rounded hover:bg-[hsl(var(--muted))]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block font-semibold mb-1">MSSV / Tên đăng nhập *</label>
                <input
                  required
                  value={createForm.username}
                  onChange={(e) => setCreateForm((f) => ({ ...f, username: e.target.value }))}
                  placeholder="VD: 21520001"
                  className="w-full px-3 py-2 rounded-xl border bg-[hsl(var(--background))] outline-none focus:border-[hsl(var(--primary))]"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Họ và tên</label>
                <input
                  value={createForm.fullName}
                  onChange={(e) => setCreateForm((f) => ({ ...f, fullName: e.target.value }))}
                  placeholder="VD: Nguyễn Văn A"
                  className="w-full px-3 py-2 rounded-xl border bg-[hsl(var(--background))] outline-none focus:border-[hsl(var(--primary))]"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Mật khẩu (để trống sẽ tự sinh ngẫu nhiên 8 ký tự)</label>
                <input
                  value={createForm.password}
                  onChange={(e) => setCreateForm((f) => ({ ...f, password: e.target.value }))}
                  placeholder="Tự động sinh nếu để trống"
                  className="w-full px-3 py-2 rounded-xl border bg-[hsl(var(--background))] outline-none focus:border-[hsl(var(--primary))]"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Phân công mã đề</label>
                <select
                  value={createForm.assignedExamCode}
                  onChange={(e) => setCreateForm((f) => ({ ...f, assignedExamCode: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border bg-[hsl(var(--background))] outline-none"
                >
                  <option value="">Tự do chọn mã đề</option>
                  {EXAM_CODES.map((c) => (
                    <option key={c} value={c}>
                      Đề {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCreateUser(false)}
                className="px-3.5 py-2 rounded-xl border hover:bg-[hsl(var(--muted))]"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] font-semibold hover:opacity-90"
              >
                Tạo tài khoản
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ==================== MODAL: BULK IMPORT USERS ==================== */}
      {showBulkModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-2xl border bg-[hsl(var(--card))] shadow-2xl overflow-hidden text-xs">
            <div className="px-5 py-3.5 border-b flex items-center justify-between">
              <h3 className="font-bold text-sm">Import danh sách thí sinh hàng loạt</h3>
              <button onClick={() => setShowBulkModal(false)} className="p-1 rounded hover:bg-[hsl(var(--muted))]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 overflow-y-auto flex-1">
              <p className="text-[hsl(var(--muted-foreground))]">
                Mỗi dòng 1 thí sinh theo định dạng: <code className="px-1 py-0.5 rounded bg-[hsl(var(--muted))] font-mono">MSSV, Họ tên [, Mật khẩu] [, Mã đề]</code> (dấu phẩy, chấm phẩy hoặc copy trực tiếp từ Excel/Tab đều được). Nếu bỏ trống mật khẩu, hệ thống sẽ tự sinh ngẫu nhiên.
              </p>

              <textarea
                rows={7}
                value={bulkText}
                onChange={(e) => setBulkText(e.target.value)}
                placeholder={`21520001, Nguyễn Văn An\n21520002, Trần Thị Bình, 123456, 101\n21520003, Lê Hoàng Cường`}
                className="w-full p-3 rounded-xl border bg-[hsl(var(--background))] font-mono text-xs outline-none focus:border-[hsl(var(--primary))]"
              />

              <div className="flex flex-wrap items-center gap-4">
                <div className="flex items-center gap-2">
                  <span className="font-semibold">Mã đề mặc định:</span>
                  <select
                    value={bulkExamCode}
                    onChange={(e) => {
                      setBulkExamCode(e.target.value);
                      if (e.target.value) setBulkRandomExam(false);
                    }}
                    className="px-2.5 py-1.5 rounded-lg border bg-[hsl(var(--background))]"
                  >
                    <option value="">Tự do</option>
                    {EXAM_CODES.map((c) => (
                      <option key={c} value={c}>
                        Đề {c}
                      </option>
                    ))}
                  </select>
                </div>

                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={bulkRandomExam}
                    onChange={(e) => {
                      setBulkRandomExam(e.target.checked);
                      if (e.target.checked) setBulkExamCode('');
                    }}
                    className="accent-[hsl(var(--primary))]"
                  />
                  <span>Tự động chia đều {EXAM_CODES.length} mã đề</span>
                </label>
              </div>

              {bulkResult && (
                <div className="rounded-xl border p-3.5 space-y-2.5 bg-[hsl(var(--muted)/0.25)]">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-emerald-400">
                      Tạo thành công: {bulkResult.created?.length || 0} • Bỏ qua: {bulkResult.skipped?.length || 0}
                    </span>
                    {bulkResult.created?.length > 0 && (
                      <button
                        onClick={() =>
                          downloadCredentialsCsv(
                            bulkResult.created.map((u) => ({
                              username: u.username,
                              fullName: u.fullName,
                              password: u.plainPassword,
                              assignedExamCode: u.assignedExamCode || '',
                              dbName: u.dbName,
                            }))
                          )
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/20 text-emerald-400 font-semibold hover:bg-emerald-500/30"
                      >
                        <Download className="w-3.5 h-3.5" /> Tải CSV phát sinh viên
                      </button>
                    )}
                  </div>
                  {bulkResult.skipped?.length > 0 && (
                    <div className="text-[11px] text-amber-400 space-y-0.5 max-h-24 overflow-y-auto">
                      {bulkResult.skipped.map((s, i) => (
                        <div key={i}>
                          • {s.username}: {s.reason}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
            <div className="px-5 py-3 border-t flex justify-end gap-2">
              <button onClick={() => setShowBulkModal(false)} className="px-3.5 py-2 rounded-xl border hover:bg-[hsl(var(--muted))]">
                Đóng
              </button>
              <button
                onClick={handleBulkImport}
                className="px-4 py-2 rounded-xl bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] font-semibold hover:opacity-90"
              >
                Thực hiện Import
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL: ATTEMPT DETAIL ==================== */}
      {selectedAttemptDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4">
          <div className="w-full max-w-4xl max-h-[88vh] flex flex-col rounded-2xl border bg-[hsl(var(--card))] shadow-2xl overflow-hidden text-xs">
            <div className="px-5 py-3.5 border-b flex items-center justify-between">
              <div>
                <h3 className="font-bold text-sm">
                  Chi tiết bài thi — {selectedAttemptDetail.fullName} ({selectedAttemptDetail.username})
                </h3>
                <p className="text-[11px] text-[hsl(var(--muted-foreground))] font-mono mt-0.5">
                  Đề {selectedAttemptDetail.examCode} • Tổng điểm: {selectedAttemptDetail.totalScore}/{selectedAttemptDetail.maxScore} • Vi phạm: {selectedAttemptDetail.violationsCount} • DB: {selectedAttemptDetail.dbName}
                </p>
              </div>
              <button onClick={() => setSelectedAttemptDetail(null)} className="p-1.5 rounded-lg hover:bg-[hsl(var(--muted))]">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 flex-1">
              {selectedAttemptDetail.lockReason && (
                <div className="p-3 rounded-xl border bg-[hsl(var(--muted)/0.3)] flex items-center gap-2">
                  <Clock className="w-4 h-4 text-[hsl(var(--primary))]" />
                  <span>Ghi chú kết thúc: {selectedAttemptDetail.lockReason}</span>
                </div>
              )}

              {selectedAttemptDetail.violations?.length > 0 && (
                <div className="p-3.5 rounded-xl border border-amber-500/30 bg-amber-500/10 space-y-1.5">
                  <div className="font-semibold text-amber-400 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4" />
                    Lịch sử vi phạm ({selectedAttemptDetail.violations.length})
                  </div>
                  {selectedAttemptDetail.violations.map((v, idx) => (
                    <div key={idx} className="font-mono text-[11px] text-amber-300">
                      #{idx + 1} [{v.time}] — {v.reason}
                    </div>
                  ))}
                </div>
              )}

              <div className="space-y-3">
                <h4 className="font-bold text-xs uppercase tracking-wider text-[hsl(var(--muted-foreground))]">
                  Các câu đã nộp ({selectedAttemptDetail.submissions?.length || 0})
                </h4>
                {(selectedAttemptDetail.submissions || []).map((s) => (
                  <div key={s.id} className="rounded-xl border overflow-hidden">
                    <div className="px-3.5 py-2 bg-[hsl(var(--muted)/0.35)] flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        {s.passed ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                        ) : (
                          <XCircle className="w-4 h-4 text-rose-400" />
                        )}
                        <span className="font-bold">Câu {s.questionId}</span>
                        <span className="text-[11px] text-[hsl(var(--muted-foreground))]">{s.message}</span>
                      </div>
                      <span className="font-mono font-bold">
                        {s.score} điểm
                      </span>
                    </div>
                    <pre className="p-3 bg-[hsl(var(--background))] font-mono text-[11px] overflow-x-auto whitespace-pre-wrap">
                      {s.sqlCode}
                    </pre>
                  </div>
                ))}
                {(selectedAttemptDetail.submissions || []).length === 0 && (
                  <div className="py-8 text-center text-[hsl(var(--muted-foreground))]">
                    Thí sinh chưa nộp câu nào trong lượt thi này.
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
