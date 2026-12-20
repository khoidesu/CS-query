import { useCallback, useEffect, useState } from 'react';
import PortalLayout from './components/PortalLayout';
import DashboardView from './components/DashboardView';
import ClassesView from './components/ClassesView';
import AssignmentDetailView from './components/AssignmentDetailView';
import NetworkCheckView from './components/NetworkCheckView';
import ExamWorkspace from './components/ExamWorkspace';
import DataFilesModal from './components/DataFilesModal';
import LoginView from './components/LoginView';
import AdminDashboard from './components/AdminDashboard';
import { EXAMS } from './data/exams';
import { TRANSLATIONS } from './i18n';
import { apiFetch, apiJson, getAuthToken, setAuthToken, setUnauthorizedHandler } from './utils/api';

export default function App() {
  const [theme, setTheme] = useState(() => localStorage.getItem('cq_theme') || 'dark');
  const [lang, setLang] = useState(() => localStorage.getItem('cq_lang') || 'vi');

  // Auth & multi-user state
  const [authChecking, setAuthChecking] = useState(true);
  const [user, setUser] = useState(null);
  const [settings, setSettings] = useState(null);
  const [allowedExamCodes, setAllowedExamCodes] = useState([]);
  const [dailyQuota, setDailyQuota] = useState(null);
  const [authNotice, setAuthNotice] = useState('');

  // Portal & Exam state
  const [portalPage, setPortalPage] = useState('dashboard'); // 'admin' | 'dashboard' | 'classes' | 'assignment' | 'network'
  const [selectedExamCode, setSelectedExamCode] = useState(null);
  const [activeExamCode, setActiveExamCode] = useState(null);
  const [activeAttempt, setActiveAttempt] = useState(null);
  const [examConfig, setExamConfig] = useState({ examMode: 'exam' });
  const [health, setHealth] = useState(null);
  const [dataFilesOpen, setDataFilesOpen] = useState(false);
  const [initialDataFileId, setInitialDataFileId] = useState(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    localStorage.setItem('cq_theme', theme);
  }, [theme]);

  useEffect(() => {
    localStorage.setItem('cq_lang', lang);
  }, [lang]);

  useEffect(() => {
    setUnauthorizedHandler((msg) => {
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      }
      setUser(null);
      setActiveExamCode(null);
      setActiveAttempt(null);
      setAuthNotice(msg || 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
    });
  }, []);

  // Restore session on page load
  useEffect(() => {
    const token = getAuthToken();
    if (!token) {
      setAuthChecking(false);
      return;
    }
    apiJson('/api/auth/me', { skipAuthRedirect: true })
      .then((data) => {
        if (data.ok && data.user) {
          setUser(data.user);
          setSettings(data.settings || null);
          setAllowedExamCodes(data.allowedExamCodes || EXAMS.map((e) => e.code));
          setDailyQuota(data.dailyQuota || null);
          setPortalPage(data.user.role === 'admin' ? 'admin' : 'dashboard');
        } else {
          setAuthToken('');
        }
      })
      .catch(() => {
        setAuthToken('');
      })
      .finally(() => setAuthChecking(false));
  }, []);

  const checkHealth = useCallback(async () => {
    try {
      const res = await fetch('/api/health');
      const data = await res.json();
      setHealth(data);
    } catch (err) {
      setHealth({ ok: false, error: err.message });
    }
  }, []);

  useEffect(() => {
    checkHealth();
  }, [checkHealth]);

  const handleToggleTheme = () => setTheme((t) => (t === 'dark' ? 'light' : 'dark'));
  const handleToggleLang = () => setLang((l) => (l === 'en' ? 'vi' : 'en'));

  const handleLoginSuccess = (data) => {
    setAuthNotice('');
    setUser(data.user);
    setSettings(data.settings || null);
    setAllowedExamCodes(data.allowedExamCodes || EXAMS.map((e) => e.code));
    setDailyQuota(data.dailyQuota || null);
    setPortalPage(data.user?.role === 'admin' ? 'admin' : 'dashboard');
  };

  const handleLogout = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST', skipAuthRedirect: true });
    } catch {
      // ignore
    }
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
    setAuthToken('');
    setUser(null);
    setActiveExamCode(null);
    setActiveAttempt(null);
    setAuthNotice('');
  };

  const handleSelectExam = (code) => {
    setSelectedExamCode(code);
    setPortalPage('assignment');
  };

  /**
   * Starts (or restarts/switches) an exam.
   * Calls POST /api/exams/start which ALWAYS wipes and recreates the student's isolated SQL Server DB.
   */
  const handleStartExam = async (code, config = { examMode: 'exam' }) => {
    const res = await apiJson('/api/exams/start', {
      method: 'POST',
      body: JSON.stringify({
        examCode: code,
        mode: config?.examMode === 'practice' ? 'practice' : 'exam',
      }),
    });
    if (!res.ok) {
      if (res.dailyQuota) setDailyQuota(res.dailyQuota);
      throw new Error(res.error || 'Không thể khởi tạo bài thi.');
    }
    if (res.settings) setSettings(res.settings);
    if (res.dailyQuota) setDailyQuota(res.dailyQuota);
    setExamConfig({ examMode: res.attempt?.mode || config?.examMode || 'exam' });
    setActiveAttempt(res.attempt);
    setActiveExamCode(code);
    return res.attempt;
  };

  const handleSwitchExam = async (code) => {
    if (
      !window.confirm(
        `Chuyển sang Đề ${code}? Hệ thống sẽ xóa toàn bộ CSDL hiện tại của bạn (${user?.dbName}) và tạo mới sạch sẽ cho Đề ${code}.`
      )
    ) {
      return;
    }
    try {
      await handleStartExam(code, examConfig);
    } catch (err) {
      window.alert(err.message);
    }
  };

  const handleRestartExam = async () => {
    if (!activeExamCode) return;
    try {
      await handleStartExam(activeExamCode, examConfig);
    } catch (err) {
      window.alert(err.message);
    }
  };

  const handleOpenDataFiles = (fileId = null) => {
    setInitialDataFileId(fileId);
    setDataFilesOpen(true);
  };

  if (authChecking) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[hsl(var(--background))] text-[hsl(var(--muted-foreground))] text-xs">
        Đang kiểm tra phiên đăng nhập...
      </div>
    );
  }

  if (!user) {
    return (
      <LoginView
        theme={theme}
        onToggleTheme={handleToggleTheme}
        lang={lang}
        onToggleLang={handleToggleLang}
        onLoginSuccess={handleLoginSuccess}
        notice={authNotice}
      />
    );
  }

  const t = TRANSLATIONS[lang] || TRANSLATIONS.en;
  const selectedExam = EXAMS.find((e) => e.code === selectedExamCode);

  const breadcrumbs =
    portalPage === 'admin'
      ? [{ label: lang === 'vi' ? 'Quản trị hệ thống' : 'Admin Panel' }]
      : portalPage === 'classes'
      ? [{ label: t.classes }]
      : portalPage === 'network'
      ? [{ label: t.networkCheck }]
      : portalPage === 'assignment' && selectedExam
      ? [
          { label: t.assignments, onClick: () => setPortalPage('classes') },
          { label: `[${selectedExam.label}] - ${selectedExam.title}` },
        ]
      : [];

  return (
    <>
      {activeExamCode && activeAttempt ? (
        <ExamWorkspace
          key={activeAttempt.id}
          user={user}
          settings={settings}
          allowedExamCodes={allowedExamCodes}
          attempt={activeAttempt}
          examCode={activeExamCode}
          initialConfig={examConfig}
          theme={theme}
          onToggleTheme={handleToggleTheme}
          lang={lang}
          onToggleLang={handleToggleLang}
          onExit={() => {
            setActiveExamCode(null);
            setActiveAttempt(null);
          }}
          onSwitchExam={handleSwitchExam}
          onRestartExam={handleRestartExam}
          onOpenDataFiles={handleOpenDataFiles}
        />
      ) : (
        <PortalLayout
          user={user}
          settings={settings}
          allowedExamCodes={allowedExamCodes}
          activeNav={portalPage === 'assignment' ? 'classes' : portalPage}
          breadcrumbs={breadcrumbs}
          theme={theme}
          onToggleTheme={handleToggleTheme}
          lang={lang}
          onToggleLang={handleToggleLang}
          onNavigate={(page) => setPortalPage(page)}
          onSelectExam={handleSelectExam}
          onOpenDataFiles={handleOpenDataFiles}
          onLogout={handleLogout}
        >
          {portalPage === 'admin' && user.role === 'admin' && (
            <AdminDashboard onSettingsUpdated={(next) => setSettings(next)} />
          )}
          {portalPage === 'dashboard' && (
            <DashboardView
              user={user}
              onUserUpdate={setUser}
              settings={settings}
              onSettingsUpdate={setSettings}
              allowedExamCodes={allowedExamCodes}
              onAllowedExamsUpdate={setAllowedExamCodes}
              dailyQuota={dailyQuota}
              onQuotaUpdate={setDailyQuota}
              lang={lang}
              onSelectExam={handleSelectExam}
            />
          )}
          {portalPage === 'classes' && (
            <ClassesView
              user={user}
              settings={settings}
              allowedExamCodes={allowedExamCodes}
              lang={lang}
              onSelectExam={handleSelectExam}
            />
          )}
          {portalPage === 'assignment' && selectedExamCode && (
            <AssignmentDetailView
              user={user}
              settings={settings}
              dailyQuota={dailyQuota}
              examCode={selectedExamCode}
              lang={lang}
              onBack={() => setPortalPage('classes')}
              onStartExam={handleStartExam}
              onOpenDataFiles={handleOpenDataFiles}
            />
          )}
          {portalPage === 'network' && (
            <NetworkCheckView lang={lang} health={health} onCheckHealth={checkHealth} />
          )}
        </PortalLayout>
      )}

      <DataFilesModal
        open={dataFilesOpen}
        onClose={() => setDataFilesOpen(false)}
        initialFileId={initialDataFileId}
      />
    </>
  );
}
