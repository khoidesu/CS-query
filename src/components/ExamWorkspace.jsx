import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Editor from '@monaco-editor/react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Database,
  Download,
  FileCheck2,
  FileCode2,
  FolderOpen,
  HelpCircle,
  KeyRound,
  Link2,
  Lock,
  LogOut,
  Maximize2,
  Moon,
  PartyPopper,
  Play,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  ShieldAlert,
  Sun,
  Table2,
  Wifi,
  X,
  XCircle,
} from 'lucide-react';
import JSZip from 'jszip';
import { EXAMS } from '../data/exams';
import { TRANSLATIONS } from '../i18n';
import YourSchemaModal from './YourSchemaModal';
import GuideModal from './GuideModal';
import { apiFetch } from '../utils/api';

const STORAGE_PREFIX = 'cs_query_multi_v3';

function formatTimer(seconds) {
  const s = Math.max(0, seconds);
  const hh = String(Math.floor(s / 3600)).padStart(2, '0');
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

export default function ExamWorkspace({
  user,
  settings,
  allowedExamCodes = [],
  sebSession = null,
  attempt,
  examCode,
  initialConfig,
  theme,
  onToggleTheme,
  lang = 'en',
  onToggleLang,
  onExamCompleted,
  onExit,
  onSwitchExam,
  onRestartExam,
  onOpenDataFiles,
}) {
  const isInSeb = Boolean(sebSession?.active);
  const isRealSeb = Boolean(sebSession?.active && !sebSession?.simulated);
  const t = TRANSLATIONS[lang] || TRANSLATIONS.en;
  const exam = useMemo(() => EXAMS.find((e) => e.code === examCode) || EXAMS[0], [examCode]);
  const attemptKey = attempt?.id ? `u${user?.id}_att${attempt.id}` : `u${user?.id}_${exam.code}`;
  const personalDbName = attempt?.dbName || user?.dbName || exam.dbId;
  const durationMinutes = attempt?.durationMinutes || settings?.durationMinutes || exam.durationMinutes;
  const switchableExams = useMemo(
    () => (user?.role === 'admin' ? EXAMS : EXAMS.filter((e) => allowedExamCodes.includes(e.code))),
    [user?.role, allowedExamCodes]
  );
  const canSwitchExam = switchableExams.length > 1;
  const canRetake = user?.role === 'admin' || settings?.allowRetake !== false;

  const [examMode] = useState(attempt?.mode || initialConfig?.examMode || 'exam');
  const [questionIdx, setQuestionIdx] = useState(0);
  const [leftTab, setLeftTab] = useState('prompt'); // 'prompt' | 'schema'
  const [sampleLimit, setSampleLimit] = useState('3'); // '3' | 'all'
  const [showQuestionList, setShowQuestionList] = useState(false);
  const [showAllQuestionsModal, setShowAllQuestionsModal] = useState(false);
  const [showExamSwitcher, setShowExamSwitcher] = useState(false);
  const [submitBannerToast, setSubmitBannerToast] = useState(null);
  const [totalScore, setTotalScore] = useState(attempt?.totalScore || 0);
  const [restarting, setRestarting] = useState(false);

  // Split pane sizing
  const [leftWidthPct, setLeftWidthPct] = useState(42);
  const [editorHeightPct, setEditorHeightPct] = useState(56);
  const containerRef = useRef(null);
  const rightPaneRef = useRef(null);

  // Each new attempt starts completely blank (keyed by attempt.id)
  const [drafts, setDrafts] = useState({});
  const [submissions, setSubmissions] = useState({});

  useEffect(() => {
    setDrafts({});
    setSubmissions({});
    setQuestionIdx(0);
    setExecResult(null);
    setTotalScore(attempt?.totalScore || 0);
    setExamCompleted(false);
    setLockReason(null);
    setViolations([]);
    setRemainingSeconds(durationMinutes * 60);
  }, [attempt?.id, exam.code, durationMinutes]);

  const currentQuestion = exam.questions[questionIdx] || exam.questions[0];
  const currentCode = drafts[currentQuestion.id] ?? '';
  const currentSub = submissions[currentQuestion.id] || null;

  // Clear previous result and auto-prepare missing tables/data when switching to Câu 2 or 3
  useEffect(() => {
    setExecResult(null);
    if (currentQuestion.id !== '1') {
      apiFetch(`/api/prepare/${exam.code}`, { method: 'POST' })
        .then(() => fetchYourSchema())
        .catch(() => {});
    }
  }, [currentQuestion.id, exam.code, attempt?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Save draft helper
  const updateDraft = useCallback(
    (codeVal) => {
      setDrafts((prev) => {
        const next = { ...prev, [currentQuestion.id]: codeVal };
        try {
          localStorage.setItem(`${STORAGE_PREFIX}_drafts_${attemptKey}`, JSON.stringify(next));
        } catch {
          // ignore storage quota
        }
        return next;
      });
      setLastSavedAt(new Date());
    },
    [currentQuestion.id, attemptKey]
  );

  const [lastSavedAt, setLastSavedAt] = useState(null);
  const [saveToast, setSaveToast] = useState(null);

  // Monaco refs
  const editorRef = useRef(null);
  const monacoRef = useRef(null);
  const completionDisposableRef = useRef(null);

  // Left Schema (always pre-populated from sample DB) & Your Schema (student's workspace DB)
  const [leftSchemaData, setLeftSchemaData] = useState(null);
  const [yourSchemaData, setYourSchemaData] = useState(null);
  const [schemaLoading, setSchemaLoading] = useState(false);
  const [expandedTables, setExpandedTables] = useState({});
  const [executing, setExecuting] = useState(false);
  const [execResult, setExecResult] = useState(null);
  const [resettingDb, setResettingDb] = useState(false);

  // Modals
  const [showYourSchema, setShowYourSchema] = useState(false);
  const [showSubmittedModal, setShowSubmittedModal] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [showSubmitConfirm, setShowSubmitConfirm] = useState(false);
  const [showResetCodeConfirm, setShowResetCodeConfirm] = useState(false);
  const [showResetDbConfirm, setShowResetDbConfirm] = useState(false);
  const [showViolationsPopover, setShowViolationsPopover] = useState(false);
  const [examCompleted, setExamCompleted] = useState(false);
  const [lockReason, setLockReason] = useState(null);

  // Timer & Proctoring
  const [remainingSeconds, setRemainingSeconds] = useState(durationMinutes * 60);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [hasEnteredFullscreenOnce, setHasEnteredFullscreenOnce] = useState(false);
  const [violations, setViolations] = useState([]);
  const [otherTabConflict, setOtherTabConflict] = useState(false);
  const lastViolationTsRef = useRef(0);

  const MAX_VIOLATIONS = settings?.maxViolations || 3;

  // Left tab Schema is ALWAYS pre-populated (scope=ref); View your schema reflects user's isolated DB (scope=user)
  const fetchLeftSchema = useCallback(
    async (limit = sampleLimit) => {
      setSchemaLoading(true);
      try {
        const res = await apiFetch(`/api/schema/${exam.code}?scope=ref&limit=${limit}`);
        const data = await res.json();
        if (data.ok) {
          setLeftSchemaData(data);
          setExpandedTables((prev) => {
            if (Object.keys(prev).length > 0) return prev;
            const allOpen = {};
            for (const t of data.tables || []) allOpen[t.name] = true;
            return allOpen;
          });
        }
      } finally {
        setSchemaLoading(false);
      }
    },
    [exam.code, sampleLimit]
  );

  const fetchYourSchema = useCallback(async () => {
    setSchemaLoading(true);
    try {
      const res = await apiFetch(`/api/schema/${exam.code}?scope=user&limit=3`);
      const data = await res.json();
      if (data.ok) setYourSchemaData(data);
    } finally {
      setSchemaLoading(false);
    }
  }, [exam.code]);

  useEffect(() => {
    fetchLeftSchema(sampleLimit);
  }, [fetchLeftSchema, sampleLimit]);

  useEffect(() => {
    fetchYourSchema();
  }, [fetchYourSchema]);

  // Register Monaco autocomplete suggestions from pre-populated schema
  useEffect(() => {
    const monaco = monacoRef.current;
    if (!monaco) return;
    if (completionDisposableRef.current) {
      completionDisposableRef.current.dispose();
    }
    completionDisposableRef.current = monaco.languages.registerCompletionItemProvider('sql', {
      provideCompletionItems: (model, position) => {
        const word = model.getWordUntilPosition(position);
        const range = {
          startLineNumber: position.lineNumber,
          endLineNumber: position.lineNumber,
          startColumn: word.startColumn,
          endColumn: word.endColumn,
        };
        const suggestions = [];
        const tablesSource = leftSchemaData?.tables?.length ? leftSchemaData.tables : exam.tables;
        for (const t of tablesSource) {
          suggestions.push({
            label: t.name,
            kind: monaco.languages.CompletionItemKind.Class,
            insertText: t.name,
            detail: 'Table',
            range,
          });
          for (const c of t.columns) {
            suggestions.push({
              label: c.name,
              kind: monaco.languages.CompletionItemKind.Field,
              insertText: c.name,
              detail: `${t.name}.${c.name} (${c.type})`,
              range,
            });
          }
        }
        return { suggestions };
      },
    });
    return () => {
      if (completionDisposableRef.current) {
        completionDisposableRef.current.dispose();
        completionDisposableRef.current = null;
      }
    };
  }, [leftSchemaData, exam]);

  // Auto-submit all drafted (never-submitted) questions and lock exam on server (SQLite)
  const finalizeAndLockExam = useCallback(
    (reason, status = 'submitted') => {
      setSubmissions((prev) => {
        const next = { ...prev };
        const nowIso = new Date().toISOString();
        for (const q of exam.questions) {
          const codeText = drafts[q.id];
          if (codeText && codeText.trim() && !next[q.id]) {
            next[q.id] = { code: codeText, submittedAt: nowIso };
          }
        }
        return next;
      });
      setLockReason(reason);
      setExamCompleted(true);
      setShowSubmitConfirm(false);
      onExamCompleted?.();

      if (attempt?.id) {
        apiFetch(`/api/attempts/${attempt.id}/finish`, {
          method: 'POST',
          body: JSON.stringify({
            status,
            lockReason: reason,
            unsubmittedDrafts: drafts,
          }),
        })
          .then((r) => r.json())
          .then((d) => {
            if (d.ok && d.attempt) {
              setTotalScore(d.attempt.totalScore ?? 0);
            }
          })
          .catch(() => {});
      }
    },
    [drafts, exam.questions, attempt?.id]
  );

  // Countdown timer (in SEB, starts immediately without waiting for browser Fullscreen API)
  useEffect(() => {
    if (examCompleted) return;
    if (examMode === 'exam' && !isInSeb && !hasEnteredFullscreenOnce) return;
    const timer = setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          finalizeAndLockExam(`Hết thời gian làm bài (${durationMinutes} phút). Hệ thống đã tự động nộp bài.`, 'auto_submitted');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [examCompleted, examMode, hasEnteredFullscreenOnce, finalizeAndLockExam, durationMinutes]);

  // Single-tab BroadcastChannel guard in Exam Mode
  useEffect(() => {
    if (examMode !== 'exam' || typeof BroadcastChannel === 'undefined') return;
    const tabId = Math.random().toString(36).slice(2);
    const channel = new BroadcastChannel('cs-query-exam-tab');
    channel.postMessage({ type: 'OPENED', tabId });
    channel.onmessage = (ev) => {
      if (ev.data?.tabId !== tabId && ev.data?.type === 'OPENED') {
        setOtherTabConflict(true);
      }
    };
    return () => channel.close();
  }, [examMode]);

  const recordViolation = useCallback(
    (reason) => {
      if (examMode !== 'exam' || examCompleted) return;
      if (!isInSeb && !hasEnteredFullscreenOnce) return;
      const now = Date.now();
      if (now - lastViolationTsRef.current < 1500) return;
      lastViolationTsRef.current = now;

      if (attempt?.id) {
        apiFetch(`/api/attempts/${attempt.id}/violation`, {
          method: 'POST',
          body: JSON.stringify({ reason }),
        }).catch(() => {});
      }

      setViolations((prev) => {
        const next = [
          ...prev,
          {
            id: prev.length + 1,
            reason,
            time: new Date().toLocaleTimeString('vi-VN'),
          },
        ];
        if (next.length >= MAX_VIOLATIONS) {
          setTimeout(() => {
            finalizeAndLockExam(
              `Vi phạm quy chế ${MAX_VIOLATIONS}/${MAX_VIOLATIONS} lần (${reason}). Bài thi đã tự động nộp và khóa lại.`,
              'auto_submitted'
            );
          }, 50);
        }
        return next;
      });
    },
    [examMode, examCompleted, hasEnteredFullscreenOnce, finalizeAndLockExam, MAX_VIOLATIONS, attempt?.id]
  );

  // Fullscreen & Focus Monitoring
  useEffect(() => {
    const onFullscreenChange = () => {
      const fs = !!document.fullscreenElement;
      setIsFullscreen(fs);
      // In verified SEB, SEB itself manages the screen so browser Fullscreen exit doesn't trigger a violation (Page 5 & 11)
      if (!fs && examMode === 'exam' && !isInSeb && hasEnteredFullscreenOnce && !examCompleted) {
        recordViolation('Thoát toàn màn hình (ESC)');
      }
    };
    const onVisibilityChange = () => {
      if (document.hidden && !isRealSeb) {
        recordViolation('Rời khỏi màn hình bài thi / Chuyển tab');
      }
    };
    const onWindowBlur = () => {
      if (!isRealSeb) {
        recordViolation('Chuyển sang cửa sổ / ứng dụng khác');
      }
    };
    const onKeyDown = (e) => {
      if (
        e.key === 'PrintScreen' ||
        ((e.metaKey || e.ctrlKey) && e.shiftKey && ['3', '4', '5', 's', 'S'].includes(e.key))
      ) {
        recordViolation('Phát hiện thao tác chụp màn hình');
      }
    };

    document.addEventListener('fullscreenchange', onFullscreenChange);
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('blur', onWindowBlur);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('blur', onWindowBlur);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [examMode, hasEnteredFullscreenOnce, examCompleted, recordViolation]);

  const enterFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      }
      setIsFullscreen(true);
      setHasEnteredFullscreenOnce(true);
    } catch {
      setHasEnteredFullscreenOnce(true);
    }
  };

  // Execute SQL (selected text if any, otherwise full editor) and evaluate against expected output
  const runSqlAndGrade = useCallback(
    async ({ isSubmit = false } = {}) => {
      if (examCompleted || executing) return null;
      const editor = editorRef.current;
      let sqlToRun = currentCode;
      let isSelection = false;

      if (!isSubmit && editor) {
        const selection = editor.getSelection();
        const model = editor.getModel();
        if (selection && model && !selection.isEmpty()) {
          const selectedText = model.getValueInRange(selection);
          if (selectedText.trim()) {
            sqlToRun = selectedText;
            isSelection = true;
          }
        }
      }

      if (!sqlToRun.trim()) {
        setExecResult({
          ok: false,
          durationMs: 0,
          isSelection,
          error: { message: 'Trình soạn thảo đang trống. Hãy nhập câu lệnh SQL để thực thi.' },
        });
        return null;
      }

      setExecuting(true);
      try {
        const res = await apiFetch('/api/execute', {
          method: 'POST',
          body: JSON.stringify({
            attemptId: attempt?.id || null,
            examCode: exam.code,
            questionId: currentQuestion.id,
            sql: sqlToRun,
            isSubmit,
          }),
        });
        const data = await res.json();
        setExecResult({ ...data, isSelection });
        if (data.submission?.totalScore !== undefined) {
          setTotalScore(data.submission.totalScore);
        }
        if (data.ok && !data.isDql) {
          fetchYourSchema();
        }
        return data;
      } catch (err) {
        setExecResult({
          ok: false,
          durationMs: 0,
          isSelection,
          error: { message: `Không thể kết nối tới API SQL Server: ${err.message}` },
        });
        return null;
      } finally {
        setExecuting(false);
      }
    },
    [examCompleted, executing, currentCode, exam.code, currentQuestion.id, fetchYourSchema, attempt?.id]
  );

  const executeSql = useCallback(() => runSqlAndGrade({ isSubmit: false }), [runSqlAndGrade]);

  const saveDraftToast = useCallback(() => {
    updateDraft(currentCode);
    setSaveToast('Đã lưu bản nháp vào trình duyệt');
    setTimeout(() => setSaveToast(null), 1800);
  }, [updateDraft, currentCode]);

  // Keep latest handlers in refs for Monaco shortcuts
  const executeSqlRef = useRef(executeSql);
  executeSqlRef.current = executeSql;
  const saveDraftToastRef = useRef(saveDraftToast);
  saveDraftToastRef.current = saveDraftToast;

  const handleSubmitQuestion = async () => {
    if (examCompleted || executing) return;
    if (!currentCode.trim()) {
      setSaveToast('Chưa có mã SQL để nộp cho câu này');
      setTimeout(() => setSaveToast(null), 2000);
      return;
    }

    const result = await runSqlAndGrade({ isSubmit: true });
    const nowIso = new Date().toISOString();
    const passed = result?.ok ? result?.testResult?.passed ?? true : false;

    setSubmissions((prev) => ({
      ...prev,
      [currentQuestion.id]: {
        code: currentCode,
        submittedAt: nowIso,
        passed,
        score: result?.submission?.score ?? (passed ? currentQuestion.points : 0),
      },
    }));

    if (result?.testResult?.graded) {
      setSubmitBannerToast({
        passed: result.testResult.passed,
        text: result.testResult.passed ? 'Test thành công!' : 'Test thất bại — Xem kết quả bên dưới',
      });
    } else if (result?.ok) {
      setSubmitBannerToast({ passed: true, text: `Đã nộp Câu ${currentQuestion.code}!` });
    } else {
      setSubmitBannerToast({ passed: false, text: 'Lỗi thực thi SQL khi nộp bài' });
    }
    setTimeout(() => setSubmitBannerToast(null), 2800);
  };

  const handleResetCurrentCode = () => {
    if (examCompleted) return;
    if (!currentCode.trim()) return;
    setShowResetCodeConfirm(true);
  };

  const confirmResetCurrentCode = () => {
    updateDraft('');
    setShowResetCodeConfirm(false);
    setSaveToast(`Đã xóa toàn bộ code của Câu ${currentQuestion.code}`);
    setTimeout(() => setSaveToast(null), 1800);
  };

  const handleResetDatabase = () => {
    if (resettingDb || examCompleted) return;
    setShowResetDbConfirm(true);
  };

  const confirmResetDatabase = async () => {
    if (resettingDb) return;
    setShowResetDbConfirm(false);
    setResettingDb(true);
    try {
      await apiFetch(`/api/reset/${exam.code}`, {
        method: 'POST',
        body: JSON.stringify({ empty: currentQuestion.id === '1' }),
      });
      await fetchYourSchema();
      setSaveToast('Đã xóa và tạo mới cơ sở dữ liệu cá nhân thành công');
      setTimeout(() => setSaveToast(null), 2000);
    } finally {
      setResettingDb(false);
    }
  };

  // Export single .sql file (Page 13 of PDF)
  const handleDownloadSingleSql = () => {
    const sections = exam.questions.map((q) => {
      const sub = submissions[q.id];
      const body = sub?.code?.trim()
        ? sub.code
        : drafts[q.id]?.trim()
        ? `-- (Bản nháp chưa bấm Nộp câu)\n${drafts[q.id]}`
        : '-- Thiết bị này chưa lưu bản code đã nộp.';
      return `-- ==========================================\n-- ${exam.label} - Câu ${q.code}: ${q.title} (${q.points} điểm)\n-- ==========================================\n${body}\n`;
    });
    const blob = new Blob([sections.join('\n')], { type: 'text/sql;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `CSQuery_DE${exam.code}.sql`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Export .zip file with 1 .sql per question (Page 13 of PDF)
  const handleDownloadZip = async () => {
    const items = exam.questions.map((q) => {
      const sub = submissions[q.id];
      const content = sub?.code?.trim()
        ? sub.code
        : drafts[q.id]?.trim()
        ? `-- (Bản nháp chưa bấm Nộp câu)\n${drafts[q.id]}`
        : '-- Thiết bị này chưa lưu bản code đã nộp.';
      return {
        filename: `DE${exam.code}_Cau_${q.code.replace('.', '_')}.sql`,
        content,
      };
    });
    const zip = new JSZip();
    for (const item of items) zip.file(item.filename, item.content);
    const blob = await zip.generateAsync({ type: 'blob' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `CSQuery_DE${exam.code}.zip`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Horizontal & Vertical resizers
  const startHorizontalDrag = (e) => {
    e.preventDefault();
    const onMove = (ev) => {
      if (!containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const pct = ((ev.clientX - rect.left) / rect.width) * 100;
      setLeftWidthPct(Math.min(65, Math.max(25, pct)));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const startVerticalDrag = (e) => {
    e.preventDefault();
    const onMove = (ev) => {
      if (!rightPaneRef.current) return;
      const rect = rightPaneRef.current.getBoundingClientRect();
      const pct = ((ev.clientY - rect.top) / rect.height) * 100;
      setEditorHeightPct(Math.min(78, Math.max(25, pct)));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const handleExitClick = () => {
    if (!isInSeb && document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
    onExit(examCompleted);
  };

  // Per Page 5 & 6: when verified inside SEB, never prompt for browser Fullscreen API
  const showFullscreenGate = examMode === 'exam' && !isInSeb && !examCompleted && !isFullscreen;

  return (
    <div className={`h-screen w-screen flex flex-col overflow-hidden bg-[hsl(var(--background))] text-[hsl(var(--foreground))] relative ${sebSession?.active && sebSession?.simulated ? 'pb-9' : ''}`}>
      {/* Subtle diagonal anti-screenshot watermark matching Hình 10/12/21 */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-10 overflow-hidden select-none opacity-[0.045] dark:opacity-[0.055]"
      >
        <div className="grid grid-cols-3 gap-16 -rotate-24 scale-125 p-10 text-xs font-mono whitespace-nowrap">
          {Array.from({ length: 18 }).map((_, idx) => (
            <div key={idx} className="text-center">
              {user?.username} • {user?.fullName} • {exam.label}
            </div>
          ))}
        </div>
      </div>
      {/* Top Bar */}
      <header className="h-12 px-3 border-b bg-[hsl(var(--card))] flex items-center justify-between gap-2 shrink-0 relative z-20">
        {/* Left Navigation */}
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            onClick={() => setQuestionIdx((i) => Math.max(0, i - 1))}
            disabled={questionIdx === 0}
            className="p-1.5 rounded-lg border hover:bg-[hsl(var(--muted))] disabled:opacity-40"
            title="Câu trước"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            onClick={() => setQuestionIdx((i) => Math.min(exam.questions.length - 1, i + 1))}
            disabled={questionIdx === exam.questions.length - 1}
            className="p-1.5 rounded-lg border hover:bg-[hsl(var(--muted))] disabled:opacity-40"
            title="Câu tiếp theo"
          >
            <ChevronRight className="w-4 h-4" />
          </button>

          {/* Question Dropdown (Hình 9) */}
          <div className="relative">
            <button
              onClick={() => setShowQuestionList((v) => !v)}
              className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg border bg-[hsl(var(--background))] hover:bg-[hsl(var(--muted))] text-xs font-medium max-w-[260px]"
            >
              <span className="px-1.5 py-0.5 rounded bg-[hsl(var(--muted))] font-semibold text-[11px]">
                {currentQuestion.code}
              </span>
              <span className="truncate">{currentQuestion.title}</span>
              <ChevronDown className="w-3.5 h-3.5 shrink-0 text-[hsl(var(--muted-foreground))]" />
            </button>

            {showQuestionList && (
              <>
                <div className="fixed inset-0 z-20" onClick={() => setShowQuestionList(false)} />
                <div className="absolute left-0 mt-1.5 w-80 rounded-xl border bg-[hsl(var(--card))] shadow-xl z-30 p-1.5 max-h-[70vh] overflow-y-auto">
                  {exam.questions.map((q, idx) => {
                    const isActive = idx === questionIdx;
                    const isSubmitted = !!submissions[q.id];
                    const hasDraft = !!(drafts[q.id] && drafts[q.id].trim());
                    return (
                      <button
                        key={q.id}
                        onClick={() => {
                          setQuestionIdx(idx);
                          setShowQuestionList(false);
                        }}
                        className={`w-full text-left px-3 py-2 rounded-lg flex items-start gap-2.5 transition ${
                          isActive ? 'bg-[hsl(var(--primary)/0.12)]' : 'hover:bg-[hsl(var(--muted))]'
                        }`}
                      >
                        <span
                          className={`mt-0.5 px-1.5 py-0.5 rounded text-[11px] font-semibold shrink-0 ${
                            isActive
                              ? 'bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]'
                              : 'bg-[hsl(var(--muted))]'
                          }`}
                        >
                          {q.code}
                        </span>
                        <div className="flex-1 min-w-0">
                          <div className="text-xs font-medium truncate">{q.title}</div>
                          <div className="text-[11px] text-[hsl(var(--muted-foreground))] flex items-center gap-2 mt-0.5">
                            <span>{q.points} điểm</span>
                            {isSubmitted && (
                              <span
                                className={
                                  submissions[q.id]?.passed === false
                                    ? 'text-rose-500'
                                    : 'text-emerald-600 dark:text-emerald-400'
                                }
                              >
                                • Đã nộp {submissions[q.id]?.passed === false ? '(Sai)' : '(Đạt)'}
                              </span>
                            )}
                            {!isSubmitted && hasDraft && <span className="text-amber-600 dark:text-amber-400">• Có nháp</span>}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          <span className="px-2 py-0.5 rounded-md bg-[hsl(var(--primary)/0.12)] text-[hsl(var(--primary))] text-xs font-semibold shrink-0">
            {currentQuestion.points} điểm
          </span>

          {/* Quick Exam Code Switcher */}
          {canSwitchExam ? (
            <div className="relative hidden md:block">
              <button
                onClick={() => setShowExamSwitcher((v) => !v)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-semibold hover:bg-[hsl(var(--muted))]"
                title="Đổi mã đề (sẽ tự động xóa và làm mới CSDL cá nhân)"
              >
                <span>{exam.label}</span>
                <span className="text-[hsl(var(--muted-foreground))] font-mono">({exam.logicalDb})</span>
                <ChevronDown className="w-3 h-3" />
              </button>
              {showExamSwitcher && (
                <>
                  <div className="fixed inset-0 z-20" onClick={() => setShowExamSwitcher(false)} />
                  <div className="absolute left-0 mt-1.5 w-64 rounded-xl border bg-[hsl(var(--card))] shadow-xl z-30 p-1.5">
                    {switchableExams.map((ex) => (
                      <button
                        key={ex.code}
                        onClick={() => {
                          setShowExamSwitcher(false);
                          if (ex.code !== exam.code) onSwitchExam(ex.code);
                        }}
                        className={`w-full text-left px-3 py-2 rounded-lg text-xs flex items-center justify-between ${
                          ex.code === exam.code ? 'bg-[hsl(var(--primary)/0.12)] font-semibold' : 'hover:bg-[hsl(var(--muted))]'
                        }`}
                      >
                        <span>
                          {ex.label} — {ex.logicalDb}
                        </span>
                        <span className="text-[10px] font-mono text-[hsl(var(--muted-foreground))]">{ex.dataFile}</span>
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          ) : (
            <span className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-semibold">
              <span>{exam.label}</span>
              <span className="text-[hsl(var(--muted-foreground))] font-mono">({exam.logicalDb})</span>
            </span>
          )}

          {/* Active Isolated Per-User SQL Server Database Indicator */}
          <div
            className="hidden xl:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-mono"
            title={`CSDL riêng của thí sinh ${user?.username} trên SQL Server Docker (${personalDbName}). Cô lập hoàn toàn với thí sinh khác.`}
          >
            <span className="w-2 h-2 rounded-full bg-emerald-500" />
            <span>{user?.username} • {personalDbName}</span>
          </div>
        </div>

        {/* Right Controls */}
        <div className="flex items-center gap-2 shrink-0">
          <div
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-mono font-semibold ${
              remainingSeconds < 300
                ? 'border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-400'
                : 'bg-[hsl(var(--background))]'
            }`}
          >
            <Clock className="w-3.5 h-3.5 text-[hsl(var(--muted-foreground))]" />
            <span>{formatTimer(remainingSeconds)}</span>
          </div>

          <button
            onClick={() => (examCompleted ? setExamCompleted(true) : setShowSubmitConfirm(true))}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] text-xs font-semibold hover:opacity-90 transition"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{examCompleted ? t.viewSubmissionResult : t.submitAssignment}</span>
          </button>

          <button
            onClick={handleExitClick}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-medium text-rose-500 hover:bg-[hsl(var(--muted))]"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{t.exitBtn}</span>
          </button>

          <button
            onClick={onToggleTheme}
            className="p-1.5 rounded-lg border hover:bg-[hsl(var(--muted))]"
            title="Toggle Light / Dark"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
          </button>

          {onToggleLang && (
            <button
              onClick={onToggleLang}
              className="px-2 py-1 rounded-lg border hover:bg-[hsl(var(--muted))] text-xs font-semibold"
              title="Switch EN / VI"
            >
              {lang.toUpperCase()}
            </button>
          )}
        </div>
      </header>

      {/* Main Split Workspace */}
      <div ref={containerRef} className="flex-1 flex min-h-0 overflow-hidden relative">
        {/* LEFT PANE: Prompt + Schema + Sample Data + Ghost Tracer */}
        <aside
          style={{ width: `${leftWidthPct}%` }}
          className="flex flex-col min-w-[260px] h-full border-r bg-[hsl(var(--card))]"
        >
          {/* Left Tabs (Screenshot 1 & 6) */}
          <div className="grid grid-cols-2 border-b p-1 gap-1 bg-[hsl(var(--muted)/0.35)] shrink-0">
            <button
              onClick={() => setLeftTab('prompt')}
              className={`py-1.5 rounded-lg text-xs font-semibold transition ${
                leftTab === 'prompt'
                  ? 'bg-[hsl(var(--card))] text-[hsl(var(--foreground))] shadow-xs border'
                  : 'text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]'
              }`}
            >
              {t.questionTab}
            </button>
            <button
              onClick={() => setLeftTab('schema')}
              className={`py-1.5 rounded-lg text-xs font-semibold transition ${
                leftTab === 'schema'
                  ? 'bg-[hsl(var(--card))] text-[hsl(var(--foreground))] shadow-xs border'
                  : 'text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]'
              }`}
            >
              {t.schemaTab}
            </button>
          </div>

          {/* Left Content */}
          <div className="flex-1 overflow-y-auto p-4 space-y-5 text-sm">
            {leftTab === 'prompt' ? (
              <>
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-semibold text-xs text-[hsl(var(--muted-foreground))] uppercase tracking-wider">
                      {t.questionContent} ({currentQuestion.code})
                    </h2>
                    <button
                      onClick={() => setShowAllQuestionsModal(true)}
                      className="text-xs font-medium text-[hsl(var(--primary))] hover:underline"
                    >
                      {t.viewFullExam} ({exam.questions.length})
                    </button>
                  </div>
                  <div className="p-3.5 rounded-xl border bg-[hsl(var(--background)/0.6)] text-sm leading-relaxed">
                    {currentQuestion.prompt}
                  </div>
                </div>

                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h2 className="font-semibold text-xs text-[hsl(var(--muted-foreground))] uppercase tracking-wider">
                      {t.databaseDescription}
                    </h2>
                    <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))]">
                      {exam.label} • {exam.logicalDb}
                    </span>
                  </div>
                  <div className="p-4 rounded-xl border bg-[hsl(var(--background)/0.6)] space-y-4 text-xs leading-relaxed">
                    <p>
                      Cơ sở dữ liệu <strong>{exam.title} ({exam.logicalDb})</strong> bao gồm các quan hệ sau. Các thuộc tính{' '}
                      <strong>in đậm</strong> là khóa chính.
                    </p>
                    {exam.tables.map((t, tIdx) => (
                      <div key={t.name} className="space-y-1.5">
                        <div className="font-bold text-xs">
                          {tIdx + 1}. {t.name} — {t.description}
                        </div>
                        <ul className="list-disc pl-5 space-y-1">
                          {t.columns.map((col) => (
                            <li key={col.name}>
                              <span className={col.pk ? 'font-bold text-[hsl(var(--foreground))]' : 'font-medium'}>
                                {col.name}
                              </span>
                              : {col.desc}
                              {col.fk && (
                                <span className="text-[hsl(var(--muted-foreground))]">
                                  , khóa ngoại tham chiếu đến <code className="font-mono">{col.fk}</code>
                                </span>
                              )}
                              . Kiểu dữ liệu:{' '}
                              <code className="px-1.5 py-0.5 rounded bg-[hsl(var(--muted))] font-mono text-[11px]">
                                {col.type}
                              </code>
                              .
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            ) : (
              /* LƯỢC ĐỒ & DỮ LIỆU MẪU: Luôn có sẵn từ đầu (Screenshot 4 & 6) */
              <div className="space-y-5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-xs">Database Schema</span>
                    <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-[hsl(var(--primary)/0.15)] text-[hsl(var(--primary))] font-semibold">
                      {exam.logicalDb} • {leftSchemaData?.database || exam.dbId}
                    </span>
                  </div>
                  <button
                    onClick={() => fetchLeftSchema(sampleLimit)}
                    disabled={schemaLoading}
                    className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded-lg border hover:bg-[hsl(var(--muted))]"
                  >
                    <RefreshCw className={`w-3 h-3 ${schemaLoading ? 'animate-spin' : ''}`} />
                    Làm mới
                  </button>
                </div>

                {/* Schema Accordion (Screenshot 6) */}
                <div className="space-y-2">
                  {(leftSchemaData?.tables || []).map((t) => {
                    const isOpen = !!expandedTables[t.name];
                    return (
                      <div key={t.name} className="rounded-xl border overflow-hidden bg-[hsl(var(--background)/0.5)]">
                        <button
                          onClick={() => setExpandedTables((prev) => ({ ...prev, [t.name]: !prev[t.name] }))}
                          className="w-full px-3 py-2 flex items-center justify-between hover:bg-[hsl(var(--muted)/0.5)] text-xs font-semibold"
                        >
                          <span className="flex items-center gap-2 font-mono">
                            {isOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                            {t.name}
                          </span>
                          <span className="text-[11px] px-1.5 py-0.5 rounded bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))] font-mono">
                            {t.columns.length}
                          </span>
                        </button>
                        {isOpen && (
                          <div className="border-t divide-y divide-[hsl(var(--border)/0.6)]">
                            {t.columns.map((c) => (
                              <div key={c.name} className="px-3 py-1.5 flex items-center justify-between text-xs">
                                <span className="flex items-center gap-1.5 font-mono">
                                  {c.isPk ? (
                                    <KeyRound className="w-3.5 h-3.5 text-amber-400" title="Khóa chính" />
                                  ) : c.fkInfo ? (
                                    <Link2 className="w-3.5 h-3.5 text-sky-400" title={c.fkInfo} />
                                  ) : (
                                    <span className="w-3.5 inline-block" />
                                  )}
                                  {c.name}
                                </span>
                                <span className="font-mono text-[11px] text-[hsl(var(--muted-foreground))] uppercase">
                                  {c.type}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Instances / Dữ liệu mẫu (Screenshot 4) */}
                {leftSchemaData?.tables?.length > 0 && (
                  <div className="space-y-3 pt-2 border-t">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-semibold text-xs">Dữ liệu mẫu (Instances)</h3>
                      <div className="inline-flex rounded-lg border p-0.5 text-[11px]">
                        <button
                          onClick={() => setSampleLimit('3')}
                          className={`px-2 py-0.5 rounded-md ${
                            sampleLimit === '3'
                              ? 'bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]'
                              : 'text-[hsl(var(--muted-foreground))]'
                          }`}
                        >
                          3 dòng
                        </button>
                        <button
                          onClick={() => setSampleLimit('all')}
                          className={`px-2 py-0.5 rounded-md ${
                            sampleLimit === 'all'
                              ? 'bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]'
                              : 'text-[hsl(var(--muted-foreground))]'
                          }`}
                        >
                          Xem tất cả
                        </button>
                      </div>
                    </div>

                    {leftSchemaData.tables.map((t) => (
                      <div key={`sample-${t.name}`} className="rounded-xl border overflow-hidden bg-[hsl(var(--background)/0.5)]">
                        <div className="px-3 py-1.5 bg-[hsl(var(--muted)/0.4)] border-b flex items-center justify-between text-xs">
                          <span className="font-mono font-semibold flex items-center gap-1.5">
                            <Table2 className="w-3.5 h-3.5 text-[hsl(var(--primary))]" />
                            {t.name}
                          </span>
                          <span className="text-[10px] font-mono text-[hsl(var(--muted-foreground))] uppercase">
                            {t.sample.rows.length} / {t.totalRows} ROWS
                          </span>
                        </div>
                        <div className="overflow-x-auto max-h-60">
                          <table className="w-full text-[11px] font-mono">
                            <thead className="bg-[hsl(var(--muted)/0.3)] border-b text-left">
                              <tr>
                                {t.sample.columns.map((col) => (
                                  <th key={col} className="px-2.5 py-1.5 font-semibold whitespace-nowrap">
                                    {col}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody className="divide-y">
                              {t.sample.rows.length === 0 ? (
                                <tr>
                                  <td
                                    colSpan={Math.max(1, t.sample.columns.length)}
                                    className="px-2.5 py-2 text-center text-[hsl(var(--muted-foreground))]"
                                  >
                                    Bảng chưa có dữ liệu
                                  </td>
                                </tr>
                              ) : (
                                t.sample.rows.map((row, rIdx) => (
                                  <tr key={rIdx} className="hover:bg-[hsl(var(--muted)/0.25)]">
                                    {row.map((val, cIdx) => (
                                      <td key={cIdx} className="px-2.5 py-1 whitespace-nowrap">
                                        {val === null ? (
                                          <span className="italic text-[hsl(var(--muted-foreground))]">NULL</span>
                                        ) : (
                                          String(val)
                                        )}
                                      </td>
                                    ))}
                                  </tr>
                                ))
                              )}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Bottom-left Ghost Tracer Bar (Hình 19) */}
          <div className="relative border-t px-3 py-2 flex items-center justify-between bg-[hsl(var(--card))] shrink-0">
            <button
              onClick={() => setShowViolationsPopover((v) => !v)}
              className={`w-full flex flex-col gap-1.5 px-2.5 py-2 rounded-lg border hover:bg-[hsl(var(--muted))] text-xs transition ${
                examMode === 'exam' && violations.length >= 2 ? 'border-rose-500/50 bg-rose-500/5' : ''
              }`}
            >
              <div className="w-full flex items-center justify-between">
                <span className="flex items-center gap-2 font-medium">
                  <AlertTriangle
                    className={`w-4 h-4 ${
                      violations.length >= 2
                        ? 'text-rose-500'
                        : violations.length === 1
                        ? 'text-amber-500'
                        : 'text-[hsl(var(--muted-foreground))]'
                    }`}
                  />
                  <span>{examMode === 'exam' ? 'Ghost Tracer' : 'Chế độ Luyện tập'}</span>
                </span>
                <span className="flex items-center gap-1 font-mono font-semibold">
                  {examMode === 'exam' ? (
                    <span
                      className={
                        violations.length >= 2
                          ? 'text-rose-600 dark:text-rose-400'
                          : violations.length === 1
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }
                    >
                      {violations.length}/{MAX_VIOLATIONS}
                    </span>
                  ) : (
                    <span className="text-[11px] text-[hsl(var(--muted-foreground))]">Không giám sát</span>
                  )}
                  <ChevronRight className="w-3.5 h-3.5 text-[hsl(var(--muted-foreground))]" />
                </span>
              </div>
              {examMode === 'exam' && violations.length > 0 && (
                <div className="w-full h-1 rounded-full bg-[hsl(var(--muted))] overflow-hidden">
                  <div
                    className={`h-full transition-all ${violations.length >= 2 ? 'bg-rose-500' : 'bg-amber-500'}`}
                    style={{ width: `${Math.min(100, (violations.length / MAX_VIOLATIONS) * 100)}%` }}
                  />
                </div>
              )}
            </button>

            {showViolationsPopover && (
              <>
                <div className="fixed inset-0 z-20" onClick={() => setShowViolationsPopover(false)} />
                <div className="absolute bottom-12 left-3 right-3 rounded-xl border bg-[hsl(var(--card))] shadow-xl z-30 p-3 space-y-2 text-xs">
                  <div className="font-semibold flex items-center justify-between">
                    <span>Nhật ký giám sát (Ghost Tracer)</span>
                    <button onClick={() => setShowViolationsPopover(false)}>
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  {examMode !== 'exam' ? (
                    <p className="text-[hsl(var(--muted-foreground))]">Bạn đang ở chế độ Luyện tập tự do (không ghi nhận vi phạm).</p>
                  ) : violations.length === 0 ? (
                    <p className="text-emerald-600 dark:text-emerald-400">Chưa ghi nhận vi phạm nào (0/3).</p>
                  ) : (
                    <ul className="space-y-1 max-h-40 overflow-y-auto">
                      {violations.map((v) => (
                        <li key={v.id} className="flex items-center justify-between gap-2 p-1.5 rounded bg-[hsl(var(--muted)/0.5)]">
                          <span>
                            #{v.id} {v.reason}
                          </span>
                          <span className="font-mono text-[10px] text-[hsl(var(--muted-foreground))]">{v.time}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </>
            )}
          </div>
        </aside>

        {/* Horizontal Resize Handle */}
        <div
          onMouseDown={startHorizontalDrag}
          className="w-1.5 cursor-col-resize bg-transparent hover:bg-[hsl(var(--primary)/0.35)] transition shrink-0"
          title="Kéo để thay đổi độ rộng"
        />

        {/* RIGHT PANE: Editor + Execution Result */}
        <section ref={rightPaneRef} className="flex-1 flex flex-col min-w-[320px] h-full overflow-hidden">
          {/* Editor Toolbar — compact single row matching CS Query */}
          <div className="h-10 px-3 border-b bg-[hsl(var(--card))] flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <span
                className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-xs font-mono font-medium text-emerald-600 dark:text-emerald-400 bg-emerald-500/10"
                title={`SQLite trên trình duyệt (${exam.dbId})`}
              >
                <Wifi className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline text-[11px]">{exam.dbId}</span>
              </span>

              <button
                onClick={saveDraftToast}
                className="p-1.5 rounded-md hover:bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))]"
                title={
                  lastSavedAt
                    ? `Đã lưu vào trình duyệt lúc ${lastSavedAt.toLocaleTimeString('vi-VN')} (Ctrl+S)`
                    : 'Lưu bản nháp vào trình duyệt (Ctrl+S)'
                }
              >
                <Save className="w-4 h-4" />
              </button>

              <button
                onClick={() => setShowSubmittedModal(true)}
                className="p-1.5 rounded-md hover:bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))]"
                title="Xem Code đã nộp gần nhất"
              >
                <FileCheck2 className={`w-4 h-4 ${currentSub ? 'text-[hsl(var(--primary))]' : ''}`} />
              </button>

              <button
                onClick={() => {
                  fetchYourSchema();
                  setShowYourSchema(true);
                }}
                className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md hover:bg-[hsl(var(--muted))] text-xs font-medium text-[hsl(var(--primary))] whitespace-nowrap"
              >
                <Database className="w-3.5 h-3.5" />
                <span>View your schema</span>
              </button>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {saveToast && (
                <span className="text-[11px] px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-medium whitespace-nowrap">
                  {saveToast}
                </span>
              )}
              <button
                onClick={() =>
                  onOpenDataFiles(
                    exam.code.startsWith('1') ? 'de101_data' : exam.code.startsWith('2') ? 'de201_data' : 'de301_data'
                  )
                }
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md hover:bg-[hsl(var(--muted))] text-xs text-[hsl(var(--muted-foreground))] whitespace-nowrap"
                title="Xem & copy file dữ liệu SQL"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                <span className="hidden lg:inline">Dữ liệu</span>
              </button>
              <button
                onClick={handleResetDatabase}
                disabled={resettingDb}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md hover:bg-[hsl(var(--muted))] text-xs text-[hsl(var(--muted-foreground))] disabled:opacity-50 whitespace-nowrap"
                title="Đặt lại database của đề"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${resettingDb ? 'animate-spin' : ''}`} />
                <span className="hidden lg:inline">Reset DB</span>
              </button>
              <button
                onClick={() => setShowGuide(true)}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md hover:bg-[hsl(var(--muted))] text-xs text-[hsl(var(--muted-foreground))] whitespace-nowrap"
              >
                <HelpCircle className="w-3.5 h-3.5" />
                <span>Hướng dẫn</span>
              </button>
              <button
                onClick={handleResetCurrentCode}
                disabled={examCompleted}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md hover:bg-[hsl(var(--muted))] text-xs text-[hsl(var(--muted-foreground))] disabled:opacity-40 whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Đặt lại</span>
              </button>
            </div>
          </div>

          {/* Monaco SQL Editor */}
          <div style={{ height: `${editorHeightPct}%` }} className="min-h-[140px] w-full relative">
            <Editor
              height="100%"
              language="sql"
              theme={theme === 'dark' ? 'vs-dark' : 'vs'}
              value={currentCode}
              onChange={(val) => updateDraft(val ?? '')}
              onMount={(editor, monaco) => {
                editorRef.current = editor;
                monacoRef.current = monaco;
                editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => {
                  executeSqlRef.current();
                });
                editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
                  saveDraftToastRef.current();
                });
              }}
              options={{
                readOnly: examCompleted,
                minimap: { enabled: false },
                fontSize: 13.5,
                fontFamily: "'JetBrains Mono', 'SFMono-Regular', Menlo, monospace",
                lineNumbersMinChars: 3,
                scrollBeyondLastLine: false,
                wordWrap: 'on',
                automaticLayout: true,
                padding: { top: 12, bottom: 12 },
              }}
            />
          </div>

          {/* Vertical Resize Handle */}
          <div
            onMouseDown={startVerticalDrag}
            className="h-1.5 cursor-row-resize border-y bg-[hsl(var(--muted)/0.4)] hover:bg-[hsl(var(--primary)/0.35)] transition shrink-0"
            title="Kéo để thay đổi kích thước vùng kết quả"
          />

          {/* Execution Result Panel (Hình 14, 16, 17, 18) */}
          <div className="flex-1 min-h-[120px] flex flex-col bg-[hsl(var(--background))] overflow-hidden">
            {execResult ? (
              <>
                <div className="px-4 py-1.5 border-b flex items-center justify-between text-xs bg-[hsl(var(--muted)/0.25)] shrink-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[hsl(var(--muted-foreground))]">{execResult.durationMs}ms</span>
                    {execResult.isSelection && (
                      <span className="text-[11px] text-[hsl(var(--muted-foreground))]">(đoạn mã được chọn)</span>
                    )}
                    {execResult.database && (
                      <span
                        className={`font-mono text-[11px] px-2 py-0.5 rounded font-medium ${
                          execResult.database.toLowerCase() === 'master'
                            ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30'
                            : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25'
                        }`}
                      >
                        Database: {execResult.database}
                        {execResult.database.toLowerCase() === 'master' ? ' (Cảnh báo: đang ở master!)' : ''}
                      </span>
                    )}
                  </div>
                  <button
                    onClick={() => setExecResult(null)}
                    className="p-0.5 rounded hover:bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))]"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex-1 overflow-auto p-4 space-y-3">
                  {execResult.notices?.length > 0 && (
                    <div className="text-xs px-3 py-2 rounded-lg bg-sky-500/10 border border-sky-500/25 text-sky-700 dark:text-sky-300">
                      {execResult.notices.join(' | ')}
                    </div>
                  )}

                  {!execResult.ok ? (
                    <div className="space-y-2.5">
                      <div className="flex items-center gap-2 text-rose-600 dark:text-rose-400 font-semibold text-sm">
                        <XCircle className="w-4 h-4 shrink-0" />
                        <span>Thực thi thất bại</span>
                        {execResult.error?.lineNumber && (
                          <span className="text-xs font-mono px-1.5 py-0.5 rounded bg-rose-500/10">
                            Dòng {execResult.error.lineNumber}
                          </span>
                        )}
                      </div>
                      <pre className="p-3 rounded-xl border border-rose-500/30 bg-rose-500/5 text-xs font-mono text-rose-700 dark:text-rose-300 whitespace-pre-wrap">
                        {execResult.error?.message}
                      </pre>
                      {execResult.error?.hint && (
                        <div className="p-3 rounded-xl border border-amber-500/30 bg-amber-500/10 text-xs text-amber-800 dark:text-amber-300">
                          <strong>Gợi ý khắc phục:</strong> {execResult.error.hint}
                        </div>
                      )}
                    </div>
                  ) : !execResult.isDql ? (
                    <div className="py-4 text-center space-y-1.5">
                      {execResult.testResult?.graded ? (
                        <>
                          <div
                            className={`inline-flex items-center gap-1.5 font-semibold text-sm ${
                              execResult.testResult.passed
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            <span>
                              {execResult.testResult.passed ? 'Test thành công 🎉' : 'Test thất bại ☹️'}
                            </span>
                          </div>
                          <p className="text-xs text-[hsl(var(--muted-foreground))]">
                            {execResult.testResult.message}
                          </p>
                          {execResult.testResult.mismatchReason && (
                            <p className="text-xs text-rose-600 dark:text-rose-400">
                              {execResult.testResult.mismatchReason}
                            </p>
                          )}
                        </>
                      ) : (
                        <>
                          <div className="inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-semibold text-sm">
                            <span>Thực thi thành công</span>
                            <PartyPopper className="w-4 h-4" />
                          </div>
                          <p className="text-xs text-[hsl(var(--muted-foreground))]">
                            Truy vấn của bạn đã được thực thi thành công.
                          </p>
                        </>
                      )}
                      <p className="text-xs font-mono text-[hsl(var(--muted-foreground))]">
                        ~ {execResult.rowsAffected} dòng bị ảnh hưởng ~
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="space-y-0.5">
                          {execResult.testResult?.graded ? (
                            <>
                              <div
                                className={`flex items-center gap-1.5 font-semibold text-sm ${
                                  execResult.testResult.passed
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-rose-600 dark:text-rose-400'
                                }`}
                              >
                                {execResult.testResult.passed ? (
                                  <CheckCircle2 className="w-4 h-4" />
                                ) : (
                                  <XCircle className="w-4 h-4" />
                                )}
                                <span>
                                  {execResult.testResult.passed ? 'Test thành công 🎉' : 'Test thất bại ☹️'}
                                </span>
                              </div>
                              <p className="text-xs text-[hsl(var(--muted-foreground))]">
                                {execResult.testResult.message}
                              </p>
                              {execResult.testResult.mismatchReason && (
                                <p className="text-xs text-rose-600 dark:text-rose-400">
                                  {execResult.testResult.mismatchReason}
                                </p>
                              )}
                            </>
                          ) : (
                            <div className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-semibold text-sm">
                              <CheckCircle2 className="w-4 h-4" />
                              <span>Thực thi thành công</span>
                            </div>
                          )}
                        </div>
                        <span className="text-xs text-[hsl(var(--muted-foreground))] font-mono shrink-0">
                          {execResult.rows.length} dòng trả về
                        </span>
                      </div>

                      <div className="text-xs font-semibold">Kết quả của bạn</div>
                      {execResult.rows.length === 0 ? (
                        <div className="p-4 rounded-xl border text-center text-xs text-[hsl(var(--muted-foreground))]">
                          Không có dữ liệu trả về
                        </div>
                      ) : (
                        <div className="border rounded-xl overflow-x-auto">
                          <table className="w-full text-xs font-mono">
                            <thead className="bg-[hsl(var(--muted)/0.5)] border-b text-left">
                              <tr>
                                <th className="px-3 py-2 w-10 text-[hsl(var(--muted-foreground))]">#</th>
                                {execResult.columns.map((col, idx) => (
                                  <th key={idx} className="px-3 py-2 font-semibold whitespace-nowrap">
                                    {col}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody className="divide-y">
                              {execResult.rows.map((row, rIdx) => (
                                <tr key={rIdx} className="hover:bg-[hsl(var(--muted)/0.25)]">
                                  <td className="px-3 py-1.5 text-[hsl(var(--muted-foreground))]">{rIdx + 1}</td>
                                  {row.map((val, cIdx) => (
                                    <td key={cIdx} className="px-3 py-1.5 whitespace-nowrap">
                                      {val === null ? (
                                        <span className="italic text-[hsl(var(--muted-foreground))]">NULL</span>
                                      ) : (
                                        String(val)
                                      )}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div className="flex-1 flex items-center justify-center text-xs text-[hsl(var(--muted-foreground))] p-4 text-center">
                Nhấn <strong className="mx-1">Thực thi</strong> hoặc <code className="mx-1 px-1.5 py-0.5 rounded bg-[hsl(var(--muted))]">Ctrl + Enter</code> để chạy toàn bộ mã SQL (hoặc chỉ đoạn mã đang bôi đen).
              </div>
            )}

            {/* Bottom Action Bar (Hình 20, 21) */}
            <div className="px-3 py-2 border-t bg-[hsl(var(--card))] flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-1.5 text-[11px] text-[hsl(var(--muted-foreground))]">
                <kbd className="px-1.5 py-0.5 rounded border bg-[hsl(var(--muted))] font-mono">Ctrl</kbd>
                <span>+</span>
                <kbd className="px-1.5 py-0.5 rounded border bg-[hsl(var(--muted))] font-mono">Enter</kbd>
                <span>để thực thi</span>
                <span className="hidden sm:inline font-mono ml-1.5 px-1.5 py-0.5 rounded bg-[hsl(var(--muted))]">
                  DB: {exam.dbId}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={executeSql}
                  disabled={executing || examCompleted}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border text-xs font-semibold hover:bg-[hsl(var(--muted))] disabled:opacity-50"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>{executing ? t.executingBtn : t.executeBtn}</span>
                </button>
                <button
                  onClick={handleSubmitQuestion}
                  disabled={examCompleted}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] text-xs font-semibold hover:opacity-90 disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{currentSub ? t.resubmitBtn : t.submitBtn}</span>
                </button>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* FULLSCREEN GATE / PROCTORING OVERLAY (Hình 7 & Trang 15) */}
      {showFullscreenGate && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 backdrop-blur-md p-4">
          <div className="max-w-md w-full rounded-2xl border bg-[hsl(var(--card))] p-6 text-center space-y-4 shadow-2xl">
            <div className="w-12 h-12 rounded-2xl bg-[hsl(var(--primary)/0.14)] text-[hsl(var(--primary))] flex items-center justify-center mx-auto">
              <Maximize2 className="w-6 h-6" />
            </div>
            <h2 className="text-lg font-bold">
              {hasEnteredFullscreenOnce ? 'Màn hình bị ẩn / Yêu cầu toàn màn hình' : 'Yêu cầu toàn màn hình'}
            </h2>
            <p className="text-xs text-[hsl(var(--muted-foreground))] leading-relaxed">
              {hasEnteredFullscreenOnce
                ? `Bạn đã thoát khỏi chế độ toàn màn hình. Ghost Tracer đã ghi nhận ${violations.length}/${MAX_VIOLATIONS} lần cảnh báo. Hãy quay lại toàn màn hình ngay để tiếp tục làm bài.`
                : 'Bài thi yêu cầu chế độ toàn màn hình trong suốt quá trình làm bài. Vui lòng nhấn nút bên dưới để vào toàn màn hình và bắt đầu.'}
            </p>
            <div className="flex flex-col gap-2 pt-1">
              <button
                onClick={enterFullscreen}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] text-xs font-semibold hover:opacity-90"
              >
                <Maximize2 className="w-4 h-4" />
                <span>{hasEnteredFullscreenOnce ? 'Quay lại toàn màn hình' : 'Vào toàn màn hình'}</span>
              </button>
              <button
                onClick={handleExitClick}
                className="w-full px-4 py-2 rounded-xl border text-xs font-medium hover:bg-[hsl(var(--muted))]"
              >
                Thoát về trang chọn đề
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SINGLE-TAB CONFLICT OVERLAY (Trang 10 & 15) */}
      {otherTabConflict && !examCompleted && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="max-w-md w-full rounded-2xl border bg-[hsl(var(--card))] p-6 text-center space-y-3 shadow-2xl">
            <ShieldAlert className="w-10 h-10 text-amber-500 mx-auto" />
            <h3 className="font-bold text-base">Bài thi đang được mở ở nơi khác</h3>
            <p className="text-xs text-[hsl(var(--muted-foreground))]">
              Hệ thống phát hiện bạn đang mở bài thi ở một thẻ trình duyệt khác. Vui lòng đóng thẻ còn lại rồi bấm tiếp tục.
            </p>
            <button
              onClick={() => setOtherTabConflict(false)}
              className="px-4 py-2 rounded-xl bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] text-xs font-semibold"
            >
              Tiếp tục trên thẻ này
            </button>
          </div>
        </div>
      )}

      {/* SUBMITTED CODE MODAL (Trang 7) */}
      {showSubmittedModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4">
          <div className="w-full max-w-2xl rounded-2xl border bg-[hsl(var(--card))] shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b">
              <div className="font-semibold text-sm flex items-center gap-2">
                <FileCheck2 className="w-4 h-4 text-[hsl(var(--primary))]" />
                <span>Code đã nộp — Câu {currentQuestion.code}</span>
              </div>
              <button onClick={() => setShowSubmittedModal(false)} className="p-1 rounded hover:bg-[hsl(var(--muted))]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              {currentSub ? (
                <>
                  <div className="text-xs text-[hsl(var(--muted-foreground))]">
                    Nộp lần gần nhất lúc: <strong>{new Date(currentSub.submittedAt).toLocaleString('vi-VN')}</strong>
                  </div>
                  <pre className="p-4 rounded-xl border bg-[hsl(var(--background))] text-xs font-mono max-h-80 overflow-auto">
                    {currentSub.code}
                  </pre>
                </>
              ) : (
                <p className="text-sm text-[hsl(var(--muted-foreground))] py-6 text-center">
                  Câu {currentQuestion.code} chưa được nộp. Hãy bấm nút <strong>Nộp bài</strong> ở góc dưới bên phải để lưu bản nộp.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ALL QUESTIONS OVERVIEW MODAL */}
      {showAllQuestionsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4">
          <div className="w-full max-w-3xl max-h-[82vh] rounded-2xl border bg-[hsl(var(--card))] shadow-2xl flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b">
              <h2 className="font-semibold text-sm">
                Toàn bộ câu hỏi — {exam.label} ({exam.title})
              </h2>
              <button onClick={() => setShowAllQuestionsModal(false)} className="p-1 rounded hover:bg-[hsl(var(--muted))]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5 space-y-3">
              {exam.questions.map((q, idx) => (
                <button
                  key={q.id}
                  onClick={() => {
                    setQuestionIdx(idx);
                    setShowAllQuestionsModal(false);
                  }}
                  className="w-full text-left p-3.5 rounded-xl border hover:border-[hsl(var(--primary))] transition space-y-1"
                >
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span>
                      Câu {q.code}. {q.title}
                    </span>
                    <span className="text-[hsl(var(--primary))]">{q.points} điểm</span>
                  </div>
                  <p className="text-xs text-[hsl(var(--muted-foreground))] leading-relaxed">{q.prompt}</p>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* SUBMIT EXAM CONFIRM MODAL (Trang 12) */}
      {showSubmitConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="max-w-lg w-full rounded-2xl border bg-[hsl(var(--card))] p-6 space-y-4 shadow-2xl">
            <h3 className="text-base font-bold">Xác nhận nộp toàn bộ bài thi ({exam.label})</h3>
            <p className="text-xs text-[hsl(var(--muted-foreground))] leading-relaxed">
              Hệ thống sẽ nộp bổ sung các câu bạn đã soạn nhưng chưa bấm nộp, sau đó kết thúc và khóa lượt làm bài hiện tại.
            </p>
            <div className="max-h-48 overflow-y-auto border rounded-xl divide-y text-xs">
              {exam.questions.map((q) => {
                const sub = submissions[q.id];
                const hasDraft = !!(drafts[q.id] && drafts[q.id].trim());
                return (
                  <div key={q.id} className="px-3 py-2 flex items-center justify-between">
                    <span>
                      Câu {q.code}: {q.title}
                    </span>
                    {sub ? (
                      <span className="text-emerald-600 dark:text-emerald-400 font-medium">Đã nộp</span>
                    ) : hasDraft ? (
                      <span className="text-amber-600 dark:text-amber-400 font-medium">Sẽ tự nộp bản nháp</span>
                    ) : (
                      <span className="text-[hsl(var(--muted-foreground))]">Trống</span>
                    )}
                  </div>
                );
              })}
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                onClick={() => setShowSubmitConfirm(false)}
                className="px-4 py-2 rounded-xl border text-xs font-medium hover:bg-[hsl(var(--muted))]"
              >
                Tiếp tục làm bài
              </button>
              <button
                onClick={() => finalizeAndLockExam('Bạn đã chủ động nộp toàn bộ bài thi.')}
                className="px-4 py-2 rounded-xl bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] text-xs font-semibold hover:opacity-90"
              >
                Nộp bài và kết thúc
              </button>
            </div>
          </div>
        </div>
      )}

      {/* EXAM LOCKED / COMPLETED SUMMARY + DOWNLOAD .SQL / .ZIP (Trang 13) */}
      {examCompleted && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4">
          <div className="max-w-lg w-full rounded-2xl border bg-[hsl(var(--card))] p-6 space-y-4 shadow-2xl">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[hsl(var(--primary)/0.14)] text-[hsl(var(--primary))] flex items-center justify-center">
                <Lock className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-base">Bài thi đã được nộp & khóa lại</h3>
                <p className="text-xs text-[hsl(var(--muted-foreground))]">{lockReason}</p>
              </div>
            </div>

            <div className="p-3 rounded-xl border bg-[hsl(var(--muted)/0.3)] text-xs space-y-1">
              <div>
                Thí sinh: <strong>{user?.fullName}</strong> (<span className="font-mono">{user?.username}</span>)
              </div>
              <div>
                Mã đề: <strong>{exam.label}</strong> ({exam.title})
              </div>
              <div>
                Điểm đạt được: <strong className="text-emerald-400 font-mono text-sm">{totalScore}/10 điểm</strong>
              </div>
              <div>
                Số câu đã nộp: <strong>{Object.keys(submissions).length}/{exam.questions.length}</strong>
              </div>
              <div>
                Số lần cảnh báo: <strong>{violations.length}/{MAX_VIOLATIONS}</strong>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-2.5">
              <button
                onClick={handleDownloadSingleSql}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] text-xs font-semibold hover:opacity-90"
              >
                <Download className="w-4 h-4" />
                <span>Tải file .sql</span>
              </button>
              <button
                onClick={handleDownloadZip}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border text-xs font-semibold hover:bg-[hsl(var(--muted))]"
              >
                <Archive className="w-4 h-4" />
                <span>Tải file .zip (từng câu)</span>
              </button>
            </div>

            <div className="flex items-center justify-between pt-2 border-t text-xs">
              {canRetake ? (
                <button
                  disabled={restarting}
                  onClick={async () => {
                    setRestarting(true);
                    try {
                      await onRestartExam?.();
                    } finally {
                      setRestarting(false);
                    }
                  }}
                  className="inline-flex items-center gap-1 text-[hsl(var(--primary))] font-medium hover:underline disabled:opacity-50"
                >
                  <FileCode2 className="w-3.5 h-3.5" /> {restarting ? 'Đang làm mới DB...' : 'Làm lại mã đề này (xóa DB cũ)'}
                </button>
              ) : (
                <span className="text-[hsl(var(--muted-foreground))]">Hệ thống chỉ cho phép nộp 1 lần</span>
              )}
              <button
                onClick={handleExitClick}
                className="px-3.5 py-1.5 rounded-lg border hover:bg-[hsl(var(--muted))] font-medium"
              >
                {isInSeb ? 'Về trang chi tiết (Thoát SEB)' : 'Về trang chọn đề'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Floating Submit Result Toast (Screenshot 3) */}
      {submitBannerToast && (
        <div
          className={`fixed top-14 right-4 z-50 flex items-center gap-2.5 px-4 py-3 rounded-xl border shadow-xl text-xs font-semibold bg-[hsl(var(--card))] ${
            submitBannerToast.passed
              ? 'border-emerald-500/40 text-emerald-600 dark:text-emerald-400'
              : 'border-rose-500/40 text-rose-600 dark:text-rose-400'
          }`}
        >
          {submitBannerToast.passed ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <XCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{submitBannerToast.text}</span>
          <button onClick={() => setSubmitBannerToast(null)} className="ml-2 opacity-60 hover:opacity-100">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* IN-APP CONFIRM RESET CODE MODAL (never triggers window.blur or exits fullscreen!) */}
      {showResetCodeConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4">
          <div className="max-w-sm w-full rounded-2xl border bg-[hsl(var(--card))] p-5 space-y-4 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-400 flex items-center justify-center shrink-0">
                <RotateCcw className="w-4 h-4" />
              </div>
              <div className="space-y-1">
                <h3 className="font-bold text-sm">Xóa hết code Câu {currentQuestion.code}?</h3>
                <p className="text-xs text-[hsl(var(--muted-foreground))]">
                  Bạn có chắc muốn xóa toàn bộ đoạn code SQL đang soạn của <strong>Câu {currentQuestion.code}</strong> không? Các câu khác và cơ sở dữ liệu vẫn được giữ nguyên.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowResetCodeConfirm(false)}
                className="px-3.5 py-2 rounded-xl border text-xs font-medium hover:bg-[hsl(var(--muted))]"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={confirmResetCurrentCode}
                className="px-4 py-2 rounded-xl bg-rose-500 text-white text-xs font-semibold hover:bg-rose-600"
              >
                Xóa hết code
              </button>
            </div>
          </div>
        </div>
      )}

      {/* IN-APP CONFIRM RESET DB MODAL (never triggers window.blur or exits fullscreen!) */}
      {showResetDbConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4">
          <div className="max-w-md w-full rounded-2xl border bg-[hsl(var(--card))] p-5 space-y-4 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-rose-500/15 text-rose-400 flex items-center justify-center shrink-0">
                <Database className="w-4 h-4" />
              </div>
              <div className="space-y-1">
                <h3 className="font-bold text-sm">Đặt lại cơ sở dữ liệu cá nhân?</h3>
                <p className="text-xs text-[hsl(var(--muted-foreground))]">
                  Xóa toàn bộ bảng trong CSDL riêng của bạn (<code className="font-mono">{personalDbName}</code>) để làm lại từ đầu? Các thí sinh khác sẽ không bị ảnh hưởng.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowResetDbConfirm(false)}
                className="px-3.5 py-2 rounded-xl border text-xs font-medium hover:bg-[hsl(var(--muted))]"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={confirmResetDatabase}
                className="px-4 py-2 rounded-xl bg-rose-500 text-white text-xs font-semibold hover:bg-rose-600"
              >
                Đặt lại CSDL
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Your Schema Modal (Screenshot 2 & 7) */}
      <YourSchemaModal
        open={showYourSchema}
        onClose={() => setShowYourSchema(false)}
        schemaData={yourSchemaData}
        loading={schemaLoading}
        onRefresh={() => fetchYourSchema()}
      />

      {/* Guide & Error Lookup Modal (Trang 14) */}
      <GuideModal open={showGuide} onClose={() => setShowGuide(false)} />
    </div>
  );
}
