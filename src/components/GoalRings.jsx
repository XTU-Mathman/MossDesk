import React from 'react';

// #8 Morandi Soft-Tint Module Palette
const MORANDI_PALETTE = {
  research: { dot: '#6366f1', soft: 'rgba(99, 102, 241, 0.12)', text: '#4f46e5' },
  reading: { dot: '#0ea5e9', soft: 'rgba(14, 165, 233, 0.12)', text: '#0284c7' },
  fitness: { dot: '#f59e0b', soft: 'rgba(245, 158, 11, 0.13)', text: '#b45309' },
  finance: { dot: '#10b981', soft: 'rgba(16, 185, 129, 0.12)', text: '#047857' },
};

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
        {goals.map((g, idx) => {
          const dimmed = highlightModule && highlightModule !== g.module;
          const modTasks = tasks.filter((t) => t.module === g.module);
          const doneCnt = modTasks.filter((t) => t.done === 1).length;
          const fillPct = modTasks.length > 0 ? Math.round((doneCnt / modTasks.length) * 100) : 0;
          const fallbackPalette = Object.values(MORANDI_PALETTE)[idx % 4];
          const pal = MORANDI_PALETTE[g.module] || fallbackPalette;
          return (
            <button
              key={g.id}
              type="button"
              onClick={onManageGoals}
              className={`text-left desk-card rounded-2xl px-3 pt-2.5 pb-3 space-y-1.5 transition cursor-pointer hover:-translate-y-0.5 overflow-hidden relative ${dimmed ? 'opacity-40' : 'opacity-100'}`}
              style={highlightModule === g.module ? { borderColor: pal.dot } : undefined}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: pal.dot }} />
                  <span>{g.icon}</span>
                  <span>{g.module_name}</span>
                </span>
                <span
                  className="text-[10px] px-2 py-0.5 rounded-full font-semibold tabular-nums leading-none"
                  style={{ backgroundColor: pal.soft, color: pal.dot }}
                >
                  已完成 {doneCnt}/{modTasks.length}
                </span>
              </div>

              <div className="space-y-1 pt-0.5">
                <div className="flex items-center gap-1.5 text-xs min-w-0">
                  <span
                    className="shrink-0 text-[10px] px-1.5 py-0.5 rounded-md font-semibold leading-none"
                    style={{ backgroundColor: pal.soft, color: pal.dot }}
                  >
                    本周
                  </span>
                  <span className="font-medium truncate" title={g.week_goal}>{g.week_goal || '未设定本周目标'}</span>
                </div>
                <div className="flex items-center gap-1.5 text-xs min-w-0">
                  <span
                    className="shrink-0 text-[10px] px-1.5 py-0.5 rounded-md font-medium leading-none border"
                    style={{ borderColor: 'var(--desk-border)', color: 'var(--desk-muted)' }}
                  >
                    阶段
                  </span>
                  <span className="truncate text-[11px]" style={{ color: 'var(--desk-muted)' }} title={g.stage_goal}>
                    {g.stage_goal || '未设定阶段目标'}
                  </span>
                </div>
              </div>

              {/* #13 Subtle 2.5px bottom progress glow strip */}
              <div className="absolute left-0 right-0 bottom-0 h-[3px]" style={{ backgroundColor: pal.soft }}>
                <div
                  className="h-full transition-all duration-500 rounded-r-full"
                  style={{ width: `${Math.max(fillPct, modTasks.length > 0 && doneCnt > 0 ? 8 : 0)}%`, backgroundColor: pal.dot }}
                />
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
