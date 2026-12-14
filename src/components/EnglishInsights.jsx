import React, { useEffect, useState } from 'react';
import { CalendarCheck } from 'lucide-react';
import { api } from '../api.js';

function Radar({ dims }) {
  const size = 260;
  const c = size / 2;
  const R = 92;
  const n = dims.length;
  const pt = (i, f) => {
    const a = (Math.PI * 2 * i) / n - Math.PI / 2;
    return [c + Math.cos(a) * R * f, c + Math.sin(a) * R * f];
  };
  const poly = dims.map((d, i) => pt(i, Math.max(0.03, d.norm)).join(',')).join(' ');
  return (
    <svg viewBox={`0 0 ${size} ${size}`} className="w-full max-w-[300px] mx-auto">
      {[0.25, 0.5, 0.75, 1].map((f) => (
        <polygon key={f} points={dims.map((_, i) => pt(i, f).join(',')).join(' ')} fill="none" stroke="currentColor" opacity="0.14" />
      ))}
      {dims.map((_, i) => <line key={i} x1={c} y1={c} x2={pt(i, 1)[0]} y2={pt(i, 1)[1]} stroke="currentColor" opacity="0.14" />)}
      <polygon points={poly} fill="var(--desk-accent)" fillOpacity="0.28" stroke="var(--desk-accent)" strokeWidth="2" />
      {dims.map((d, i) => {
        const [x, y] = pt(i, Math.max(0.03, d.norm));
        const [lx, ly] = pt(i, 1.2);
        return (
          <g key={d.key}>
            <circle cx={x} cy={y} r="3.5" fill="var(--desk-accent)" />
            <text x={lx} y={ly} fontSize="11" fontWeight="600" textAnchor="middle" dominantBaseline="middle" fill="currentColor">{d.label} {Math.round(d.norm * 100)}</text>
          </g>
        );
      })}
    </svg>
  );
}

function TrendLines({ trend }) {
  const W = 420;
  const H = 120;
  const kinds = [['writing', '写作', '#2563eb'], ['speaking', '口语', '#dc2626']];
  const has = trend.length >= 2;
  if (!trend.length) return <div className="text-xs py-6 text-center" style={{ color: 'var(--desk-muted)' }}>完成 AI 作文 / 口语批改后，这里会画出历次估分趋势。</div>;
  const xs = (i, len) => (len === 1 ? W / 2 : 20 + (i * (W - 40)) / (len - 1));
  const ys = (v) => H - 18 - v * (H - 34);
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full">
        {[0, 0.5, 1].map((f) => <line key={f} x1="14" x2={W - 8} y1={ys(f)} y2={ys(f)} stroke="currentColor" opacity="0.12" />)}
        {kinds.map(([k, , color]) => {
          const arr = trend.filter((t) => t.kind === k);
          if (!arr.length) return null;
          return (
            <g key={k}>
              {arr.length > 1 && <polyline fill="none" stroke={color} strokeWidth="2" points={arr.map((t, i) => `${xs(i, arr.length)},${ys(t.norm)}`).join(' ')} />}
              {arr.map((t, i) => (
                <g key={i}>
                  <circle cx={xs(i, arr.length)} cy={ys(t.norm)} r="3.5" fill={color} />
                  {(i === arr.length - 1 || arr.length <= 6) && <text x={xs(i, arr.length)} y={ys(t.norm) - 7} fontSize="9" textAnchor="middle" fill="currentColor">{String(t.label).split(/[／/]/)[0].trim().slice(0, 5)}</text>}
                </g>
              ))}
            </g>
          );
        })}
      </svg>
      <div className="flex gap-3 text-[11px]">
        {kinds.map(([k, label, color]) => <span key={k} className="inline-flex items-center gap-1"><i className="inline-block w-2.5 h-2.5 rounded-sm" style={{ background: color }} />{label}（{trend.filter((t) => t.kind === k).length} 次）</span>)}
        {!has && <span style={{ color: 'var(--desk-muted)' }}>至少 2 次才连成线</span>}
      </div>
    </div>
  );
}

export function EnglishInsights({ examDate, targetExam, onNotify, onRefreshAll }) {
  const [data, setData] = useState(null);
  const [daily, setDaily] = useState(60);
  const [busy, setBusy] = useState(false);
  const [exportingBooklet, setExportingBooklet] = useState(false);
  const [lastPlan, setLastPlan] = useState(null);

  const load = async () => {
    try { setData(await api.getEnglishSkills()); } catch (err) { onNotify?.(err.message); }
  };
  useEffect(() => { load(); }, []);

  const daysLeft = examDate ? Math.ceil((new Date(`${examDate}T00:00:00`) - new Date(new Date().toDateString())) / 86400000) : null;

  const makePlan = async () => {
    setBusy(true);
    try {
      const res = await api.createEnglishSprintPlan({ exam: targetExam, daily_minutes: daily });
      setLastPlan(res);
      onRefreshAll?.();
      onNotify?.(`已生成 ${res.count} 天倒排冲刺任务并同步到主页（未完成的旧冲刺任务已替换）`);
    } catch (err) {
      onNotify?.(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      <div className="lg:col-span-5 desk-card rounded-2xl p-4 space-y-3">
        <div className="text-sm font-bold">🕸️ 能力雷达</div>
        {data ? (
          <>
            <Radar dims={data.dims} />
            <div className="space-y-1 text-[11px]">
              {data.dims.map((d) => (
                <div key={d.key} className="flex justify-between gap-2"><span className="font-semibold">{d.label}</span><span style={{ color: d.hasData ? 'var(--desk-muted)' : '#b45309' }}>{d.detail}</span></div>
              ))}
            </div>
            <div className="p-2.5 rounded-xl text-xs" style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}>
              当前最短板：<b>{data.weakest.label}</b>，建议优先补强。
            </div>
            <div className="text-[10px]" style={{ color: 'var(--desk-muted)' }}>说明：词汇/听力/阅读按近期练习量对照目标值折算，写作/口语取最近 5 次 AI 估分均值（AI 估分仅供参考）。</div>
          </>
        ) : <div className="py-10 text-center text-xs" style={{ color: 'var(--desk-muted)' }}>加载中...</div>}
      </div>

      <div className="lg:col-span-7 space-y-4">
        <div className="desk-card rounded-2xl p-4 space-y-2">
          <div className="text-sm font-bold">📈 历次估分趋势</div>
          {data && <TrendLines trend={data.trend} />}
        </div>

        <div className="desk-card rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-sm font-bold inline-flex items-center gap-1.5"><CalendarCheck className="w-4 h-4" /> 倒排冲刺计划 → 主页每日任务</span>
            {daysLeft !== null && <span className="text-xs px-2 py-0.5 rounded-lg" style={{ backgroundColor: 'var(--desk-card-soft)' }}>{daysLeft > 0 ? `距考试 ${daysLeft} 天` : '考试日期已过'}</span>}
          </div>
          {!examDate ? (
            <div className="text-xs" style={{ color: '#b45309' }}>请先在「背词」页的备考驾驶舱里设置考试日期。</div>
          ) : (
            <>
              <p className="text-xs leading-relaxed" style={{ color: 'var(--desk-muted)' }}>
                按剩余天数拆成「基础期 → 强化期（最后 21 天）→ 冲刺期（最后 7 天，P0）」，每天一个任务，轮换 背词 / 精读 / 写作 / 口语 / 听力真题 / 阅读真题 / 复盘，冲刺期会加练你的最短板「{data?.weakest?.label || '—'}」。最多生成未来 60 天。
              </p>
              <div className="flex items-center gap-3 text-xs">
                <label className="flex items-center gap-1.5">每天约
                  <select value={daily} onChange={(e) => setDaily(Number(e.target.value))} className="px-2 py-1 rounded-lg border" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
                    {[30, 45, 60, 90, 120].map((m) => <option key={m} value={m}>{m} 分钟</option>)}
                  </select>
                </label>
                <button type="button" disabled={busy || daysLeft <= 0} onClick={makePlan} className="px-4 py-1.5 rounded-xl font-semibold cursor-pointer disabled:opacity-45" style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}>
                  {busy ? '生成中...' : '生成并同步到主页'}
                </button>
              </div>
              {lastPlan && (
                <div className="text-[11px] p-2.5 rounded-xl space-y-0.5" style={{ backgroundColor: 'var(--desk-card-soft)' }}>
                  <div>✅ 已生成 {lastPlan.count} 条：{lastPlan.first.date} → {lastPlan.last.date}</div>
                  <div>首日：{lastPlan.first.title}</div>
                  <div>末日：{lastPlan.last.title}</div>
                </div>
              )}
            </>
          )}
        </div>

        <div className="desk-card rounded-2xl p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-bold">📘 考前「专属冲刺宝典」一键导出到知识库</span>
            <button
              type="button"
              disabled={exportingBooklet}
              onClick={async () => {
                setExportingBooklet(true);
                try {
                  const res = await api.exportEnglishSprintBooklet();
                  onRefreshAll?.();
                  onNotify?.(`已生成冲刺宝典并存入「03 我的知识库 / 英语备考」：${res.note.rel_path}`);
                } catch (err) {
                  onNotify?.(err.message);
                } finally {
                  setExportingBooklet(false);
                }
              }}
              className="px-4 py-1.5 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-45"
              style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
            >
              {exportingBooklet ? '打包生成中...' : '一键生成冲刺宝典 → 知识库'}
            </button>
          </div>
          <p className="text-xs leading-relaxed" style={{ color: 'var(--desk-muted)' }}>
            自动汇总你的五维能力短板、顽固难词（错 ≥ 2 次）、标星重点词、精读收藏写作语料、近期作文升格范文与口语地道改写，打包成 Markdown 冲刺手册存入「03 我的知识库 / 英语备考」。
          </p>
        </div>
      </div>
    </div>
  );
}
