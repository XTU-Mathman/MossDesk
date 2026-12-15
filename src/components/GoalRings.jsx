import React from 'react';

export default function GoalRings({ goals, tasks = [], highlightModule, onManageGoals }) {
  return (
    <section className="space-y-1.5 shrink-0">
      <div className="flex items-center justify-between px-1">
        <h2 className="text-xs font-semibold">方向推进</h2>
        <button
          type="button"
          onClick={onManageGoals}
          className="text-xs cursor-pointer hover:underline"
          style={{ color: 'var(--desk-muted)' }}
        >
          进入任务与目标中枢 →
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5">
        {goals.map((g) => {
          const dimmed = highlightModule && highlightModule !== g.module;
          const modTasks = tasks.filter((t) => t.module === g.module);
          const doneCnt = modTasks.filter((t) => t.done === 1).length;
          return (
            <button
              key={g.id}
              type="button"
              onClick={onManageGoals}
              className={`text-left desk-card rounded-2xl px-3 py-2.5 space-y-1.5 transition cursor-pointer hover:opacity-95 ${dimmed ? 'opacity-40' : 'opacity-100'}`}
              style={highlightModule === g.module ? { borderColor: 'var(--desk-accent)' } : undefined}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold flex items-center gap-1.5">
                  <span>{g.icon}</span>
                  <span>{g.module_name}</span>
                </span>
                <span
                  className="text-[11px] px-2 py-0.5 rounded-full font-medium tabular-nums leading-none"
                  style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}
                >
                  已完成 {doneCnt}/{modTasks.length}
                </span>
              </div>

              <div className="space-y-1 pt-0.5">
                <div className="flex items-center gap-1.5 text-xs min-w-0">
                  <span
                    className="shrink-0 text-[10px] px-1.5 py-0.5 rounded font-semibold leading-none"
                    style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}
                  >
                    本周
                  </span>
                  <span className="font-medium truncate" title={g.week_goal}>{g.week_goal || '未设定本周目标'}</span>
                </div>
                <div className="flex items-center gap-1.5 text-xs min-w-0">
                  <span
                    className="shrink-0 text-[10px] px-1.5 py-0.5 rounded font-medium leading-none border"
                    style={{ borderColor: 'var(--desk-border)', color: 'var(--desk-muted)' }}
                  >
                    阶段
                  </span>
                  <span className="truncate text-[11px]" style={{ color: 'var(--desk-muted)' }} title={g.stage_goal}>
                    {g.stage_goal || '未设定阶段目标'}
                  </span>
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
