import React, { useEffect, useMemo, useState } from 'react';
import { Sparkles, Plus, Paperclip, FolderKanban, Repeat, Bell } from 'lucide-react';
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

export default function QuickAddTask({
  defaultDate,
  files,
  taskSets = [],
  modules = MODULES,
  preselectedFileId,
  onClearPreselectedFile,
  onCreateTask,
  onOpenAiBreakdown,
  onGoFiles,
}) {
  const [title, setTitle] = useState('');
  const [priority, setPriority] = useState('P1');
  const [moduleId, setModuleId] = useState('research');
  const [dueDate, setDueDate] = useState(defaultDate);
  const [fileId, setFileId] = useState('');
  const [recurrenceType, setRecurrenceType] = useState('none'); // 'none' | 'daily' | 'weekdays' | 'weekly' | 'monthly'
  const [recurrenceDays, setRecurrenceDays] = useState('1,3,5');
  const [remindTime, setRemindTime] = useState('');
  const [taskSetId, setTaskSetId] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const moduleTaskSets = useMemo(
    () => taskSets.filter((ts) => ts.module === moduleId),
    [taskSets, moduleId],
  );

  useEffect(() => {
    setDueDate(defaultDate);
  }, [defaultDate]);

  useEffect(() => {
    if (taskSetId && !moduleTaskSets.some((ts) => String(ts.id) === String(taskSetId))) {
      setTaskSetId('');
    }
  }, [moduleId, moduleTaskSets, taskSetId]);

  useEffect(() => {
    if (preselectedFileId) {
      setFileId(String(preselectedFileId));
      onClearPreselectedFile?.();
    }
  }, [preselectedFileId, onClearPreselectedFile]);

  const toggleWeekDay = (val) => {
    const parts = recurrenceDays.split(',').filter(Boolean);
    const next = parts.includes(val) ? parts.filter((x) => x !== val) : [...parts, val];
    setRecurrenceDays(next.length ? next.join(',') : '1');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const cleaned = title.trim();
    if (!cleaned || submitting) return;
    setSubmitting(true);
    try {
      await onCreateTask({
        title: cleaned,
        priority,
        module: moduleId,
        due_date: dueDate || defaultDate,
        file_id: fileId ? Number(fileId) : null,
        is_daily: recurrenceType !== 'none' ? 1 : 0,
        recurrence_type: recurrenceType,
        recurrence_days: recurrenceType === 'weekly' || recurrenceType === 'monthly' ? recurrenceDays : '',
        remind_time: remindTime,
        task_set_id: taskSetId ? Number(taskSetId) : 0,
      });
      setTitle('');
      setFileId('');
      setRemindTime('');
      setRecurrenceType('none');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="desk-card rounded-2xl p-3 flex flex-col justify-between gap-2">
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-semibold flex items-center gap-1.5">
            <span>⚡</span>
            <span>快速添加任务</span>
          </h2>
          <button
            type="button"
            onClick={onOpenAiBreakdown}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-medium cursor-pointer transition hover:opacity-85"
            style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}
          >
            <Sparkles className="w-3 h-3" />
            <span>AI 拆解</span>
          </button>
        </div>

        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="输入任务内容，回车直接创建..."
          className="w-full px-2.5 py-1.5 rounded-xl border text-xs outline-none transition"
          style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
        />

        <div className="grid grid-cols-3 gap-1.5">
          <select
            value={priority}
            onChange={(e) => setPriority(e.target.value)}
            className="px-2 py-1 rounded-xl border text-xs outline-none cursor-pointer"
            style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
          >
            <option value="P0">P0 紧急</option>
            <option value="P1">P1 重要</option>
            <option value="P2">P2 常规</option>
          </select>

          <select
            value={moduleId}
            onChange={(e) => setModuleId(e.target.value)}
            className="px-2 py-1 rounded-xl border text-xs outline-none cursor-pointer"
            style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
          >
            {modules.map((m) => (
              <option key={m.id} value={m.id}>{m.icon} {m.name}</option>
            ))}
          </select>

          <input
            type="date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
            className="px-1.5 py-1 rounded-xl border text-xs outline-none"
            style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
          />
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <div
            className="flex items-center gap-1 px-2 py-1 rounded-xl border text-xs"
            style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
          >
            <FolderKanban className="w-3 h-3 shrink-0" style={{ color: 'var(--desk-muted)' }} />
            <select
              value={taskSetId}
              onChange={(e) => setTaskSetId(e.target.value)}
              className="flex-1 bg-transparent text-[11px] outline-none cursor-pointer min-w-0"
              style={{ color: taskSetId ? 'var(--desk-accent-strong)' : 'var(--desk-muted)' }}
            >
              <option value="">不加入任务集</option>
              {moduleTaskSets.map((ts) => (
                <option key={ts.id} value={ts.id}>{ts.icon} {ts.name}</option>
              ))}
            </select>
          </div>

          <div
            className="flex items-center gap-1 px-2 py-1 rounded-xl border text-xs"
            style={{
              backgroundColor: recurrenceType !== 'none' ? 'var(--desk-accent-soft)' : 'var(--desk-card-soft)',
              borderColor: recurrenceType !== 'none' ? 'var(--desk-accent)' : 'var(--desk-border)',
            }}
          >
            <Repeat className="w-3 h-3 shrink-0" style={{ color: recurrenceType !== 'none' ? 'var(--desk-accent-strong)' : 'var(--desk-muted)' }} />
            <select
              value={recurrenceType}
              onChange={(e) => {
                setRecurrenceType(e.target.value);
                if (e.target.value === 'monthly') setRecurrenceDays(String(new Date().getDate()));
                else if (e.target.value === 'weekly') setRecurrenceDays('1,3,5');
              }}
              className="flex-1 bg-transparent text-[11px] outline-none cursor-pointer min-w-0 font-medium"
              style={{ color: recurrenceType !== 'none' ? 'var(--desk-accent-strong)' : 'var(--desk-muted)' }}
            >
              <option value="none">单次任务</option>
              <option value="daily">每日循环</option>
              <option value="weekdays">工作日循环</option>
              <option value="weekly">每周固定日</option>
              <option value="monthly">每月固定日</option>
            </select>
          </div>
        </div>

        {recurrenceType === 'weekly' && (
          <div className="flex items-center gap-1 text-[10px]">
            <span style={{ color: 'var(--desk-muted)' }}>周：</span>
            {WEEKDAY_OPTS.map((w) => {
              const active = recurrenceDays.split(',').includes(w.v);
              return (
                <button
                  key={w.v}
                  type="button"
                  onClick={() => toggleWeekDay(w.v)}
                  className="w-5 h-5 rounded-md border font-semibold cursor-pointer"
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
          <div className="flex items-center gap-1.5 text-[11px]">
            <span style={{ color: 'var(--desk-muted)' }}>每月第</span>
            <input
              type="number"
              min={1}
              max={31}
              value={recurrenceDays}
              onChange={(e) => setRecurrenceDays(e.target.value)}
              className="w-12 px-1.5 py-0.5 rounded-lg border text-center bg-transparent"
              style={{ borderColor: 'var(--desk-border)' }}
            />
            <span style={{ color: 'var(--desk-muted)' }}>号循环</span>
          </div>
        )}

        <div className="grid grid-cols-2 gap-1.5">
          <div
            className="flex items-center gap-1 px-2 py-1 rounded-xl border text-xs"
            style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
            title="设置今日定点桌面弹窗提醒"
          >
            <Bell className="w-3 h-3 shrink-0" style={{ color: remindTime ? 'var(--desk-accent-strong)' : 'var(--desk-muted)' }} />
            <input
              type="time"
              value={remindTime}
              onChange={(e) => setRemindTime(e.target.value)}
              className="flex-1 bg-transparent text-[11px] outline-none min-w-0"
              style={{ color: remindTime ? 'var(--desk-accent-strong)' : 'var(--desk-muted)' }}
            />
          </div>

          <div
            className="flex items-center gap-1 px-2 py-1 rounded-xl border text-xs"
            style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
          >
            <Paperclip className="w-3 h-3 shrink-0" style={{ color: 'var(--desk-muted)' }} />
            <select
              value={fileId}
              onChange={(e) => setFileId(e.target.value)}
              className="flex-1 bg-transparent text-[11px] outline-none cursor-pointer min-w-0"
              style={{ color: fileId ? 'var(--desk-accent-strong)' : 'var(--desk-muted)' }}
            >
              <option value="">不关联文件</option>
              {files.map((f) => (
                <option key={f.id} value={f.id}>{f.original_name}</option>
              ))}
            </select>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <button
          type="submit"
          disabled={submitting || !title.trim()}
          className="col-span-2 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer transition hover:opacity-90 disabled:opacity-50"
          style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{submitting ? '保存中...' : '创建任务'}</span>
        </button>
        <button
          type="button"
          onClick={onGoFiles}
          className="py-1.5 rounded-xl border text-xs font-medium cursor-pointer transition hover:opacity-80"
          style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
        >
          上传资料
        </button>
      </div>
    </form>
  );
}
