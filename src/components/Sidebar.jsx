import React, { useEffect, useState } from 'react';
import {
  LayoutGrid,
  CheckSquare,
  Library,
  PlayCircle,
  FolderOpen,
  BookOpen,
  Target,
  Sparkles,
  Shield,
  Settings,
  Search,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { formatBytes, getIsoWeekNumber } from '../constants.js';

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
  booksCount,
  coursesCount = 0,
  filesCount,
  notesCount,
  folders,
  onSelectFolder,
  onSelectBookStatus,
  storageStats,
  heatmap,
  today,
  mobileOpen,
  onCloseMobile,
}) {
  const [now, setNow] = useState(() => new Date());
  const [calYear, setCalYear] = useState(() => Number(today.slice(0, 4)));
  const [calMonth, setCalMonth] = useState(() => Number(today.slice(5, 7)));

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
    { id: 'tasks', icon: CheckSquare, title: '任务清单', action: () => onSelectTab('tasks') },
    { id: 'bookshelf', icon: Library, title: '我的书库（书架）', action: () => onSelectTab('bookshelf') },
    { id: 'courses', icon: PlayCircle, title: '在线课程（本地视频 / B站 / 网课）', action: () => onSelectTab('courses') },
    { id: 'files', icon: FolderOpen, title: '文件资料库（上传与预览）', action: () => onSelectTab('files') },
    { id: 'knowledge', icon: BookOpen, title: '我的知识库（Markdown 笔记）', action: () => onSelectTab('knowledge') },
    { id: 'goals', icon: Target, title: '目标管理 (OKR)', action: () => onSelectTab('goals') },
    { id: 'ai', icon: Sparkles, title: 'AI 助手', action: () => onOpenAiDrawer() },
  ];

  const handleNav = (fn) => {
    fn();
    onCloseMobile?.();
  };

  return (
    <div className="flex shrink-0 relative">
      {/* Slim Left Icon Rail */}
      <nav
        className="w-[52px] shrink-0 border-r flex flex-col items-center py-3 justify-between select-none z-20"
        style={{ backgroundColor: 'var(--desk-rail)', borderColor: 'var(--desk-border)' }}
        aria-label="主导航栏"
      >
        <div className="flex flex-col items-center gap-2 w-full px-1.5">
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
                className="w-9 h-9 rounded-xl flex items-center justify-center transition cursor-pointer hover:opacity-85"
                style={{
                  backgroundColor: isActive ? 'var(--desk-accent-soft)' : 'transparent',
                  color: isActive ? 'var(--desk-accent-strong)' : 'var(--desk-muted)',
                }}
                title={item.title}
              >
                <Icon className="w-4 h-4" />
              </button>
            );
          })}
        </div>

        <div className="flex flex-col items-center gap-2 w-full px-1.5">
          <button
            type="button"
            onClick={onOpenSearch}
            className="w-9 h-9 rounded-xl flex items-center justify-center transition cursor-pointer hover:opacity-80"
            style={{ color: 'var(--desk-muted)' }}
            title="全局搜索 (Ctrl+K)"
          >
            <Search className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onOpenSettings('backup')}
            className="w-9 h-9 rounded-xl flex items-center justify-center transition cursor-pointer hover:opacity-80"
            style={{ color: 'var(--desk-muted)' }}
            title="本地安全与备份设置"
          >
            <Shield className="w-4 h-4" />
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

      {/* Mobile overlay backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-20 bg-black/25 lg:hidden"
          onClick={onCloseMobile}
        />
      )}

      {/* Main Sidebar Panel (Single clean Clock/Calendar + Tree + Safety Card) */}
      <aside
        className={`${
          mobileOpen ? 'flex fixed top-12 bottom-0 left-[52px] z-30 shadow-2xl' : 'hidden lg:flex'
        } w-[264px] shrink-0 border-r flex-col justify-between p-3 gap-3`}
        style={{ backgroundColor: 'var(--desk-sidebar)', borderColor: 'var(--desk-border)' }}
      >
        <div className="space-y-3 overflow-y-auto desk-scrollbar pr-0.5 flex-1">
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
                  const hasDone = sameMonthHeat && (heatmap.days?.[d]?.done || 0) > 0;
                  return (
                    <div
                      key={d}
                      className="py-0.5 rounded-md flex flex-col items-center justify-center"
                      style={
                        isToday
                          ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)', fontWeight: 700 }
                          : { color: 'var(--desk-text)' }
                      }
                    >
                      <span>{d}</span>
                      {hasDone && !isToday && (
                        <span className="w-1 h-1 rounded-full" style={{ backgroundColor: 'var(--desk-accent)' }} />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Directory Tree */}
          <div className="space-y-1 text-xs">
            <div className="px-2 py-1 flex items-center justify-between">
              <span className="font-semibold tracking-wide" style={{ color: 'var(--desk-muted)' }}>目录结构</span>
              <span style={{ color: 'var(--desk-muted)' }}>本地同步</span>
            </div>

            {/* 00 Home */}
            <div className="space-y-0.5">
              <div className="px-2 py-1 font-medium" style={{ color: 'var(--desk-text)' }}>▾ 00 Home</div>
              <div className="pl-5 space-y-0.5">
                <button
                  type="button"
                  onClick={() => handleNav(() => onSelectTab('overview'))}
                  className="w-full text-left px-2.5 py-1.5 rounded-lg flex items-center justify-between transition cursor-pointer"
                  style={
                    activeTab === 'overview'
                      ? { backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)', fontWeight: 600 }
                      : { color: 'var(--desk-muted)' }
                  }
                >
                  <span>工作台</span>
                  {activeTab === 'overview' && <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: 'var(--desk-accent)' }} />}
                </button>
                <button
                  type="button"
                  onClick={() => handleNav(() => onSelectTab('goals'))}
                  className="w-full text-left px-2.5 py-1.5 rounded-lg transition cursor-pointer"
                  style={
                    activeTab === 'goals'
                      ? { backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)', fontWeight: 600 }
                      : { color: 'var(--desk-muted)' }
                  }
                >
                  目标管理
                </button>
              </div>
            </div>

            {/* 01 Tasks */}
            <button
              type="button"
              onClick={() => handleNav(() => onSelectTab('tasks'))}
              className="w-full text-left px-2 py-1.5 rounded-lg flex items-center justify-between cursor-pointer hover:opacity-80"
              style={
                activeTab === 'tasks'
                  ? { backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)', fontWeight: 600 }
                  : { color: 'var(--desk-text)' }
              }
            >
              <span className="flex items-center gap-1.5"><CheckSquare className="w-3.5 h-3.5" /> 01 Tasks</span>
              <span className="px-1.5 rounded" style={{ backgroundColor: 'var(--desk-neutral-bg)', color: 'var(--desk-muted)' }}>
                {tasksCount}
              </span>
            </button>

            {/* 02 Modules */}
            <div className="space-y-0.5">
              <div className="px-2 py-1 font-medium" style={{ color: 'var(--desk-text)' }}>▾ 02 Modules</div>
              <div className="pl-5 grid grid-cols-2 gap-1 pr-1">
                {[
                  { id: 'research', label: '🔬 科研' },
                  { id: 'reading', label: '📖 阅读' },
                  { id: 'fitness', label: '🏃 健身' },
                  { id: 'finance', label: '💰 理财' },
                ].map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => handleNav(() => onSelectTab(m.id))}
                    className="text-left px-2 py-1 rounded-lg transition cursor-pointer"
                    style={
                      activeTab === m.id
                        ? { backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)', fontWeight: 600 }
                        : { color: 'var(--desk-muted)' }
                    }
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 我的书库 (Bookshelf) */}
            <div className="space-y-0.5">
              <button
                type="button"
                onClick={() => handleNav(() => { onSelectBookStatus?.('all'); onSelectTab('bookshelf'); })}
                className="w-full text-left px-2 py-1.5 rounded-lg flex items-center justify-between cursor-pointer hover:opacity-85"
                style={
                  activeTab === 'bookshelf'
                    ? { backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)', fontWeight: 600 }
                    : { color: 'var(--desk-text)' }
                }
              >
                <span className="flex items-center gap-1.5">
                  <Library className="w-3.5 h-3.5" />
                  <span>我的书库</span>
                </span>
                <span className="px-1.5 rounded font-medium" style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}>
                  {booksCount}
                </span>
              </button>
              <div className="pl-5 flex items-center gap-1 pr-1">
                {[
                  { id: 'reading', label: '在读' },
                  { id: 'want', label: '想读' },
                  { id: 'finished', label: '已读完' },
                ].map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => handleNav(() => { onSelectBookStatus?.(s.id); onSelectTab('bookshelf'); })}
                    className="px-2 py-0.5 rounded-md cursor-pointer hover:opacity-80"
                    style={{ color: 'var(--desk-muted)', backgroundColor: 'var(--desk-card-soft)' }}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 在线课程 (Online Courses) */}
            <button
              type="button"
              onClick={() => handleNav(() => onSelectTab('courses'))}
              className="w-full text-left px-2 py-1.5 rounded-lg flex items-center justify-between cursor-pointer hover:opacity-85"
              style={
                activeTab === 'courses'
                  ? { backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)', fontWeight: 600 }
                  : { color: 'var(--desk-text)' }
              }
            >
              <span className="flex items-center gap-1.5">
                <PlayCircle className="w-3.5 h-3.5" />
                <span>在线课程</span>
              </span>
              <span className="px-1.5 rounded font-medium" style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}>
                {coursesCount}
              </span>
            </button>

            {/* 03 Knowledge Base */}
            <div className="space-y-0.5">
              <button
                type="button"
                onClick={() => handleNav(() => onSelectTab('knowledge'))}
                className="w-full text-left px-2 py-1.5 rounded-lg flex items-center justify-between cursor-pointer hover:opacity-85"
                style={
                  activeTab === 'knowledge'
                    ? { backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)', fontWeight: 600 }
                    : { color: 'var(--desk-text)' }
                }
              >
                <span>▾ 03 我的知识库</span>
                <span className="px-1.5 rounded" style={{ backgroundColor: 'var(--desk-neutral-bg)', color: 'var(--desk-muted)' }}>
                  {notesCount}
                </span>
              </button>
              <div className="pl-6 space-y-0.5" style={{ color: 'var(--desk-muted)' }}>
                {folders.map((folder) => (
                  <button
                    key={folder}
                    type="button"
                    onClick={() => handleNav(() => { onSelectFolder(folder); onSelectTab('knowledge'); })}
                    className="w-full text-left px-2 py-1 rounded-lg hover:opacity-80 cursor-pointer truncate"
                  >
                    📄 {folder}
                  </button>
                ))}
              </div>
            </div>

            {/* 04 File Vault */}
            <button
              type="button"
              onClick={() => handleNav(() => onSelectTab('files'))}
              className="w-full text-left px-2 py-1.5 rounded-lg flex items-center justify-between cursor-pointer hover:opacity-85"
              style={
                activeTab === 'files'
                  ? { backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)', fontWeight: 600 }
                  : { color: 'var(--desk-text)' }
              }
            >
              <span>📎 04 文件资料库</span>
              <span className="px-1.5 rounded font-medium" style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}>
                {filesCount}
              </span>
            </button>

            {/* 99 System */}
            <button
              type="button"
              onClick={() => handleNav(() => onOpenSettings('backup'))}
              className="w-full text-left px-2 py-1.5 rounded-lg cursor-pointer hover:opacity-80"
              style={{ color: 'var(--desk-muted)' }}
            >
              ▸ 99 System / 备份与设置
            </button>
          </div>
        </div>

        {/* Local Storage & Backup Health Card */}
        <div className="desk-card rounded-2xl p-3 space-y-2 shrink-0">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: 'var(--desk-accent)' }} />
              本地数据保险箱
            </span>
            <span className="text-xs font-medium" style={{ color: 'var(--desk-accent-strong)' }}>SQLite + 原文件</span>
          </div>

          <div className="text-xs space-y-1" style={{ color: 'var(--desk-muted)' }}>
            <div className="flex justify-between gap-2">
              <span className="shrink-0">本地占用</span>
              <span className="tabular-nums font-medium" style={{ color: 'var(--desk-text)' }}>
                {formatBytes(storageStats?.totalBytes || 0)}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="shrink-0">历史快照</span>
              <span className="tabular-nums" style={{ color: 'var(--desk-text)' }}>
                {storageStats?.snapshots?.length || 0} 份
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onBackup}
              disabled={backingUp}
              className="flex-1 py-1.5 rounded-xl text-xs font-medium border transition cursor-pointer hover:opacity-90 disabled:opacity-60"
              style={{ backgroundColor: 'var(--desk-accent-soft)', borderColor: 'var(--desk-border-strong)', color: 'var(--desk-accent-strong)' }}
            >
              {backingUp ? '正在快照...' : '立即快照备份'}
            </button>
            {window.mossDesktop?.isDesktop && (
              <button
                type="button"
                onClick={() => window.mossDesktop.openPath(storageStats?.dataDir)}
                className="px-2.5 py-1.5 rounded-xl text-xs border transition cursor-pointer hover:opacity-85 shrink-0"
                style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                title="在 Windows 资源管理器中打开本地数据目录"
              >
                📂
              </button>
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}
