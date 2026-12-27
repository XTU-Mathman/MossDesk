import React, { useEffect, useState } from 'react';
import {
  LayoutGrid,
  CheckSquare,
  Library,
  PlayCircle,
  Languages,
  FolderOpen,
  BookOpen,
  Target,
  Sparkles,
  Shield,
  Settings,
  Search,
  ChevronLeft,
  ChevronRight,
  Play,
  Pause,
  RotateCcw,
  Plus,
  Trash2,
  Clock,
  Timer,
  CalendarDays,
  Workflow,
  Trophy,
  Hash,
  BookMarked,
  Brain,
  ShieldCheck,
  PanelLeftClose,
  PanelLeftOpen,
  Boxes,
  Smartphone,
  HardDrive,
  X,
} from 'lucide-react';
import { formatBytes, getIsoWeekNumber } from '../constants.js';
import { confirmDelete } from '../utils/confirmDialog.js';
import { getNextTimetableClass } from '../utils/timetableHelper.js';

const WEEKDAYS_CN = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

export default function Sidebar({
  activeTab,
  onSelectTab,
  onOpenAiDrawer,
  onOpenSearch,
  onOpenSettings,
  onBackup,
  backingUp,
  tasksCount,
  todayTasks = [],
  onToggleTask,
  onQuickCreateTask,
  onCreateTask,
  onOpenAiBreakdown,
  modules = [],
  booksCount,
  coursesCount = 0,
  filesCount,
  notesCount,
  folders,
  onSelectFolder,
  onSelectBookStatus,
  storageStats,
  deadlinesJson = '',
  onSaveDeadlines,
  heatmap,
  today,
  mobileOpen,
  onCloseMobile,
  onLogSidebarFocus,
  timetableEntries = [],
  settings = {},
  onOpenAutomation,
  onOpenAchievements,
  onOpenTags,
  onOpenLiterature,
  onOpenMistakes,
  onOpenHealthTrash,
}) {
  const [now, setNow] = useState(() => new Date());
  const [toolboxOpen, setToolboxOpen] = useState(false);
  const [calYear, setCalYear] = useState(() => Number(today.slice(0, 4)));

  useEffect(() => {
    if (!toolboxOpen) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setToolboxOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toolboxOpen]);
  const [calMonth, setCalMonth] = useState(() => Number(today.slice(5, 7)));
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try { return localStorage.getItem('mossdesk_sidebar_collapsed') === '1'; } catch { return false; }
  });
  const toggleSidebarCollapse = () => {
    setSidebarCollapsed((v) => {
      const next = !v;
      try { localStorage.setItem('mossdesk_sidebar_collapsed', next ? '1' : '0'); } catch { /* ignore */ }
      return next;
    });
  };

  // Compact Pomodoro Focus Timer (#21 Floating Capsule, #22 Soft Chime +5m, #25 Linked Task)
  const [pomoMode, setPomoMode] = useState('focus'); // 'focus' | 'break' | 'countup'
  const [pomoSec, setPomoSec] = useState(25 * 60);
  const [pomoElapsed, setPomoElapsed] = useState(0);
  const [pomoRunning, setPomoRunning] = useState(false);
  const [pomoMuted, setPomoMuted] = useState(false);
  const [pomoJustFinished, setPomoJustFinished] = useState(false);
  const [pomoTaskId, setPomoTaskId] = useState('');
  const [pomoFloatOpen, setPomoFloatOpen] = useState(false);
  const [pomoFloatPos, setPomoFloatPos] = useState({ x: 24, y: 24 }); // offset from bottom-right

  const playSoftChime = () => {
    if (pomoMuted) return;
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const notes = [523.25, 659.25, 783.99];
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        const start = ctx.currentTime + i * 0.16;
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.exponentialRampToValueAtTime(0.14, start + 0.04);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.55);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.6);
      });
      setTimeout(() => ctx.close?.(), 1400);
    } catch { /* ignore */ }
  };

  const linkedPomoTask = React.useMemo(
    () => todayTasks.find((t) => String(t.id) === String(pomoTaskId)) || null,
    [todayTasks, pomoTaskId],
  );

  useEffect(() => {
    if (!pomoRunning) return undefined;
    const iv = setInterval(() => {
      setPomoElapsed((e) => e + 1);
      if (pomoMode === 'countup') {
        setPomoSec((s) => s + 1);
      } else {
        setPomoSec((s) => {
          if (s <= 1) {
            setPomoRunning(false);
            if (pomoMode === 'focus') {
              setPomoJustFinished(true);
              const taskLabel = linkedPomoTask?.title || '侧边栏快速专注';
              const tagLabel = linkedPomoTask?.module || '专注';
              window.mossDesktop?.notify?.('🍅 专注完成！', `刚刚完成「${taskLabel}」25 分钟专注，可一键延续 5 分钟或休息！`);
              onLogSidebarFocus?.({
                title: taskLabel,
                tag: tagLabel,
                mode: 'pomodoro',
                duration_min: Math.max(1, Math.round((pomoElapsed + 1) / 60)),
                status: 'done',
              });
            }
            playSoftChime();
            return pomoMode === 'focus' ? 5 * 60 : 25 * 60;
          }
          return s - 1;
        });
      }
    }, 1000);
    return () => clearInterval(iv);
  }, [pomoRunning, pomoMode, pomoMuted, linkedPomoTask?.id]);

  const extendPomo5Min = () => {
    setPomoJustFinished(false);
    setPomoMode('focus');
    setPomoSec(5 * 60);
    setPomoElapsed(0);
    setPomoRunning(true);
  };

  const switchPomo = (nextMode) => {
    setPomoRunning(false);
    setPomoJustFinished(false);
    setPomoMode(nextMode);
    setPomoElapsed(0);
    setPomoSec(nextMode === 'focus' ? 25 * 60 : nextMode === 'break' ? 5 * 60 : 0);
  };
  const pomoMM = String(Math.floor(pomoSec / 60)).padStart(2, '0');
  const pomoSS = String(pomoSec % 60).padStart(2, '0');
  const elMM = String(Math.floor(pomoElapsed / 60)).padStart(2, '0');
  const elSS = String(pomoElapsed % 60).padStart(2, '0');

  // Custom Deadlines Countdown
  const [dlOpen, setDlOpen] = useState(false);
  const [dlTitle, setDlTitle] = useState('');
  const [dlDate, setDlDate] = useState('');
  const [sbQuickTask, setSbQuickTask] = useState('');
  const [sbPriority, setSbPriority] = useState('P1');
  const [sbModule, setSbModule] = useState('research');
  const [sbDueDate, setSbDueDate] = useState(today);
  const [sbDaily, setSbDaily] = useState(false);
  const [sbSubmitting, setSbSubmitting] = useState(false);

  const handleSidebarCreateTask = async (e) => {
    e.preventDefault();
    const cleaned = sbQuickTask.trim();
    if (!cleaned || sbSubmitting) return;
    setSbSubmitting(true);
    try {
      if (onCreateTask) {
        await onCreateTask({
          title: cleaned,
          priority: sbPriority,
          module: sbModule,
          due_date: sbDueDate || today,
          is_daily: sbDaily ? 1 : 0,
          recurrence_type: sbDaily ? 'daily' : 'none',
        });
      } else if (onQuickCreateTask) {
        await onQuickCreateTask(cleaned);
      }
      setSbQuickTask('');
      setSbDaily(false);
    } finally {
      setSbSubmitting(false);
    }
  };
  const deadlines = React.useMemo(() => {
    try {
      const arr = JSON.parse(deadlinesJson || '[]');
      return Array.isArray(arr)
        ? [...arr].sort((a, b) => {
            const pDiff = (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0);
            if (pDiff !== 0) return pDiff;
            return String(a.date).localeCompare(String(b.date));
          })
        : [];
    } catch {
      return [];
    }
  }, [deadlinesJson]);

  const handleTogglePinDeadline = async (id) => {
    const next = deadlines.map((d) => (d.id === id ? { ...d, pinned: !d.pinned } : d));
    await onSaveDeadlines?.(JSON.stringify(next));
  };

  const getDaysLeft = (dateStr) => {
    if (!dateStr) return null;
    const t0 = new Date(`${today}T00:00:00`).getTime();
    const t1 = new Date(`${dateStr}T00:00:00`).getTime();
    return Math.round((t1 - t0) / 86400000);
  };

  const handleAddDeadline = async (e) => {
    e.preventDefault();
    if (!dlTitle.trim() || !dlDate) return;
    const next = [...deadlines, { id: Date.now(), title: dlTitle.trim(), date: dlDate }];
    setDlTitle('');
    setDlDate('');
    setDlOpen(false);
    await onSaveDeadlines?.(JSON.stringify(next));
  };

  const handleRemoveDeadline = async (id) => {
    const target = deadlines.find((d) => d.id === id);
    if (!(await confirmDelete(target?.title || '此截止日期'))) return;
    const next = deadlines.filter((d) => d.id !== id);
    await onSaveDeadlines?.(JSON.stringify(next));
  };

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);

  const hours = now.getHours();
  const timePeriod = hours < 6 ? '凌晨' : hours < 12 ? '上午' : hours < 14 ? '中午' : hours < 18 ? '下午' : '晚上';
  const timeStr = `${String(hours).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const dateLabel = `${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日 ${WEEKDAYS_CN[now.getDay()]}`;
  const weekNum = getIsoWeekNumber(now);

  // Calendar calculation (Mon=0..Sun=6)
  const firstDayJs = new Date(calYear, calMonth - 1, 1).getDay();
  const offset = firstDayJs === 0 ? 6 : firstDayJs - 1;
  const daysInMonth = new Date(calYear, calMonth, 0).getDate();
  const todayY = Number(today.slice(0, 4));
  const todayM = Number(today.slice(5, 7));
  const todayD = Number(today.slice(8, 10));

  const shiftCalMonth = (delta) => {
    const dt = new Date(calYear, calMonth - 1 + delta, 1);
    setCalYear(dt.getFullYear());
    setCalMonth(dt.getMonth() + 1);
  };

  const navRailItems = [
    { id: 'overview', icon: LayoutGrid, title: '工作台总览（含每日要闻）', action: () => onSelectTab('overview') },
    { id: 'tasks', icon: CheckSquare, title: '任务与目标 (OKR)', action: () => onSelectTab('tasks') },
    { id: 'timetable', icon: CalendarDays, title: '大学课表 / 固定日程周视图', action: () => onSelectTab('timetable') },
    { id: 'focus', icon: Timer, title: '专注（番茄ToDo 自习室）', action: () => onSelectTab('focus') },
    { id: 'bookshelf', icon: Library, title: '我的书库（书架）', action: () => onSelectTab('bookshelf') },
    { id: 'courses', icon: PlayCircle, title: '在线课程（本地视频 / B站 / 网课）', action: () => onSelectTab('courses') },
    { id: 'english', icon: Languages, title: '英语学习（雅思 / 四六级）', action: () => onSelectTab('english') },
    { id: 'files', icon: FolderOpen, title: '资料与知识库（文件预览 / AI问答 / Markdown 笔记）', action: () => onSelectTab('files') },
    { id: 'ai', icon: Sparkles, title: 'AI 助手', action: () => onOpenAiDrawer() },
  ];

  const nextClass = React.useMemo(
    () => getNextTimetableClass(timetableEntries, settings, now),
    [timetableEntries, settings, now],
  );

  const handleNav = (fn) => {
    fn();
    onCloseMobile?.();
  };

  return (
    <div className="flex shrink-0 relative">
      {/* Slim Left Icon Rail */}
      <nav
        className="w-[52px] shrink-0 border-r flex flex-col items-center py-2.5 justify-between select-none z-20 overflow-y-auto no-scrollbar"
        style={{ backgroundColor: 'var(--desk-rail)', borderColor: 'var(--desk-border)' }}
        aria-label="主导航栏"
      >
        <div className="flex flex-col items-center gap-1.5 w-full px-1.5">
          {navRailItems.map((item) => {
            const Icon = item.icon;
            const isActive =
              activeTab === item.id ||
              (item.id === 'overview' && ['research', 'reading', 'fitness', 'finance'].includes(activeTab));
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.action)}
                className="relative w-9 h-9 rounded-xl flex items-center justify-center transition-all duration-200 cursor-pointer hover:scale-105"
                style={{
                  backgroundColor: isActive ? 'var(--desk-accent-soft)' : 'transparent',
                  color: isActive ? 'var(--desk-accent-strong)' : 'var(--desk-muted)',
                }}
                title={item.title}
              >
                {/* #17 Active Sliding Pill Indicator */}
                {isActive && (
                  <span
                    className="absolute -left-1.5 top-2 bottom-2 w-[3.5px] rounded-r-full transition-all"
                    style={{ backgroundColor: 'var(--desk-accent)' }}
                  />
                )}
                <Icon className="w-4 h-4" />
              </button>
            );
          })}
        </div>

        <div className="flex flex-col items-center gap-1.5 w-full px-1.5 pt-2 border-t" style={{ borderColor: 'var(--desk-border)' }}>
          {/* #18 Desktop Sidebar Collapse / Expand Toggle */}
          <button
            type="button"
            onClick={toggleSidebarCollapse}
            className="hidden lg:flex w-9 h-9 rounded-xl items-center justify-center transition cursor-pointer hover:opacity-80"
            style={{
              backgroundColor: sidebarCollapsed ? 'var(--desk-accent-soft)' : 'transparent',
              color: sidebarCollapsed ? 'var(--desk-accent-strong)' : 'var(--desk-muted)',
            }}
            title={sidebarCollapsed ? '展开侧边信息栏' : '收起侧边栏（极简沉浸模式）'}
          >
            {sidebarCollapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
          </button>

          {/* #2.1 Unified Toolbox Popover (consolidates 8 secondary utility icons) */}
          <button
            type="button"
            onClick={() => setToolboxOpen((v) => !v)}
            className="w-9 h-9 rounded-xl flex items-center justify-center transition cursor-pointer hover:opacity-85"
            style={{
              backgroundColor: toolboxOpen ? 'var(--desk-accent-soft)' : 'transparent',
              color: toolboxOpen ? 'var(--desk-accent-strong)' : 'var(--desk-muted)',
            }}
            title="工具箱（标签 / 文献 / 错题 / 体检 / 成就 / 自动化 / 手机同步 / 备份）"
            aria-label="工具箱"
            aria-expanded={toolboxOpen}
          >
            <Boxes className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => onOpenSettings('ai')}
            className="w-9 h-9 rounded-xl flex items-center justify-center transition cursor-pointer hover:opacity-80"
            style={{ color: 'var(--desk-muted)' }}
            title="AI 与系统设置"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </nav>

      {/* #2.1 Floating Toolbox Menu Popover (outside nav scroll container so never clipped) */}
      {toolboxOpen && (
        <>
          <div className="fixed inset-0 z-[55]" onClick={() => setToolboxOpen(false)} />
          <div
            role="menu"
            aria-label="工具箱菜单"
            className="fixed left-[60px] bottom-4 z-[56] w-64 desk-card rounded-2xl border shadow-2xl p-2 space-y-0.5 view-enter"
            style={{ borderColor: 'var(--desk-border-strong)', backgroundColor: 'var(--desk-card)' }}
          >
            <div className="px-2.5 py-1.5 flex items-center justify-between border-b mb-1" style={{ borderColor: 'var(--desk-border)' }}>
              <span className="text-xs font-bold" style={{ color: 'var(--desk-text)' }}>工具箱</span>
              <button
                type="button"
                onClick={() => setToolboxOpen(false)}
                className="w-6 h-6 rounded-lg flex items-center justify-center cursor-pointer hover:opacity-75"
                style={{ color: 'var(--desk-muted)' }}
                aria-label="关闭工具箱"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            {[
              { id: 'tags', icon: Hash, title: '全局标签与关系', desc: '汇总 7 大模块 #标签关联', run: () => onOpenTags?.() },
              { id: 'literature', icon: BookMarked, title: '学术文献管理', desc: 'Mini Zotero · DOI / arXiv / BibTeX', run: () => onOpenLiterature?.() },
              { id: 'mistakes', icon: Brain, title: 'AI 错题本复盘', desc: 'SM-2 间隔复习 · 变式题生成', run: () => onOpenMistakes?.() },
              { id: 'health', icon: ShieldCheck, title: '数据体检与回收站', desc: '完整性检查 · 30 天统一还原', run: () => onOpenHealthTrash?.() },
              { id: 'achievements', icon: Trophy, title: '成就勋章与报告', desc: '16 枚勋章 · 月/年度成长长图', run: () => onOpenAchievements?.() },
              { id: 'automation', icon: Workflow, title: '定时自动化工作流', desc: '本地定时规则 · 快照提醒', run: () => onOpenAutomation?.() },
              { id: 'mobile', icon: Smartphone, title: '手机随身同步', desc: 'LAN PWA · 扫码配对同步', run: () => onOpenSettings?.('mobile') },
              { id: 'backup', icon: HardDrive, title: '本地存储与备份', desc: '镜像目录 · JSON 导出', run: () => onOpenSettings?.('backup') },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setToolboxOpen(false);
                    item.run();
                  }}
                  className="w-full px-2.5 py-2 rounded-xl flex items-center gap-2.5 text-left cursor-pointer transition hover:opacity-90"
                  style={{ color: 'var(--desk-text)' }}
                  onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = 'var(--desk-accent-soft)'; }}
                  onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = 'transparent'; }}
                >
                  <span
                    className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
                    style={{ backgroundColor: 'var(--desk-card-soft)', color: 'var(--desk-accent-strong)' }}
                  >
                    <Icon className="w-3.5 h-3.5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs font-semibold truncate">{item.title}</span>
                    <span className="block text-[10px] truncate" style={{ color: 'var(--desk-muted)' }}>{item.desc}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </>
      )}

      {/* Mobile overlay backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-20 bg-black/25 lg:hidden"
          onClick={onCloseMobile}
        />
      )}

      {/* Main Sidebar Panel (#18 Collapsible on Desktop) */}
      <aside
        className={`${
          mobileOpen
            ? 'flex fixed top-12 bottom-0 left-[52px] z-30 shadow-2xl'
            : sidebarCollapsed
              ? 'hidden'
              : 'hidden lg:flex'
        } w-[264px] shrink-0 border-r flex-col justify-between p-3 gap-3 transition-all`}
        style={{ backgroundColor: 'var(--desk-sidebar)', borderColor: 'var(--desk-border)' }}
      >
        <div className="space-y-3 overflow-y-auto desk-scrollbar pr-0.5 shrink-0 max-h-[66%]">
          {/* Single Clean Clock & Mini Calendar */}
          <div className="desk-card rounded-2xl p-3 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-xs font-medium" style={{ color: 'var(--desk-muted)' }}>{dateLabel}</div>
                <div className="flex items-baseline gap-2 mt-0.5">
                  <span className="text-2xl font-bold tracking-tight tabular-nums" style={{ color: 'var(--desk-accent-strong)' }}>
                    {timeStr}
                  </span>
                  <span
                    className="px-1.5 py-0.5 rounded-md text-xs font-medium"
                    style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}
                  >
                    {timePeriod}
                  </span>
                </div>
              </div>
              <span
                className="px-2 py-0.5 rounded-full text-xs font-medium shrink-0"
                style={{ backgroundColor: 'var(--desk-neutral-bg)', color: 'var(--desk-muted)' }}
              >
                第 {weekNum} 周
              </span>
            </div>

            <div className="pt-2 border-t" style={{ borderColor: 'var(--desk-border)' }}>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-xs font-semibold">{calYear}年{calMonth}月</span>
                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    onClick={() => shiftCalMonth(-1)}
                    className="p-0.5 rounded hover:opacity-75 cursor-pointer"
                    style={{ color: 'var(--desk-muted)' }}
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => shiftCalMonth(1)}
                    className="p-0.5 rounded hover:opacity-75 cursor-pointer"
                    style={{ color: 'var(--desk-muted)' }}
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-7 gap-0.5 text-center text-xs">
                {['一', '二', '三', '四', '五', '六', '日'].map((w) => (
                  <div key={w} className="py-0.5 font-medium" style={{ color: 'var(--desk-muted)' }}>{w}</div>
                ))}
                {Array.from({ length: offset }).map((_, i) => <div key={`e-${i}`} />)}
                {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((d) => {
                  const isToday = calYear === todayY && calMonth === todayM && d === todayD;
                  const sameMonthHeat = heatmap && heatmap.year === calYear && heatmap.month === calMonth;
                  const doneNum = sameMonthHeat ? (heatmap.days?.[d]?.done || 0) : 0;
                  const hasDone = doneNum > 0;
                  return (
                    <div
                      key={d}
                      title={hasDone ? `${calMonth}月${d}日：已完成 ${doneNum} 项` : `${calMonth}月${d}日`}
                      className="py-0.5 rounded-md flex flex-col items-center justify-center relative"
                      style={
                        isToday
                          ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)', fontWeight: 700 }
                          : { color: 'var(--desk-text)' }
                      }
                    >
                      <span className="leading-tight">{d}</span>
                      <span
                        className="w-1 h-1 rounded-full mt-0.5 transition-opacity"
                        style={{
                          backgroundColor: isToday ? 'var(--desk-accent-fg)' : 'var(--desk-accent)',
                          opacity: hasDone ? 0.95 : 0,
                        }}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* #10 Live Next Class Banner (auto-hides if no classes left today) */}
          {nextClass && (
            <button
              type="button"
              onClick={() => handleNav(() => onSelectTab('timetable'))}
              className="w-full text-left px-3 py-2 rounded-2xl border text-xs transition hover:opacity-90 cursor-pointer space-y-0.5"
              style={{
                backgroundColor: 'var(--desk-accent-soft)',
                borderColor: 'var(--desk-accent)',
                color: 'var(--desk-accent-strong)',
              }}
              title="点击打开大学课表"
            >
              <div className="flex items-center justify-between gap-1 text-[10px] font-bold">
                <span>{nextClass.status === 'ongoing' ? '🎓 正在上课' : '🏫 下一节课'}</span>
                <span className="tabular-nums">
                  {nextClass.status === 'ongoing' ? `剩 ${nextClass.minutesLeft} 分` : `${nextClass.minutesUntil} 分后`}
                </span>
              </div>
              <div className="font-bold text-[11px] truncate" style={{ color: 'var(--desk-text)' }}>
                {nextClass.entry.title}
              </div>
              <div className="text-[10px] truncate opacity-80">
                {nextClass.startTime}-{nextClass.endTime}{nextClass.entry.location ? ` · ${nextClass.entry.location}` : ''}
              </div>
            </button>
          )}

          {/* Focus Pomodoro Timer */}
          <div className="p-3 rounded-2xl border space-y-2" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold flex items-center gap-1">
                <span>🍅</span>
                <span>{pomoMode === 'focus' ? '倒计时' : pomoMode === 'break' ? '短休' : '正计时'}</span>
              </span>
              <div className="flex items-center gap-1 text-[11px]">
                <button
                  type="button"
                  onClick={() => switchPomo('focus')}
                  className="px-1.5 py-0.5 rounded cursor-pointer"
                  style={pomoMode === 'focus' ? { backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)', fontWeight: 600 } : { color: 'var(--desk-muted)' }}
                >
                  25m
                </button>
                <button
                  type="button"
                  onClick={() => switchPomo('break')}
                  className="px-1.5 py-0.5 rounded cursor-pointer"
                  style={pomoMode === 'break' ? { backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)', fontWeight: 600 } : { color: 'var(--desk-muted)' }}
                >
                  5m
                </button>
                <button
                  type="button"
                  onClick={() => switchPomo('countup')}
                  className="px-1.5 py-0.5 rounded cursor-pointer"
                  style={pomoMode === 'countup' ? { backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)', fontWeight: 600 } : { color: 'var(--desk-muted)' }}
                >
                  正计时
                </button>
              </div>
            </div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                {/* #20 Mini Circular Progress Ring */}
                {(() => {
                  const totalSec = pomoMode === 'focus' ? 25 * 60 : pomoMode === 'break' ? 5 * 60 : 3600;
                  const progressFrac = pomoMode === 'countup'
                    ? ((pomoSec % 3600) / 3600)
                    : Math.max(0, Math.min(1, 1 - pomoSec / totalSec));
                  const r = 13;
                  const c = 2 * Math.PI * r;
                  return (
                    <div className="relative w-8 h-8 shrink-0 flex items-center justify-center">
                      <svg viewBox="0 0 32 32" className="w-full h-full -rotate-90">
                        <circle cx="16" cy="16" r={r} fill="none" stroke="var(--desk-border)" strokeWidth="2.8" />
                        <circle
                          cx="16"
                          cy="16"
                          r={r}
                          fill="none"
                          stroke="var(--desk-accent)"
                          strokeWidth="2.8"
                          strokeLinecap="round"
                          strokeDasharray={`${c}`}
                          strokeDashoffset={`${c * (1 - progressFrac)}`}
                          className="transition-all duration-500"
                        />
                      </svg>
                      <span className={`absolute text-[10px] ${pomoRunning ? 'animate-pulse' : ''}`}>🍅</span>
                    </div>
                  );
                })()}
                <div className="min-w-0">
                  <div className="text-xl font-bold font-mono tabular-nums tracking-tight leading-none" style={{ color: pomoRunning ? 'var(--desk-accent-strong)' : 'var(--desk-text)' }}>
                    {pomoMM}:{pomoSS}
                  </div>
                  {(pomoRunning || pomoElapsed > 0) && (
                    <div className="text-[10px] font-mono tabular-nums mt-1" style={{ color: 'var(--desk-muted)' }}>
                      {pomoMode === 'countup' ? '正计时进行中' : `正计时已过 ${elMM}:${elSS}`}
                    </div>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setPomoRunning((v) => !v)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-semibold cursor-pointer"
                  style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
                >
                  {pomoRunning ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3 fill-current" />}
                  <span>{pomoRunning ? '暂停' : '开始'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => switchPomo(pomoMode)}
                  className="p-1.5 rounded-xl border cursor-pointer hover:opacity-80"
                  style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)' }}
                  title="重置计时器"
                >
                  <RotateCcw className="w-3 h-3" />
                </button>
                {pomoMode !== 'break' && pomoElapsed >= 60 && (
                  <button
                    type="button"
                    onClick={() => {
                      const mins = Math.max(1, Math.round(pomoElapsed / 60));
                      onLogSidebarFocus?.({
                        title: linkedPomoTask?.title || (pomoMode === 'countup' ? '侧边栏正计时专注' : '侧边栏快速专注'),
                        tag: linkedPomoTask?.module || '专注',
                        mode: pomoMode,
                        duration_min: mins,
                        status: 'done',
                      });
                      switchPomo(pomoMode);
                    }}
                    className="px-2 py-1 rounded-xl text-[10px] font-semibold border cursor-pointer hover:opacity-80"
                    style={{ borderColor: 'var(--desk-accent)', color: 'var(--desk-accent-strong)', backgroundColor: 'var(--desk-accent-soft)' }}
                    title="结束并记入专注统计与热力图"
                  >
                    记账
                  </button>
                )}
              </div>
            </div>

            {/* #25 Link Pomodoro to Current Task + #21 Floating Capsule + #22 Chime Mute */}
            <div className="flex items-center gap-1 pt-0.5 text-[10px]">
              <select
                value={pomoTaskId}
                onChange={(e) => setPomoTaskId(e.target.value)}
                className="flex-1 min-w-0 px-1.5 py-0.5 rounded-lg border outline-none cursor-pointer truncate"
                style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                title="关联当前任务（结束后自动记入该任务统计）"
              >
                <option value="">🎯 关联任务（可选）</option>
                {todayTasks.filter((t) => !t.done).map((t) => (
                  <option key={t.id} value={t.id}>{t.title}</option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setPomoMuted((m) => !m)}
                className="px-1.5 py-0.5 rounded-lg border cursor-pointer shrink-0"
                style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)', color: 'var(--desk-muted)' }}
                title={pomoMuted ? '提示音已静音（点击开启）' : '结束柔和提示音（点击静音）'}
              >
                {pomoMuted ? '🔇' : '🔔'}
              </button>
              <button
                type="button"
                onClick={() => setPomoFloatOpen((v) => !v)}
                className="px-1.5 py-0.5 rounded-lg border cursor-pointer shrink-0 font-medium"
                style={pomoFloatOpen ? { borderColor: 'var(--desk-accent)', backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' } : { borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)', color: 'var(--desk-muted)' }}
                title="开启/关闭桌面迷你悬浮计时胶囊"
              >
                悬浮
              </button>
            </div>

            {/* #22 One-Click +5m Extend Banner when Focus Finishes */}
            {pomoJustFinished && (
              <div className="flex items-center justify-between gap-1 px-2 py-1 rounded-xl border text-[10px]" style={{ backgroundColor: 'var(--desk-accent-soft)', borderColor: 'var(--desk-accent)' }}>
                <span className="font-semibold" style={{ color: 'var(--desk-accent-strong)' }}>🎉 专注完成！</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={extendPomo5Min}
                    className="px-2 py-0.5 rounded-lg font-bold cursor-pointer"
                    style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
                  >
                    +5分钟继续
                  </button>
                  <button
                    type="button"
                    onClick={() => setPomoJustFinished(false)}
                    className="px-1.5 py-0.5 rounded-lg opacity-70 hover:opacity-100 cursor-pointer"
                  >
                    休息
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Quick Add Task Card (Swapped with Overview's Today Tasks) */}
          <form
            onSubmit={handleSidebarCreateTask}
            className="p-3 rounded-2xl border space-y-2 text-xs"
            style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
          >
            <div className="flex items-center justify-between">
              <span className="font-semibold flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" style={{ color: 'var(--desk-accent-strong)' }} />
                <span>快速添加任务</span>
              </span>
              {onOpenAiBreakdown && (
                <button
                  type="button"
                  onClick={onOpenAiBreakdown}
                  className="text-[10px] px-1.5 py-0.5 rounded-lg font-medium cursor-pointer hover:opacity-85"
                  style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}
                >
                  ✨ AI拆解
                </button>
              )}
            </div>

            <input
              type="text"
              value={sbQuickTask}
              onChange={(e) => setSbQuickTask(e.target.value)}
              placeholder="输入任务内容，回车创建..."
              className="w-full px-2.5 py-1.5 rounded-xl border text-[11px] outline-none"
              style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
            />

            <div className="grid grid-cols-2 gap-1.5 text-[11px]">
              <select
                value={sbPriority}
                onChange={(e) => setSbPriority(e.target.value)}
                className="px-2 py-1 rounded-lg border outline-none cursor-pointer"
                style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
              >
                <option value="P0">P0 紧急</option>
                <option value="P1">P1 重要</option>
                <option value="P2">P2 常规</option>
              </select>
              <select
                value={sbModule}
                onChange={(e) => setSbModule(e.target.value)}
                className="px-2 py-1 rounded-lg border outline-none cursor-pointer"
                style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
              >
                {(modules.length ? modules : [
                  { id: 'research', label: '学习' },
                  { id: 'reading', label: '语言' },
                  { id: 'fitness', label: '工作' },
                  { id: 'finance', label: '其他事项' },
                  { id: 'temp', label: '临时任务' },
                ]).map((m) => (
                  <option key={m.id} value={m.id}>{m.label}</option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-1.5 text-[11px]">
              <input
                type="date"
                value={sbDueDate || today}
                onChange={(e) => setSbDueDate(e.target.value)}
                className="flex-1 min-w-0 px-2 py-1 rounded-lg border outline-none"
                style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
              />
              <button
                type="button"
                onClick={() => setSbDaily((v) => !v)}
                className="px-2 py-1 rounded-lg border text-[10px] font-medium cursor-pointer shrink-0 transition"
                style={
                  sbDaily
                    ? { backgroundColor: 'var(--desk-accent-soft)', borderColor: 'var(--desk-accent)', color: 'var(--desk-accent-strong)' }
                    : { backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)', color: 'var(--desk-muted)' }
                }
                title="设为每日循环任务"
              >
                🔁 循环
              </button>
            </div>

            <button
              type="submit"
              disabled={!sbQuickTask.trim() || sbSubmitting}
              className="w-full py-1.5 rounded-xl font-semibold text-[11px] cursor-pointer transition hover:opacity-90 disabled:opacity-45"
              style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
            >
              {sbSubmitting ? '创建中...' : '+ 创建任务'}
            </button>
          </form>
        </div>
        {/* Custom Deadlines Countdown Card (fills remaining sidebar space) */}
        <div className="desk-card rounded-2xl p-3 space-y-2 flex-1 min-h-[140px] flex flex-col">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5" style={{ color: 'var(--desk-accent-strong)' }} />
              <span>重要截止日期</span>
            </span>
            <button
              type="button"
              onClick={() => setDlOpen((v) => !v)}
              className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-lg text-[11px] font-medium cursor-pointer transition hover:opacity-85"
              style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}
            >
              <Plus className="w-3 h-3" /> {dlOpen ? '收起' : '添加'}
            </button>
          </div>

          {dlOpen && (
            <form onSubmit={handleAddDeadline} className="p-2 rounded-xl border space-y-1.5 text-xs" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
              <input
                type="text"
                required
                value={dlTitle}
                onChange={(e) => setDlTitle(e.target.value)}
                placeholder="事项名称（如 雅思考试 / 论文截稿）"
                className="w-full px-2 py-1 rounded-lg border outline-none text-[11px]"
                style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)' }}
              />
              <div className="flex items-center gap-1.5">
                <input
                  type="date"
                  required
                  value={dlDate}
                  onChange={(e) => setDlDate(e.target.value)}
                  className="flex-1 px-2 py-1 rounded-lg border outline-none text-[11px]"
                  style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)' }}
                />
                <button
                  type="submit"
                  className="px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer"
                  style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
                >
                  保存
                </button>
              </div>
            </form>
          )}

          {deadlines.length === 0 ? (
            /* #25 Refined Empty State */
            <div className="flex-1 flex flex-col items-center justify-center gap-1.5 text-center py-2">
              <div className="w-8 h-8 rounded-xl flex items-center justify-center" style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}>
                <Clock className="w-4 h-4" />
              </div>
              <div className="text-[11px] font-medium" style={{ color: 'var(--desk-text)' }}>暂无重要截止日期</div>
              <button
                type="button"
                onClick={() => setDlOpen(true)}
                className="text-[10px] px-2.5 py-0.5 rounded-full font-semibold cursor-pointer hover:opacity-85"
                style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}
              >
                + 设定目标倒计时
              </button>
            </div>
          ) : (
            <div className="space-y-1.5 flex-1 overflow-y-auto desk-scrollbar pr-0.5">
              {deadlines.map((d) => {
                const left = getDaysLeft(d.date);
                const critical = left !== null && left >= 0 && left <= 3;
                const warning = left !== null && left > 3 && left <= 7;
                const passed = left !== null && left < 0;
                const badgeStyle = passed || critical
                  ? { backgroundColor: 'rgba(239, 68, 68, 0.14)', color: '#dc2626', border: '1px solid rgba(239, 68, 68, 0.25)' }
                  : warning
                    ? { backgroundColor: 'rgba(245, 158, 11, 0.16)', color: '#b45309', border: '1px solid rgba(245, 158, 11, 0.3)' }
                    : { backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)', border: '1px solid transparent' };
                const tintBg = critical
                  ? 'linear-gradient(90deg, rgba(239,68,68,0.08) 0%, var(--desk-card-soft) 100%)'
                  : warning
                    ? 'linear-gradient(90deg, rgba(245,158,11,0.08) 0%, var(--desk-card-soft) 100%)'
                    : 'var(--desk-card-soft)';
                return (
                  <div
                    key={d.id}
                    className="group flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl border text-xs transition hover:-translate-y-0.5"
                    style={{ background: tintBg, borderColor: critical ? 'rgba(239,68,68,0.35)' : 'var(--desk-border)' }}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold truncate text-[11px] flex items-center gap-1.5">
                        {d.pinned && <span className="text-[10px] shrink-0" title="已置顶">📌</span>}
                        {critical && <span className="w-1.5 h-1.5 rounded-full bg-red-500 pulse-dot shrink-0" />}
                        <span className="truncate">{d.title}</span>
                      </div>
                      <div className="text-[10px] tabular-nums flex items-center gap-1.5" style={{ color: 'var(--desk-muted)' }}>
                        <span>{d.date}</span>
                        {(critical || warning) && left !== null && left >= 0 && (
                          <span className="flex-1 h-1 rounded-full overflow-hidden max-w-[48px]" style={{ backgroundColor: 'var(--desk-border)' }}>
                            <span
                              className="block h-full rounded-full"
                              style={{
                                width: `${Math.max(15, Math.min(100, ((8 - Math.min(7, left)) / 7) * 100))}%`,
                                backgroundColor: critical ? '#dc2626' : '#f59e0b',
                              }}
                            />
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <span className="px-1.5 py-0.5 rounded-lg text-[10px] font-bold tabular-nums" style={badgeStyle}>
                        {left === 0 ? '今天截止' : left > 0 ? `剩 ${left} 天` : `已过 ${Math.abs(left)} 天`}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleTogglePinDeadline(d.id)}
                        className={`p-0.5 rounded cursor-pointer transition text-[10px] ${d.pinned ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`}
                        title={d.pinned ? '取消置顶' : '置顶'}
                      >
                        📌
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveDeadline(d.id)}
                        className="opacity-0 group-hover:opacity-100 p-0.5 rounded cursor-pointer hover:text-red-600 transition"
                        title="删除"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </aside>

      {/* #21 Draggable Translucent Floating Pomodoro Capsule */}
      {pomoFloatOpen && (
        <div
          className="fixed z-[92] flex items-center gap-2 px-3 py-2 rounded-full border shadow-2xl backdrop-blur-xl text-xs select-none"
          style={{
            right: `${pomoFloatPos.x}px`,
            bottom: `${pomoFloatPos.y}px`,
            backgroundColor: 'color-mix(in srgb, var(--desk-card) 88%, transparent)',
            borderColor: 'var(--desk-accent)',
          }}
        >
          <span
            onMouseDown={(e) => {
              e.preventDefault();
              const startX = e.clientX;
              const startY = e.clientY;
              const orig = { ...pomoFloatPos };
              const onMove = (ev) => {
                setPomoFloatPos({
                  x: Math.max(8, Math.min(window.innerWidth - 220, orig.x - (ev.clientX - startX))),
                  y: Math.max(8, Math.min(window.innerHeight - 64, orig.y - (ev.clientY - startY))),
                });
              };
              const onUp = () => {
                window.removeEventListener('mousemove', onMove);
                window.removeEventListener('mouseup', onUp);
              };
              window.addEventListener('mousemove', onMove);
              window.addEventListener('mouseup', onUp);
            }}
            className="cursor-grab active:cursor-grabbing text-sm"
            title="按住拖动悬浮胶囊"
          >
            🍅
          </span>
          <span className="font-mono font-bold text-sm tabular-nums" style={{ color: pomoRunning ? 'var(--desk-accent-strong)' : 'var(--desk-text)' }}>
            {pomoMM}:{pomoSS}
          </span>
          {linkedPomoTask && (
            <span className="text-[10px] max-w-[90px] truncate opacity-75" title={linkedPomoTask.title}>
              {linkedPomoTask.title}
            </span>
          )}
          <button
            type="button"
            onClick={() => setPomoRunning((v) => !v)}
            className="p-1 rounded-full cursor-pointer"
            style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
            title={pomoRunning ? '暂停' : '开始'}
          >
            {pomoRunning ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3 fill-current" />}
          </button>
          <button
            type="button"
            onClick={extendPomo5Min}
            className="px-1.5 py-0.5 rounded-full text-[10px] font-semibold cursor-pointer border"
            style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card-soft)' }}
            title="延续 5 分钟专注"
          >
            +5m
          </button>
          <button
            type="button"
            onClick={() => setPomoFloatOpen(false)}
            className="opacity-60 hover:opacity-100 cursor-pointer text-xs px-0.5"
            title="收起悬浮窗"
          >
            ✕
          </button>
        </div>
      )}
    </div>
  );
}
