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

// #9 Natural Language Date / Time / Recurrence Parser
function formatLocalDate(dt) {
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

function parseNaturalTaskInput(raw = '', baseDateStr = '') {
  let text = String(raw || '').trim();
  if (!text) return null;
  const base = baseDateStr ? new Date(`${baseDateStr}T00:00:00`) : new Date();
  if (Number.isNaN(base.getTime())) return null;

  let parsedDate = null;
  let parsedTime = null;
  let parsedRec = null;
  let parsedRecDays = '';
  const badges = [];

  // Recurrence: 每天 / 每日 / 工作日 / 每周一..日
  if (/(?:每天|每日)/.test(text)) {
    parsedRec = 'daily';
    text = text.replace(/(?:每天|每日)/g, '').trim();
    badges.push('🔁 每日');
  } else if (/工作日/.test(text)) {
    parsedRec = 'weekdays';
    text = text.replace(/工作日/g, '').trim();
    badges.push('🔁 工作日');
  } else {
    const wkMatch = text.match(/每周([一二三四五六日天])/);
    if (wkMatch) {
      const map = { 一: '1', 二: '2', 三: '3', 四: '4', 五: '5', 六: '6', 日: '0', 天: '0' };
      parsedRec = 'weekly';
      parsedRecDays = map[wkMatch[1]] || '1';
      text = text.replace(wkMatch[0], '').trim();
      badges.push(`🔁 每周${wkMatch[1]}`);
    }
  }

  // Relative dates: 今天 / 明天 / 后天 / 大后天 / 下周X / M月D日
  const relMatch = text.match(/(今天|明天|后天|大后天)/);
  if (relMatch) {
    const offset = { 今天: 0, 明天: 1, 后天: 2, 大后天: 3 }[relMatch[1]];
    const d = new Date(base.getTime() + offset * 86400000);
    parsedDate = formatLocalDate(d);
    text = text.replace(relMatch[0], '').trim();
    badges.push(`📅 ${relMatch[1]} (${parsedDate.slice(5)})`);
  } else {
    const nextWkMatch = text.match(/(下周|本周)([一二三四五六日天])/);
    if (nextWkMatch) {
      const map = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 7, 天: 7 };
      const targetDow = map[nextWkMatch[2]];
      const curDow = base.getDay() === 0 ? 7 : base.getDay();
      let delta = targetDow - curDow;
      if (nextWkMatch[1] === '下周') delta += 7;
      else if (delta < 0) delta += 7;
      const d = new Date(base.getTime() + delta * 86400000);
      parsedDate = formatLocalDate(d);
      text = text.replace(nextWkMatch[0], '').trim();
      badges.push(`📅 ${nextWkMatch[0]} (${parsedDate.slice(5)})`);
    } else {
      const mdMatch = text.match(/(\d{1,2})月(\d{1,2})[日号]?/);
      if (mdMatch) {
        const m = Number(mdMatch[1]);
        const day = Number(mdMatch[2]);
        if (m >= 1 && m <= 12 && day >= 1 && day <= 31) {
          const d = new Date(base.getFullYear(), m - 1, day);
          if (d < base) d.setFullYear(d.getFullYear() + 1);
          parsedDate = formatLocalDate(d);
          text = text.replace(mdMatch[0], '').trim();
          badges.push(`📅 ${parsedDate.slice(5)}`);
        }
      }
    }
  }

  // Time: 19:00 / 8:30 / 晚上8点半 / 下午3点 / 早上9点
  const colonTime = text.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
  if (colonTime) {
    parsedTime = `${String(Number(colonTime[1])).padStart(2, '0')}:${colonTime[2]}`;
    text = text.replace(colonTime[0], '').trim();
    badges.push(`⏰ ${parsedTime}`);
  } else {
    const cnTime = text.match(/(早上|上午|中午|下午|晚上)?(\d{1,2})点(半|([0-5]?\d)分?)?/);
    if (cnTime) {
      let h = Number(cnTime[2]);
      const period = cnTime[1] || '';
      if ((period === '下午' || period === '晚上') && h < 12) h += 12;
      if (period === '中午' && h < 11) h += 12;
      const min = cnTime[3] === '半' ? 30 : cnTime[4] ? Number(cnTime[4]) : 0;
      if (h >= 0 && h <= 23 && min >= 0 && min <= 59) {
        parsedTime = `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
        text = text.replace(cnTime[0], '').trim();
        badges.push(`⏰ ${parsedTime}`);
      }
    }
  }

  if (!badges.length) return null;
  return {
    cleanTitle: text.replace(/\s+/g, ' ').trim() || raw.trim(),
    dueDate: parsedDate,
    remindTime: parsedTime,
    recurrenceType: parsedRec,
    recurrenceDays: parsedRecDays,
    badges,
  };
}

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
    () =>
      taskSets
        .filter((ts) => ts.module === moduleId && ts.is_archived !== 1)
        .sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'zh-CN')),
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

  const nlpParsed = useMemo(
    () => parseNaturalTaskInput(title, defaultDate),
    [title, defaultDate],
  );

  const handleSubmit = async (e) => {
    e.preventDefault();
    const cleaned = title.trim();
    if (!cleaned || submitting) return;
    setSubmitting(true);
    try {
      const finalTitle = nlpParsed?.cleanTitle || cleaned;
      const finalDate = nlpParsed?.dueDate || dueDate || defaultDate;
      const finalTime = nlpParsed?.remindTime || remindTime;
      const finalRec = nlpParsed?.recurrenceType || recurrenceType;
      const finalRecDays = nlpParsed?.recurrenceType === 'weekly'
        ? nlpParsed.recurrenceDays
        : (finalRec === 'weekly' || finalRec === 'monthly' ? recurrenceDays : '');
      await onCreateTask({
        title: finalTitle,
        priority,
        module: moduleId,
        due_date: finalDate,
        file_id: fileId ? Number(fileId) : null,
        is_daily: finalRec !== 'none' ? 1 : 0,
        recurrence_type: finalRec,
        recurrence_days: finalRecDays,
        remind_time: finalTime,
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
          placeholder="输入任务，如：明天 19:00 复习数理方程..."
          className="w-full px-2.5 py-1.5 rounded-xl border text-xs outline-none transition"
          style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
        />
        {nlpParsed && (
          <div className="flex flex-wrap items-center gap-1 text-[10px] px-1" style={{ color: 'var(--desk-accent-strong)' }}>
            <span>✨ 智能识别:</span>
            {nlpParsed.badges.map((b) => (
              <span key={b} className="px-1.5 py-0.5 rounded-md font-medium" style={{ backgroundColor: 'var(--desk-accent-soft)' }}>{b}</span>
            ))}
          </div>
        )}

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
