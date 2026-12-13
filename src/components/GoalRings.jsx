import React from 'react';

function RingProgress({ pct, onClick, title }) {
  const r = 17;
  const c = 2 * Math.PI * r;
  const offset = c - (pct / 100) * c;

  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className="cursor-pointer hover:scale-105 transition shrink-0"
    >
      <svg className="w-9 h-9 -rotate-90" viewBox="0 0 44 44">
        <circle cx="22" cy="22" r={r} fill="none" strokeWidth="4" style={{ stroke: 'var(--desk-neutral-bg)' }} />
        <circle
          cx="22"
          cy="22"
          r={r}
          fill="none"
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={c.toFixed(1)}
          strokeDashoffset={offset.toFixed(1)}
          style={{ stroke: 'var(--desk-accent)', transition: 'stroke-dashoffset 0.3s ease' }}
        />
        <text
          x="22"
          y="22"
          textAnchor="middle"
          dominantBaseline="central"
          transform="rotate(90 22 22)"
          style={{ fill: 'var(--desk-text)', fontSize: '12px', fontWeight: 600 }}
        >
          {pct}%
        </text>
      </svg>
    </button>
  );
}

export default function GoalRings({ goals, highlightModule, onBumpGoal, onManageGoals }) {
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
          点击进度环 +10% · 编辑全部目标 →
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5">
        {goals.map((g) => {
          const dimmed = highlightModule && highlightModule !== g.module;
          return (
            <div
              key={g.id}
              className={`desk-card rounded-2xl px-3 py-2 space-y-1.5 transition ${dimmed ? 'opacity-40' : 'opacity-100'}`}
              style={highlightModule === g.module ? { borderColor: 'var(--desk-accent)' } : undefined}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold flex items-center gap-1.5">
                  <span>{g.icon}</span>
                  <span>{g.module_name}</span>
                </span>
                <span
                  className="text-xs px-1.5 py-0.5 rounded-full leading-none"
                  style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}
                >
                  {g.week_pct >= 100 ? '达标' : '推进中'}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs leading-tight" style={{ color: 'var(--desk-muted)' }}>本周目标</div>
                  <div className="text-xs font-medium truncate" title={g.week_goal}>{g.week_goal}</div>
                </div>
                <RingProgress
                  pct={g.week_pct}
                  onClick={() => onBumpGoal(g, 'week_pct')}
                  title="点击推进本周目标 +10%"
                />
              </div>

              <div className="flex items-center justify-between gap-2 pt-1 border-t" style={{ borderColor: 'var(--desk-border)' }}>
                <div className="min-w-0">
                  <div className="text-xs leading-tight" style={{ color: 'var(--desk-muted)' }}>阶段目标</div>
                  <div className="text-xs font-medium truncate" title={g.stage_goal}>{g.stage_goal}</div>
                </div>
                <RingProgress
                  pct={g.stage_pct}
                  onClick={() => onBumpGoal(g, 'stage_pct')}
                  title="点击推进阶段目标 +10%"
                />
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
