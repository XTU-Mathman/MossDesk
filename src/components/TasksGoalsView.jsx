import React, { useMemo, useState } from 'react';
import {
  Archive,
  Bell,
  CalendarClock,
  CalendarDays,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CopyPlus,
  Edit3,
  FileText,
  Flame,
  FolderKanban,
  GripVertical,
  Grid2x2,
  History,
  LayoutGrid,
  ListChecks,
  Paperclip,
  Plus,
  Repeat,
  Save,
  Search,
  Settings2,
  SkipForward,
  Sparkles,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../api.js';
import { MODULES } from '../constants.js';
import FocusBoard from './FocusBoard.jsx';
import QuickAddTask from './QuickAddTask.jsx';
import WeeklyOverview from './WeeklyOverview.jsx';
import TaskDetailDrawer, { parseSubtasks } from './TaskDetailDrawer.jsx';

const PRIORITY_STYLES = {
  P0: { label: 'P0', bg: 'var(--desk-danger-bg)', fg: 'var(--desk-danger-text)' },
  P1: { label: 'P1', bg: 'var(--desk-accent-soft)', fg: 'var(--desk-accent-strong)' },
  P2: { label: 'P2', bg: 'var(--desk-card-soft)', fg: 'var(--desk-muted)' },
};

const REC_LABELS = {
  daily: '🔁 每日',
  weekdays: '🔁 工作日',
  weekly: '🔁 每周',
  monthly: '🔁 每月',
};

const SET_SEP = ' / ';
const MAX_SET_DEPTH = 3;

function getSetDepth(name = '') {
  return String(name || '').split(SET_SEP).filter(Boolean).length;
}

function getSetShortName(name = '') {
  const parts = String(name || '').split(SET_SEP).filter(Boolean);
  return parts[parts.length - 1] || String(name || '');
}

function isSameOrDescendantSet(candidate, parent) {
  if (!candidate || !parent) return false;
  if (candidate.id === parent.id) return true;
  if (candidate.module !== parent.module) return false;
  return String(candidate.name || '').startsWith(`${parent.name}${SET_SEP}`);
}

function sortTaskSetsHierarchically(sets = []) {
  return [...sets].sort((a, b) => {
    const modCmp = String(a.module || '').localeCompare(String(b.module || ''));
    if (modCmp !== 0) return modCmp;
    return String(a.name || '').localeCompare(String(b.name || ''), 'zh-CN');
  });
}

function getRecType(t) {
  if (t.recurrence_type && t.recurrence_type !== 'none') return t.recurrence_type;
  return t.is_daily === 1 ? 'daily' : 'none';
}

function isRecurringScheduledOn(t, dateStr) {
  const rec = getRecType(t);
  if (rec === 'none') return false;
  if (rec === 'daily') return true;
  const dt = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(dt.getTime())) return true;
  const dow = dt.getDay(); // 0=Sun..6=Sat
  if (rec === 'weekdays') return dow >= 1 && dow <= 5;
  if (rec === 'weekly') {
    const allowed = String(t.recurrence_days || '1,3,5').split(',').map((s) => s.trim());
    return allowed.includes(String(dow));
  }
  if (rec === 'monthly') {
    const targetDay = Number(t.recurrence_days || 1);
    return dt.getDate() === targetDay;
  }
  return true;
}

export default function TasksGoalsView({
  tasks = [],
  taskSets = [],
  taskSetTemplates = [],
  goalSnapshots = [],
  modules = MODULES,
  weekTasks = [],
  weekBounds,
  goals = [],
  files = [],
  focusDate,
  today,
  initialSubView = 'unified',
  preselectedFileId,
  onClearPreselectedFile,
  onShiftDay,
  onCreateTask,
  onUpdateTask,
  onToggleTask,
  onDeleteTask,
  onReorderTasks,
  onBatchTaskAction,
  onCreateTaskSet,
  onUpdateTaskSet,
  onDeleteTaskSet,
  onSaveTaskSetTemplate,
  onApplyTaskSetTemplate,
  onDeleteTaskSetTemplate,
  onCreateGoalSnapshot,
  onDeleteGoalSnapshot,
  onPinTaskToDeadline,
  onSaveCustomModules,
  onPreviewFileId,
  onUpdateGoal,
  onOpenAiBreakdown,
  onGoFiles,
  onRefreshAll,
  onNotify,
}) {
  const [subView, setSubView] = useState(initialSubView); // 'unified' | 'matrix' | 'weekcal' | 'board' | 'okr'
  const [scope, setScope] = useState(() => {
    try { return sessionStorage.getItem('mossdesk_tasks_scope') || 'today'; } catch { return 'today'; }
  }); // 'today' | 'week' | 'daily' | 'all' | 'todo' | 'overdue'
  const [selectedModule, setSelectedModule] = useState(() => {
    try { return sessionStorage.getItem('mossdesk_tasks_mod') || 'all'; } catch { return 'all'; }
  });
  React.useEffect(() => {
    try {
      sessionStorage.setItem('mossdesk_tasks_scope', scope);
      sessionStorage.setItem('mossdesk_tasks_mod', selectedModule);
    } catch { /* ignore */ }
  }, [scope, selectedModule]);
  const [selectedTaskSetId, setSelectedTaskSetId] = useState(0);
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [query, setQuery] = useState('');

  // Custom Task Set Creation, Edit (#13), Archive & Templates (#14)
  const [newSetOpen, setNewSetOpen] = useState(false);
  const [newSetModule, setNewSetModule] = useState('research');
  const [newSetParentPath, setNewSetParentPath] = useState('');
  const [newSetName, setNewSetName] = useState('');
  const [newSetIcon, setNewSetIcon] = useState('📁');
  const [newSetColor, setNewSetColor] = useState('#5e8b49');
  const [showArchivedSets, setShowArchivedSets] = useState(false);
  const [editingSet, setEditingSet] = useState(null);
  const [templateModalOpen, setTemplateModalOpen] = useState(false);

  // Goal Snapshots (#16) & Custom 4 Modules (#17)
  const [snapshotsModalOpen, setSnapshotsModalOpen] = useState(false);
  const [customModulesOpen, setCustomModulesOpen] = useState(false);
  const [moduleDrafts, setModuleDrafts] = useState([]);

  // Inline Subtasks expand (#1) & Detail Drawer (#2) & Inline Title Edit (#13) & Completed Collapse (#14)
  const [expandedTaskId, setExpandedTaskId] = useState(null);
  const [inlineSubText, setInlineSubText] = useState('');
  const [detailTaskId, setDetailTaskId] = useState(null);
  const [inlineEditTaskId, setInlineEditTaskId] = useState(null);
  const [inlineEditTitle, setInlineEditTitle] = useState('');
  const [showCompletedTasks, setShowCompletedTasks] = useState(false);

  // Drag-and-drop (#3)
  const [dragTaskId, setDragTaskId] = useState(null);
  const [dropTargetKey, setDropTargetKey] = useState('');

  // Batch Mode (#4)
  const [batchMode, setBatchMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);
  const [batchTargetSetId, setBatchTargetSetId] = useState('');

  // Overdue Cleanup Modal (#12)
  const [overdueModalOpen, setOverdueModalOpen] = useState(false);

  // Goal text editing modal
  const [editingGoal, setEditingGoal] = useState(null);
  const [drafts, setDrafts] = useState({});

  const moduleById = useMemo(() => new Map(modules.map((m) => [m.id, m])), [modules]);
  const moduleByName = useMemo(() => new Map(modules.map((m) => [m.name, m])), [modules]);
  const detailTask = useMemo(() => tasks.find((t) => t.id === detailTaskId) || null, [tasks, detailTaskId]);

  const getGoalModuleId = (g) => {
    const found = moduleByName.get(g.module_name);
    return found ? found.id : g.module || 'research';
  };

  const getVal = (g, field) => (drafts[g.id]?.[field] !== undefined ? drafts[g.id][field] : g[field]);
  const setVal = (id, field, val) => {
    setDrafts((prev) => ({ ...prev, [id]: { ...(prev[id] || {}), [field]: val } }));
  };

  const saveGoal = async (g) => {
    const d = drafts[g.id];
    if (!d) {
      setEditingGoal(null);
      return;
    }
    await onUpdateGoal(g.id, {
      ...(d.week_goal !== undefined ? { week_goal: d.week_goal } : {}),
      ...(d.stage_goal !== undefined ? { stage_goal: d.stage_goal } : {}),
    });
    setDrafts((prev) => {
      const next = { ...prev };
      delete next[g.id];
      return next;
    });
    setEditingGoal(null);
    onNotify?.(`🎯 「${g.module_name}」目标已保存`);
  };

  // Task stats per module
  const moduleTaskStats = useMemo(() => {
    const map = {};
    for (const m of MODULES) {
      map[m.id] = { total: 0, done: 0 };
    }
    for (const t of tasks) {
      if (!map[t.module]) map[t.module] = { total: 0, done: 0 };
      map[t.module].total += 1;
      if (t.done) map[t.module].done += 1;
    }
    return map;
  }, [tasks]);

  const handleCreateSetSubmit = async (e) => {
    e.preventDefault();
    const cleaned = newSetName.trim().replace(/\s*\/\s*/g, '-').slice(0, 28);
    if (!cleaned) return;
    if (newSetParentPath && getSetDepth(newSetParentPath) >= MAX_SET_DEPTH) {
      onNotify?.(`最多支持嵌套 ${MAX_SET_DEPTH} 层子分组`);
      return;
    }
    const fullName = newSetParentPath ? `${newSetParentPath}${SET_SEP}${cleaned}` : cleaned;
    await onCreateTaskSet?.({
      module: newSetModule,
      name: fullName,
      icon: newSetIcon || '📁',
      color: newSetColor || '#5e8b49',
    });
    setNewSetName('');
    setNewSetParentPath('');
    setNewSetOpen(false);
  };

  // #24 Export Weekly Markdown Report to Knowledge Base
  const handleExportWeeklyReportToKb = async () => {
    const doneWeek = weekTasks.filter((t) => t.done === 1);
    const lines = [
      `# 📝 本周任务与目标复盘周报（${weekBounds?.start || today} ~ ${weekBounds?.end || today}）`,
      '',
      `> 本周共完成 **${doneWeek.length} / ${weekTasks.length}** 项任务。`,
      '',
      '## 🎯 四大板块本周目标',
      ...goals.map((g) => `- ${g.icon} **${g.module_name}**：${g.week_goal || '未设定'}（阶段：${g.stage_goal || '未设定'}）`),
      '',
      '## ✅ 本周已完成任务（按板块归类）',
    ];
    for (const m of modules) {
      const mDone = doneWeek.filter((t) => t.module === m.id);
      if (!mDone.length) continue;
      lines.push(`\n### ${m.icon} ${m.name}（${mDone.length} 项）`);
      for (const t of mDone) {
        const setTag = t.task_set_name ? ` [${t.task_set_icon || '📁'} ${t.task_set_name}]` : '';
        lines.push(`- [x] **${t.title}**${setTag}（${t.priority} · ${t.due_date}）`);
      }
    }
    if (!doneWeek.length) lines.push('- 本周暂无已勾选任务');
    await api.createNote({
      folder: '工作周报',
      title: `周报 ${weekBounds?.start || today}`,
      content: lines.join('\n'),
    });
    onRefreshAll?.();
    onNotify?.('📝 本周任务周报已存入「知识库 / 工作周报」');
  };

  const archivedSetsCount = useMemo(() => taskSets.filter((ts) => ts.is_archived === 1).length, [taskSets]);
  const visibleTaskSets = useMemo(() => {
    const base = taskSets.filter((ts) => (showArchivedSets ? ts.is_archived === 1 : ts.is_archived !== 1));
    const filtered = selectedModule === 'all' ? base : base.filter((ts) => ts.module === selectedModule);
    return sortTaskSetsHierarchically(filtered);
  }, [taskSets, selectedModule, showArchivedSets]);

  const parentCandidatesForNewSet = useMemo(() => {
    return sortTaskSetsHierarchically(
      taskSets.filter(
        (ts) => ts.is_archived !== 1 && ts.module === newSetModule && getSetDepth(ts.name) < MAX_SET_DEPTH,
      ),
    );
  }, [taskSets, newSetModule]);

  const activeTaskSetIds = useMemo(() => {
    if (selectedTaskSetId <= 0) return null;
    const selected = taskSets.find((ts) => ts.id === selectedTaskSetId);
    if (!selected) return new Set([selectedTaskSetId]);
    const ids = new Set();
    for (const ts of taskSets) {
      if (isSameOrDescendantSet(ts, selected)) ids.add(ts.id);
    }
    return ids;
  }, [taskSets, selectedTaskSetId]);

  // #22 7-Day Weekly Schedule Columns (Mon..Sun)
  const weekDays7 = useMemo(() => {
    const startStr = weekBounds?.start || today;
    const baseDt = new Date(`${startStr}T00:00:00`);
    const names = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
    return Array.from({ length: 7 }, (_, i) => {
      const dt = new Date(baseDt.getTime() + i * 86400000);
      const ds = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
      return {
        date: ds,
        label: names[i],
        short: `${dt.getMonth() + 1}/${dt.getDate()}`,
        isToday: ds === today,
        items: tasks.filter((t) => (getRecType(t) !== 'none' ? isRecurringScheduledOn(t, ds) : t.due_date === ds)),
      };
    });
  }, [weekBounds, today, tasks]);

  const activeDate = focusDate || today;
  const overdueTasks = useMemo(
    () =>
      tasks
        .filter((t) => !t.done && getRecType(t) === 'none' && t.due_date && t.due_date < today)
        .sort((a, b) => String(a.due_date).localeCompare(String(b.due_date))),
    [tasks, today],
  );

  const filteredTasks = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tasks
      .filter((t) => {
        const isRec = getRecType(t) !== 'none';
        if (scope === 'today') {
          if (isRec) {
            if (!isRecurringScheduledOn(t, activeDate)) return false;
          } else if (t.due_date !== activeDate) {
            return false;
          }
        }
        if (scope === 'week' && weekBounds && !isRec && (t.due_date < weekBounds.start || t.due_date > weekBounds.end)) return false;
        if (scope === 'daily' && !isRec) return false;
        if (scope === 'todo' && (t.done || t.skipped_date === today)) return false;
        if (scope === 'overdue' && (t.done || isRec || !t.due_date || t.due_date >= today)) return false;
        if (selectedModule !== 'all' && t.module !== selectedModule) return false;
        if (activeTaskSetIds && !activeTaskSetIds.has(Number(t.task_set_id || 0))) return false;
        if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false;
        if (q && !String(t.title || '').toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => {
        const aSkip = a.skipped_date === today ? 1 : 0;
        const bSkip = b.skipped_date === today ? 1 : 0;
        if (a.done !== b.done) return a.done - b.done;
        if (aSkip !== bSkip) return aSkip - bSkip;
        if ((a.sort_order || 0) !== (b.sort_order || 0)) return (a.sort_order || 0) - (b.sort_order || 0);
        const pRank = { P0: 0, P1: 1, P2: 2 };
        if ((pRank[a.priority] ?? 2) !== (pRank[b.priority] ?? 2)) {
          return (pRank[a.priority] ?? 2) - (pRank[b.priority] ?? 2);
        }
        return String(a.due_date || '').localeCompare(String(b.due_date || ''));
      });
  }, [tasks, scope, activeDate, weekBounds, today, selectedModule, activeTaskSetIds, priorityFilter, query]);

  const todayTasks = tasks.filter((t) => (getRecType(t) !== 'none' ? isRecurringScheduledOn(t, today) : t.due_date === today));
  const todayDone = todayTasks.filter((t) => t.done).length;
  const weekDone = weekTasks.filter((t) => t.done).length;
  const recurringCount = tasks.filter((t) => getRecType(t) !== 'none').length;

  // Inline Subtask toggle/add (#1)
  const toggleInlineSubtask = async (task, subId) => {
    const subs = parseSubtasks(task.subtasks_json);
    const next = subs.map((s) => (s.id === subId ? { ...s, done: !s.done } : s));
    await onUpdateTask?.(task.id, { subtasks_json: JSON.stringify(next) });
  };

  const addInlineSubtask = async (task) => {
    const cleaned = inlineSubText.trim();
    if (!cleaned) return;
    const subs = parseSubtasks(task.subtasks_json);
    const next = [...subs, { id: Date.now().toString(36), title: cleaned, done: false }];
    setInlineSubText('');
    await onUpdateTask?.(task.id, { subtasks_json: JSON.stringify(next) });
  };

  // Drag-and-drop handlers (#3)
  const handleDropOnTask = async (targetTaskId) => {
    if (!dragTaskId || dragTaskId === targetTaskId) return;
    const ids = filteredTasks.map((t) => t.id);
    const fromIdx = ids.indexOf(dragTaskId);
    const toIdx = ids.indexOf(targetTaskId);
    if (fromIdx < 0 || toIdx < 0) return;
    const [moved] = ids.splice(fromIdx, 1);
    ids.splice(toIdx, 0, moved);
    setDragTaskId(null);
    setDropTargetKey('');
    await onReorderTasks?.(ids);
  };

  const handleDropOnModule = async (modId) => {
    if (!dragTaskId) return;
    const tid = dragTaskId;
    setDragTaskId(null);
    setDropTargetKey('');
    await onUpdateTask?.(tid, { module: modId, task_set_id: 0 });
  };

  const handleDropOnTaskSet = async (ts) => {
    if (!dragTaskId) return;
    const tid = dragTaskId;
    setDragTaskId(null);
    setDropTargetKey('');
    await onUpdateTask?.(tid, { module: ts.module, task_set_id: ts.id });
  };

  // Batch handlers (#4)
  const toggleSelectId = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const runBatch = async (action, extra = {}) => {
    if (!selectedIds.length) return;
    await onBatchTaskAction?.({ ids: selectedIds, action, ...extra });
    setSelectedIds([]);
    if (action === 'delete') setBatchMode(false);
  };

  // 4-Quadrant Matrix buckets (#10)
  const matrixBuckets = useMemo(() => {
    const active = tasks.filter((t) => !t.done && t.skipped_date !== today);
    return [
      {
        id: 'q1',
        title: '🔥 重要且紧急（马上做）',
        priority: 'P0',
        tint: 'var(--desk-danger-bg)',
        accent: 'var(--desk-danger-text)',
        items: active.filter((t) => t.priority === 'P0'),
      },
      {
        id: 'q2',
        title: '🎯 重要不紧急（重点推进）',
        priority: 'P1',
        tint: 'var(--desk-accent-soft)',
        accent: 'var(--desk-accent-strong)',
        items: active.filter((t) => t.priority === 'P1'),
      },
      {
        id: 'q3',
        title: '⚡ 今日常规 / 循环习惯',
        priority: 'P2',
        dueToday: true,
        tint: 'var(--desk-card-soft)',
        accent: 'var(--desk-text)',
        items: active.filter((t) => t.priority === 'P2' && (t.due_date <= today || getRecType(t) !== 'none')),
      },
      {
        id: 'q4',
        title: '📦 择日处理 / 远期事项',
        priority: 'P2',
        dueToday: false,
        tint: 'var(--desk-card-soft)',
        accent: 'var(--desk-muted)',
        items: active.filter((t) => t.priority === 'P2' && t.due_date > today && getRecType(t) === 'none'),
      },
    ];
  }, [tasks, today]);

  const getDaysOverdue = (dueStr) => {
    const t0 = new Date(`${dueStr}T00:00:00`).getTime();
    const t1 = new Date(`${today}T00:00:00`).getTime();
    return Math.max(1, Math.round((t1 - t0) / 86400000));
  };

  return (
    <section className="flex-1 min-h-0 flex flex-col gap-2.5 overflow-hidden">
      {/* Compact Header Strip */}
      <div className="desk-card rounded-2xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-sm font-bold flex items-center gap-1.5">
            <span>🎯</span>
            <span>任务与目标</span>
          </h2>
          <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold tabular-nums" style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}>
            今日 {todayDone}/{todayTasks.length}
          </span>
          <span className="px-2 py-0.5 rounded-full text-[11px] tabular-nums" style={{ backgroundColor: 'var(--desk-card-soft)', border: '1px solid var(--desk-border)', color: 'var(--desk-muted)' }}>
            本周 {weekDone}/{weekTasks.length}
          </span>
          <span className="px-2 py-0.5 rounded-full text-[11px] tabular-nums" style={{ backgroundColor: 'var(--desk-card-soft)', border: '1px solid var(--desk-border)', color: 'var(--desk-muted)' }}>
            🔁 循环 {recurringCount}
          </span>
          {overdueTasks.length > 0 && (
            <button
              type="button"
              onClick={() => setOverdueModalOpen(true)}
              className="px-2 py-0.5 rounded-full text-[11px] font-semibold cursor-pointer hover:opacity-85"
              style={{ backgroundColor: 'var(--desk-danger-bg)', color: 'var(--desk-danger-text)' }}
              title="点击打开逾期任务智能清理助手"
            >
              ⚠️ 逾期 {overdueTasks.length} · 清理
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <div className="inline-flex items-center p-0.5 rounded-xl border" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
            {[
              { id: 'unified', label: '全景', icon: ListChecks },
              { id: 'matrix', label: '四象限', icon: Grid2x2 },
              { id: 'weekcal', label: '7日排期', icon: CalendarDays },
              { id: 'board', label: '看板', icon: LayoutGrid },
              { id: 'okr', label: '目标', icon: Target },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = subView === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSubView(tab.id)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition"
                  style={active ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' } : { color: 'var(--desk-muted)' }}
                >
                  <Icon className="w-3 h-3" /> {tab.label}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={handleExportWeeklyReportToKb}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold cursor-pointer border"
            style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
            title="一键汇总本周已完成任务与目标存入知识库"
          >
            <FileText className="w-3 h-3" /> 周报存库
          </button>
          <button
            type="button"
            onClick={onOpenAiBreakdown}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold cursor-pointer border"
            style={{ backgroundColor: 'var(--desk-accent-soft)', borderColor: 'var(--desk-accent)', color: 'var(--desk-accent-strong)' }}
          >
            <Sparkles className="w-3 h-3" /> AI 拆解
          </button>
        </div>
      </div>

      {/* View 1: Single-Screen Zero-Scroll Panorama */}
      {subView === 'unified' && (
        <div className="flex-1 min-h-0 flex flex-col gap-2.5 overflow-hidden">
          {/* 4 Compact Module Goal Cards (Click to filter OR Drop task to reassign module!) */}
          <div className="grid grid-cols-2 xl:grid-cols-4 gap-2.5 shrink-0">
            {goals.map((g) => {
              const modId = getGoalModuleId(g);
              const isSelected = selectedModule === modId;
              const isDropHover = dropTargetKey === `mod-${modId}`;
              const st = moduleTaskStats[modId] || { total: 0, done: 0 };

              return (
                <div
                  key={g.id}
                  onDragOver={(e) => { e.preventDefault(); setDropTargetKey(`mod-${modId}`); }}
                  onDragLeave={() => setDropTargetKey('')}
                  onDrop={(e) => { e.preventDefault(); handleDropOnModule(modId); }}
                  className="desk-card rounded-2xl px-3 py-2 flex flex-col justify-between gap-1.5 transition-all"
                  style={{
                    borderColor: isDropHover || isSelected ? 'var(--desk-accent-strong)' : undefined,
                    boxShadow: isDropHover ? '0 0 0 2px var(--desk-accent)' : isSelected ? '0 0 0 2px var(--desk-accent-soft)' : undefined,
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedModule(isSelected ? 'all' : modId);
                        setSelectedTaskSetId(0);
                      }}
                      className="flex items-center gap-1.5 min-w-0 cursor-pointer text-left"
                      title="点击筛选该板块，或直接拖入任务改归属"
                    >
                      <span className="text-base leading-none">{g.icon}</span>
                      <span className="text-xs font-bold truncate">{g.module_name}</span>
                      <span
                        className="text-[10px] px-1.5 py-0.5 rounded-full tabular-nums font-semibold"
                        style={
                          isSelected
                            ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }
                            : { backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }
                        }
                      >
                        {st.done}/{st.total}
                      </span>
                    </button>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedModule(modId);
                          setNewSetModule(modId);
                          setNewSetParentPath('');
                          setNewSetOpen(true);
                        }}
                        className="p-1 rounded-lg border cursor-pointer hover:opacity-80 shrink-0"
                        style={{ borderColor: 'var(--desk-border)', color: 'var(--desk-accent-strong)', backgroundColor: 'var(--desk-accent-soft)' }}
                        title={`在「${g.module_name}」下新建子分组（如：语文 / 数学）`}
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingGoal(g)}
                        className="p-1 rounded-lg border cursor-pointer hover:opacity-80 shrink-0"
                        style={{ borderColor: 'var(--desk-border)', color: 'var(--desk-muted)' }}
                        title="编辑目标"
                      >
                        <Edit3 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1 text-[11px]">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="shrink-0 text-[10px] px-1.5 py-0.5 rounded font-semibold leading-none" style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}>
                        本周
                      </span>
                      <span className="truncate font-medium" title={g.week_goal}>{g.week_goal || '点击编辑本周目标'}</span>
                    </div>
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="shrink-0 text-[10px] px-1.5 py-0.5 rounded border leading-none" style={{ borderColor: 'var(--desk-border)', color: 'var(--desk-muted)' }}>
                        阶段
                      </span>
                      <span className="truncate" style={{ color: 'var(--desk-muted)' }} title={g.stage_goal}>{g.stage_goal || '未设定阶段目标'}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Lower Workspace: Fills Remaining Screen Height Without Outer Scroll */}
          <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-2.5 overflow-hidden">
            {/* Left 8 Columns: Filters + Custom Task Sets + Batch Bar + Scrollable Task List */}
            <div className="lg:col-span-8 desk-card rounded-2xl p-3 flex flex-col gap-2 min-h-0 overflow-hidden">
              {/* Row A: Scope + Date + Priority + Search + Batch Toggle */}
              <div className="flex flex-wrap items-center justify-between gap-1.5 shrink-0">
                <div className="flex flex-wrap items-center gap-1 text-[11px]">
                  {[
                    { id: 'today', label: activeDate === today ? '今日' : activeDate.slice(5) },
                    { id: 'week', label: '本周' },
                    { id: 'daily', label: '🔁 循环' },
                    { id: 'todo', label: '未完成' },
                    { id: 'overdue', label: `逾期${overdueTasks.length > 0 ? `(${overdueTasks.length})` : ''}` },
                    { id: 'all', label: '全部' },
                  ].map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setScope(s.id)}
                      className="px-2 py-1 rounded-lg font-semibold cursor-pointer transition"
                      style={scope === s.id ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' } : { backgroundColor: 'var(--desk-card-soft)', color: 'var(--desk-muted)' }}
                    >
                      {s.label}
                    </button>
                  ))}
                  {scope === 'today' && (
                    <div className="inline-flex items-center gap-0.5 ml-0.5">
                      <button type="button" onClick={() => onShiftDay(-1)} className="p-1 rounded-lg border cursor-pointer" style={{ borderColor: 'var(--desk-border)' }} title="前一天">
                        <ChevronLeft className="w-3 h-3" />
                      </button>
                      <button type="button" onClick={() => onShiftDay(0)} className="px-1.5 py-0.5 rounded-lg border cursor-pointer font-mono text-[10px]" style={{ borderColor: 'var(--desk-border)' }}>
                        {activeDate === today ? '今' : activeDate.slice(5)}
                      </button>
                      <button type="button" onClick={() => onShiftDay(1)} className="p-1 rounded-lg border cursor-pointer" style={{ borderColor: 'var(--desk-border)' }} title="后一天">
                        <ChevronRight className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-1.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => { setBatchMode((v) => !v); setSelectedIds([]); }}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border font-medium cursor-pointer"
                    style={
                      batchMode
                        ? { backgroundColor: 'var(--desk-accent-soft)', borderColor: 'var(--desk-accent)', color: 'var(--desk-accent-strong)' }
                        : { borderColor: 'var(--desk-border)', color: 'var(--desk-muted)' }
                    }
                  >
                    <CheckSquare className="w-3 h-3" /> {batchMode ? '退出批量' : '批量'}
                  </button>
                  <select
                    value={selectedModule}
                    onChange={(e) => { setSelectedModule(e.target.value); setSelectedTaskSetId(0); }}
                    className="px-1.5 py-1 rounded-lg border bg-transparent outline-none cursor-pointer"
                    style={{ borderColor: 'var(--desk-border)' }}
                  >
                    <option value="all">全板块</option>
                    {modules.map((m) => (
                      <option key={m.id} value={m.id}>{m.icon} {m.name}</option>
                    ))}
                  </select>
                  <select
                    value={priorityFilter}
                    onChange={(e) => setPriorityFilter(e.target.value)}
                    className="px-1.5 py-1 rounded-lg border bg-transparent outline-none cursor-pointer"
                    style={{ borderColor: 'var(--desk-border)' }}
                  >
                    <option value="all">优先级</option>
                    <option value="P0">P0</option>
                    <option value="P1">P1</option>
                    <option value="P2">P2</option>
                  </select>
                  <div className="relative">
                    <Search className="w-3 h-3 absolute left-2 top-1/2 -translate-y-1/2" style={{ color: 'var(--desk-muted)' }} />
                    <input
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="搜索..."
                      className="pl-6 pr-2 py-1 w-20 sm:w-28 rounded-lg border bg-transparent outline-none"
                      style={{ borderColor: 'var(--desk-border)' }}
                    />
                  </div>
                </div>
              </div>

              {/* Row B: Custom Task Sets Strip (Drop target for tasks!) */}
              <div className="px-2.5 py-1.5 rounded-xl border flex flex-col gap-1.5 shrink-0 text-[11px]" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-semibold inline-flex items-center gap-1 shrink-0" style={{ color: 'var(--desk-muted)' }}>
                    <FolderKanban className="w-3 h-3" style={{ color: 'var(--desk-accent-strong)' }} />
                    <span>子分组 / 任务集</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedTaskSetId(0)}
                    className="px-2 py-0.5 rounded-lg border cursor-pointer"
                    style={
                      selectedTaskSetId === 0
                        ? { backgroundColor: 'var(--desk-accent)', borderColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)', fontWeight: 600 }
                        : { borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)', color: 'var(--desk-muted)' }
                    }
                  >
                    全部
                  </button>
                  {visibleTaskSets.map((ts) => {
                    const active = selectedTaskSetId === ts.id;
                    const isDrop = dropTargetKey === `set-${ts.id}`;
                    const depth = getSetDepth(ts.name);
                    const shortName = getSetShortName(ts.name);
                    const matchingIds = new Set(taskSets.filter((x) => isSameOrDescendantSet(x, ts)).map((x) => x.id));
                    const setTasks = tasks.filter((t) => matchingIds.has(Number(t.task_set_id || 0)));
                    const setDone = setTasks.filter((t) => t.done === 1).length;
                    const parentMod = moduleById.get(ts.module);
                    return (
                      <div
                        key={ts.id}
                        onDragOver={(e) => { e.preventDefault(); setDropTargetKey(`set-${ts.id}`); }}
                        onDragLeave={() => setDropTargetKey('')}
                        onDrop={(e) => { e.preventDefault(); handleDropOnTaskSet(ts); }}
                        className="group inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border transition"
                        style={
                          isDrop
                            ? { backgroundColor: 'var(--desk-accent)', borderColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)', fontWeight: 600 }
                            : active
                              ? { backgroundColor: 'var(--desk-accent-soft)', borderColor: ts.color || 'var(--desk-accent)', color: 'var(--desk-accent-strong)', fontWeight: 600 }
                              : { borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)' }
                        }
                        title={`${parentMod ? `${parentMod.name} / ` : ''}${ts.name}（点击筛选，或把任务拖到此处）`}
                      >
                        {depth > 1 && (
                          <span className="text-[10px] opacity-45 font-mono select-none">{'└'.repeat(depth - 1)}</span>
                        )}
                        <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: ts.color || '#5e8b49' }} />
                        <button
                          type="button"
                          onClick={() => setSelectedTaskSetId(active ? 0 : ts.id)}
                          className="inline-flex items-center gap-1 cursor-pointer"
                        >
                          <span>{ts.icon}</span>
                          <span>{shortName}</span>
                          {selectedModule === 'all' && depth === 1 && parentMod && (
                            <span className="text-[10px] opacity-60">·{parentMod.name}</span>
                          )}
                          <span className="text-[10px] tabular-nums opacity-75">{setDone}/{setTasks.length}</span>
                        </button>
                        {depth < MAX_SET_DEPTH && !showArchivedSets && (
                          <button
                            type="button"
                            onClick={() => {
                              setNewSetModule(ts.module);
                              setNewSetParentPath(ts.name);
                              setNewSetOpen(true);
                            }}
                            className="opacity-0 group-hover:opacity-100 hover:opacity-100 cursor-pointer"
                            style={{ color: 'var(--desk-accent-strong)' }}
                            title={`在「${shortName}」下新建子分组（第 ${depth + 1} 层）`}
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setEditingSet({ ...ts })}
                          className="opacity-0 group-hover:opacity-100 hover:opacity-100 cursor-pointer"
                          title="编辑外观 / 归档 / 存为模板"
                        >
                          <Edit3 className="w-2.5 h-2.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (selectedTaskSetId === ts.id) setSelectedTaskSetId(0);
                            onDeleteTaskSet?.(ts.id);
                          }}
                          className="opacity-0 group-hover:opacity-100 hover:text-red-500 cursor-pointer"
                          title="删除子分组（保留任务）"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    );
                  })}
                  <div className="ml-auto flex items-center gap-1">
                    {archivedSetsCount > 0 && (
                      <button
                        type="button"
                        onClick={() => { setShowArchivedSets((v) => !v); setSelectedTaskSetId(0); }}
                        className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-lg border cursor-pointer"
                        style={showArchivedSets ? { backgroundColor: 'var(--desk-accent-soft)', borderColor: 'var(--desk-accent)', color: 'var(--desk-accent-strong)' } : { borderColor: 'var(--desk-border)', color: 'var(--desk-muted)' }}
                      >
                        <Archive className="w-3 h-3" /> {showArchivedSets ? '返回活跃' : `已归档(${archivedSetsCount})`}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setTemplateModalOpen(true)}
                      className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-lg border cursor-pointer"
                      style={{ borderColor: 'var(--desk-border)', color: 'var(--desk-muted)' }}
                      title="套用已保存的任务集模板"
                    >
                      <CopyPlus className="w-3 h-3" /> 模板库{taskSetTemplates.length > 0 ? `(${taskSetTemplates.length})` : ''}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (selectedModule !== 'all') setNewSetModule(selectedModule);
                        setNewSetParentPath('');
                        setNewSetOpen((v) => !v);
                      }}
                      className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-lg font-semibold cursor-pointer"
                      style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}
                    >
                      <Plus className="w-3 h-3" /> 新建子分组
                    </button>
                  </div>
                </div>

                {newSetOpen && (
                  <form onSubmit={handleCreateSetSubmit} className="flex flex-wrap items-center gap-1.5 pt-1 border-t" style={{ borderColor: 'var(--desk-border)' }}>
                    <select
                      value={newSetModule}
                      onChange={(e) => { setNewSetModule(e.target.value); setNewSetParentPath(''); }}
                      className="px-2 py-1 rounded-lg border bg-transparent outline-none"
                      style={{ borderColor: 'var(--desk-border)' }}
                      title="所属板块"
                    >
                      {modules.map((m) => (
                        <option key={m.id} value={m.id}>{m.icon} {m.name}</option>
                      ))}
                    </select>
                    <select
                      value={newSetParentPath}
                      onChange={(e) => setNewSetParentPath(e.target.value)}
                      className="px-2 py-1 rounded-lg border bg-transparent outline-none max-w-[160px]"
                      style={{ borderColor: 'var(--desk-border)' }}
                      title="可选上级子分组（最多嵌套 3 层）"
                    >
                      <option value="">作为一级子分组</option>
                      {parentCandidatesForNewSet.map((p) => (
                        <option key={p.id} value={p.name}>↳ {p.name}</option>
                      ))}
                    </select>
                    <select
                      value={newSetIcon}
                      onChange={(e) => setNewSetIcon(e.target.value)}
                      className="px-1.5 py-1 rounded-lg border bg-transparent outline-none"
                      style={{ borderColor: 'var(--desk-border)' }}
                    >
                      {['📁', '📚', '📐', '📝', '🧪', '💻', '🏆', '🎯', '💡', '🌐', '🔬', '🚀'].map((ic) => (
                        <option key={ic} value={ic}>{ic}</option>
                      ))}
                    </select>
                    <input
                      autoFocus
                      value={newSetName}
                      onChange={(e) => setNewSetName(e.target.value)}
                      placeholder={newSetParentPath ? `在「${getSetShortName(newSetParentPath)}」下新建子分组...` : '例如：语文 / 数学 / 论文 / 竞赛'}
                      className="flex-1 min-w-[140px] px-2 py-1 rounded-lg border bg-transparent outline-none"
                      style={{ borderColor: 'var(--desk-border)' }}
                    />
                    <button type="submit" className="px-2.5 py-1 rounded-lg font-semibold cursor-pointer" style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}>
                      保存
                    </button>
                    <button type="button" onClick={() => { setNewSetOpen(false); setNewSetParentPath(''); }} className="px-2 py-1 rounded-lg border cursor-pointer" style={{ borderColor: 'var(--desk-border)' }}>
                      取消
                    </button>
                  </form>
                )}
              </div>

              {/* Row B2: Batch Action Bar (#4) */}
              {batchMode && (
                <div className="px-2.5 py-1.5 rounded-xl border flex flex-wrap items-center gap-1.5 shrink-0 text-[11px]" style={{ backgroundColor: 'var(--desk-accent-soft)', borderColor: 'var(--desk-accent)' }}>
                  <button
                    type="button"
                    onClick={() => setSelectedIds(selectedIds.length === filteredTasks.length ? [] : filteredTasks.map((t) => t.id))}
                    className="px-2 py-0.5 rounded-lg font-semibold cursor-pointer"
                    style={{ backgroundColor: 'var(--desk-card)', color: 'var(--desk-text)' }}
                  >
                    {selectedIds.length === filteredTasks.length ? '取消全选' : '全选当前'}
                  </button>
                  <span className="font-semibold" style={{ color: 'var(--desk-accent-strong)' }}>已选 {selectedIds.length} 项</span>
                  <div className="flex flex-wrap items-center gap-1 ml-auto">
                    <button type="button" disabled={!selectedIds.length} onClick={() => runBatch('done')} className="px-2 py-0.5 rounded-lg font-semibold cursor-pointer disabled:opacity-40" style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}>
                      批量完成
                    </button>
                    <button type="button" disabled={!selectedIds.length} onClick={() => runBatch('tomorrow')} className="px-2 py-0.5 rounded-lg border cursor-pointer disabled:opacity-40" style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)' }}>
                      顺延明天
                    </button>
                    {taskSets.length > 0 && (
                      <select
                        value={batchTargetSetId}
                        onChange={(e) => {
                          const v = e.target.value;
                          setBatchTargetSetId('');
                          if (v !== '' && selectedIds.length) runBatch('move_set', { task_set_id: Number(v) });
                        }}
                        disabled={!selectedIds.length}
                        className="px-2 py-0.5 rounded-lg border cursor-pointer disabled:opacity-40"
                        style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)' }}
                      >
                        <option value="">移入任务集...</option>
                        <option value="0">移出任务集</option>
                        {taskSets.map((ts) => <option key={ts.id} value={ts.id}>{ts.icon} {ts.name}</option>)}
                      </select>
                    )}
                    <button type="button" disabled={!selectedIds.length} onClick={() => runBatch('delete')} className="px-2 py-0.5 rounded-lg cursor-pointer disabled:opacity-40" style={{ backgroundColor: 'var(--desk-danger-bg)', color: 'var(--desk-danger-text)' }}>
                      批量删除
                    </button>
                  </div>
                </div>
              )}

              {/* Row C: Scrollable Task List (#13 Inline Edit, #14 Collapsible Completed Tasks) */}
              <div className="flex-1 min-h-0 overflow-y-auto desk-scrollbar pr-1 space-y-1.5">
                {filteredTasks.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center text-xs gap-1 py-6" style={{ color: 'var(--desk-muted)' }}>
                    <div>当前筛选条件下暂无任务</div>
                    <div className="text-[11px]">支持拖拽任务排序或拖到上方板块/子分组改归属，双击标题可直接编辑</div>
                  </div>
                ) : (() => {
                  const activeList = filteredTasks.filter((t) => !t.done);
                  const doneList = filteredTasks.filter((t) => t.done);
                  const renderTaskRow = (t) => {
                    const mod = moduleById.get(t.module) || { icon: '📌', name: t.module };
                    const pStyle = PRIORITY_STYLES[t.priority] || PRIORITY_STYLES.P2;
                    const recType = getRecType(t);
                    const isRec = recType !== 'none';
                    const isSkipped = isRec && t.skipped_date === today;
                    const isOverdue = !t.done && !isRec && t.due_date && t.due_date < today;
                    const subs = parseSubtasks(t.subtasks_json);
                    const subDone = subs.filter((s) => s.done).length;
                    const isExpanded = expandedTaskId === t.id;
                    const isSelectedBatch = selectedIds.includes(t.id);
                    const isInlineEditing = inlineEditTaskId === t.id;

                    return (
                      <div
                        key={t.id}
                        draggable={!batchMode && !isInlineEditing}
                        onDragStart={() => setDragTaskId(t.id)}
                        onDragEnd={() => { setDragTaskId(null); setDropTargetKey(''); }}
                        onDragOver={(e) => { e.preventDefault(); setDropTargetKey(`task-${t.id}`); }}
                        onDrop={(e) => { e.preventDefault(); handleDropOnTask(t.id); }}
                        className="rounded-xl border text-xs transition-all"
                        style={{
                          backgroundColor: isSelectedBatch ? 'var(--desk-accent-soft)' : 'var(--desk-card-soft)',
                          borderColor: dropTargetKey === `task-${t.id}` ? 'var(--desk-accent)' : isOverdue ? 'var(--desk-danger-text)' : 'var(--desk-border)',
                          opacity: t.done || isSkipped ? 0.65 : 1,
                        }}
                      >
                        <div className="group flex items-center gap-2 px-2.5 py-2">
                          {batchMode ? (
                            <input
                              type="checkbox"
                              checked={isSelectedBatch}
                              onChange={() => toggleSelectId(t.id)}
                              className="w-4 h-4 rounded cursor-pointer shrink-0"
                              style={{ accentColor: 'var(--desk-accent)' }}
                            />
                          ) : (
                            <GripVertical className="w-3.5 h-3.5 shrink-0 opacity-35 group-hover:opacity-80 cursor-grab" />
                          )}

                          <button
                            type="button"
                            onClick={() => onToggleTask(t)}
                            className="w-4 h-4 rounded-md border flex items-center justify-center shrink-0 cursor-pointer text-[10px]"
                            style={
                              t.done
                                ? { backgroundColor: 'var(--desk-accent)', borderColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }
                                : { borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)' }
                            }
                          >
                            {t.done ? '✓' : ''}
                          </button>

                          <div className="flex-1 min-w-0 flex flex-wrap items-center gap-x-2 gap-y-1">
                            <button
                              type="button"
                              onClick={() => onPinTaskToDeadline?.(t)}
                              className="p-1 rounded-lg cursor-pointer hover:opacity-80"
                              style={{ color: 'var(--desk-muted)' }}
                              title="置顶到左侧截止日期倒计时"
                            >
                              <CalendarClock className="w-3.5 h-3.5" />
                            </button>
                            {isInlineEditing ? (
                              <form
                                onSubmit={async (e) => {
                                  e.preventDefault();
                                  const next = inlineEditTitle.trim();
                                  setInlineEditTaskId(null);
                                  if (next && next !== t.title) {
                                    await onUpdateTask?.(t.id, { title: next });
                                  }
                                }}
                                className="flex-1 min-w-[140px]"
                              >
                                <input
                                  autoFocus
                                  value={inlineEditTitle}
                                  onChange={(e) => setInlineEditTitle(e.target.value)}
                                  onBlur={async () => {
                                    const next = inlineEditTitle.trim();
                                    setInlineEditTaskId(null);
                                    if (next && next !== t.title) {
                                      await onUpdateTask?.(t.id, { title: next });
                                    }
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Escape') { setInlineEditTaskId(null); }
                                  }}
                                  className="w-full px-2 py-0.5 rounded-lg border text-xs outline-none font-medium"
                                  style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-accent)', color: 'var(--desk-text)' }}
                                />
                              </form>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setDetailTaskId(t.id)}
                                onDoubleClick={(e) => {
                                  e.stopPropagation();
                                  setInlineEditTaskId(t.id);
                                  setInlineEditTitle(t.title || '');
                                }}
                                className={`text-left font-medium truncate max-w-full cursor-pointer hover:underline ${t.done || isSkipped ? 'line-through' : ''}`}
                                title="单击打开详情抽屉 · 双击就地修改标题"
                              >
                                {t.title}
                              </button>
                            )}
                            <div className="flex flex-wrap items-center gap-1 text-[10px]">
                              <span className="px-1.5 py-0.5 rounded font-semibold leading-none" style={{ backgroundColor: pStyle.bg, color: pStyle.fg }}>
                                {pStyle.label}
                              </span>
                              <span className="px-1.5 py-0.5 rounded border leading-none" style={{ borderColor: 'var(--desk-border)', color: 'var(--desk-muted)' }}>
                                {mod.icon} {mod.name}
                              </span>
                              {isRec && (
                                <span className="px-1.5 py-0.5 rounded font-semibold leading-none" style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}>
                                  {REC_LABELS[recType] || '🔁 循环'}
                                </span>
                              )}
                              {isRec && (t.streak || 0) > 0 && (
                                <button
                                  type="button"
                                  onClick={() => setDetailTaskId(t.id)}
                                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded font-semibold leading-none cursor-pointer"
                                  style={{ backgroundColor: 'var(--desk-amber-bg, rgba(245,158,11,0.16))', color: 'var(--desk-amber-text, #b45309)' }}
                                  title="点击查看近 30 天打卡点阵"
                                >
                                  <Flame className="w-2.5 h-2.5" /> {t.streak}天
                                </button>
                              )}
                              {isSkipped && (
                                <span className="px-1.5 py-0.5 rounded border leading-none" style={{ borderColor: 'var(--desk-border)', color: 'var(--desk-muted)' }}>
                                  今日已跳过
                                </span>
                              )}
                              {t.task_set_id > 0 && t.task_set_name && (
                                <span className="px-1.5 py-0.5 rounded border font-medium leading-none" style={{ borderColor: 'var(--desk-accent)', color: 'var(--desk-accent-strong)' }}>
                                  {t.task_set_icon || '📁'} {t.task_set_name}
                                </span>
                              )}
                              {t.remind_time && (
                                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border leading-none tabular-nums" style={{ borderColor: 'var(--desk-border)', color: 'var(--desk-accent-strong)' }}>
                                  <Bell className="w-2.5 h-2.5" /> {t.remind_time}
                                </span>
                              )}
                              {subs.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => setExpandedTaskId(isExpanded ? null : t.id)}
                                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border leading-none cursor-pointer tabular-nums"
                                  style={{ borderColor: 'var(--desk-border)', color: 'var(--desk-muted)' }}
                                >
                                  <ChevronDown className={`w-2.5 h-2.5 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                                  子步骤 {subDone}/{subs.length}
                                </button>
                              )}
                              {t.due_date && !isRec && (
                                <span className="tabular-nums" style={{ color: isOverdue ? 'var(--desk-danger-text)' : 'var(--desk-muted)' }}>
                                  {isOverdue ? `逾期 ${t.due_date.slice(5)}` : t.due_date.slice(5)}
                                </span>
                              )}
                              {t.file_id && (
                                <button
                                  type="button"
                                  onClick={() => onPreviewFileId?.(t.file_id)}
                                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded cursor-pointer hover:opacity-80 leading-none"
                                  style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}
                                >
                                  <Paperclip className="w-2.5 h-2.5" /> 附件
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                            <button
                              type="button"
                              onClick={() => setExpandedTaskId(isExpanded ? null : t.id)}
                              className="p-1 rounded-lg cursor-pointer hover:opacity-80"
                              style={{ color: 'var(--desk-muted)' }}
                              title="展开/添加子步骤"
                            >
                              <ListChecks className="w-3.5 h-3.5" />
                            </button>
                            {isRec && (
                              <button
                                type="button"
                                onClick={() => onUpdateTask?.(t.id, { skipped_date: isSkipped ? '' : today })}
                                className="p-1 rounded-lg cursor-pointer hover:opacity-80"
                                style={{ color: isSkipped ? 'var(--desk-accent-strong)' : 'var(--desk-muted)' }}
                                title={isSkipped ? '恢复今日打卡' : '今日跳过 / 请假'}
                              >
                                <SkipForward className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onPinTaskToDeadline?.(t)}
                              className="p-1 rounded-lg cursor-pointer hover:opacity-80"
                              style={{ color: 'var(--desk-muted)' }}
                              title="置顶到左侧截止日期倒计时"
                            >
                              <CalendarClock className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDetailTaskId(t.id)}
                              className="p-1 rounded-lg cursor-pointer hover:opacity-80"
                              style={{ color: 'var(--desk-muted)' }}
                              title="编辑任务详情"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteTask(t.id)}
                              className="p-1 rounded-lg cursor-pointer hover:text-red-500"
                              title="删除任务"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* Inline Expandable Subtasks Checklist (#1) */}
                        {isExpanded && (
                          <div className="px-8 pb-2.5 pt-1 border-t space-y-1.5" style={{ borderColor: 'var(--desk-border)' }}>
                            {subs.map((st) => (
                              <div key={st.id} className="flex items-center gap-2 text-[11px]">
                                <button
                                  type="button"
                                  onClick={() => toggleInlineSubtask(t, st.id)}
                                  className="w-3.5 h-3.5 rounded border flex items-center justify-center text-[9px] shrink-0 cursor-pointer"
                                  style={st.done ? { backgroundColor: 'var(--desk-accent)', borderColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' } : { borderColor: 'var(--desk-border)' }}
                                >
                                  {st.done ? '✓' : ''}
                                </button>
                                <span className={`flex-1 ${st.done ? 'line-through opacity-55' : ''}`}>{st.title}</span>
                              </div>
                            ))}
                            <div className="flex items-center gap-1.5 pt-0.5">
                              <input
                                value={inlineSubText}
                                onChange={(e) => setInlineSubText(e.target.value)}
                                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addInlineSubtask(t); } }}
                                placeholder="输入子步骤后回车..."
                                className="flex-1 px-2 py-1 rounded-lg border text-[11px] bg-transparent outline-none"
                                style={{ borderColor: 'var(--desk-border)' }}
                              />
                              <button
                                type="button"
                                onClick={() => addInlineSubtask(t)}
                                className="px-2 py-1 rounded-lg text-[11px] font-semibold cursor-pointer"
                                style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}
                              >
                                + 子步骤
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  };
                  return (
                    <>
                      {activeList.map(renderTaskRow)}
                      {doneList.length > 0 && (
                        <div className="pt-1.5 space-y-1.5">
                          <button
                            type="button"
                            onClick={() => setShowCompletedTasks((v) => !v)}
                            className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl border text-[11px] font-semibold cursor-pointer transition hover:opacity-85"
                            style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-muted)' }}
                          >
                            <span className="inline-flex items-center gap-1.5">
                              {showCompletedTasks ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                              <span>✅ 已完成 ({doneList.length})</span>
                            </span>
                            <span className="text-[10px] opacity-75">{showCompletedTasks ? '点击收起' : '点击展开'}</span>
                          </button>
                          {showCompletedTasks && doneList.map(renderTaskRow)}
                        </div>
                      )}
                    </>
                  );
                })()}
              </div>
            </div>

            {/* Right 4 Columns: QuickAddTask + Compact WeeklyOverview */}
            <div className="lg:col-span-4 flex flex-col gap-2.5 min-h-0 overflow-hidden">
              <div className="shrink-0">
                <QuickAddTask
                  defaultDate={activeDate}
                  files={files}
                  taskSets={taskSets}
                  modules={modules}
                  preselectedFileId={preselectedFileId}
                  onClearPreselectedFile={onClearPreselectedFile}
                  onCreateTask={onCreateTask}
                  onOpenAiBreakdown={onOpenAiBreakdown}
                  onGoFiles={onGoFiles}
                />
              </div>
              <div className="flex-1 min-h-0 overflow-hidden">
                <WeeklyOverview weekTasks={weekTasks} weekBounds={weekBounds} />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* View 2: Four-Quadrant Eisenhower Matrix (#10, Drag between quadrants!) */}
      {subView === 'matrix' && (
        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-2 grid-rows-2 gap-2.5 overflow-hidden">
          {matrixBuckets.map((q) => (
            <div
              key={q.id}
              onDragOver={(e) => { e.preventDefault(); setDropTargetKey(q.id); }}
              onDragLeave={() => setDropTargetKey('')}
              onDrop={(e) => {
                e.preventDefault();
                if (!dragTaskId) return;
                const tid = dragTaskId;
                setDragTaskId(null);
                setDropTargetKey('');
                const patch = { priority: q.priority };
                if (q.id === 'q3') patch.due_date = today;
                onUpdateTask?.(tid, patch);
              }}
              className="desk-card rounded-2xl p-3 flex flex-col gap-2 min-h-0 overflow-hidden transition"
              style={{
                borderColor: dropTargetKey === q.id ? 'var(--desk-accent)' : undefined,
                boxShadow: dropTargetKey === q.id ? '0 0 0 2px var(--desk-accent-soft)' : undefined,
              }}
            >
              <div className="flex items-center justify-between shrink-0">
                <span className="text-xs font-bold px-2 py-0.5 rounded-lg" style={{ backgroundColor: q.tint, color: q.accent }}>
                  {q.title}
                </span>
                <span className="text-[11px] tabular-nums" style={{ color: 'var(--desk-muted)' }}>{q.items.length} 项</span>
              </div>
              <div className="flex-1 min-h-0 overflow-y-auto desk-scrollbar pr-1 space-y-1.5">
                {q.items.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-[11px]" style={{ color: 'var(--desk-muted)' }}>
                    拖拽任务到此象限调整优先级
                  </div>
                ) : (
                  q.items.map((t) => {
                    const mod = moduleById.get(t.module) || { icon: '📌', name: t.module };
                    return (
                      <div
                        key={t.id}
                        draggable
                        onDragStart={() => setDragTaskId(t.id)}
                        onDragEnd={() => { setDragTaskId(null); setDropTargetKey(''); }}
                        className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl border text-xs cursor-grab"
                        style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
                      >
                        <button
                          type="button"
                          onClick={() => onToggleTask(t)}
                          className="w-4 h-4 rounded-md border flex items-center justify-center shrink-0 cursor-pointer text-[10px]"
                          style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)' }}
                        />
                        <button
                          type="button"
                          onClick={() => setDetailTaskId(t.id)}
                          className="flex-1 text-left truncate font-medium cursor-pointer hover:underline"
                        >
                          {t.title}
                        </button>
                        <span className="text-[10px] shrink-0" style={{ color: 'var(--desk-muted)' }}>{mod.icon} {mod.name}</span>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* View 2.5: 7-Day Weekly Calendar Schedule (#22, Drag to reschedule!) */}
      {subView === 'weekcal' && (
        <div className="flex-1 min-h-0 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-2 overflow-hidden">
          {weekDays7.map((day) => {
            const isDrop = dropTargetKey === `day-${day.date}`;
            return (
              <div
                key={day.date}
                onDragOver={(e) => { e.preventDefault(); setDropTargetKey(`day-${day.date}`); }}
                onDragLeave={() => setDropTargetKey('')}
                onDrop={(e) => {
                  e.preventDefault();
                  if (!dragTaskId) return;
                  const tid = dragTaskId;
                  setDragTaskId(null);
                  setDropTargetKey('');
                  onUpdateTask?.(tid, { due_date: day.date });
                }}
                className="desk-card rounded-2xl p-2.5 flex flex-col gap-2 min-h-0 overflow-hidden transition"
                style={{
                  borderColor: isDrop || day.isToday ? 'var(--desk-accent)' : undefined,
                  boxShadow: isDrop ? '0 0 0 2px var(--desk-accent-soft)' : undefined,
                }}
              >
                <div className="flex items-center justify-between shrink-0 pb-1 border-b text-xs" style={{ borderColor: 'var(--desk-border)' }}>
                  <span className="font-bold" style={{ color: day.isToday ? 'var(--desk-accent-strong)' : 'var(--desk-text)' }}>
                    {day.label} {day.isToday ? '·今' : ''}
                  </span>
                  <span className="text-[10px] font-mono" style={{ color: 'var(--desk-muted)' }}>{day.short}</span>
                </div>
                <div className="flex-1 min-h-0 overflow-y-auto desk-scrollbar space-y-1.5 pr-0.5">
                  {day.items.length === 0 ? (
                    <div className="h-full flex items-center justify-center text-[10px]" style={{ color: 'var(--desk-muted)' }}>
                      拖入排期
                    </div>
                  ) : (
                    day.items.map((t) => {
                      const mod = moduleById.get(t.module) || { icon: '📌', name: t.module };
                      return (
                        <div
                          key={`${day.date}-${t.id}`}
                          draggable
                          onDragStart={() => setDragTaskId(t.id)}
                          onDragEnd={() => { setDragTaskId(null); setDropTargetKey(''); }}
                          className="p-2 rounded-xl border text-[11px] space-y-1 cursor-grab"
                          style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', opacity: t.done ? 0.55 : 1 }}
                        >
                          <div className="flex items-start gap-1.5">
                            <button
                              type="button"
                              onClick={() => onToggleTask(t)}
                              className="mt-0.5 w-3.5 h-3.5 rounded border flex items-center justify-center text-[9px] shrink-0 cursor-pointer"
                              style={t.done ? { backgroundColor: 'var(--desk-accent)', borderColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' } : { borderColor: 'var(--desk-border)' }}
                            >
                              {t.done ? '✓' : ''}
                            </button>
                            <button type="button" onClick={() => setDetailTaskId(t.id)} className={`text-left font-medium leading-snug line-clamp-2 cursor-pointer ${t.done ? 'line-through' : ''}`}>
                              {t.title}
                            </button>
                          </div>
                          <div className="flex items-center justify-between text-[9px]" style={{ color: 'var(--desk-muted)' }}>
                            <span>{mod.icon} {mod.name}</span>
                            <span>{t.priority}</span>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* View 3: Focus Board */}
      {subView === 'board' && (
        <div className="flex-1 min-h-0 flex flex-col gap-2.5 overflow-hidden">
          <div className="flex-1 min-h-0 overflow-y-auto desk-scrollbar">
            <FocusBoard
              tasks={tasks}
              modules={modules}
              focusDate={activeDate}
              today={today}
              highlightModule={null}
              onShiftDay={onShiftDay}
              onToggleTask={onToggleTask}
              onDeleteTask={onDeleteTask}
              onPreviewFileId={onPreviewFileId}
            />
          </div>
        </div>
      )}

      {/* View 4: Clean OKR Editor + Weekly Snapshots (#16) + Custom 4 Modules (#17) */}
      {subView === 'okr' && (
        <div className="flex-1 min-h-0 desk-card rounded-2xl p-4 flex flex-col gap-3 overflow-hidden">
          <div className="shrink-0 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold">🎯 领域目标编辑台（本周目标 & 阶段目标）</h3>
              <p className="text-xs mt-0.5" style={{ color: 'var(--desk-muted)' }}>
                聚焦清晰的目标描述本身，保存后实时同步工作台「方向推进」与全景视图。
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <button
                type="button"
                onClick={() => {
                  setModuleDrafts(modules.filter((m) => m.id !== 'temp').map((m) => ({ ...m })));
                  setCustomModulesOpen(true);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border cursor-pointer"
                style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card-soft)' }}
              >
                <Settings2 className="w-3.5 h-3.5" /> 自定义 4 大板块
              </button>
              <button
                type="button"
                onClick={() => onCreateGoalSnapshot?.()}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border cursor-pointer"
                style={{ borderColor: 'var(--desk-accent)', backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}
              >
                <Save className="w-3.5 h-3.5" /> 保存本周快照
              </button>
              <button
                type="button"
                onClick={() => setSnapshotsModalOpen(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border cursor-pointer"
                style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card-soft)' }}
              >
                <History className="w-3.5 h-3.5" /> 历史快照 ({goalSnapshots.length})
              </button>
            </div>
          </div>
          <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-2 gap-3 overflow-y-auto desk-scrollbar">
            {goals.map((g) => {
              const dirty = Boolean(drafts[g.id]);
              const modId = getGoalModuleId(g);
              const st = moduleTaskStats[modId] || { total: 0, done: 0 };
              const weekGoal = getVal(g, 'week_goal');
              const stageGoal = getVal(g, 'stage_goal');

              return (
                <div
                  key={g.id}
                  className="rounded-2xl border p-4 flex flex-col justify-between gap-3"
                  style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-lg">{g.icon}</span>
                      <div>
                        <div className="text-sm font-bold">{g.module_name}</div>
                        <div className="text-[11px]" style={{ color: 'var(--desk-muted)' }}>
                          关联任务已完成 {st.done} / {st.total} 项
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => saveGoal(g)}
                      disabled={!dirty}
                      className="inline-flex items-center gap-1 px-3 py-1 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-40"
                      style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
                    >
                      <Save className="w-3.5 h-3.5" /> {dirty ? '保存修改' : '已同步'}
                    </button>
                  </div>

                  <div className="space-y-2.5 text-xs">
                    <div className="space-y-1">
                      <label className="font-medium" style={{ color: 'var(--desk-muted)' }}>本周目标</label>
                      <input
                        type="text"
                        value={weekGoal}
                        onChange={(e) => setVal(g.id, 'week_goal', e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border outline-none"
                        style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="font-medium" style={{ color: 'var(--desk-muted)' }}>阶段目标</label>
                      <input
                        type="text"
                        value={stageGoal}
                        onChange={(e) => setVal(g.id, 'stage_goal', e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border outline-none"
                        style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Task Detail Slide-over Drawer (#2, #1, #6, #7, #8, #9) */}
      <TaskDetailDrawer
        task={detailTask}
        taskSets={taskSets}
        modules={modules}
        files={files}
        today={today}
        onClose={() => setDetailTaskId(null)}
        onSave={onUpdateTask}
        onDelete={onDeleteTask}
      />

      {/* #13 & #14 Edit Task Set Appearance / Archive / Save Template Modal */}
      {editingSet && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setEditingSet(null)}>
          <div className="w-full max-w-md desk-card rounded-2xl p-5 space-y-4 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <div className="text-sm font-bold">📁 管理任务集：{editingSet.icon} {editingSet.name}</div>
              <button type="button" onClick={() => setEditingSet(null)} className="p-1 rounded-lg cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-4 gap-2">
                <select
                  value={editingSet.icon}
                  onChange={(e) => setEditingSet((s) => ({ ...s, icon: e.target.value }))}
                  className="px-2 py-1.5 rounded-xl border bg-transparent"
                  style={{ borderColor: 'var(--desk-border)' }}
                >
                  {['📁', '📄', '🏆', '🎯', '💡', '📚', '💼', '🌐', '🔬', '🚀'].map((ic) => <option key={ic} value={ic}>{ic}</option>)}
                </select>
                <input
                  value={editingSet.name}
                  onChange={(e) => setEditingSet((s) => ({ ...s, name: e.target.value }))}
                  className="col-span-3 px-3 py-1.5 rounded-xl border bg-transparent outline-none"
                  style={{ borderColor: 'var(--desk-border)' }}
                />
              </div>
              <div className="flex items-center gap-2">
                <span style={{ color: 'var(--desk-muted)' }}>主题色：</span>
                {['#5e8b49', '#3b82f6', '#8b5cf6', '#f59e0b', '#ef4444', '#06b6d4', '#ec4899'].map((col) => (
                  <button
                    key={col}
                    type="button"
                    onClick={() => setEditingSet((s) => ({ ...s, color: col }))}
                    className="w-5 h-5 rounded-full cursor-pointer border-2"
                    style={{ backgroundColor: col, borderColor: editingSet.color === col ? 'var(--desk-text)' : 'transparent' }}
                  />
                ))}
              </div>
              <div className="flex flex-wrap gap-2 pt-2 border-t" style={{ borderColor: 'var(--desk-border)' }}>
                <button
                  type="button"
                  onClick={async () => { await onSaveTaskSetTemplate?.(editingSet.id); setEditingSet(null); }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border cursor-pointer"
                  style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card-soft)' }}
                >
                  <CopyPlus className="w-3.5 h-3.5" /> 存为可复用模板
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await onUpdateTaskSet?.(editingSet.id, { is_archived: editingSet.is_archived ? 0 : 1 });
                    setEditingSet(null);
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border cursor-pointer"
                  style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card-soft)' }}
                >
                  <Archive className="w-3.5 h-3.5" /> {editingSet.is_archived ? '取消归档' : '完结归档'}
                </button>
              </div>
            </div>
            <div className="flex justify-end gap-2 text-xs">
              <button type="button" onClick={() => setEditingSet(null)} className="px-3 py-1.5 rounded-xl border cursor-pointer" style={{ borderColor: 'var(--desk-border)' }}>取消</button>
              <button
                type="button"
                onClick={async () => {
                  await onUpdateTaskSet?.(editingSet.id, { name: editingSet.name, icon: editingSet.icon, color: editingSet.color });
                  setEditingSet(null);
                }}
                className="px-3.5 py-1.5 rounded-xl font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
              >
                保存外观
              </button>
            </div>
          </div>
        </div>
      )}

      {/* #14 Reusable Task Set Templates Library Modal */}
      {templateModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setTemplateModalOpen(false)}>
          <div className="w-full max-w-lg desk-card rounded-2xl p-5 space-y-3 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <div className="text-sm font-bold">📋 任务集模板库（一键复用整套流程）</div>
              <button type="button" onClick={() => setTemplateModalOpen(false)} className="p-1 rounded-lg cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            {taskSetTemplates.length === 0 ? (
              <div className="py-8 text-center text-xs" style={{ color: 'var(--desk-muted)' }}>
                暂无模板。悬停任意任务集点击编辑图标 → 「存为可复用模板」即可沉淀标准流程（如论文/竞赛步骤）。
              </div>
            ) : (
              <div className="max-h-72 overflow-y-auto desk-scrollbar space-y-2 text-xs">
                {taskSetTemplates.map((tpl) => {
                  let cnt = 0;
                  try { cnt = JSON.parse(tpl.tasks_json || '[]').length; } catch { cnt = 0; }
                  const pMod = moduleById.get(tpl.module);
                  return (
                    <div key={tpl.id} className="p-3 rounded-xl border flex items-center justify-between gap-2" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
                      <div className="min-w-0">
                        <div className="font-bold flex items-center gap-1.5">
                          <span>{tpl.icon}</span>
                          <span>{tpl.name}</span>
                          {pMod && <span className="text-[10px] font-normal px-1.5 py-0.5 rounded border" style={{ borderColor: 'var(--desk-border)', color: 'var(--desk-muted)' }}>{pMod.name}</span>}
                        </div>
                        <div className="text-[11px]" style={{ color: 'var(--desk-muted)' }}>包含 {cnt} 条标准任务步骤</div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={async () => { await onApplyTaskSetTemplate?.(tpl.id, tpl.name); setTemplateModalOpen(false); }}
                          className="px-3 py-1 rounded-xl font-semibold cursor-pointer"
                          style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
                        >
                          一键套用
                        </button>
                        <button type="button" onClick={() => onDeleteTaskSetTemplate?.(tpl.id)} className="p-1.5 rounded-lg border cursor-pointer hover:text-red-500" style={{ borderColor: 'var(--desk-border)' }}>
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* #16 Goal Weekly Snapshots History Modal */}
      {snapshotsModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setSnapshotsModalOpen(false)}>
          <div className="w-full max-w-xl desk-card rounded-2xl p-5 space-y-3 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <div className="text-sm font-bold">📜 目标周复盘快照历史（共 {goalSnapshots.length} 期）</div>
              <button type="button" onClick={() => setSnapshotsModalOpen(false)} className="p-1 rounded-lg cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            {goalSnapshots.length === 0 ? (
              <div className="py-8 text-center text-xs" style={{ color: 'var(--desk-muted)' }}>
                暂无历史快照，点击「保存本周快照」即可归档本周目标与已完成清单。
              </div>
            ) : (
              <div className="max-h-80 overflow-y-auto desk-scrollbar space-y-2.5 text-xs">
                {goalSnapshots.map((sn) => {
                  let gArr = [];
                  let tArr = [];
                  try { gArr = JSON.parse(sn.goals_json || '[]'); } catch {}
                  try { tArr = JSON.parse(sn.completed_tasks_json || '[]'); } catch {}
                  return (
                    <div key={sn.id} className="p-3 rounded-xl border space-y-2" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
                      <div className="flex items-center justify-between">
                        <span className="font-bold">🗓️ {sn.week_label}（完成 {tArr.length} 项任务）</span>
                        <button type="button" onClick={() => onDeleteGoalSnapshot?.(sn.id)} className="p-1 hover:text-red-500 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                        {gArr.map((g, i) => (
                          <div key={i} className="px-2 py-1 rounded-lg border truncate" style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)' }}>
                            {g.icon} <strong>{g.module_name}</strong>：{g.week_goal}
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* #17 Custom 4 Core Modules Editor Modal */}
      {customModulesOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setCustomModulesOpen(false)}>
          <div className="w-full max-w-md desk-card rounded-2xl p-5 space-y-4 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <div className="text-sm font-bold">⚙️ 自定义 4 大核心板块名称与图标</div>
              <button type="button" onClick={() => setCustomModulesOpen(false)} className="p-1 rounded-lg cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="space-y-2.5 text-xs">
              {moduleDrafts.map((m, idx) => (
                <div key={m.id} className="flex items-center gap-2">
                  <input
                    value={m.icon}
                    onChange={(e) => setModuleDrafts((prev) => prev.map((x, i) => (i === idx ? { ...x, icon: e.target.value } : x)))}
                    className="w-12 px-2 py-1.5 rounded-xl border text-center bg-transparent"
                    style={{ borderColor: 'var(--desk-border)' }}
                  />
                  <input
                    value={m.name}
                    onChange={(e) => setModuleDrafts((prev) => prev.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x)))}
                    className="flex-1 px-3 py-1.5 rounded-xl border bg-transparent outline-none"
                    style={{ borderColor: 'var(--desk-border)' }}
                  />
                </div>
              ))}
            </div>
            <div className="flex justify-end gap-2 text-xs">
              <button type="button" onClick={() => setCustomModulesOpen(false)} className="px-3 py-1.5 rounded-xl border cursor-pointer" style={{ borderColor: 'var(--desk-border)' }}>取消</button>
              <button
                type="button"
                onClick={async () => { await onSaveCustomModules?.(moduleDrafts); setCustomModulesOpen(false); }}
                className="px-3.5 py-1.5 rounded-xl font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
              >
                保存板块设置
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Overdue Smart Cleanup Assistant Modal (#12) */}
      {overdueModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setOverdueModalOpen(false)}>
          <div className="w-full max-w-lg desk-card rounded-2xl p-5 space-y-3 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <div className="text-sm font-bold">🧹 逾期任务智能清理助手（共 {overdueTasks.length} 项）</div>
              <button type="button" onClick={() => setOverdueModalOpen(false)} className="p-1 rounded-lg cursor-pointer hover:opacity-75">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex flex-wrap gap-2 text-xs">
              <button
                type="button"
                onClick={async () => { await onBatchTaskAction?.({ ids: overdueTasks.map((x) => x.id), action: 'today' }); setOverdueModalOpen(false); }}
                className="px-3 py-1.5 rounded-xl font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
              >
                全部顺延至今天
              </button>
              <button
                type="button"
                onClick={async () => { await onBatchTaskAction?.({ ids: overdueTasks.map((x) => x.id), action: 'tomorrow' }); setOverdueModalOpen(false); }}
                className="px-3 py-1.5 rounded-xl border cursor-pointer"
                style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card-soft)' }}
              >
                全部顺延至明天
              </button>
              <button
                type="button"
                onClick={async () => { await onBatchTaskAction?.({ ids: overdueTasks.map((x) => x.id), action: 'move_module', module: 'temp' }); setOverdueModalOpen(false); }}
                className="px-3 py-1.5 rounded-xl border cursor-pointer"
                style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card-soft)' }}
              >
                全部转入临时收集箱
              </button>
            </div>
            <div className="max-h-72 overflow-y-auto desk-scrollbar space-y-2 text-xs">
              {overdueTasks.map((t) => {
                const days = getDaysOverdue(t.due_date);
                return (
                  <div key={t.id} className="p-2.5 rounded-xl border flex items-center justify-between gap-2" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
                    <div className="min-w-0">
                      <div className="font-semibold truncate">{t.title}</div>
                      <div className="text-[11px]" style={{ color: days >= 7 ? 'var(--desk-danger-text)' : 'var(--desk-muted)' }}>
                        原定 {t.due_date} · 已逾期 {days} 天 {days >= 7 ? '（建议归档或重排）' : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button type="button" onClick={() => onBatchTaskAction?.({ ids: [t.id], action: 'today' })} className="px-2 py-1 rounded-lg border cursor-pointer" style={{ borderColor: 'var(--desk-border)' }}>
                        改今天
                      </button>
                      <button type="button" onClick={() => onDeleteTask(t.id)} className="px-2 py-1 rounded-lg cursor-pointer" style={{ backgroundColor: 'var(--desk-danger-bg)', color: 'var(--desk-danger-text)' }}>
                        放弃
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Lightweight Goal Edit Modal */}
      {editingGoal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setEditingGoal(null)}>
          <div className="w-full max-w-md desk-card rounded-2xl p-5 space-y-4 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <div className="text-sm font-bold flex items-center gap-2">
                <span>{editingGoal.icon}</span>
                <span>编辑「{editingGoal.module_name}」目标</span>
              </div>
              <button type="button" onClick={() => setEditingGoal(null)} className="p-1 rounded-lg cursor-pointer hover:opacity-75">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div className="space-y-1">
                <label style={{ color: 'var(--desk-muted)' }}>本周目标</label>
                <input
                  autoFocus
                  type="text"
                  value={getVal(editingGoal, 'week_goal')}
                  onChange={(e) => setVal(editingGoal.id, 'week_goal', e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border outline-none"
                  style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                />
              </div>
              <div className="space-y-1">
                <label style={{ color: 'var(--desk-muted)' }}>阶段目标</label>
                <input
                  type="text"
                  value={getVal(editingGoal, 'stage_goal')}
                  onChange={(e) => setVal(editingGoal.id, 'stage_goal', e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border outline-none"
                  style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 text-xs">
              <button type="button" onClick={() => setEditingGoal(null)} className="px-3 py-1.5 rounded-xl border cursor-pointer" style={{ borderColor: 'var(--desk-border)' }}>
                取消
              </button>
              <button
                type="button"
                onClick={() => saveGoal(editingGoal)}
                className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-xl font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
              >
                <Save className="w-3.5 h-3.5" /> 保存目标
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
