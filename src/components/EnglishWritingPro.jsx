import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Trash2, Plus, Timer, Sparkles, Camera } from 'lucide-react';
import { api } from '../api.js';
import { COLLOCATION_GROUPS } from '../englishWritingBank.js';

const PALETTE = ['#16a34a', '#2563eb', '#f59e0b', '#dc2626', '#7c3aed', '#0891b2'];

// ---------- helpers ----------
export function parseScoreNumber(label = '') {
  const m = String(label).match(/(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)/);
  if (m) {
    const val = Number(m[1]);
    const max = Number(m[2]);
    return { value: val, max, norm: max ? val / max : 0 };
  }
  const n = String(label).match(/(\d+(?:\.\d+)?)/);
  return n ? { value: Number(n[1]), max: 9, norm: Number(n[1]) / 9 } : null;
}

// Pull the "升格范文" section out of the AI feedback markdown.
export function extractUpgradedText(feedback = '') {
  const idx = feedback.search(/高分升格范文|升格范文|范文/);
  if (idx < 0) return '';
  let body = feedback.slice(idx);
  body = body.replace(/^[^\n]*\n/, ''); // drop heading line
  body = body.replace(/\*\*/g, '').replace(/^>\s?/gm, '').replace(/^#+\s.*$/gm, '').trim();
  const cut = body.search(/\n-{3,}\s*\n|\n#{1,4}\s/);
  if (cut > 0) body = body.slice(0, cut);
  return body.trim();
}

function tokenize(s) {
  return String(s || '').split(/(\s+)/).filter((t) => t.length > 0);
}

export function diffWords(aText, bText) {
  const a = tokenize(aText).filter((t) => !/^\s+$/.test(t));
  const b = tokenize(bText).filter((t) => !/^\s+$/.test(t));
  const norm = (t) => t.toLowerCase().replace(/[^a-z0-9']/g, '');
  const n = a.length;
  const m = b.length;
  if (n * m > 1200 * 1200) return null;
  const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      dp[i][j] = norm(a[i]) === norm(b[j]) ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const ops = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (norm(a[i]) === norm(b[j])) {
      ops.push({ t: 'eq', w: b[j] });
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      ops.push({ t: 'del', w: a[i] });
      i += 1;
    } else {
      ops.push({ t: 'add', w: b[j] });
      j += 1;
    }
  }
  while (i < n) { ops.push({ t: 'del', w: a[i] }); i += 1; }
  while (j < m) { ops.push({ t: 'add', w: b[j] }); j += 1; }
  return ops;
}

// ---------- #21 Diff view ----------
export function EssayDiffView({ original, upgraded }) {
  const ops = useMemo(() => diffWords(original, upgraded), [original, upgraded]);
  if (!upgraded) return <div className="text-xs py-6 text-center" style={{ color: 'var(--desk-muted)' }}>这篇批改中没有解析到升格范文，无法生成对比。</div>;
  if (!ops) return <div className="text-xs py-6 text-center" style={{ color: 'var(--desk-muted)' }}>文章过长，暂不生成逐词对比。</div>;
  const dels = ops.filter((o) => o.t === 'del').length;
  const adds = ops.filter((o) => o.t === 'add').length;
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-3 text-[11px]">
        <span className="px-1.5 py-0.5 rounded" style={{ background: 'rgba(220,38,38,.15)', color: '#b91c1c' }}>删除 {dels} 词</span>
        <span className="px-1.5 py-0.5 rounded" style={{ background: 'rgba(22,163,74,.18)', color: '#15803d' }}>新增 {adds} 词</span>
        <span style={{ color: 'var(--desk-muted)' }}>红 = 你的原词 ｜ 绿 = 升格范文改写</span>
      </div>
      <div className="p-3 rounded-xl border text-[13px] leading-7" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
        {ops.map((o, k) => {
          if (o.t === 'eq') return <span key={k}>{o.w} </span>;
          if (o.t === 'del') return <span key={k} style={{ background: 'rgba(220,38,38,.15)', color: '#b91c1c', textDecoration: 'line-through' }}>{o.w} </span>;
          return <span key={k} style={{ background: 'rgba(22,163,74,.18)', color: '#15803d', fontWeight: 600 }}>{o.w} </span>;
        })}
      </div>
    </div>
  );
}

// ---------- #19 Chart renderer ----------
export function Task1Chart({ chart }) {
  if (!chart) return null;
  const W = 480;
  const H = 230;
  const pad = { l: 40, r: 12, t: 14, b: 34 };
  const all = chart.series.flatMap((s) => s.data);
  const maxV = Math.max(...all) * 1.12;
  const innerW = W - pad.l - pad.r;
  const innerH = H - pad.t - pad.b;
  const y = (v) => pad.t + innerH - (v / maxV) * innerH;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(maxV * f * 10) / 10);

  const legend = (
    <div className="flex flex-wrap gap-3 text-[11px] mt-1">
      {(chart.type === 'pie' ? chart.labels : chart.series.map((s) => s.name)).map((nm, i) => (
        <span key={nm} className="inline-flex items-center gap-1">
          <i className="inline-block w-2.5 h-2.5 rounded-sm" style={{ background: PALETTE[i % PALETTE.length] }} />{nm}
        </span>
      ))}
    </div>
  );

  if (chart.type === 'table') {
    return (
      <div className="overflow-x-auto">
        <table className="text-xs w-full border-collapse">
          <thead>
            <tr>
              <th className="border p-1.5 text-left" style={{ borderColor: 'var(--desk-border)' }}>{chart.unit}</th>
              {chart.labels.map((l) => <th key={l} className="border p-1.5" style={{ borderColor: 'var(--desk-border)' }}>{l}</th>)}
            </tr>
          </thead>
          <tbody>
            {chart.series.map((s) => (
              <tr key={s.name}>
                <td className="border p-1.5 font-semibold" style={{ borderColor: 'var(--desk-border)' }}>{s.name}</td>
                {s.data.map((v, i) => <td key={i} className="border p-1.5 text-center tabular-nums" style={{ borderColor: 'var(--desk-border)' }}>{v}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  if (chart.type === 'pie') {
    const R = 62;
    return (
      <div>
        <div className="flex flex-wrap justify-around gap-2">
          {chart.series.map((s) => {
            const total = s.data.reduce((a, b) => a + b, 0);
            let acc = 0;
            return (
              <div key={s.name} className="text-center">
                <svg width="170" height="170" viewBox="-85 -85 170 170">
                  {s.data.map((v, i) => {
                    const a0 = (acc / total) * Math.PI * 2 - Math.PI / 2;
                    acc += v;
                    const a1 = (acc / total) * Math.PI * 2 - Math.PI / 2;
                    const large = a1 - a0 > Math.PI ? 1 : 0;
                    const p = (a, r) => `${Math.cos(a) * r},${Math.sin(a) * r}`;
                    const mid = (a0 + a1) / 2;
                    return (
                      <g key={i}>
                        <path d={`M0,0 L${p(a0, R)} A${R},${R} 0 ${large} 1 ${p(a1, R)} Z`} fill={PALETTE[i % PALETTE.length]} stroke="#fff" strokeWidth="1" />
                        {v / total > 0.06 && <text x={Math.cos(mid) * R * 0.66} y={Math.sin(mid) * R * 0.66} fontSize="10" fill="#fff" textAnchor="middle" dominantBaseline="middle">{v}%</text>}
                      </g>
                    );
                  })}
                </svg>
                <div className="text-xs font-semibold">{s.name}</div>
              </div>
            );
          })}
        </div>
        {legend}
      </div>
    );
  }

  const groupW = innerW / chart.labels.length;
  const barW = Math.min(30, (groupW * 0.72) / chart.series.length);
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" style={{ maxHeight: 250 }}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="currentColor" opacity="0.12" />
            <text x={pad.l - 6} y={y(t) + 3} fontSize="9" textAnchor="end" fill="currentColor" opacity="0.6">{t}</text>
          </g>
        ))}
        {chart.labels.map((lb, i) => (
          <text key={lb} x={pad.l + groupW * i + groupW / 2} y={H - 14} fontSize="9" textAnchor="middle" fill="currentColor" opacity="0.7">{lb}</text>
        ))}
        {chart.type === 'line' && chart.series.map((s, si) => {
          const pts = s.data.map((v, i) => `${pad.l + groupW * i + groupW / 2},${y(v)}`).join(' ');
          return (
            <g key={s.name}>
              <polyline points={pts} fill="none" stroke={PALETTE[si % PALETTE.length]} strokeWidth="2" />
              {s.data.map((v, i) => <circle key={i} cx={pad.l + groupW * i + groupW / 2} cy={y(v)} r="2.8" fill={PALETTE[si % PALETTE.length]} />)}
            </g>
          );
        })}
        {chart.type === 'bar' && chart.series.map((s, si) => s.data.map((v, i) => {
          const x0 = pad.l + groupW * i + groupW / 2 - (barW * chart.series.length) / 2 + si * barW;
          return (
            <g key={`${si}-${i}`}>
              <rect x={x0} y={y(v)} width={barW - 2} height={pad.t + innerH - y(v)} fill={PALETTE[si % PALETTE.length]} rx="2" />
              <text x={x0 + (barW - 2) / 2} y={y(v) - 3} fontSize="8" textAnchor="middle" fill="currentColor" opacity="0.7">{v}</text>
            </g>
          );
        }))}
      </svg>
      {legend}
    </div>
  );
}

// ---------- #20 / #18 Collocation + corpus sidebar ----------
export function CorpusSidebar({ onInsert, refreshKey = 0, onNotify }) {
  const [group, setGroup] = useState('cause');
  const [corpus, setCorpus] = useState([]);
  const [mode, setMode] = useState('colloc');
  const [q, setQ] = useState('');

  const load = async () => {
    try {
      const res = await api.getEnglishCorpus();
      setCorpus(res.corpus || []);
    } catch { /* ignore */ }
  };
  useEffect(() => { load(); }, [refreshKey]);

  const cur = COLLOCATION_GROUPS.find((g) => g.id === group);
  const searchHits = q.trim()
    ? COLLOCATION_GROUPS.flatMap((g) => g.items.filter((it) => it.toLowerCase().includes(q.trim().toLowerCase())).map((it) => ({ it, g: g.label })))
    : [];

  return (
    <div className="desk-card rounded-2xl p-3 space-y-2">
      <div className="flex items-center gap-1.5 text-xs">
        {[['colloc', '📚 高分词伙'], ['corpus', `⭐ 我的语料 (${corpus.length})`]].map(([id, label]) => (
          <button key={id} type="button" onClick={() => setMode(id)} className="px-2.5 py-1 rounded-lg cursor-pointer font-semibold"
            style={mode === id ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' } : { border: '1px solid var(--desk-border)' }}>{label}</button>
        ))}
      </div>
      {mode === 'colloc' ? (
        <>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="搜索词伙，如 contrast / trend"
            className="w-full px-2.5 py-1 rounded-lg border text-xs outline-none" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }} />
          {q.trim() ? (
            <div className="flex flex-wrap gap-1.5 max-h-52 overflow-y-auto desk-scrollbar">
              {searchHits.length === 0 && <span className="text-[11px]" style={{ color: 'var(--desk-muted)' }}>没有匹配</span>}
              {searchHits.map((h, i) => (
                <button key={i} type="button" onClick={() => onInsert?.(h.it)} title={h.g} className="px-2 py-0.5 rounded-lg border text-[11px] cursor-pointer hover:opacity-80" style={{ borderColor: 'var(--desk-border)' }}>{h.it}</button>
              ))}
            </div>
          ) : (
            <>
              <div className="flex flex-wrap gap-1">
                {COLLOCATION_GROUPS.map((g) => (
                  <button key={g.id} type="button" onClick={() => setGroup(g.id)} className="px-2 py-0.5 rounded-md text-[11px] cursor-pointer"
                    style={group === g.id ? { backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)', fontWeight: 700 } : { color: 'var(--desk-muted)' }}>{g.label}</button>
                ))}
              </div>
              <div className="flex flex-wrap gap-1.5 max-h-52 overflow-y-auto desk-scrollbar">
                {cur?.items.map((it) => (
                  <button key={it} type="button" onClick={() => onInsert?.(it)} className="px-2 py-0.5 rounded-lg border text-[11px] cursor-pointer hover:opacity-80" style={{ borderColor: 'var(--desk-border)' }}>{it}</button>
                ))}
              </div>
            </>
          )}
          <div className="text-[10px]" style={{ color: 'var(--desk-muted)' }}>点击即可插入到作文光标处</div>
        </>
      ) : (
        <div className="space-y-1.5 max-h-64 overflow-y-auto desk-scrollbar">
          {corpus.length === 0 && <div className="text-[11px] py-4 text-center" style={{ color: 'var(--desk-muted)' }}>在「真题精读」里选中好句子，点「收藏到写作语料库」</div>}
          {corpus.map((c) => (
            <div key={c.id} className="p-2 rounded-lg border text-[11px] leading-relaxed" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
              <div>{c.text}</div>
              <div className="flex items-center justify-between mt-1">
                <span style={{ color: 'var(--desk-muted)' }}>{c.source}</span>
                <span className="flex items-center gap-1.5">
                  <button type="button" onClick={() => onInsert?.(c.text)} className="cursor-pointer inline-flex items-center gap-0.5" style={{ color: 'var(--desk-accent-strong)' }}><Plus className="w-3 h-3" />插入</button>
                  <button type="button" onClick={async () => { await api.deleteEnglishCorpus(c.id); load(); onNotify?.('已删除语料'); }} className="cursor-pointer opacity-60 hover:opacity-100"><Trash2 className="w-3 h-3" /></button>
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------- #23 Score trend ----------
export function ScoreTrend({ essays = [], promptTitle }) {
  const chain = essays
    .filter((e) => e.kind === 'writing' && e.prompt_title === promptTitle)
    .sort((a, b) => a.id - b.id);
  const pts = chain.map((e) => ({ e, s: parseScoreNumber(e.score_label) })).filter((p) => p.s);
  if (pts.length < 1) return null;
  const W = 260;
  const H = 70;
  const xs = (i) => (pts.length === 1 ? W / 2 : 14 + (i * (W - 28)) / (pts.length - 1));
  const ys = (n) => H - 12 - Math.max(0, Math.min(1, n)) * (H - 28);
  return (
    <div className="p-2.5 rounded-xl border space-y-1" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
      <div className="text-[11px] font-semibold">📈 同题多稿成长轨迹（{pts.length} 稿）</div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full">
        {pts.length > 1 && <polyline fill="none" stroke="var(--desk-accent)" strokeWidth="2" points={pts.map((p, i) => `${xs(i)},${ys(p.s.norm)}`).join(' ')} />}
        {pts.map((p, i) => (
          <g key={p.e.id}>
            <circle cx={xs(i)} cy={ys(p.s.norm)} r="4" fill="var(--desk-accent)" />
            <text x={xs(i)} y={ys(p.s.norm) - 7} fontSize="9" textAnchor="middle" fill="currentColor">{p.s.value}</text>
            <text x={xs(i)} y={H - 1} fontSize="8" textAnchor="middle" fill="currentColor" opacity="0.6">{`第${p.e.draft_no || i + 1}稿`}</text>
          </g>
        ))}
      </svg>
    </div>
  );
}

// ---------- #24 Handwriting OCR ----------
export function HandwritingOcrButton({ onText, onNotify }) {
  const ref = useRef(null);
  const [busy, setBusy] = useState(false);
  const handle = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) { onNotify?.('图片超过 8MB，请压缩后重试'); return; }
    setBusy(true);
    try {
      const dataUrl = await new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(r.result);
        r.onerror = reject;
        r.readAsDataURL(file);
      });
      const res = await api.runEnglishAi({ mode: 'ocr_handwriting', image_data: dataUrl });
      onText?.(res.text || '');
      onNotify?.('手写识别完成，请核对后再提交批改（识别可能有误）');
    } catch (err) {
      onNotify?.(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <input ref={ref} type="file" accept="image/*" className="hidden" onChange={handle} />
      <button type="button" disabled={busy} onClick={() => ref.current?.click()} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs cursor-pointer disabled:opacity-50" style={{ borderColor: 'var(--desk-border)' }}>
        <Camera className="w-3.5 h-3.5" /> {busy ? '识别中...' : '手写拍照识别'}
      </button>
    </>
  );
}

// ---------- #17 WPM timer ----------
const WPM_KEY = 'mossdesk_english_wpm_history';
export function WpmTimer({ wordCount, title, onNotify }) {
  const [startedAt, setStartedAt] = useState(0);
  const [now, setNow] = useState(0);
  const [history, setHistory] = useState(() => {
    try { return JSON.parse(localStorage.getItem(WPM_KEY) || '[]'); } catch { return []; }
  });
  useEffect(() => {
    if (!startedAt) return undefined;
    const iv = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(iv);
  }, [startedAt]);

  const elapsed = startedAt ? Math.max(1, Math.floor((now - startedAt) / 1000)) : 0;
  const mm = String(Math.floor(elapsed / 60)).padStart(2, '0');
  const ss = String(elapsed % 60).padStart(2, '0');

  const finish = async () => {
    const secs = Math.max(1, Math.floor((Date.now() - startedAt) / 1000));
    const wpm = Math.round((wordCount / secs) * 60);
    const rec = { title: String(title || '').slice(0, 40), wpm, words: wordCount, secs, at: new Date().toISOString() };
    const next = [rec, ...history].slice(0, 20);
    setHistory(next);
    localStorage.setItem(WPM_KEY, JSON.stringify(next));
    setStartedAt(0);
    try { await api.logEnglishStudy({ minutes: Math.max(1, Math.round(secs / 60)), reading: true }); } catch { /* ignore */ }
    const verdict = wpm >= 220 ? '很快，注意理解准确率' : wpm >= 150 ? '节奏不错' : '偏慢，试试先读题再扫读';
    onNotify?.(`阅读速度 ${wpm} 词/分钟 · ${verdict}`);
  };

  const avg = history.length ? Math.round(history.reduce((a, b) => a + b.wpm, 0) / history.length) : 0;
  return (
    <div className="desk-card rounded-2xl p-3 space-y-2">
      <div className="flex items-center justify-between text-xs">
        <span className="font-bold inline-flex items-center gap-1"><Timer className="w-3.5 h-3.5" /> 阅读速度（WPM）</span>
        <span className="font-mono tabular-nums">{startedAt ? `${mm}:${ss}` : '--:--'}</span>
      </div>
      <div className="text-[11px]" style={{ color: 'var(--desk-muted)' }}>本篇约 {wordCount} 词 · 雅思 60 分钟 3 篇约需 ≥ 200 词/分钟的扫读+精读节奏{avg ? ` · 你的平均 ${avg}` : ''}</div>
      {startedAt ? (
        <button type="button" onClick={finish} className="w-full py-1.5 rounded-xl text-xs font-semibold cursor-pointer" style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}>读完了，统计速度</button>
      ) : (
        <button type="button" onClick={() => { setStartedAt(Date.now()); setNow(Date.now()); }} className="w-full py-1.5 rounded-xl text-xs font-semibold cursor-pointer border" style={{ borderColor: 'var(--desk-border)' }}>开始计时阅读</button>
      )}
      {history.length > 0 && (
        <div className="space-y-0.5 text-[11px] max-h-20 overflow-y-auto desk-scrollbar">
          {history.slice(0, 5).map((h, i) => (
            <div key={i} className="flex justify-between"><span className="truncate pr-2">{h.title || '自选文章'}</span><span className="tabular-nums font-semibold">{h.wpm} WPM</span></div>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------- #16 Syntax colouring ----------
const ROLE_STYLE = {
  subject: { bg: 'rgba(37,99,235,.18)', fg: '#1d4ed8', label: '主语' },
  predicate: { bg: 'rgba(220,38,38,.16)', fg: '#b91c1c', label: '谓语' },
  object: { bg: 'rgba(22,163,74,.18)', fg: '#15803d', label: '宾语' },
  attributive: { bg: 'rgba(245,158,11,.22)', fg: '#b45309', label: '定语/定从' },
  adverbial: { bg: 'rgba(124,58,237,.16)', fg: '#6d28d9', label: '状语/状从' },
  nonfinite: { bg: 'rgba(8,145,178,.18)', fg: '#0e7490', label: '非谓语' },
  complement: { bg: 'rgba(219,39,119,.15)', fg: '#be185d', label: '补语/表语' },
  connective: { bg: 'rgba(100,116,139,.18)', fg: '#475569', label: '连接词' },
  other: { bg: 'transparent', fg: 'inherit', label: '其他' },
};

export function SyntaxPanel({ getSelectedOrLongest, onNotify }) {
  const [sentence, setSentence] = useState('');
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);

  const run = async (text) => {
    const s = (text || '').trim();
    if (!s || loading) return;
    setSentence(s);
    setLoading(true);
    setResult(null);
    try {
      const res = await api.runEnglishAi({ mode: 'parse_syntax', sentence: s });
      setResult(res.parse);
    } catch (err) {
      onNotify?.(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="desk-card rounded-2xl p-3 space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold">🎨 长难句彩色语法拆解</span>
        <button type="button" disabled={loading} onClick={() => run(getSelectedOrLongest?.())} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer disabled:opacity-50" style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}>
          <Sparkles className="w-3 h-3" /> {loading ? '拆解中...' : '拆解选中句'}
        </button>
      </div>
      {!result && !loading && <div className="text-[11px]" style={{ color: 'var(--desk-muted)' }}>在左侧文章里用鼠标选中一句话再点击；未选中则自动取最长的一句。需要已配置 AI Key。</div>}
      {result && (
        <div className="space-y-2">
          <div className="text-[13px] leading-8">
            {result.segments.map((sg, i) => {
              const st = ROLE_STYLE[sg.role] || ROLE_STYLE.other;
              return (
                <span key={i} title={`${st.label}${sg.note ? '：' + sg.note : ''}`} className="px-1 py-0.5 mr-0.5 rounded" style={{ background: st.bg, color: st.fg, borderBottom: sg.role === 'other' ? 'none' : `2px solid ${st.fg}` }}>{sg.text}</span>
              );
            })}
          </div>
          <div className="flex flex-wrap gap-1.5 text-[10px]">
            {Object.entries(ROLE_STYLE).filter(([k]) => k !== 'other' && result.segments.some((s) => s.role === k)).map(([k, st]) => (
              <span key={k} className="px-1.5 py-0.5 rounded" style={{ background: st.bg, color: st.fg }}>{st.label}</span>
            ))}
          </div>
          {result.backbone && <div className="text-[11px] font-semibold">{result.backbone}</div>}
          {result.translation && <div className="text-[11px]" style={{ color: 'var(--desk-muted)' }}>{result.translation}</div>}
          <div className="text-[10px] space-y-0.5" style={{ color: 'var(--desk-muted)' }}>
            {result.segments.filter((s) => s.note).map((s, i) => <div key={i}>· <b>{(ROLE_STYLE[s.role] || ROLE_STYLE.other).label}</b> {s.text.slice(0, 28)}{s.text.length > 28 ? '…' : ''}：{s.note}</div>)}
          </div>
        </div>
      )}
      {sentence && !result && loading && <div className="text-[11px] italic line-clamp-2">{sentence}</div>}
    </div>
  );
}
