import React from 'react';
import { MODULE_MAP } from '../constants.js';

export default function WeeklyOverview({ weekTasks, weekBounds }) {
  const total = weekTasks.length;
  const done = weekTasks.filter((t) => t.done === 1).length;
  const rate = total === 0 ? 0 : Math.round((done / total) * 100);
  const p0Pending = weekTasks.filter((t) => t.priority === 'P0' && t.done === 0);

  // Compute dominant module
  let focusDomain = '暂无';
  if (total > 0) {
    const counts = {};
    for (const t of weekTasks) counts[t.module] = (counts[t.module] || 0) + 1;
    const topModId = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0];
    focusDomain = MODULE_MAP[topModId]?.name || topModId;
  }

  // Strict 0/0 empty-state handling (fixes original screenshot bug)
  const nextPending = p0Pending[0] || weekTasks.find((t) => t.done === 0);
  let nextAction = '请先添加本周任务';
  let summaryText = '本周尚无任务，可先确定一个重点方向并录入 1~3 条小任务。';

  if (total > 0 && nextPending) {
    nextAction = nextPending.title;
    summaryText = `本周已完成 ${done}/${total} 项任务（执行率 ${rate}%），建议优先拿下「${nextPending.title}」。`;
  } else if (total > 0 && !nextPending) {
    nextAction = '本周已规划任务全部完成';
    summaryText = `太棒了！本周 ${total} 项任务已全部完成，可适当提升下周目标深度或整理复盘笔记。`;
  }

  return (
    <div className="desk-card rounded-2xl p-3 flex flex-col justify-between gap-2 h-full">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xs font-semibold flex items-center gap-1.5">
          <span>📊</span>
          <span>本周总览</span>
        </h2>
        <span className="text-xs tabular-nums" style={{ color: 'var(--desk-muted)' }}>
          {weekBounds.start.slice(5)} ~ {weekBounds.end.slice(5)}
        </span>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-xl px-2.5 py-1.5" style={{ backgroundColor: 'var(--desk-card-soft)' }}>
          <div className="text-xs" style={{ color: 'var(--desk-muted)' }}>完成任务</div>
          <div className="text-sm font-bold tabular-nums">{done} / {total}</div>
        </div>
        <div className="rounded-xl px-2.5 py-1.5" style={{ backgroundColor: 'var(--desk-card-soft)' }}>
          <div className="text-xs" style={{ color: 'var(--desk-muted)' }}>P0 待完成</div>
          <div className="text-sm font-bold tabular-nums">{p0Pending.length}</div>
        </div>
        <div className="rounded-xl px-2.5 py-1.5" style={{ backgroundColor: 'var(--desk-card-soft)' }}>
          <div className="text-xs" style={{ color: 'var(--desk-muted)' }}>本周执行率</div>
          <div className="text-sm font-bold tabular-nums">{rate}%</div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 text-xs">
        <div className="rounded-xl px-2.5 py-1.5 min-w-0" style={{ backgroundColor: 'var(--desk-card-soft)' }}>
          <div style={{ color: 'var(--desk-muted)' }}>重点方向</div>
          <div className="font-semibold truncate">{focusDomain}</div>
        </div>
        <div className="rounded-xl px-2.5 py-1.5 min-w-0" style={{ backgroundColor: 'var(--desk-card-soft)' }}>
          <div style={{ color: 'var(--desk-muted)' }}>下一行动</div>
          <div className="font-semibold truncate" title={nextAction}>{nextAction}</div>
        </div>
      </div>

      <div
        className="rounded-xl px-2.5 py-1.5 border text-xs truncate"
        title={summaryText}
        style={{
          backgroundColor: total === 0 ? 'var(--desk-neutral-bg)' : 'var(--desk-green-bg)',
          borderColor: total === 0 ? 'var(--desk-border)' : 'var(--desk-green-border)',
          color: total === 0 ? 'var(--desk-muted)' : 'var(--desk-green-text)',
        }}
      >
        <span className="font-semibold">总结：</span>
        <span>{summaryText}</span>
      </div>
    </div>
  );
}
