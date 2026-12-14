import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from './api.js';
import { MODULE_MAP, getWeekBounds, shiftDateStr } from './constants.js';
import TitleBar from './components/TitleBar.jsx';
import Sidebar from './components/Sidebar.jsx';
import HeroBanner from './components/HeroBanner.jsx';
import DailyNewsBoard from './components/DailyNewsBoard.jsx';
import FocusBoard from './components/FocusBoard.jsx';
import QuickAddTask from './components/QuickAddTask.jsx';
import WeeklyOverview from './components/WeeklyOverview.jsx';
import ReadingCard from './components/ReadingCard.jsx';
import GoalRings from './components/GoalRings.jsx';
import HeatmapCard from './components/HeatmapCard.jsx';
import AiReviewCard from './components/AiReviewCard.jsx';
import FileVaultView from './components/FileVaultView.jsx';
import BookshelfView from './components/BookshelfView.jsx';
import CoursesView from './components/CoursesView.jsx';
import BookReaderModal from './components/BookReaderModal.jsx';
import KnowledgeView from './components/KnowledgeView.jsx';
import GoalsView from './components/GoalsView.jsx';
import AiDrawer from './components/AiDrawer.jsx';
import SettingsModal from './components/SettingsModal.jsx';
import SearchModal from './components/SearchModal.jsx';

export default function App() {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState(null);
  const [activeTab, setActiveTab] = useState('overview');
  const [focusDate, setFocusDate] = useState('');
  const [selectedFolder, setSelectedFolder] = useState('全部');
  const [bookStatusFilter, setBookStatusFilter] = useState('all');
  const [preselectedFileId, setPreselectedFileId] = useState(null);
  const [previewFile, setPreviewFile] = useState(null);
  const [quickReaderBook, setQuickReaderBook] = useState(null);
  const [pendingCourseJump, setPendingCourseJump] = useState(null);

  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [aiDrawerOpen, setAiDrawerOpen] = useState(false);
  const [aiDrawerMode, setAiDrawerMode] = useState('chat');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState('ai');
  const [searchOpen, setSearchOpen] = useState(false);

  const [uploading, setUploading] = useState(false);
  const [backingUp, setBackingUp] = useState(false);
  const [generatingReview, setGeneratingReview] = useState(false);
  const [summarizingId, setSummarizingId] = useState(null);
  const [newsLoading, setNewsLoading] = useState(false);
  const [newsRefreshing, setNewsRefreshing] = useState(false);
  const [toast, setToast] = useState('');

  const showToast = useCallback((msg) => {
    setToast(msg);
    clearTimeout(window.__mossToastTimer);
    window.__mossToastTimer = setTimeout(() => setToast(''), 2800);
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
      } else if (e.key === 'Escape') {
        setSearchOpen(false);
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
      await api.updateTask(task.id, { done: task.done ? 0 : 1 });
      await refreshAll(data?.heatmap?.year, data?.heatmap?.month);
    } catch (err) {
      showToast(err.message);
    }
  };

  const handleDeleteTask = async (id) => {
    try {
      await api.deleteTask(id);
      await refreshAll(data?.heatmap?.year, data?.heatmap?.month);
      showToast('已删除任务');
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

  const handleUploadFiles = async (fileList, moduleName) => {
    setUploading(true);
    try {
      for (const file of Array.from(fileList)) {
        await api.uploadFile(file, { moduleName });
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

  if (loading || !data) {
    return (
      <div className="desk-app h-screen flex items-center justify-center text-sm" data-theme="matcha">
        正在加载 MossDesk 本地工作台...
      </div>
    );
  }

  const theme = data.settings?.theme || 'matcha';
  const highlightModule = ['research', 'reading', 'fitness', 'finance'].includes(activeTab) ? activeTab : null;

  const breadcrumbMap = {
    overview: '00 Home / 工作台',
    tasks: '01 Tasks / 任务清单',
    bookshelf: '我的书库 / 私人书架',
    files: '04 文件资料库 / 上传与预览',
    knowledge: '03 我的知识库 / Markdown 笔记',
    goals: '00 Home / 目标管理 (OKR)',
    research: '02 Modules / 科研',
    reading: '02 Modules / 阅读',
    fitness: '02 Modules / 健身',
    finance: '02 Modules / 理财',
  };

  const openFilePreviewById = (fileId) => {
    const target = data.files.find((f) => f.id === fileId);
    if (target) {
      setActiveTab('files');
      setPreviewFile(target);
    }
  };

  return (
    <div className="desk-app h-screen flex flex-col overflow-hidden" data-theme={theme}>
      <TitleBar
        breadcrumb={breadcrumbMap[activeTab] || '00 Home / 工作台'}
        theme={theme}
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
          onSelectTab={setActiveTab}
          onOpenAiDrawer={() => { setAiDrawerMode('chat'); setAiDrawerOpen(true); }}
          onOpenSearch={() => setSearchOpen(true)}
          onOpenSettings={(tabName) => { setSettingsTab(tabName); setSettingsOpen(true); }}
          onBackup={handleBackupNow}
          backingUp={backingUp}
          tasksCount={data.tasks.length}
          booksCount={(data.books || []).length}
          coursesCount={(data.courses || []).length}
          filesCount={data.files.length}
          notesCount={data.notes.length}
          folders={folders}
          onSelectFolder={setSelectedFolder}
          onSelectBookStatus={setBookStatusFilter}
          storageStats={data.storageStats}
          heatmap={data.heatmap}
          today={today}
          mobileOpen={mobileSidebarOpen}
          onCloseMobile={() => setMobileSidebarOpen(false)}
        />

        <main
          id="mossMainCanvas"
          className={`flex-1 min-w-0 min-h-0 p-2.5 sm:p-3 flex flex-col gap-2.5 desk-scrollbar ${
            activeTab === 'overview' ? 'overflow-y-auto xl:overflow-hidden' : 'overflow-y-auto'
          }`}
        >
          <HeroBanner
            quote={data.settings?.quote || '坚冰还盖着北海的时候，我看见了怒放的梅花'}
            onSaveQuote={handleSaveQuote}
            weeklyRate={weeklyRate}
            weeklyDone={weeklyDone}
            weeklyTotal={weeklyTotal}
            todayDone={todayDone}
            todayTotal={todayTasks.length}
            recordedDays={data.recordedDays}
          />

          {/* Top Module Navigation Tabs */}
          <div
            className="flex items-center justify-between gap-3 border-b pb-1.5 overflow-x-auto whitespace-nowrap desk-scrollbar shrink-0"
            style={{ borderColor: 'var(--desk-border)' }}
          >
            <div className="flex items-center gap-1">
              {[
                { id: 'overview', label: '总览' },
                { id: 'tasks', label: `✅ 任务清单 (${data.tasks.length})` },
                { id: 'bookshelf', label: `📚 我的书库 (${(data.books || []).length})` },
                { id: 'courses', label: `🎓 在线课程 (${(data.courses || []).length})` },
                { id: 'research', label: '🔬 科研' },
                { id: 'reading', label: '📖 阅读' },
                { id: 'fitness', label: '🏃 健身' },
                { id: 'finance', label: '💰 理财' },
                { id: 'files', label: `📎 文件资料库 (${data.files.length})` },
                { id: 'knowledge', label: `📘 知识库 (${data.notes.length})` },
                { id: 'goals', label: '🎯 目标管理' },
              ].map((t) => {
                const active = activeTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveTab(t.id)}
                    className="px-2.5 py-1 rounded-xl text-xs transition cursor-pointer"
                    style={{
                      backgroundColor: active ? 'var(--desk-accent-soft)' : 'transparent',
                      color: active ? 'var(--desk-accent-strong)' : 'var(--desk-muted)',
                      fontWeight: active ? 600 : 500,
                    }}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>

            {highlightModule && (
              <div className="flex items-center gap-2 text-xs shrink-0">
                <span style={{ color: 'var(--desk-accent-strong)' }}>
                  高亮模块：{MODULE_MAP[highlightModule]?.name}
                </span>
                <button
                  type="button"
                  onClick={() => setActiveTab('overview')}
                  className="px-2 py-0.5 rounded-lg border cursor-pointer"
                  style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)' }}
                >
                  返回总览
                </button>
              </div>
            )}
          </div>

          {/* Main View Switcher */}
          {activeTab === 'tasks' ? (
            <div className="space-y-4">
              <FocusBoard
                tasks={data.tasks}
                focusDate={focusDate || today}
                today={today}
                highlightModule={null}
                onShiftDay={(delta) => setFocusDate(delta === 0 ? today : shiftDateStr(focusDate || today, delta))}
                onToggleTask={handleToggleTask}
                onDeleteTask={handleDeleteTask}
                onPreviewFileId={openFilePreviewById}
              />
              <section className="grid grid-cols-1 lg:grid-cols-12 gap-3">
                <div className="lg:col-span-6 flex flex-col">
                  <QuickAddTask
                    defaultDate={focusDate || today}
                    files={data.files}
                    preselectedFileId={preselectedFileId}
                    onClearPreselectedFile={() => setPreselectedFileId(null)}
                    onCreateTask={handleCreateTask}
                    onOpenAiBreakdown={() => { setAiDrawerMode('breakdown'); setAiDrawerOpen(true); }}
                    onGoFiles={() => setActiveTab('files')}
                  />
                </div>
                <div className="lg:col-span-6 flex flex-col">
                  <WeeklyOverview weekTasks={weekTasks} weekBounds={weekBounds} />
                </div>
              </section>
            </div>
          ) : activeTab === 'bookshelf' ? (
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
          ) : activeTab === 'courses' ? (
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
          ) : activeTab === 'files' ? (
            <FileVaultView
              files={data.files}
              dataDir={data.storageStats?.dataDir}
              uploading={uploading}
              summarizingId={summarizingId}
              previewFile={previewFile}
              onSetPreviewFile={setPreviewFile}
              onUploadFiles={handleUploadFiles}
              onUpdateFile={handleUpdateFile}
              onDeleteFile={handleDeleteFile}
              onSummarizeFile={handleSummarizeFile}
              onAttachToTask={(fid) => {
                setPreselectedFileId(fid);
                setActiveTab('overview');
                showToast('已选中该文件，可直接填写任务标题并创建');
              }}
            />
          ) : activeTab === 'knowledge' ? (
            <KnowledgeView
              notes={data.notes}
              selectedFolder={selectedFolder}
              onSelectFolder={setSelectedFolder}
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
          ) : activeTab === 'goals' ? (
            <GoalsView
              goals={data.goals}
              onUpdateGoal={handleUpdateGoal}
              onOpenAiBreakdown={() => { setAiDrawerMode('breakdown'); setAiDrawerOpen(true); }}
            />
          ) : (
            <div className="flex-1 min-h-0 flex flex-col gap-2.5">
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
              ) : (
                <DailyNewsBoard
                  news={data.dailyNews}
                  today={today}
                  loading={newsLoading}
                  refreshing={newsRefreshing}
                  onShiftDate={handleShiftNewsDate}
                  onRefresh={handleRefreshNews}
                  onSaveAsTask={handleSaveNewsAsTask}
                />
              )}

              <section className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 shrink-0">
                <div className="lg:col-span-4 flex flex-col">
                  <QuickAddTask
                    defaultDate={focusDate || today}
                    files={data.files}
                    preselectedFileId={preselectedFileId}
                    onClearPreselectedFile={() => setPreselectedFileId(null)}
                    onCreateTask={handleCreateTask}
                    onOpenAiBreakdown={() => { setAiDrawerMode('breakdown'); setAiDrawerOpen(true); }}
                    onGoFiles={() => setActiveTab('files')}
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

              <GoalRings
                goals={data.goals}
                highlightModule={highlightModule}
                onBumpGoal={handleBumpGoal}
                onManageGoals={() => setActiveTab('goals')}
              />

              <section className="grid grid-cols-1 xl:grid-cols-12 gap-2.5 flex-1 min-h-[168px]">
                <div className="xl:col-span-5 min-h-0">
                  <HeatmapCard
                    heatmap={data.heatmap}
                    today={today}
                    onShiftMonth={(delta) => {
                      const dt = new Date(data.heatmap.year, data.heatmap.month - 1 + delta, 1);
                      refreshHeatmap(dt.getFullYear(), dt.getMonth() + 1);
                    }}
                  />
                </div>
                <div className="xl:col-span-7 min-h-0">
                  <AiReviewCard
                    review={data.latestReview}
                    aiConfigured={data.aiConfigured}
                    aiModel={data.settings?.ai_model}
                    generating={generatingReview}
                    onRegenerate={handleGenerateReview}
                    onOpenChat={() => { setAiDrawerMode('chat'); setAiDrawerOpen(true); }}
                    onOpenSettings={() => { setSettingsTab('ai'); setSettingsOpen(true); }}
                  />
                </div>
              </section>
            </div>
          )}
        </main>
      </div>

      {/* Drawers & Modals */}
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
      />

      <SettingsModal
        open={settingsOpen}
        initialTab={settingsTab}
        settings={data.settings || {}}
        storageStats={data.storageStats}
        onClose={() => setSettingsOpen(false)}
        onSaveSettings={handleSaveSettings}
        onTestAi={api.testAi}
        onBackupNow={handleBackupNow}
      />

      <SearchModal
        open={searchOpen}
        tasks={data.tasks}
        books={data.books || []}
        files={data.files}
        notes={data.notes}
        onClose={() => setSearchOpen(false)}
        onJumpTask={(t) => { setFocusDate(t.due_date); setActiveTab('tasks'); }}
        onJumpBook={() => setActiveTab('bookshelf')}
        onJumpFile={(f) => { setActiveTab('files'); setPreviewFile(f); }}
        onJumpNote={(n) => { setSelectedFolder(n.folder); setActiveTab('knowledge'); }}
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

      {/* Toast Notification */}
      {toast && (
        <div
          className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full shadow-xl border text-xs font-medium"
          style={{ backgroundColor: 'var(--desk-text)', color: 'var(--desk-card)', borderColor: 'var(--desk-border)' }}
        >
          {toast}
        </div>
      )}
    </div>
  );
}
