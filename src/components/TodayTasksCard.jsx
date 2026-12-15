import React from 'react';
import { CheckSquare, ArrowRight, Repeat } from 'lucide-react';
import { MODULE_MAP } from '../constants.js';

export default function TodayTasksCard({
  todayTasks = [],
  totalTasksCount = 0,
  onToggleTask,
  onGoTasks,
}) {
  const doneCount = todayTasks.filter((t) => t.done === 1).length;
  const totalToday = todayTasks.length;

  return (
    <div className="desk-card rounded-2xl p-3 flex flex-col justify-between gap-2 h-full">
      <div className="flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5">
          <CheckSquare className="w-3.5 h-3.5" style={{ color: 'var(--desk-accent-strong)' }} />
          <h2 className="text-xs font-semibold">今日待办速览</h2>
          <span
            className="px-1.5 py-0.5 rounded-full text-[10px] font-semibold tabular-nums"
            style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}
          >
            {doneCount}/{totalToday}
          </span>
        </div>
        <button
          type="button"
          onClick={onGoTasks}
          className="inline-flex items-center gap-0.5 text-[11px] font-medium cursor-pointer hover:underline"
          style={{ color: 'var(--desk-accent-strong)' }}
        >
          <span>全部 ({totalTasksCount})</span>
          <ArrowRight className="w-3 h-3" />
        </button>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto desk-scrollbar space-y-1.5 max-h-[146px] pr-0.5">
        {todayTasks.length === 0 ? (
          /* #25 Refined Empty State */
          <div className="h-full min-h-[108px] flex flex-col items-center justify-center text-center gap-1.5 text-xs">
            <div className="w-9 h-9 rounded-2xl flex items-center justify-center" style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}>
              <CheckSquare className="w-4 h-4" />
            </div>
            <div className="font-medium" style={{ color: 'var(--desk-text)' }}>今日暂无待办，节奏清爽</div>
            <div className="text-[10px]" style={{ color: 'var(--desk-muted)' }}>在左侧「快速添加任务」即可随时录入</div>
          </div>
        ) : (
          todayTasks.map((task) => {
            const isDone = task.done === 1;
            const isRec = (task.recurrence_type && task.recurrence_type !== 'none') || task.is_daily === 1;
            const mod = MODULE_MAP[task.module];
            const prioColor = task.priority === 'P0' ? '#ef4444' : task.priority === 'P1' ? '#f59e0b' : 'var(--desk-muted)';
            return (
              <button
                key={task.id}
                type="button"
                onClick={() => onToggleTask?.(task)}
                className="w-full text-left flex items-center gap-2 px-2.5 py-1.5 rounded-xl border transition-all duration-200 cursor-pointer hover:opacity-95"
                style={{
                  backgroundColor: isDone ? 'transparent' : 'var(--desk-card-soft)',
                  borderColor: 'var(--desk-border)',
                }}
              >
                <span
                  className={`w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0 text-[9px] font-bold transition-colors ${isDone ? 'check-pop' : ''}`}
                  style={{
                    borderColor: isDone ? 'var(--desk-accent)' : 'var(--desk-border-strong)',
                    backgroundColor: isDone ? 'var(--desk-accent)' : 'transparent',
                    color: isDone ? 'var(--desk-accent-fg)' : 'transparent',
                  }}
                >
                  ✓
                </span>
                <span
                  className="w-1.5 h-1.5 rounded-full shrink-0"
                  style={{ backgroundColor: prioColor }}
                  title={`优先级 ${task.priority || 'P1'}`}
                />
                <span className={`text-xs truncate flex-1 min-w-0 ${isDone ? 'line-through opacity-50' : 'font-medium'}`}>
                  {task.title}
                </span>
                <div className="flex items-center gap-1 shrink-0 text-[10px]">
                  {isRec && (
                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md font-semibold" style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}>
                      <Repeat className="w-2.5 h-2.5" />
                    </span>
                  )}
                  {task.task_set_id > 0 && task.task_set_name ? (
                    <span className="px-1.5 py-0.5 rounded-md border truncate max-w-[74px]" style={{ borderColor: 'var(--desk-border)', color: 'var(--desk-muted)' }}>
                      {task.task_set_icon || '📁'} {task.task_set_name}
                    </span>
                  ) : mod ? (
                    <span className="px-1.5 py-0.5 rounded-md" style={{ backgroundColor: 'var(--desk-neutral-bg)', color: 'var(--desk-muted)' }}>
                      {mod.label}
                    </span>
                  ) : null}
                </div>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
