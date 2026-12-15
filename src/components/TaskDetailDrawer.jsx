import React, { useEffect, useMemo, useState } from 'react';
import { Bell, Calendar, CheckSquare, Flame, FolderKanban, Paperclip, Plus, Repeat, Save, SkipForward, Trash2, X } from 'lucide-react';
import { MODULES } from '../constants.js';

const WEEKDAY_OPTS = [
  { v: '1', l: '一' },
  { v: '2', l: '二' },
  { v: '3', l: '三' },
  { v: '4', l: '四' },
  { v: '5', l: '五' },
  { v: '6', l: '六' },
  { v: '0', l: '日' },
];

export function parseSubtasks(raw) {
  try {
    const arr = typeof raw === 'string' ? JSON.parse(raw || '[]') : raw;
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

export function parseDoneDates(raw) {
  try {
    const arr = typeof raw === 'string' ? JSON.parse(raw || '[]') : raw;
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

export default function TaskDetailDrawer({
  task,
  taskSets = [],
  modules = MODULES,
  files = [],
  today,
  onClose,
  onSave,
  onDelete,
}) {
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [priority, setPriority] = useState('P1');
  const [moduleId, setModuleId] = useState('research');
  const [taskSetId, setTaskSetId] = useState(0);
  const [dueDate, setDueDate] = useState(today);
  const [fileId, setFileId] = useState('');
  const [remindTime, setRemindTime] = useState('');
  const [recurrenceType, setRecurrenceType] = useState('none');
  const [recurrenceDays, setRecurrenceDays] = useState('1,3,5');
  const [subtasks, setSubtasks] = useState([]);
  const [newSubTitle, setNewSubTitle] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!task) return;
    setTitle(task.title || '');
    setNotes(task.notes || '');
    setPriority(task.priority || 'P1');
    setModuleId(task.module || 'research');
    setTaskSetId(Number(task.task_set_id || 0));
    setDueDate(task.due_date || today);
    setFileId(task.file_id ? String(task.file_id) : '');
    setRemindTime(task.remind_time || '');
    setRecurrenceType(task.recurrence_type || (task.is_daily ? 'daily' : 'none'));
    setRecurrenceDays(task.recurrence_days || '1,3,5');
    setSubtasks(parseSubtasks(task.subtasks_json));
    setNewSubTitle('');
  }, [task, today]);

  const moduleSets = useMemo(() => taskSets.filter((ts) => ts.module === moduleId), [taskSets, moduleId]);
  const doneDatesSet = useMemo(() => new Set(parseDoneDates(task?.done_dates_json)), [task]);

  const last30Days = useMemo(() => {
    const arr = [];
    for (let i = 29; i >= 0; i--) {
      const dt = new Date(Date.now() - i * 86400000);
      const ds = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
      arr.push({ ds, done: doneDatesSet.has(ds) });
    }
    return arr;
  }, [doneDatesSet]);

  if (!task) return null;

  const isRecurring = recurrenceType !== 'none';
  const isSkippedToday = task.skipped_date === today;

  const handleAddSubtask = () => {
    const t = newSubTitle.trim();
    if (!t) return;
    setSubtasks((prev) => [...prev, { id: Date.now().toString(36), title: t, done: false }]);
    setNewSubTitle('');
  };

  const handleSave = async () => {
    if (!title.trim() || saving) return;
    setSaving(true);
    try {
      await onSave(task.id, {
        title: title.trim(),
        notes,
        priority,
        module: moduleId,
        task_set_id: moduleSets.some((s) => s.id === Number(taskSetId)) ? Number(taskSetId) : 0,
        due_date: dueDate,
        file_id: fileId ? Number(fileId) : null,
        remind_time: remindTime,
        recurrence_type: recurrenceType,
        recurrence_days: recurrenceType === 'weekly' || recurrenceType === 'monthly' ? recurrenceDays : '',
        is_daily: recurrenceType !== 'none' ? 1 : 0,
        subtasks_json: JSON.stringify(subtasks),
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const toggleWeekDay = (val) => {
    const parts = recurrenceDays.split(',').filter(Boolean);
    const next = parts.includes(val) ? parts.filter((x) => x !== val) : [...parts, val];
    setRecurrenceDays(next.length ? next.join(',') : '1');
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/35" onClick={onClose}>
      <div
        className="w-full max-w-md h-full desk-card border-l flex flex-col shadow-2xl overflow-hidden"
        style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Bar */}
        <div className="px-4 py-3 border-b flex items-center justify-between shrink-0" style={{ borderColor: 'var(--desk-border)' }}>
          <div className="text-sm font-bold flex items-center gap-1.5">
            <CheckSquare className="w-4 h-4" style={{ color: 'var(--desk-accent-strong)' }} />
            <span>任务详情与子步骤</span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => { onDelete(task.id); onClose(); }}
              className="p-1.5 rounded-lg border cursor-pointer hover:text-red-500"
              style={{ borderColor: 'var(--desk-border)' }}
              title="删除此任务"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
            <button type="button" onClick={onClose} className="p-1.5 rounded-lg cursor-pointer hover:opacity-75">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto desk-scrollbar p-4 space-y-4 text-xs">
          {/* Title & Notes */}
          <div className="space-y-2">
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border text-sm font-semibold outline-none"
              style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
              placeholder="任务标题"
            />
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border text-xs outline-none resize-none"
              style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
              placeholder="添加任务备注、思路或参考链接..."
            />
          </div>

          {/* Core Attributes */}
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <label className="text-[11px]" style={{ color: 'var(--desk-muted)' }}>所属板块</label>
              <select
                value={moduleId}
                onChange={(e) => { setModuleId(e.target.value); setTaskSetId(0); }}
                className="w-full px-2.5 py-1.5 rounded-xl border outline-none"
                style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
              >
                {modules.map((m) => <option key={m.id} value={m.id}>{m.icon} {m.name}</option>)}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-[11px] flex items-center gap-1" style={{ color: 'var(--desk-muted)' }}>
                <FolderKanban className="w-3 h-3" /> 自定义任务集
              </label>
              <select
                value={taskSetId}
                onChange={(e) => setTaskSetId(Number(e.target.value))}
                className="w-full px-2.5 py-1.5 rounded-xl border outline-none"
                style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
              >
                <option value={0}>不加入任务集</option>
                {moduleSets.map((ts) => <option key={ts.id} value={ts.id}>{ts.icon} {ts.name}</option>)}
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-[11px]" style={{ color: 'var(--desk-muted)' }}>优先级</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-xl border outline-none"
                style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
              >
                <option value="P0">P0 紧急重要</option>
                <option value="P1">P1 重要不紧急</option>
                <option value="P2">P2 常规</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-[11px] flex items-center gap-1" style={{ color: 'var(--desk-muted)' }}>
                <Calendar className="w-3 h-3" /> 截止日期
              </label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-xl border outline-none"
                style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
              />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] flex items-center gap-1" style={{ color: 'var(--desk-muted)' }}>
                <Bell className="w-3 h-3" /> 定点桌面提醒 (#6)
              </label>
              <input
                type="time"
                value={remindTime}
                onChange={(e) => setRemindTime(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-xl border outline-none"
                style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] flex items-center gap-1" style={{ color: 'var(--desk-muted)' }}>
                <Paperclip className="w-3 h-3" /> 关联本地文件
              </label>
              <select
                value={fileId}
                onChange={(e) => setFileId(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-xl border outline-none"
                style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
              >
                <option value="">不关联</option>
                {files.map((f) => <option key={f.id} value={f.id}>{f.original_name}</option>)}
              </select>
            </div>
          </div>

          {/* Recurrence & Skip Today (#7, #8, #9) */}
          <div className="p-3 rounded-xl border space-y-2.5" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
            <div className="flex items-center justify-between">
              <span className="font-semibold flex items-center gap-1.5">
                <Repeat className="w-3.5 h-3.5" style={{ color: 'var(--desk-accent-strong)' }} />
                <span>循环周期设置</span>
              </span>
              {isRecurring && (
                <button
                  type="button"
                  onClick={() => onSave(task.id, { skipped_date: isSkippedToday ? '' : today })}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[11px] cursor-pointer"
                  style={
                    isSkippedToday
                      ? { backgroundColor: 'var(--desk-accent-soft)', borderColor: 'var(--desk-accent)', color: 'var(--desk-accent-strong)' }
                      : { borderColor: 'var(--desk-border)', color: 'var(--desk-muted)' }
                  }
                >
                  <SkipForward className="w-3 h-3" /> {isSkippedToday ? '已跳过今日（点此恢复）' : '今日跳过 / 请假'}
                </button>
              )}
            </div>

            <select
              value={recurrenceType}
              onChange={(e) => {
                setRecurrenceType(e.target.value);
                if (e.target.value === 'monthly') setRecurrenceDays(String(new Date().getDate()));
                else if (e.target.value === 'weekly') setRecurrenceDays('1,3,5');
              }}
              className="w-full px-2.5 py-1.5 rounded-xl border outline-none"
              style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)' }}
            >
              <option value="none">不循环（单次任务）</option>
              <option value="daily">每日循环</option>
              <option value="weekdays">工作日循环（周一至周五）</option>
              <option value="weekly">每周固定几天</option>
              <option value="monthly">每月固定日期</option>
            </select>

            {recurrenceType === 'weekly' && (
              <div className="flex items-center gap-1.5">
                {WEEKDAY_OPTS.map((w) => {
                  const active = recurrenceDays.split(',').includes(w.v);
                  return (
                    <button
                      key={w.v}
                      type="button"
                      onClick={() => toggleWeekDay(w.v)}
                      className="w-6 h-6 rounded-lg border font-semibold cursor-pointer"
                      style={
                        active
                          ? { backgroundColor: 'var(--desk-accent)', borderColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }
                          : { borderColor: 'var(--desk-border)', color: 'var(--desk-muted)' }
                      }
                    >
                      {w.l}
                    </button>
                  );
                })}
              </div>
            )}

            {recurrenceType === 'monthly' && (
              <div className="flex items-center gap-2">
                <span style={{ color: 'var(--desk-muted)' }}>每月第</span>
                <input
                  type="number"
                  min={1}
                  max={31}
                  value={recurrenceDays}
                  onChange={(e) => setRecurrenceDays(e.target.value)}
                  className="w-16 px-2 py-1 rounded-lg border text-center"
                  style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)' }}
                />
                <span style={{ color: 'var(--desk-muted)' }}>号自动重置</span>
              </div>
            )}

            {/* 30-day Streak Dot Matrix (#8) */}
            {isRecurring && (
              <div className="pt-2 border-t space-y-1.5" style={{ borderColor: 'var(--desk-border)' }}>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold flex items-center gap-1" style={{ color: 'var(--desk-accent-strong)' }}>
                    <Flame className="w-3.5 h-3.5" /> 连续坚持 {task.streak || 0} 天
                  </span>
                  <span style={{ color: 'var(--desk-muted)' }}>近 30 天打卡点阵</span>
                </div>
                <div className="grid grid-cols-15 gap-1">
                  {last30Days.map((d) => (
                    <div
                      key={d.ds}
                      title={`${d.ds} ${d.done ? '已完成' : '未打卡'}`}
                      className="h-3 rounded-sm"
                      style={{
                        backgroundColor: d.done ? 'var(--desk-accent)' : 'var(--desk-border)',
                        opacity: d.done ? 1 : 0.45,
                      }}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Subtasks Checklist (#1) */}
          <div className="p-3 rounded-xl border space-y-2" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
            <div className="flex items-center justify-between">
              <span className="font-semibold">📋 子步骤 Checklist ({subtasks.filter((s) => s.done).length}/{subtasks.length})</span>
            </div>
            <div className="space-y-1.5">
              {subtasks.map((st) => (
                <div key={st.id} className="flex items-center gap-2 p-1.5 rounded-lg border" style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)' }}>
                  <button
                    type="button"
                    onClick={() => setSubtasks((prev) => prev.map((x) => (x.id === st.id ? { ...x, done: !x.done } : x)))}
                    className="w-4 h-4 rounded border flex items-center justify-center text-[10px] shrink-0 cursor-pointer"
                    style={st.done ? { backgroundColor: 'var(--desk-accent)', borderColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' } : { borderColor: 'var(--desk-border)' }}
                  >
                    {st.done ? '✓' : ''}
                  </button>
                  <span className={`flex-1 min-w-0 truncate ${st.done ? 'line-through opacity-55' : ''}`}>{st.title}</span>
                  <button
                    type="button"
                    onClick={() => setSubtasks((prev) => prev.filter((x) => x.id !== st.id))}
                    className="p-0.5 hover:text-red-500 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
            <div className="flex items-center gap-1.5">
              <input
                value={newSubTitle}
                onChange={(e) => setNewSubTitle(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleAddSubtask(); } }}
                placeholder="输入子步骤后回车添加..."
                className="flex-1 px-2.5 py-1.5 rounded-lg border outline-none"
                style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)' }}
              />
              <button
                type="button"
                onClick={handleAddSubtask}
                className="px-2.5 py-1.5 rounded-lg font-semibold cursor-pointer inline-flex items-center gap-0.5"
                style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}
              >
                <Plus className="w-3 h-3" /> 添加
              </button>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 py-3 border-t flex justify-end gap-2 shrink-0 text-xs" style={{ borderColor: 'var(--desk-border)' }}>
          <button type="button" onClick={onClose} className="px-3.5 py-1.5 rounded-xl border cursor-pointer" style={{ borderColor: 'var(--desk-border)' }}>
            取消
          </button>
          <button
            type="button"
            disabled={saving || !title.trim()}
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl font-semibold cursor-pointer disabled:opacity-50"
            style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
          >
            <Save className="w-3.5 h-3.5" /> {saving ? '保存中...' : '保存修改'}
          </button>
        </div>
      </div>
    </div>
  );
}
