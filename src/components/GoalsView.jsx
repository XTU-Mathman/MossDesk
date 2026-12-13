import React, { useState } from 'react';
import { Sparkles, Save } from 'lucide-react';

export default function GoalsView({ goals, onUpdateGoal, onOpenAiBreakdown }) {
  const [drafts, setDrafts] = useState({});

  const getVal = (g, field) => (drafts[g.id]?.[field] !== undefined ? drafts[g.id][field] : g[field]);
  const setVal = (id, field, val) => {
    setDrafts((prev) => ({ ...prev, [id]: { ...(prev[id] || {}), [field]: val } }));
  };

  const saveOne = async (g) => {
    const d = drafts[g.id];
    if (!d) return;
    await onUpdateGoal(g.id, d);
    setDrafts((prev) => {
      const next = { ...prev };
      delete next[g.id];
      return next;
    });
  };

  return (
    <section className="desk-card rounded-2xl p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold">🎯 目标管理（本周目标 & 阶段 OKR）</h2>
          <p className="text-xs mt-0.5" style={{ color: 'var(--desk-muted)' }}>
            修改各领域目标描述或拖动滑块调整完成度，保存后实时写入本地 SQLite 并同步工作台环形图。
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenAiBreakdown}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer"
          style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>用 AI 拆解本周任务</span>
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {goals.map((g) => {
          const dirty = Boolean(drafts[g.id]);
          const weekGoal = getVal(g, 'week_goal');
          const weekPct = getVal(g, 'week_pct');
          const stageGoal = getVal(g, 'stage_goal');
          const stagePct = getVal(g, 'stage_pct');

          return (
            <div
              key={g.id}
              className="rounded-2xl border p-4 space-y-3"
              style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold flex items-center gap-2">
                  <span>{g.icon}</span>
                  <span>{g.module_name}方向</span>
                </span>
                <button
                  type="button"
                  onClick={() => saveOne(g)}
                  disabled={!dirty}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-medium cursor-pointer disabled:opacity-40"
                  style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{dirty ? '保存修改' : '已同步'}</span>
                </button>
              </div>

              <div className="space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span style={{ color: 'var(--desk-muted)' }}>本周目标</span>
                  <span className="font-semibold tabular-nums">{weekPct}%</span>
                </div>
                <input
                  type="text"
                  value={weekGoal}
                  onChange={(e) => setVal(g.id, 'week_goal', e.target.value)}
                  className="w-full px-3 py-1.5 rounded-xl border outline-none"
                  style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                />
                <input
                  type="range"
                  min="0"
                  max="100"
                  step="5"
                  value={weekPct}
                  onChange={(e) => setVal(g.id, 'week_pct', Number(e.target.value))}
                  className="w-full cursor-pointer"
                  style={{ accentColor: 'var(--desk-accent)' }}
                />
              </div>

              <div className="space-y-1.5 text-xs pt-1 border-t" style={{ borderColor: 'var(--desk-border)' }}>
                <div className="flex justify-between">
                  <span style={{ color: 'var(--desk-muted)' }}>阶段目标</span>
                  <span className="font-semibold tabular-nums">{stagePct}%</span>
                </div>
                <input
                  type="text"
                  value={stageGoal}
                  onChange={(e) => setVal(g.id, 'stage_goal', e.target.value)}
                  className="w-full px-3 py-1.5 rounded-xl border outline-none"
                  style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                />
                <input
                  type="range"
                  min="0"
                  max="100"
                  step="5"
                  value={stagePct}
                  onChange={(e) => setVal(g.id, 'stage_pct', Number(e.target.value))}
                  className="w-full cursor-pointer"
                  style={{ accentColor: 'var(--desk-accent)' }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
