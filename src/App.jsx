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
import {
  SebOpenDialog,
  SebQuitConfirmModal,
  SebQuitPasswordModal,
  SebSessionInvalidModal,
  SebTaskbar,
  SebTransitionOverlay,
} from './components/SebModals';
import { EXAMS } from './data/exams';
import { TRANSLATIONS } from './i18n';
import {
  apiFetch,
  apiJson,
  getAuthToken,
  getMainAuthToken,
  setAuthToken,
  setSebInvalidHandler,
  setSebToken,
  setUnauthorizedHandler,
} from './utils/api';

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

  // Safe Exam Browser (SEB) state
  const [sebSession, setSebSession] = useState(null); // { active, examCode, simulated, version, quitUrl }
  const [sebLaunchInfo, setSebLaunchInfo] = useState(null);
  const [sebDialogOpen, setSebDialogOpen] = useState(false);
  const [sebLaunching, setSebLaunching] = useState(false);
  const [sebTransitionMsg, setSebTransitionMsg] = useState('');
  const [showSebQuitConfirm, setShowSebQuitConfirm] = useState(false);
  const [showSebQuitPassword, setShowSebQuitPassword] = useState(false);
  const [sebExiting, setSebExiting] = useState(false);
  const [sebInvalidMsg, setSebInvalidMsg] = useState('');
  const [lastFinishedVersion, setLastFinishedVersion] = useState(0);
  const [justSubmittedExamCode, setJustSubmittedExamCode] = useState(null);
  const [workspaceExamDone, setWorkspaceExamDone] = useState(false);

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
      setSebSession(null);
      setActiveExamCode(null);
      setActiveAttempt(null);
      setAuthNotice(msg || 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
    });

    setSebInvalidHandler((msg) => {
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      }
      setSebSession(null);
      setActiveExamCode(null);
      setActiveAttempt(null);
      setSebInvalidMsg(
        msg || 'Phiên SEB không còn hợp lệ. Bài đã mở ở phiên khác hoặc giảng viên đã đặt lại phiên.'
      );
    });
  }, []);

  // Restore session (or auto-login from ?seb_handoff=... when opened inside real SEB)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const sebHandoff = params.get('seb_handoff');
    const sebExamParam = params.get('exam');

    if (sebHandoff) {
      setSebTransitionMsg(
        `Đang xác thực Safe Exam Browser & tự động đăng nhập${sebExamParam ? ` vào Đề ${sebExamParam}` : ''}...`
      );
      apiJson('/api/seb/exchange', {
        method: 'POST',
        skipAuthRedirect: true,
        body: JSON.stringify({ handoffToken: sebHandoff, simulated: false }),
      })
        .then((data) => {
          window.history.replaceState({}, document.title, window.location.pathname);
          if (data.ok && data.token && data.user) {
            setSebToken(data.token);
            if (!getMainAuthToken()) setAuthToken(data.token);
            setUser(data.user);
            setSettings(data.settings || null);
            setAllowedExamCodes(data.allowedExamCodes || EXAMS.map((e) => e.code));
            setDailyQuota(data.dailyQuota || null);
            setSebSession(data.seb || { active: true, examCode: sebExamParam, simulated: false });
            setSelectedExamCode(data.seb?.examCode || sebExamParam || null);
            setPortalPage('assignment');
          } else {
            setSebInvalidMsg(data.error || 'Không thể xác thực phiên Safe Exam Browser.');
          }
        })
        .catch((err) => {
          window.history.replaceState({}, document.title, window.location.pathname);
          setSebInvalidMsg(err.message || 'Lỗi kết nối khi xác thực Safe Exam Browser.');
        })
        .finally(() => {
          setSebTransitionMsg('');
          setAuthChecking(false);
        });
      return;
    }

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
          if (data.seb?.active) {
            setSebSession(data.seb);
            if (data.seb.examCode) {
              setSelectedExamCode(data.seb.examCode);
              setPortalPage('assignment');
              return;
            }
          }
          setPortalPage(data.user.role === 'admin' ? 'admin' : 'dashboard');
        } else {
          setSebToken('');
          setAuthToken('');
        }
      })
      .catch(() => {
        setSebToken('');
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
    setSebToken('');
    setAuthToken('');
    setSebSession(null);
    setUser(null);
    setActiveExamCode(null);
    setActiveAttempt(null);
    setAuthNotice('');
  };

  const handleSelectExam = (code) => {
    setSelectedExamCode(code);
    setJustSubmittedExamCode(null);
    setPortalPage('assignment');
  };

  // --- Safe Exam Browser (SEB) Launch & Exit Handlers ---

  const handleLaunchSeb = async (code) => {
    const res = await apiJson('/api/seb/launch', {
      method: 'POST',
      body: JSON.stringify({ examCode: code }),
    });
    if (!res.ok) {
      throw new Error(res.error || 'Không thể khởi tạo liên kết mở Safe Exam Browser.');
    }
    setSebLaunchInfo(res);
    setSebDialogOpen(true);
  };

  const handleOpenRealSebProtocol = () => {
    if (!sebLaunchInfo?.sebUrl) return;
    setSebDialogOpen(false);
    window.location.href = sebLaunchInfo.sebUrl;
  };

  const handleConfirmOpenSeb = async () => {
    if (!sebLaunchInfo) return;
    const useSimulated = sebLaunchInfo.sebExecutionMode === 'simulated' && Boolean(sebLaunchInfo.handoffToken);
    if (!useSimulated) {
      handleOpenRealSebProtocol();
      return;
    }

    setSebLaunching(true);
    try {
      setSebDialogOpen(false);
      setSebTransitionMsg(`Đang khởi chạy Safe Exam Browser & tự động đăng nhập (Đề ${sebLaunchInfo.examCode})...`);

      // Enter fullscreen cleanly like SEB kiosk mode
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        document.documentElement.requestFullscreen().catch(() => {});
      }

      const [res] = await Promise.all([
        apiJson('/api/seb/exchange', {
          method: 'POST',
          skipAuthRedirect: true,
          body: JSON.stringify({ handoffToken: sebLaunchInfo.handoffToken, simulated: true }),
        }),
        new Promise((r) => setTimeout(r, 700)),
      ]);

      if (!res.ok || !res.token) {
        if (document.fullscreenElement) {
          document.exitFullscreen().catch(() => {});
        }
        setSebInvalidMsg(res.error || 'Không thể xác thực phiên Safe Exam Browser.');
        return;
      }

      setSebToken(res.token);
      setUser(res.user);
      setSettings(res.settings || settings);
      setAllowedExamCodes(res.allowedExamCodes || allowedExamCodes);
      setDailyQuota(res.dailyQuota || dailyQuota);
      setSebSession(res.seb || { active: true, examCode: sebLaunchInfo.examCode, simulated: true });
      setSelectedExamCode(res.seb?.examCode || sebLaunchInfo.examCode);
      setJustSubmittedExamCode(null);
      setPortalPage('assignment');
    } finally {
      setSebLaunching(false);
      setSebTransitionMsg('');
    }
  };

  const completeLocalSebExit = async () => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
    setSebToken('');
    setSebSession(null);
    setActiveExamCode(null);
    setActiveAttempt(null);
    setWorkspaceExamDone(false);
    setShowSebQuitConfirm(false);
    setShowSebQuitPassword(false);

    // Restore main browser session seamlessly if still present
    if (getMainAuthToken()) {
      try {
        const me = await apiJson('/api/auth/me', { skipAuthRedirect: true });
        if (me.ok && me.user) {
          setUser(me.user);
          setSettings(me.settings || settings);
          setAllowedExamCodes(me.allowedExamCodes || allowedExamCodes);
          setDailyQuota(me.dailyQuota || dailyQuota);
          return;
        }
      } catch {
        // ignore
      }
    }
  };

  const handleRequestQuitSeb = () => {
    const midExamNotSubmitted = Boolean(activeExamCode && activeAttempt && !workspaceExamDone);
    if (midExamNotSubmitted && user?.role !== 'admin') {
      setShowSebQuitPassword(true);
    } else {
      setShowSebQuitConfirm(true);
    }
  };

  const handleConfirmQuitSeb = async () => {
    setSebExiting(true);
    try {
      const res = await apiJson('/api/seb/exit', { method: 'POST', skipAuthRedirect: true });
      if (!res.ok && res.code === 'SEB_QUIT_PASSWORD_REQUIRED') {
        setShowSebQuitConfirm(false);
        setShowSebQuitPassword(true);
        return;
      }
      if (!sebSession?.simulated && (res.quitUrl || sebSession?.quitUrl)) {
        const qUrl = res.quitUrl || sebSession.quitUrl;
        setSebToken('');
        window.location.href = qUrl;
        return;
      }
      await completeLocalSebExit();
    } finally {
      setSebExiting(false);
    }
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
    setWorkspaceExamDone(false);
    setJustSubmittedExamCode(null);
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
          sebSession={sebSession}
          attempt={activeAttempt}
          examCode={activeExamCode}
          initialConfig={examConfig}
          theme={theme}
          onToggleTheme={handleToggleTheme}
          lang={lang}
          onToggleLang={handleToggleLang}
          onExamCompleted={() => {
            setWorkspaceExamDone(true);
            setLastFinishedVersion((v) => v + 1);
          }}
          onExit={(wasCompleted = false) => {
            const finishedCode = activeExamCode;
            setActiveExamCode(null);
            setActiveAttempt(null);
            setWorkspaceExamDone(false);
            if (wasCompleted) {
              setJustSubmittedExamCode(finishedCode);
              setLastFinishedVersion((v) => v + 1);
              setSelectedExamCode(finishedCode);
              setPortalPage('assignment');
            }
          }}
          onSwitchExam={handleSwitchExam}
          onRestartExam={handleRestartExam}
          onOpenDataFiles={handleOpenDataFiles}
        />
      ) : (
        <div className={sebSession?.active && sebSession?.simulated ? 'pb-9' : ''}>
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
              sebSession={sebSession}
              lastFinishedVersion={lastFinishedVersion}
              justSubmittedExamCode={justSubmittedExamCode}
              onBack={() => setPortalPage('classes')}
              onStartExam={handleStartExam}
              onLaunchSeb={handleLaunchSeb}
              onRequestQuitSeb={handleRequestQuitSeb}
              onOpenDataFiles={handleOpenDataFiles}
            />
          )}
          {portalPage === 'network' && (
            <NetworkCheckView lang={lang} health={health} onCheckHealth={checkHealth} />
          )}
        </PortalLayout>
        </div>
      )}

      <DataFilesModal
        open={dataFilesOpen}
        onClose={() => setDataFilesOpen(false)}
        initialFileId={initialDataFileId}
      />

      {/* Safe Exam Browser (SEB) Dialogs & Simulated Taskbar */}
      <SebOpenDialog
        open={sebDialogOpen}
        launchInfo={sebLaunchInfo}
        launching={sebLaunching}
        onConfirmOpen={handleConfirmOpenSeb}
        onOpenRealSeb={handleOpenRealSebProtocol}
        onCancel={() => setSebDialogOpen(false)}
      />

      <SebTransitionOverlay
        open={Boolean(sebTransitionMsg)}
        examCode={sebLaunchInfo?.examCode || selectedExamCode}
        message={sebTransitionMsg}
      />

      <SebQuitConfirmModal
        open={showSebQuitConfirm}
        exiting={sebExiting}
        hasDownloadedReminder={Boolean(justSubmittedExamCode)}
        onConfirm={handleConfirmQuitSeb}
        onCancel={() => setShowSebQuitConfirm(false)}
      />

      <SebQuitPasswordModal
        open={showSebQuitPassword}
        onSuccess={completeLocalSebExit}
        onCancel={() => setShowSebQuitPassword(false)}
      />

      <SebSessionInvalidModal
        open={Boolean(sebInvalidMsg)}
        message={sebInvalidMsg}
        onClose={async () => {
          setSebInvalidMsg('');
          await completeLocalSebExit();
        }}
      />

      <SebTaskbar
        sebSession={sebSession}
        hasActiveAttempt={Boolean(activeExamCode && activeAttempt && !workspaceExamDone)}
        onRequestQuit={handleRequestQuitSeb}
      />
    </>
  );
}
