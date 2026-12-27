import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { api } from './api.js';
import { MODULES, MODULE_MAP, WALLPAPER_PRESETS, getWeekBounds, shiftDateStr } from './constants.js';
import TitleBar from './components/TitleBar.jsx';
import Sidebar from './components/Sidebar.jsx';
import HeroBanner from './components/HeroBanner.jsx';
import DailyNewsBoard from './components/DailyNewsBoard.jsx';
import FocusBoard from './components/FocusBoard.jsx';
import TodayTasksCard from './components/TodayTasksCard.jsx';
import WeeklyOverview from './components/WeeklyOverview.jsx';
import ReadingCard from './components/ReadingCard.jsx';
import GoalRings from './components/GoalRings.jsx';
import HeatmapCard from './components/HeatmapCard.jsx';
import QuickTranslateCard from './components/QuickTranslateCard.jsx';
import WeeklyStudyChartCard from './components/WeeklyStudyChartCard.jsx';
import AiReviewCard from './components/AiReviewCard.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import ConfirmModal from './components/ConfirmModal.jsx';
import ShortcutsModal from './components/ShortcutsModal.jsx';
import { SkeletonTabView } from './components/ui/index.jsx';

// #8 Route-level React.lazy code splitting + background idle preloading for 0ms tab switch
const loadFileVault = () => import('./components/FileVaultView.jsx');
const loadBookshelf = () => import('./components/BookshelfView.jsx');
const loadCourses = () => import('./components/CoursesView.jsx');
const loadEnglish = () => import('./components/EnglishView.jsx');
const loadFocusStudio = () => import('./components/FocusStudioView.jsx');
const loadTasksGoals = () => import('./components/TasksGoalsView.jsx');
const loadTimetable = () => import('./components/TimetableView.jsx');
const loadBookReader = () => import('./components/BookReaderModal.jsx');
const loadAiDrawer = () => import('./components/AiDrawer.jsx');
const loadSettingsModal = () => import('./components/SettingsModal.jsx');
const loadSearchModal = () => import('./components/SearchModal.jsx');
const loadOnboardingModal = () => import('./components/OnboardingModal.jsx');
const loadAutomationModal = () => import('./components/AutomationModal.jsx');
const loadDailyTimelineModal = () => import('./components/DailyTimelineModal.jsx');
const loadAchievementsModal = () => import('./components/AchievementsReportModal.jsx');
const loadGlobalTagsModal = () => import('./components/GlobalTagsModal.jsx');
const loadLiteratureModal = () => import('./components/LiteratureModal.jsx');
const loadMistakesHubModal = () => import('./components/MistakesHubModal.jsx');
const loadHealthTrashModal = () => import('./components/HealthTrashModal.jsx');

const FileVaultView = lazy(loadFileVault);
const BookshelfView = lazy(loadBookshelf);
const CoursesView = lazy(loadCourses);
const EnglishView = lazy(loadEnglish);
const FocusStudioView = lazy(loadFocusStudio);
const TasksGoalsView = lazy(loadTasksGoals);
const TimetableView = lazy(loadTimetable);
const BookReaderModal = lazy(loadBookReader);
const AiDrawer = lazy(loadAiDrawer);
const SettingsModal = lazy(loadSettingsModal);
const SearchModal = lazy(loadSearchModal);
const OnboardingModal = lazy(loadOnboardingModal);
const AutomationModal = lazy(loadAutomationModal);
const DailyTimelineModal = lazy(loadDailyTimelineModal);
const AchievementsReportModal = lazy(loadAchievementsModal);
const GlobalTagsModal = lazy(loadGlobalTagsModal);
const LiteratureModal = lazy(loadLiteratureModal);
const MistakesHubModal = lazy(loadMistakesHubModal);
const HealthTrashModal = lazy(loadHealthTrashModal);

export default function App() {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState(null);
  const [activeTab, setActiveTab] = useState('overview');
  const [tasksGoalsSubView, setTasksGoalsSubView] = useState('unified');
  const [focusDate, setFocusDate] = useState('');
  const [selectedFolder, setSelectedFolder] = useState('全部');
  const [bookStatusFilter, setBookStatusFilter] = useState('all');
  const [preselectedFileId, setPreselectedFileId] = useState(null);
  const [previewFile, setPreviewFile] = useState(null);
  const [quickReaderBook, setQuickReaderBook] = useState(null);
  const [pendingCourseJump, setPendingCourseJump] = useState(null);
  const [pendingNoteJump, setPendingNoteJump] = useState(null);

  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [aiDrawerOpen, setAiDrawerOpen] = useState(false);
  const [aiDrawerMode, setAiDrawerMode] = useState('chat');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState('ai');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchMode, setSearchMode] = useState('quick');
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [automationOpen, setAutomationOpen] = useState(false);
  const [timelineOpen, setTimelineOpen] = useState(false);
  const [achievementsOpen, setAchievementsOpen] = useState(false);
  const [tagsOpen, setTagsOpen] = useState(false);
  const [literatureOpen, setLiteratureOpen] = useState(false);
  const [mistakesOpen, setMistakesOpen] = useState(false);
  const [healthTrashOpen, setHealthTrashOpen] = useState(false);
  const [pendingPdfPageJump, setPendingPdfPageJump] = useState(null);
  const [clipperSignal, setClipperSignal] = useState(0);

  const [uploading, setUploading] = useState(false);
  const [backingUp, setBackingUp] = useState(false);
  const [generatingReview, setGeneratingReview] = useState(false);
  const [summarizingId, setSummarizingId] = useState(null);
  const [newsLoading, setNewsLoading] = useState(false);
  const [newsRefreshing, setNewsRefreshing] = useState(false);
  const [toast, setToast] = useState(null); // { text, onUndo? }
  const [wallpaperVersion, setWallpaperVersion] = useState(0);
  const [nowHour, setNowHour] = useState(() => new Date().getHours());
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  // #3.1 Bounded Keep-Alive LRU cache: keep at most 4 recently used heavy tabs mounted to cap memory usage
  const MAX_KEEP_ALIVE_TABS = 4;
  const [tabLru, setTabLru] = useState([]);
  const visitedTabs = useMemo(() => {
    const map = { overview: true };
    tabLru.forEach((k) => { map[k] = true; });
    return map;
  }, [tabLru]);

  useEffect(() => {
    const key = activeTab === 'goals' ? 'tasks' : (['research', 'reading', 'fitness', 'finance'].includes(activeTab) ? 'overview' : activeTab);
    if (key === 'overview') return;
    setTabLru((prev) => {
      const next = [key, ...prev.filter((k) => k !== key)];
      return next.length > MAX_KEEP_ALIVE_TABS ? next.slice(0, MAX_KEEP_ALIVE_TABS) : next;
    });
  }, [activeTab]);

  // #8 Silently warm up all lazy tab chunks after first paint so clicking any tab is instant (0ms)
  useEffect(() => {
    const timer = setTimeout(() => {
      const loaders = [
        loadTasksGoals,
        loadTimetable,
        loadFocusStudio,
        loadBookshelf,
        loadCourses,
        loadEnglish,
        loadFileVault,
        loadAiDrawer,
        loadSearchModal,
      ];
      loaders.forEach((fn, idx) => {
        setTimeout(() => { fn().catch(() => {}); }, idx * 90);
      });
    }, 450);
    return () => clearTimeout(timer);
  }, []);

  // #29 Show 3-step onboarding once for brand-new users
  useEffect(() => {
    if (data?.settings && data.settings.onboarding_completed !== '1' && !localStorage.getItem('mossdesk_onboarding_seen')) {
      setOnboardingOpen(true);
    }
  }, [data?.settings?.onboarding_completed]);

  // #26 Trigger native desktop notification for deadlines due today (once per day)
  useEffect(() => {
    if (!data?.settings?.deadlines_json || !window.mossDesktop?.notify) return;
    const todayKey = `mossdesk_dl_notified_${data.today}`;
    if (localStorage.getItem(todayKey)) return;
    try {
      const list = JSON.parse(data.settings.deadlines_json || '[]');
      const dueToday = list.filter((d) => d.date === data.today);
      if (dueToday.length > 0) {
        localStorage.setItem(todayKey, '1');
        window.mossDesktop.notify('⏰ MossDesk 截止日期提醒', `今日截止：${dueToday.map((d) => d.title).join('、')}`);
      }
    } catch { /* ignore */ }
  }, [data?.settings?.deadlines_json, data?.today]);

  // #4 Check clock every minute for Day/Night Auto Theme Switch
  useEffect(() => {
    const iv = setInterval(() => setNowHour(new Date().getHours()), 60000);
    return () => clearInterval(iv);
  }, []);

  // #5 Apply UI Scale to root html font-size
  useEffect(() => {
    const scale = Number(data?.settings?.ui_scale || 100);
    const clamped = Number.isFinite(scale) ? Math.max(85, Math.min(115, scale)) : 100;
    document.documentElement.style.fontSize = `${clamped}%`;
    return () => { document.documentElement.style.fontSize = ''; };
  }, [data?.settings?.ui_scale]);

  // Silently swallow user-cancelled confirmation dialogs
  useEffect(() => {
    const onUnhandled = (e) => {
      if (e.reason?.isCancelled) e.preventDefault();
    };
    window.addEventListener('unhandledrejection', onUnhandled);
    return () => window.removeEventListener('unhandledrejection', onUnhandled);
  }, []);

  const showToast = useCallback((msg, optsOrFlag) => {
    if (!msg || msg === '已取消删除') return;
    const onUndo = optsOrFlag && typeof optsOrFlag === 'object' ? optsOrFlag.onUndo : null;
    setToast({ text: msg, onUndo });
    clearTimeout(window.__mossToastTimer);
    window.__mossToastTimer = setTimeout(() => setToast(null), onUndo ? 5000 : 2800);
  }, []);

  const refreshAll = useCallback(async (year, month) => {
    const res = await api.bootstrap(year, month);
    setData(res);
    setFocusDate((prev) => prev || res.today);
  }, []);

  useEffect(() => {
    refreshAll()
      .then(async () => {
        // Auto-fetch today's daily news if not cached yet
        setNewsLoading(true);
        try {
          const fresh = await api.getNews();
          setData((prev) => (prev ? { ...prev, dailyNews: fresh } : prev));
        } catch {
          // silently keep offline/empty state
        } finally {
          setNewsLoading(false);
        }
      })
      .catch((err) => showToast(err.message))
      .finally(() => setLoading(false));
  }, [refreshAll, showToast]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
      } else if (e.key === '?' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const tag = document.activeElement?.tagName;
        if (tag !== 'INPUT' && tag !== 'TEXTAREA' && !document.activeElement?.isContentEditable) {
          e.preventDefault();
          setShortcutsOpen((v) => !v);
        }
      } else if (e.key === 'Escape') {
        setSearchOpen(false);
        setShortcutsOpen(false);
        setAiDrawerOpen(false);
        setSettingsOpen(false);
        setPreviewFile(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const refreshHeatmap = async (year, month) => {
    const hm = await api.getHeatmap(year, month);
    setData((prev) => (prev ? { ...prev, heatmap: hm } : prev));
  };

  // --- Handlers ---
  const handleChangeTheme = async (theme) => {
    setData((prev) => (prev ? { ...prev, settings: { ...prev.settings, theme } } : prev));
    try {
      await api.updateSettings({ theme });
    } catch (err) {
      showToast(err.message);
    }
  };

  const handleSaveQuote = async (quote) => {
    setData((prev) => (prev ? { ...prev, settings: { ...prev.settings, quote } } : prev));
    try {
      await api.updateSettings({ quote });
      showToast('已保存座右铭');
    } catch (err) {
      showToast(err.message);
    }
  };

  const handleCreateTask = async (payload) => {
    try {
      await api.createTask(payload);
      await refreshAll(data?.heatmap?.year, data?.heatmap?.month);
      setFocusDate(payload.due_date || data.today);
      showToast('已创建任务并写入本地 SQLite');
    } catch (err) {
      showToast(err.message);
    }
  };

  const handleToggleTask = async (task) => {
    try {
      const nextDone = task.done ? 0 : 1;
      await api.updateTask(task.id, { done: nextDone });
      await refreshAll(data?.heatmap?.year, data?.heatmap?.month);
      showToast(nextDone ? `✅ 已完成「${task.title}」` : `已恢复「${task.title}」为待完成`, {
        onUndo: async () => {
          await api.updateTask(task.id, { done: task.done ? 1 : 0 });
          await refreshAll(data?.heatmap?.year, data?.heatmap?.month);
        },
      });
    } catch (err) {
      showToast(err.message);
    }
  };

  const handleUpdateTask = async (id, patch) => {
    try {
      await api.updateTask(id, patch);
      await refreshAll(data?.heatmap?.year, data?.heatmap?.month);
      showToast('任务设置已更新');
    } catch (err) {
      showToast(err.message);
    }
  };

  const handleCreateTaskSet = async (payload) => {
    try {
      await api.createTaskSet(payload);
      await refreshAll(data?.heatmap?.year, data?.heatmap?.month);
      showToast(`已创建任务集「${payload.name}」`);
    } catch (err) {
      showToast(err.message);
    }
  };

  const handleDeleteTaskSet = async (id) => {
    try {
      await api.deleteTaskSet(id);
      await refreshAll(data?.heatmap?.year, data?.heatmap?.month);
      showToast('已删除任务集');
    } catch (err) {
      showToast(err.message);
    }
  };

  const handleReorderTasks = async (orderedIds) => {
    try {
      await api.reorderTasks(orderedIds);
      await refreshAll(data?.heatmap?.year, data?.heatmap?.month);
    } catch (err) {
      showToast(err.message);
    }
  };

  const handleBatchTaskAction = async (payload) => {
    try {
      const res = await api.batchTaskAction(payload);
      await refreshAll(data?.heatmap?.year, data?.heatmap?.month);
      showToast(`已批量处理 ${res.count || payload.ids?.length || 0} 条任务`);
    } catch (err) {
      showToast(err.message);
    }
  };

  const handleUpdateTaskSet = async (id, patch) => {
    try {
      await api.updateTaskSet(id, patch);
      await refreshAll(data?.heatmap?.year, data?.heatmap?.month);
      showToast('任务集已更新');
    } catch (err) {
      showToast(err.message);
    }
  };

  const handleSaveTaskSetTemplate = async (id) => {
    try {
      await api.saveTaskSetTemplate(id);
      await refreshAll(data?.heatmap?.year, data?.heatmap?.month);
      showToast('📋 已存为可复用任务集模板');
    } catch (err) {
      showToast(err.message);
    }
  };

  const handleApplyTaskSetTemplate = async (id, name) => {
    try {
      const res = await api.applyTaskSetTemplate(id, { name });
      await refreshAll(data?.heatmap?.year, data?.heatmap?.month);
      showToast(`✨ 已套用模板，生成 ${res.count || 0} 条任务`);
    } catch (err) {
      showToast(err.message);
    }
  };

  const handleDeleteTaskSetTemplate = async (id) => {
    try {
      await api.deleteTaskSetTemplate(id);
      await refreshAll(data?.heatmap?.year, data?.heatmap?.month);
      showToast('已删除模板');
    } catch (err) {
      showToast(err.message);
    }
  };

  const handleCreateGoalSnapshot = async () => {
    try {
      await api.createGoalSnapshot({ week_start: weekBounds.start, week_end: weekBounds.end });
      await refreshAll(data?.heatmap?.year, data?.heatmap?.month);
      showToast('📜 已保存本周目标快照');
    } catch (err) {
      showToast(err.message);
    }
  };

  const handleDeleteGoalSnapshot = async (id) => {
    try {
      await api.deleteGoalSnapshot(id);
      await refreshAll(data?.heatmap?.year, data?.heatmap?.month);
      showToast('已删除历史快照');
    } catch (err) {
      showToast(err.message);
    }
  };

  // #23 Pin task to left Sidebar Deadlines Countdown
  const handlePinTaskToDeadline = async (task) => {
    try {
      let arr = [];
      try { arr = JSON.parse(data?.settings?.deadlines_json || '[]'); } catch { arr = []; }
      if (!Array.isArray(arr)) arr = [];
      const targetDate = task.due_date || data?.today;
      if (arr.some((d) => d.title === task.title && d.date === targetDate)) {
        showToast('该任务已在左侧截止日期倒计时中');
        return;
      }
      arr.push({ id: `task_${task.id}_${Date.now()}`, title: task.title, date: targetDate });
      await api.updateSettings({ deadlines_json: JSON.stringify(arr) });
      await refreshAll(data?.heatmap?.year, data?.heatmap?.month);
      showToast(`📌 已将「${task.title}」置顶到左侧截止日期倒计时`);
    } catch (err) {
      showToast(err.message);
    }
  };

  // #17 Save Custom Core Module Names & Icons
  const handleSaveCustomModules = async (nextFour) => {
    try {
      await api.updateSettings({ custom_modules_json: JSON.stringify(nextFour) });
      await refreshAll(data?.heatmap?.year, data?.heatmap?.month);
      showToast('✨ 4 大核心板块名称与图标已更新');
    } catch (err) {
      showToast(err.message);
    }
  };

  // #6 Desktop Scheduled Task Reminder Watcher (every 30s)
  useEffect(() => {
    if (!data?.tasks?.length) return undefined;
    const firedKey = 'mossdesk_fired_reminders';
    const checkReminders = () => {
      const now = new Date();
      const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      const todayStr = data.today;
      let fired = {};
      try { fired = JSON.parse(sessionStorage.getItem(firedKey) || '{}'); } catch { fired = {}; }
      for (const t of data.tasks) {
        if (t.done || !t.remind_time || t.remind_time !== hhmm) continue;
        if (t.skipped_date === todayStr) continue;
        const isRec = (t.recurrence_type && t.recurrence_type !== 'none') || t.is_daily === 1;
        if (!isRec && t.due_date !== todayStr) continue;
        const k = `${todayStr}_${t.id}_${hhmm}`;
        if (fired[k]) continue;
        fired[k] = 1;
        sessionStorage.setItem(firedKey, JSON.stringify(fired));
        window.mossDesktop?.notifyDesktop?.('⏰ MossDesk 任务提醒', `${t.title}（${hhmm}）`);
        showToast(`⏰ 提醒：${t.title}（${hhmm}）`);
      }
    };
    checkReminders();
    const iv = setInterval(checkReminders, 30000);
    return () => clearInterval(iv);
  }, [data?.tasks, data?.today]);

  // #25 Local Automation Workflow Heartbeat (checks every 60s)
  useEffect(() => {
    const runTick = async () => {
      try {
        const res = await api.tickAutomations();
        if (res?.triggered?.length) {
          for (const tr of res.triggered) {
            if (tr.notify) window.mossDesktop?.notify?.(tr.notify.title, tr.notify.body);
            showToast(`⚡ 自动化「${tr.ruleName}」：${tr.summary}`);
          }
          refreshAll(data?.heatmap?.year, data?.heatmap?.month);
        }
      } catch { /* ignore */ }
    };
    const iv = setInterval(runTick, 60000);
    return () => clearInterval(iv);
  }, [refreshAll, showToast, data?.heatmap?.year, data?.heatmap?.month]);

  const handleDeleteTask = async (id) => {
    const backup = data?.tasks?.find((t) => t.id === id);
    try {
      await api.deleteTask(id);
      await refreshAll(data?.heatmap?.year, data?.heatmap?.month);
      showToast('已删除任务', backup ? {
        onUndo: async () => {
          await api.createTask({
            title: backup.title,
            module: backup.module,
            priority: backup.priority,
            due_date: backup.due_date,
            file_id: backup.file_id,
            notes: backup.notes,
            is_daily: backup.is_daily,
            recurrence_type: backup.recurrence_type,
            recurrence_days: backup.recurrence_days,
            remind_time: backup.remind_time,
            task_set_id: backup.task_set_id,
            subtasks_json: backup.subtasks_json,
          });
          await refreshAll(data?.heatmap?.year, data?.heatmap?.month);
        },
      } : undefined);
    } catch (err) {
      showToast(err.message);
    }
  };

  const handleBumpGoal = async (goal, field) => {
    const nextVal = goal[field] >= 100 ? 0 : Math.min(100, goal[field] + 10);
    try {
      await api.updateGoal(goal.id, { [field]: nextVal });
      await refreshAll(data?.heatmap?.year, data?.heatmap?.month);
    } catch (err) {
      showToast(err.message);
    }
  };

  const handleUpdateGoal = async (id, patch) => {
    try {
      await api.updateGoal(id, patch);
      await refreshAll(data?.heatmap?.year, data?.heatmap?.month);
      showToast('已保存目标进度');
    } catch (err) {
      showToast(err.message);
    }
  };

  const handleUpdateReading = async (id, patch) => {
    try {
      const res = await api.updateBook(id, patch);
      await refreshAll(data?.heatmap?.year, data?.heatmap?.month);
      showToast('已更新书籍进度');
      return res.book;
    } catch (err) {
      showToast(err.message);
      return null;
    }
  };

  const handleCreateBook = async (payload) => {
    try {
      const res = await api.createBook(payload);
      await refreshAll(data?.heatmap?.year, data?.heatmap?.month);
      showToast(`《${payload.title}》已放入我的书库`);
      return res.book;
    } catch (err) {
      showToast(err.message);
      return null;
    }
  };

  const handleDeleteBook = async (id) => {
    try {
      await api.deleteBook(id);
      await refreshAll(data?.heatmap?.year, data?.heatmap?.month);
      showToast('已从书架移出该书籍');
    } catch (err) {
      showToast(err.message);
    }
  };

  const handleImportBookFile = async (file, coverColor = 'matcha') => {
    try {
      const uploaded = await api.uploadFile(file, { moduleName: '阅读', category: 'auto' });
      const meta = uploaded.ebookMeta || {};
      const cleanTitle = (meta.title && meta.title.trim()) || file.name.replace(/\.[^.]+$/, '');
      const cleanAuthor = (meta.author && meta.author.trim()) || '';
      const isNovelExt = /\.(txt|epub)$/i.test(file.name);
      await api.createBook({
        title: cleanTitle,
        author: cleanAuthor,
        category: isNovelExt ? '小说文学' : '专业技术',
        status: 'reading',
        progress: 0,
        cover_color: coverColor,
        cover_image: meta.coverImage || '',
        file_id: uploaded.file.id,
        notes: meta.chapterCount
          ? `已导入 EPUB 电子书：${file.name}（共 ${meta.chapterCount} 章）`
          : `已导入本地电子书：${file.name}`,
      });
      await refreshAll(data?.heatmap?.year, data?.heatmap?.month);
      showToast(`已导入《${cleanTitle}》并上架到我的书库`);
    } catch (err) {
      showToast(err.message);
    }
  };

  const handleUploadFiles = async (fileList, moduleName, folderId = 0) => {
    setUploading(true);
    try {
      for (const file of Array.from(fileList)) {
        await api.uploadFile(file, { moduleName, folderId });
      }
      await refreshAll(data?.heatmap?.year, data?.heatmap?.month);
      showToast(`已成功保存 ${fileList.length} 个原文件到本地资料库`);
    } catch (err) {
      showToast(err.message);
    } finally {
      setUploading(false);
    }
  };

  const handleUpdateFile = async (id, patch) => {
    try {
      const res = await api.updateFile(id, patch);
      await refreshAll(data?.heatmap?.year, data?.heatmap?.month);
      showToast('已保存文件摘录');
      return res.file;
    } catch (err) {
      showToast(err.message);
      return null;
    }
  };

  const handleDeleteFile = async (id) => {
    try {
      await api.deleteFile(id);
      if (previewFile?.id === id) setPreviewFile(null);
      await refreshAll(data?.heatmap?.year, data?.heatmap?.month);
      showToast('已移除文件');
    } catch (err) {
      showToast(err.message);
    }
  };

  const handleSummarizeFile = async (id) => {
    setSummarizingId(id);
    try {
      const res = await api.summarizeFile(id);
      await refreshAll(data?.heatmap?.year, data?.heatmap?.month);
      showToast('已完成 AI 文件摘要提炼');
      return res.file;
    } catch (err) {
      showToast(err.message);
      if (err.needsConfig) {
        setSettingsTab('ai');
        setSettingsOpen(true);
      }
      return null;
    } finally {
      setSummarizingId(null);
    }
  };

  const handleCreateNote = async (payload) => {
    try {
      const res = await api.createNote(payload);
      await refreshAll(data?.heatmap?.year, data?.heatmap?.month);
      showToast('已创建本地 .md 笔记');
      return res.note;
    } catch (err) {
      showToast(err.message);
      return null;
    }
  };

  const handleUpdateNote = async (id, patch) => {
    try {
      await api.updateNote(id, patch);
      await refreshAll(data?.heatmap?.year, data?.heatmap?.month);
      showToast('笔记已同步保存到本地 .md 文件');
    } catch (err) {
      showToast(err.message);
    }
  };

  const handleDeleteNote = async (id) => {
    try {
      await api.deleteNote(id);
      await refreshAll(data?.heatmap?.year, data?.heatmap?.month);
      showToast('已删除笔记');
    } catch (err) {
      showToast(err.message);
    }
  };

  const handleSaveSettings = async (patch) => {
    try {
      const res = await api.updateSettings(patch);
      setData((prev) => (prev ? { ...prev, settings: res.settings, aiConfigured: res.aiConfigured } : prev));
      showToast('设置已保存到本地数据库');
    } catch (err) {
      showToast(err.message);
    }
  };

  const handleBackupNow = async () => {
    setBackingUp(true);
    try {
      const res = await api.createBackupSnapshot();
      setData((prev) => (prev ? { ...prev, settings: res.settings, storageStats: res.storageStats } : prev));
      const snap = res.snapshot;
      if (snap.mirrorError) {
        showToast(`本地快照已创建，但${snap.mirrorError}`);
      } else if (snap.mirroredTo) {
        showToast(`快照已完成，并同步镜像至 ${snap.mirroredTo}`);
      } else {
        showToast(`本地快照 ${snap.snapName} 已创建（SQLite + JSON + MD）`);
      }
    } catch (err) {
      showToast(err.message);
    } finally {
      setBackingUp(false);
    }
  };

  const handleGenerateReview = async () => {
    setGeneratingReview(true);
    try {
      const res = await api.generateReview();
      setData((prev) => (prev ? { ...prev, latestReview: res.review } : prev));
      showToast(res.review?.is_ai ? 'AI 已根据本周真实数据生成复盘' : '已生成本地统计复盘（配置 AI Key 可开启大模型复盘）');
    } catch (err) {
      showToast(err.message);
    } finally {
      setGeneratingReview(false);
    }
  };

  const handleImportAiTasks = async (tasksToAdd) => {
    try {
      await api.createTasksBatch(tasksToAdd);
      await refreshAll(data?.heatmap?.year, data?.heatmap?.month);
      setActiveTab('tasks');
      showToast(`已将 ${tasksToAdd.length} 条 AI 拆解任务加入任务清单`);
    } catch (err) {
      showToast(err.message);
    }
  };

  const handleShiftNewsDate = async (delta) => {
    const baseDate = data?.dailyNews?.date || today;
    const nextDate = delta === 0 ? today : shiftDateStr(baseDate, delta);
    if (nextDate > today) return;
    setNewsLoading(true);
    try {
      const payload = await api.getNews(nextDate);
      setData((prev) => (prev ? { ...prev, dailyNews: payload } : prev));
    } catch (err) {
      showToast(err.message);
    } finally {
      setNewsLoading(false);
    }
  };

  const handleRefreshNews = async () => {
    setNewsRefreshing(true);
    try {
      const payload = await api.refreshNews();
      setData((prev) => (prev ? { ...prev, dailyNews: payload } : prev));
      showToast(`已提取今日最新要闻（共 ${payload.totalCount} 条${payload.aiCurated ? ' · AI 精选' : ''}）`);
    } catch (err) {
      showToast(err.message);
    } finally {
      setNewsRefreshing(false);
    }
  };

  const handleSaveNewsAsTask = async (newsItem, targetModule) => {
    await handleCreateTask({
      title: `阅读要闻：${newsItem.title}`,
      module: targetModule || 'reading',
      priority: 'P2',
      due_date: today,
      notes: newsItem.url,
    });
  };

  // --- Derived Metrics ---
  const today = data?.today || new Date().toISOString().slice(0, 10);
  const weekBounds = useMemo(() => getWeekBounds(today), [today]);

  const weekTasks = useMemo(() => {
    if (!data?.tasks) return [];
    return data.tasks.filter((t) => t.due_date >= weekBounds.start && t.due_date <= weekBounds.end);
  }, [data?.tasks, weekBounds]);

  const weeklyTotal = weekTasks.length;
  const weeklyDone = weekTasks.filter((t) => t.done === 1).length;
  const weeklyRate = weeklyTotal === 0 ? 0 : Math.round((weeklyDone / weeklyTotal) * 100);

  const todayTasks = useMemo(() => (data?.tasks || []).filter((t) => t.due_date === today), [data?.tasks, today]);
  const todayDone = todayTasks.filter((t) => t.done === 1).length;

  const folders = useMemo(() => {
    const set = new Set((data?.notes || []).map((n) => n.folder || '未分类'));
    return Array.from(set);
  }, [data?.notes]);

  const customModules = useMemo(() => {
    try {
      const parsed = JSON.parse(data?.settings?.custom_modules_json || '[]');
      if (Array.isArray(parsed) && parsed.length) {
        const overrideMap = new Map(parsed.map((m) => [m.id, m]));
        return MODULES.map((m) => (overrideMap.has(m.id) ? { ...m, name: overrideMap.get(m.id).name || m.name, icon: overrideMap.get(m.id).icon || m.icon } : m));
      }
    } catch { /* ignore */ }
    return MODULES;
  }, [data?.settings?.custom_modules_json]);

  if (loading || !data) {
    return (
      <div className="desk-app h-screen flex items-center justify-center text-sm" data-theme="matcha">
        正在加载 MossDesk 本地工作台...
      </div>
    );
  }

  const autoDayNight = data.settings?.auto_day_night === '1';
  const isDaytime = nowHour >= 7 && nowHour < 19;
  const theme = autoDayNight
    ? (isDaytime ? (data.settings?.day_theme || 'aurora') : (data.settings?.night_theme || 'forest'))
    : (data.settings?.theme || 'matcha');
  const fontFamily = data.settings?.font_family || 'system';
  const windowControlsStyle = data.settings?.window_controls_style || 'windows';
  const customAccent = /^#[0-9a-fA-F]{6}$/.test(data.settings?.custom_accent || '') ? data.settings.custom_accent : '';
  const homeLayout = (() => {
    const def = { news: true, topRow: true, goals: true, bottomRow: true };
    try { return { ...def, ...JSON.parse(data.settings?.home_layout_json || '{}') }; } catch { return def; }
  })();
  const wallpaperPreset = data.settings?.wallpaper_preset || 'none';
  const wallpaperOpacity = Number(data.settings?.wallpaper_opacity ?? 0.42);
  const wallpaperBlur = Number(data.settings?.wallpaper_blur ?? 10);
  const hasWallpaper = wallpaperPreset !== 'none';
  const presetObj = WALLPAPER_PRESETS.find((w) => w.id === wallpaperPreset);
  const highlightModule = ['research', 'reading', 'fitness', 'finance'].includes(activeTab) ? activeTab : null;

  const breadcrumbMap = {
    overview: '00 Home / 工作台',
    tasks: '01 Tasks & OKR / 任务与目标',
    timetable: '02 Timetable / 大学课表与固定日程',
    focus: '02 Focus / 番茄专注自习室',
    bookshelf: '我的书库 / 私人书架',
    files: '03 资料与知识库 / 文件预览 · AI问答 · Markdown 笔记',
    goals: '00 Home / 目标管理 (OKR)',
    research: '02 Modules / 学习',
    reading: '02 Modules / 语言',
    fitness: '02 Modules / 工作',
    finance: '02 Modules / 其他事项',
  };

  const openFilePreviewById = (fileId) => {
    const target = data.files.find((f) => f.id === fileId);
    if (target) {
      setActiveTab('files');
      setPreviewFile(target);
    }
  };

  return (
    <div
      className="desk-app h-screen flex flex-col overflow-hidden"
      data-theme={theme}
      data-font={fontFamily}
      data-wallpaper={hasWallpaper ? 'on' : 'off'}
      style={customAccent ? {
        '--desk-accent': customAccent,
        '--desk-accent-strong': `color-mix(in srgb, ${customAccent} 82%, #000000)`,
        '--desk-accent-soft': `color-mix(in srgb, ${customAccent} 14%, transparent)`,
      } : undefined}
    >
      {/* #1 Full-Bleed Wallpaper & Gaussian Blur Backdrop Layer */}
      {hasWallpaper && (
        <div
          id="mossWallpaperLayer"
          className="fixed inset-0 pointer-events-none z-0 transition-all duration-500"
          style={{
            backgroundImage: wallpaperPreset === 'custom'
              ? `url("/api/wallpaper?v=${wallpaperVersion}&p=${encodeURIComponent(data.settings?.wallpaper_path || '')}")`
              : (presetObj?.css || 'none'),
            backgroundSize: 'cover',
            backgroundPosition: 'center',
            opacity: wallpaperOpacity,
            filter: wallpaperBlur > 0 ? `blur(${wallpaperBlur}px) scale(1.06)` : 'none',
          }}
        />
      )}

      <div className="relative z-10 flex flex-col flex-1 min-h-0 overflow-hidden">
      <TitleBar
        breadcrumb={breadcrumbMap[activeTab] || '00 Home / 工作台'}
        theme={theme}
        windowControlsStyle={windowControlsStyle}
        onChangeTheme={handleChangeTheme}
        aiConfigured={data.aiConfigured}
        aiModel={data.settings?.ai_model}
        lastBackupAt={data.settings?.last_backup_at}
        backingUp={backingUp}
        onBackup={handleBackupNow}
        onOpenSearch={() => setSearchOpen(true)}
        onOpenSettings={(tabName) => { setSettingsTab(tabName); setSettingsOpen(true); }}
        onOpenAiDrawer={() => { setAiDrawerMode('chat'); setAiDrawerOpen(true); }}
        onToggleSidebar={() => setMobileSidebarOpen((v) => !v)}
      />

      <div className="flex flex-1 min-h-0 overflow-hidden">
        <Sidebar
          activeTab={activeTab}
          onSelectTab={(tab) => {
            if (tab === 'tasks') setTasksGoalsSubView('unified');
            setActiveTab(tab);
          }}
          onOpenAiDrawer={() => { setAiDrawerMode('chat'); setAiDrawerOpen(true); }}
          onOpenSearch={() => setSearchOpen(true)}
          onOpenSettings={(tabName) => { setSettingsTab(tabName); setSettingsOpen(true); }}
          onBackup={handleBackupNow}
          backingUp={backingUp}
          tasksCount={data.tasks.length}
          todayTasks={todayTasks}
          onToggleTask={handleToggleTask}
          onQuickCreateTask={(title) => handleCreateTask({ title, module: 'temp', priority: 'P1', due_date: today })}
          onCreateTask={handleCreateTask}
          onOpenAiBreakdown={() => { setAiDrawerMode('breakdown'); setAiDrawerOpen(true); }}
          modules={customModules}
          booksCount={(data.books || []).length}
          coursesCount={(data.courses || []).length}
          filesCount={data.files.length}
          notesCount={data.notes.length}
          folders={folders}
          onSelectFolder={setSelectedFolder}
          onSelectBookStatus={setBookStatusFilter}
          storageStats={data.storageStats}
          deadlinesJson={data.settings?.deadlines_json || ''}
          onSaveDeadlines={async (nextJson) => {
            await api.updateSettings({ deadlines_json: nextJson });
            await refreshAll();
          }}
          heatmap={data.heatmap}
          today={today}
          mobileOpen={mobileSidebarOpen}
          onCloseMobile={() => setMobileSidebarOpen(false)}
          onLogSidebarFocus={async (payload) => {
            try {
              await api.logFocusSession(payload);
              await refreshAll(data?.heatmap?.year, data?.heatmap?.month);
              showToast?.(`🍅 已记入专注 ${payload.duration_min} 分钟并点亮热力图`);
            } catch (err) {
              showToast?.(err.message || '记录失败', true);
            }
          }}
          timetableEntries={data.timetableEntries || []}
          settings={data.settings || {}}
          onOpenAutomation={() => setAutomationOpen(true)}
          onOpenAchievements={() => setAchievementsOpen(true)}
          onOpenTags={() => setTagsOpen(true)}
          onOpenLiterature={() => setLiteratureOpen(true)}
          onOpenMistakes={() => setMistakesOpen(true)}
          onOpenHealthTrash={() => setHealthTrashOpen(true)}
        />

        <main
          id="mossMainCanvas"
          className={`flex-1 min-h-0 min-w-0 p-2.5 sm:p-3 flex flex-col gap-2.5 desk-scrollbar ${
            activeTab === 'overview' || activeTab === 'tasks' || activeTab === 'goals' || activeTab === 'files' || activeTab === 'timetable'
              ? 'overflow-y-auto xl:overflow-hidden'
              : 'overflow-y-auto'
          }`}
        >
          <ErrorBoundary label={breadcrumbMap[activeTab] || '当前视图'} onReset={() => setActiveTab('overview')}>
          <Suspense fallback={<SkeletonTabView />}>
          {activeTab !== 'tasks' && activeTab !== 'goals' && activeTab !== 'files' && activeTab !== 'timetable' && (
            <HeroBanner
              theme={theme}
              today={today}
              quote={data.settings?.quote || ''}
              onSaveQuote={handleSaveQuote}
              weeklyRate={weeklyRate}
              weeklyDone={weeklyDone}
              weeklyTotal={weeklyTotal}
              todayDone={todayDone}
              todayTotal={todayTasks.length}
              recordedDays={data.recordedDays}
            />
          )}

          {/* Keep-Alive Main View Switcher (0ms Instant Switching) */}
          {visitedTabs.tasks && (
            <div className={activeTab === 'tasks' || activeTab === 'goals' ? 'flex-1 min-h-0 flex flex-col' : 'hidden'}>
              <TasksGoalsView
                key={tasksGoalsSubView}
                tasks={data.tasks}
                taskSets={data.taskSets || []}
                taskSetTemplates={data.taskSetTemplates || []}
                goalSnapshots={data.goalSnapshots || []}
                modules={customModules}
                weekTasks={weekTasks}
                weekBounds={weekBounds}
                goals={data.goals}
                files={data.files}
                focusDate={focusDate || today}
                today={today}
                initialSubView={tasksGoalsSubView}
                preselectedFileId={preselectedFileId}
                onClearPreselectedFile={() => setPreselectedFileId(null)}
                onShiftDay={(delta) => setFocusDate(delta === 0 ? today : shiftDateStr(focusDate || today, delta))}
                onCreateTask={handleCreateTask}
                onUpdateTask={handleUpdateTask}
                onToggleTask={handleToggleTask}
                onDeleteTask={handleDeleteTask}
                onReorderTasks={handleReorderTasks}
                onBatchTaskAction={handleBatchTaskAction}
                onCreateTaskSet={handleCreateTaskSet}
                onUpdateTaskSet={handleUpdateTaskSet}
                onDeleteTaskSet={handleDeleteTaskSet}
                onSaveTaskSetTemplate={handleSaveTaskSetTemplate}
                onApplyTaskSetTemplate={handleApplyTaskSetTemplate}
                onDeleteTaskSetTemplate={handleDeleteTaskSetTemplate}
                onCreateGoalSnapshot={handleCreateGoalSnapshot}
                onDeleteGoalSnapshot={handleDeleteGoalSnapshot}
                onPinTaskToDeadline={handlePinTaskToDeadline}
                onSaveCustomModules={handleSaveCustomModules}
                onPreviewFileId={openFilePreviewById}
                onUpdateGoal={handleUpdateGoal}
                onOpenAiBreakdown={() => { setAiDrawerMode('breakdown'); setAiDrawerOpen(true); }}
                onGoFiles={() => setActiveTab('files')}
                onRefreshAll={() => refreshAll(data?.heatmap?.year, data?.heatmap?.month)}
                onNotify={showToast}
              />
            </div>
          )}

          {visitedTabs.bookshelf && (
            <div className={activeTab === 'bookshelf' ? 'flex-1 min-h-0 flex flex-col' : 'hidden'}>
              <BookshelfView
                key={bookStatusFilter}
                books={data.books || []}
                files={data.files}
                savedCategories={data.settings?.book_categories || ''}
                onSaveCategories={(list) => handleSaveSettings({ book_categories: JSON.stringify(list) })}
                aiConfigured={data.aiConfigured}
                aiModel={data.settings?.ai_model}
                initialStatusFilter={bookStatusFilter}
                onCreateBook={handleCreateBook}
                onUpdateBook={handleUpdateReading}
                onDeleteBook={handleDeleteBook}
                onImportBookFile={handleImportBookFile}
                onRefreshAll={() => refreshAll(data?.heatmap?.year, data?.heatmap?.month)}
                onNotify={showToast}
                onOpenAiSettings={() => { setSettingsTab('ai'); setSettingsOpen(true); }}
              />
            </div>
          )}

          {visitedTabs.courses && (
            <div className={activeTab === 'courses' ? 'flex-1 min-h-0 flex flex-col' : 'hidden'}>
              <CoursesView
                courses={data.courses || []}
                savedCategories={data.settings?.course_categories || ''}
                onSaveCategories={(list) => handleSaveSettings({ course_categories: JSON.stringify(list) })}
                aiConfigured={data.aiConfigured}
                aiModel={data.settings?.ai_model}
                externalCourseJump={pendingCourseJump}
                onClearExternalJump={() => setPendingCourseJump(null)}
                onRefreshAll={() => refreshAll(data?.heatmap?.year, data?.heatmap?.month)}
                onNotify={showToast}
                onOpenAiSettings={() => { setSettingsTab('ai'); setSettingsOpen(true); }}
              />
            </div>
          )}

          {visitedTabs.focus && (
            <div className={activeTab === 'focus' ? 'flex-1 min-h-0 flex flex-col' : 'hidden'}>
              <FocusStudioView
                todayTasks={todayTasks}
                quote={data.settings?.quote}
                settings={data.settings}
                onRefreshAll={() => refreshAll(data?.heatmap?.year, data?.heatmap?.month)}
                onNotify={showToast}
              />
            </div>
          )}

          {visitedTabs.english && (
            <div className={activeTab === 'english' ? 'flex-1 min-h-0 flex flex-col' : 'hidden'}>
              <EnglishView
                onRefreshAll={() => refreshAll(data?.heatmap?.year, data?.heatmap?.month)}
                onNotify={showToast}
                onOpenAiSettings={() => { setSettingsTab('ai'); setSettingsOpen(true); }}
              />
            </div>
          )}

          {visitedTabs.timetable && (
            <div className={activeTab === 'timetable' ? 'flex-1 min-h-0 flex flex-col' : 'hidden'}>
              <TimetableView
                entries={data.timetableEntries || []}
                settings={data.settings || {}}
                onSaveSettings={handleSaveSettings}
                onPinDeadline={handlePinTaskToDeadline}
                onRefreshAll={() => refreshAll(data?.heatmap?.year, data?.heatmap?.month)}
                onNotify={showToast}
              />
            </div>
          )}

          {visitedTabs.files && (
            <div className={activeTab === 'files' ? 'flex-1 min-h-0 flex flex-col' : 'hidden'}>
              <FileVaultView
                files={data.files}
                trashedFiles={data.trashedFiles || []}
                fileFolders={data.fileFolders || []}
                savedFileGroups={data.settings?.file_groups_json || ''}
                onSaveFileGroups={(list) => handleSaveSettings({ file_groups_json: JSON.stringify(list) })}
                dataDir={data.storageStats?.dataDir}
                uploading={uploading}
                summarizingId={summarizingId}
                previewFile={previewFile}
                onSetPreviewFile={setPreviewFile}
                onUploadFiles={handleUploadFiles}
                onUpdateFile={handleUpdateFile}
                onDeleteFile={handleDeleteFile}
                onSummarizeFile={handleSummarizeFile}
                onRefreshAll={() => refreshAll(data?.heatmap?.year, data?.heatmap?.month)}
                onNotify={showToast}
                aiConfigured={data.aiConfigured}
                aiModel={data.settings?.ai_model || ''}
                onOpenAiSettings={() => { setSettingsTab('ai'); setSettingsOpen(true); }}
                onJumpKnowledgeNote={(note) => {
                  if (note?.folder) setSelectedFolder(note.folder);
                }}
                onAttachToTask={(fid) => {
                  setPreselectedFileId(fid);
                  setActiveTab('overview');
                  showToast('已选中该文件，可直接填写任务标题并创建');
                }}
                initialNoteJump={pendingNoteJump}
                onClearInitialNoteJump={() => setPendingNoteJump(null)}
                onOpenSemanticSearch={() => { setSearchMode('semantic'); setSearchOpen(true); }}
                pendingPdfPageJump={pendingPdfPageJump}
                onClearPendingPdfPageJump={() => setPendingPdfPageJump(null)}
                openClipperSignal={clipperSignal}
                notes={data.notes}
                selectedNoteFolder={selectedFolder}
                onSelectNoteFolder={setSelectedFolder}
                onCreateNote={handleCreateNote}
                onUpdateNote={handleUpdateNote}
                onDeleteNote={handleDeleteNote}
                onOpenBookBacklink={({ bookId, ratio, page, chapter }) => {
                  const targetBook = (data.books || []).find((b) => b.id === bookId);
                  if (!targetBook) {
                    showToast('未找到对应的书库书籍（可能已被移出书架）');
                    return;
                  }
                  if (!targetBook.file_id) {
                    setActiveTab('bookshelf');
                    showToast(`《${targetBook.title}》尚未绑定本地电子书文件`);
                    return;
                  }
                  setQuickReaderBook({ ...targetBook, _jump: { ratio, page, chapter } });
                }}
                onOpenCourseBacklink={({ courseId, ep, sec }) => {
                  const targetCourse = (data.courses || []).find((c) => c.id === courseId);
                  if (!targetCourse) {
                    showToast('未找到对应的在线课程（可能已被移除）');
                    return;
                  }
                  setPendingCourseJump({ courseId, ep, sec, ts: Date.now() });
                  setActiveTab('courses');
                }}
              />
            </div>
          )}

          <div className={activeTab === 'overview' || Boolean(highlightModule) ? 'flex-1 min-h-0 flex flex-col gap-2.5' : 'hidden'}>
              {highlightModule ? (
                <FocusBoard
                  tasks={data.tasks}
                  focusDate={focusDate || today}
                  today={today}
                  highlightModule={highlightModule}
                  onShiftDay={(delta) => setFocusDate(delta === 0 ? today : shiftDateStr(focusDate || today, delta))}
                  onToggleTask={handleToggleTask}
                  onDeleteTask={handleDeleteTask}
                  onPreviewFileId={openFilePreviewById}
                />
              ) : homeLayout.news ? (
                <DailyNewsBoard
                  news={data.dailyNews}
                  today={today}
                  loading={newsLoading}
                  refreshing={newsRefreshing}
                  onShiftDate={handleShiftNewsDate}
                  onRefresh={handleRefreshNews}
                  onSaveAsTask={handleSaveNewsAsTask}
                />
              ) : null}

              {homeLayout.topRow && (
              <section className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 shrink-0">
                <div className="lg:col-span-4 flex flex-col">
                  <TodayTasksCard
                    todayTasks={todayTasks}
                    totalTasksCount={data.tasks.length}
                    onToggleTask={handleToggleTask}
                    onGoTasks={() => setActiveTab('tasks')}
                  />
                </div>
                <div className="lg:col-span-4 flex flex-col">
                  <WeeklyOverview weekTasks={weekTasks} weekBounds={weekBounds} />
                </div>
                <div className="lg:col-span-4 flex flex-col">
                  <ReadingCard
                    reading={data.reading}
                    files={data.files}
                    onUpdateReading={handleUpdateReading}
                    onOpenFile={() => data.reading?.file_id && setQuickReaderBook(data.reading)}
                    onGoBookshelf={() => setActiveTab('bookshelf')}
                  />
                </div>
              </section>
              )}

              {homeLayout.goals && (
              <GoalRings
                goals={data.goals}
                tasks={data.tasks}
                highlightModule={highlightModule}
                onManageGoals={() => { setTasksGoalsSubView('okr'); setActiveTab('tasks'); }}
              />
              )}

              {homeLayout.bottomRow && (
              <section className="grid grid-cols-1 xl:grid-cols-12 gap-2.5 flex-1 min-h-[210px]">
                <div className="xl:col-span-4 min-h-0 flex flex-col gap-2">
                  <div className="flex-[1.25] min-h-0">
                    <HeatmapCard
                      compact
                      heatmap={data.heatmap}
                      today={today}
                      onShiftMonth={(delta) => {
                        const dt = new Date(data.heatmap.year, data.heatmap.month - 1 + delta, 1);
                        refreshHeatmap(dt.getFullYear(), dt.getMonth() + 1);
                      }}
                    />
                  </div>
                  <div className="flex-[0.75] min-h-0">
                    <QuickTranslateCard />
                  </div>
                </div>
                <div className="xl:col-span-4 min-h-0">
                  <WeeklyStudyChartCard
                    trend={data.weeklyStudyTrend || []}
                    breakdown={data.weeklyStudyBreakdown || []}
                    onGoFocus={() => setActiveTab('focus')}
                  />
                </div>
                <div className="xl:col-span-4 min-h-0">
                  <AiReviewCard
                    review={data.latestReview}
                    aiConfigured={data.aiConfigured}
                    aiModel={data.settings?.ai_model}
                    generating={generatingReview}
                    onRegenerate={handleGenerateReview}
                    onOpenChat={() => { setAiDrawerMode('chat'); setAiDrawerOpen(true); }}
                    onOpenSettings={() => { setSettingsTab('ai'); setSettingsOpen(true); }}
                    onOpenTimeline={() => setTimelineOpen(true)}
                  />
                </div>
              </section>
              )}
            </div>
      </Suspense>
          </ErrorBoundary>
        </main>
      </div>

      {/* Drawers & Modals (Lazy-loaded #8) */}
      <Suspense fallback={null}>
      <AiDrawer
        open={aiDrawerOpen}
        initialMode={aiDrawerMode}
        aiConfigured={data.aiConfigured}
        aiModel={data.settings?.ai_model}
        tasksCount={data.tasks.length}
        filesCount={data.files.length}
        today={today}
        onClose={() => setAiDrawerOpen(false)}
        onOpenSettings={() => { setAiDrawerOpen(false); setSettingsTab('ai'); setSettingsOpen(true); }}
        onChat={api.chatAi}
        onBreakdown={api.breakdownTasks}
        onImportTasks={handleImportAiTasks}
        onDataChanged={() => refreshAll()}
      />

      <SettingsModal
        open={settingsOpen}
        initialTab={settingsTab}
        settings={data.settings || {}}
        storageStats={data.storageStats}
        onClose={() => setSettingsOpen(false)}
        onSaveSettings={handleSaveSettings}
        onUploadWallpaper={async (file) => {
          try {
            const res = await api.uploadWallpaper(file);
            setWallpaperVersion((v) => v + 1);
            setData((prev) => ({ ...prev, settings: res.settings }));
            showToast('🖼️ 自定义壁纸已应用');
          } catch (err) {
            showToast(err.message || '壁纸上传失败');
          }
        }}
        onClearWallpaper={async () => {
          const res = await api.clearWallpaper();
          setData((prev) => ({ ...prev, settings: res.settings }));
          showToast('已清除壁纸');
        }}
        onTestAi={api.testAi}
        onBackupNow={handleBackupNow}
        onCheckUpdate={api.checkAppUpdate}
        onOpenOnboarding={() => setOnboardingOpen(true)}
      />

      <SearchModal
        open={searchOpen}
        initialMode={searchMode}
        tasks={data.tasks}
        books={data.books || []}
        files={data.files}
        notes={data.notes}
        onClose={() => { setSearchOpen(false); setSearchMode('quick'); }}
        onJumpTask={(t) => { setFocusDate(t.due_date); setActiveTab('tasks'); }}
        onJumpBook={() => setActiveTab('bookshelf')}
        onJumpFile={(f, pageNum = 1) => {
          setActiveTab('files');
          setPreviewFile(f);
          if (pageNum && (f.category === 'pdf' || /\.pdf$/i.test(f.original_name || ''))) {
            setPendingPdfPageJump({ file: f, pageNum, ts: Date.now() });
          }
        }}
        onJumpNote={(n) => {
          setSelectedFolder(n.folder || '全部');
          setPendingNoteJump({ id: n.id, folder: n.folder || '全部', ts: Date.now() });
          setActiveTab('files');
        }}
        onRunCommand={(cmd) => {
          if (cmd.startsWith('tab:')) setActiveTab(cmd.slice(4));
          else if (cmd.startsWith('settings:')) { setSettingsTab(cmd.slice(9)); setSettingsOpen(true); }
          else if (cmd === 'ai:chat') { setAiDrawerMode('chat'); setAiDrawerOpen(true); }
          else if (cmd === 'modal:timeline') setTimelineOpen(true);
          else if (cmd === 'modal:achievements') setAchievementsOpen(true);
          else if (cmd === 'modal:tags') setTagsOpen(true);
          else if (cmd === 'modal:literature') setLiteratureOpen(true);
          else if (cmd === 'modal:mistakes') setMistakesOpen(true);
          else if (cmd === 'modal:health') setHealthTrashOpen(true);
          else if (cmd === 'modal:automation') setAutomationOpen(true);
          else if (cmd === 'modal:clipper') { setActiveTab('files'); setClipperSignal((s) => s + 1); }
          else if (cmd === 'backup:now') handleBackupNow();
          else if (cmd.startsWith('theme:')) handleChangeTheme(cmd.slice(6));
        }}
      />

      <DailyTimelineModal
        open={timelineOpen}
        initialDate={focusDate || today}
        onClose={() => setTimelineOpen(false)}
        onJumpNote={(n) => {
          setSelectedFolder(n.folder || '全部');
          setPendingNoteJump({ id: n.id, folder: n.folder || '全部', ts: Date.now() });
          setActiveTab('files');
        }}
        onRefreshAll={() => refreshAll(data?.heatmap?.year, data?.heatmap?.month)}
        onNotify={showToast}
      />

      {quickReaderBook && (
        <BookReaderModal
          book={quickReaderBook}
          allBooks={data.books || []}
          initialJump={quickReaderBook._jump || null}
          aiConfigured={data.aiConfigured}
          aiModel={data.settings?.ai_model}
          onClose={() => setQuickReaderBook(null)}
          onBookMutated={() => refreshAll(data?.heatmap?.year, data?.heatmap?.month)}
          onNotify={showToast}
          onOpenAiSettings={() => { setSettingsTab('ai'); setSettingsOpen(true); }}
        />
      )}

      <OnboardingModal
        open={onboardingOpen}
        currentTheme={theme}
        onSelectTheme={handleChangeTheme}
        onComplete={async (patch) => {
          localStorage.setItem('mossdesk_onboarding_seen', '1');
          setOnboardingOpen(false);
          const cleanPatch = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined));
          await handleSaveSettings(cleanPatch);
          showToast('🎉 工作台初始化完成，祝学习高效！');
        }}
        onOpenAiSettings={() => { setSettingsTab('ai'); setSettingsOpen(true); }}
      />
      <AutomationModal
        open={automationOpen}
        onClose={() => setAutomationOpen(false)}
        onRefreshAll={() => refreshAll(data?.heatmap?.year, data?.heatmap?.month)}
        onNotify={showToast}
      />
      <AchievementsReportModal
        open={achievementsOpen}
        onClose={() => setAchievementsOpen(false)}
        onNotify={showToast}
      />
      <GlobalTagsModal
        open={tagsOpen}
        onClose={() => setTagsOpen(false)}
        onJumpTask={(t) => { if (t?.due_date) setFocusDate(t.due_date); setActiveTab('tasks'); }}
        onJumpFileId={(fid) => openFilePreviewById(fid)}
        onJumpNote={(n) => {
          setSelectedFolder(n.folder || '全部');
          setPendingNoteJump({ id: n.id, folder: n.folder || '全部', ts: Date.now() });
          setActiveTab('files');
        }}
        onJumpBook={() => setActiveTab('bookshelf')}
        onJumpCourse={() => setActiveTab('courses')}
        onOpenLiterature={() => setLiteratureOpen(true)}
        onOpenMistakes={() => setMistakesOpen(true)}
      />
      <LiteratureModal
        open={literatureOpen}
        files={data.files}
        onClose={() => setLiteratureOpen(false)}
        onJumpFileId={(fid) => openFilePreviewById(fid)}
        onNotify={showToast}
      />
      <MistakesHubModal
        open={mistakesOpen}
        onClose={() => setMistakesOpen(false)}
        onNotify={showToast}
      />
      <HealthTrashModal
        open={healthTrashOpen}
        onClose={() => setHealthTrashOpen(false)}
        onRefreshAll={() => refreshAll(data?.heatmap?.year, data?.heatmap?.month)}
        onNotify={showToast}
      />
      </Suspense>

      {/* #26 Dynamic Island Toast with Countdown Bar & 5s Undo */}
      {toast && (
        <div
          key={toast.text}
          className="toast-island fixed bottom-5 left-1/2 z-[80] px-4 py-2 rounded-full shadow-2xl border text-xs font-medium flex items-center gap-3 overflow-hidden backdrop-blur-xl"
          style={{
            backgroundColor: 'color-mix(in srgb, var(--desk-text) 90%, transparent)',
            color: 'var(--desk-card)',
            borderColor: 'color-mix(in srgb, var(--desk-accent) 45%, transparent)',
            '--toast-dur': toast.onUndo ? '5000ms' : '2800ms',
          }}
        >
          <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: 'var(--desk-accent)' }} />
          <span>{toast.text}</span>
          {toast.onUndo && (
            <button
              type="button"
              onClick={async () => {
                const fn = toast.onUndo;
                setToast(null);
                await fn();
                showToast('↩️ 已撤销操作');
              }}
              className="px-2.5 py-0.5 rounded-full font-bold cursor-pointer hover:opacity-85"
              style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
            >
              撤销
            </button>
          )}
          <div className="toast-bar absolute left-0 right-0 bottom-0 h-[2px]" style={{ backgroundColor: 'var(--desk-accent)' }} />
        </div>
      )}
      <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
      <ConfirmModal />
      </div>
    </div>
  );
}
