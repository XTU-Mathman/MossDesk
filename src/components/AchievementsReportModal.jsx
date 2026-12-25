import React, { useEffect, useMemo, useState } from 'react';
import { Award, Copy, Download, Loader2, RefreshCw, Sparkles, Trophy, X } from 'lucide-react';
import { api } from '../api.js';
import { POSTER_THEMES, generateReportPosterDataUrl } from '../utils/posterGenerator.js';

const TIER_STYLES = {
  bronze: { label: '青铜', ring: '#d97706', bg: 'rgba(217,119,6,0.10)' },
  silver: { label: '白银', ring: '#64748b', bg: 'rgba(100,116,139,0.12)' },
  gold: { label: '黄金', ring: '#ca8a04', bg: 'rgba(234,179,8,0.14)' },
  legend: { label: '传奇', ring: '#7c3aed', bg: 'rgba(124,58,237,0.14)' },
};

const CATEGORIES = ['全部', '专注', '自律', '阅读', '英语', '知识'];

export default function AchievementsReportModal({ open, onClose, onNotify }) {
  const now = useMemo(() => new Date(), []);
  const [tab, setTab] = useState('badges'); // 'badges' | 'poster'
  const [scope, setScope] = useState('year'); // 'month' | 'year' | 'all'
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [category, setCategory] = useState('全部');
  const [themeId, setThemeId] = useState('matcha');
  const [signature, setSignature] = useState('');
  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');
  const [posterUrl, setPosterUrl] = useState('');

  const loadReport = async (nextScope = scope, nextYear = year, nextMonth = month) => {
    setLoading(true);
    setError('');
    try {
      const data = await api.getAchievementsReport({ scope: nextScope, year: nextYear, month: nextMonth });
      setReport(data);
    } catch (err) {
      setError(err.message || '加载成就报告失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    loadReport(scope, year, month);
  }, [open, scope, year, month]);

  useEffect(() => {
    if (!open || !report) return;
    try {
      const url = generateReportPosterDataUrl(report, { themeId, signature });
      setPosterUrl(url);
    } catch {
      setPosterUrl('');
    }
  }, [open, report, themeId, signature]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const filteredBadges = (report?.badges || []).filter(
    (b) => category === '全部' || b.category === category,
  );
  const s = report?.summary || {};
  const lvl = report?.level || {};
  const maxTrend = Math.max(1, ...(report?.trend || []).map((t) => t.minutes || 0));
  const maxHour = Math.max(1, ...(report?.hourlyMinutes || [0]));

  const handleDownloadPoster = () => {
    if (!posterUrl) return;
    const a = document.createElement('a');
    a.href = posterUrl;
    a.download = `MossDesk-${report?.periodLabel || 'Report'}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    onNotify?.('已保存高清学习报告长图 (PNG)');
  };

  const handleCopyPoster = async () => {
    if (!posterUrl) return;
    try {
      const res = await fetch(posterUrl);
      const blob = await res.blob();
      await navigator.clipboard.write([new window.ClipboardItem({ 'image/png': blob })]);
      onNotify?.('已复制长图到剪贴板，可直接粘贴分享');
    } catch {
      onNotify?.('当前环境不支持直接复制图片，请点击「下载高清长图 PNG」');
    }
  };

  return (
    <div
      className="fixed inset-0 z-[72] bg-black/45 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div
        className="w-full max-w-5xl max-h-[90vh] rounded-3xl border shadow-2xl flex flex-col overflow-hidden"
        style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
      >
        {/* Header */}
        <div
          className="px-5 py-3.5 border-b flex flex-wrap items-center justify-between gap-3 shrink-0"
          style={{ borderColor: 'var(--desk-border)' }}
        >
          <div className="flex items-center gap-2.5">
            <div
              className="w-9 h-9 rounded-2xl flex items-center justify-center"
              style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}
            >
              <Trophy className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold leading-tight">学习成就勋章 & 可视化长图报告</h2>
              <p className="text-[11px]" style={{ color: 'var(--desk-muted)' }}>
                汇总专注、任务、阅读、课程、英语与知识库足迹，一键生成 1080px 分享长图
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Tab switcher */}
            <div className="flex items-center p-0.5 rounded-xl border" style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-rail)' }}>
              <button
                type="button"
                onClick={() => setTab('badges')}
                className="px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer transition"
                style={tab === 'badges'
                  ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }
                  : { color: 'var(--desk-muted)' }}
              >
                <Award className="w-3.5 h-3.5 inline mr-1 -mt-0.5" />
                成就勋章馆
              </button>
              <button
                type="button"
                onClick={() => setTab('poster')}
                className="px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer transition"
                style={tab === 'poster'
                  ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }
                  : { color: 'var(--desk-muted)' }}
              >
                <Sparkles className="w-3.5 h-3.5 inline mr-1 -mt-0.5" />
                可视化长图报告
              </button>
            </div>

            <button
              type="button"
              onClick={() => loadReport(scope, year, month)}
              className="w-8 h-8 rounded-xl border flex items-center justify-center cursor-pointer hover:opacity-80"
              style={{ borderColor: 'var(--desk-border)', color: 'var(--desk-muted)' }}
              title="刷新统计"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-xl border flex items-center justify-center cursor-pointer hover:opacity-80"
              style={{ borderColor: 'var(--desk-border)', color: 'var(--desk-muted)' }}
              title="关闭 (Esc)"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scope toolbar */}
        <div
          className="px-5 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 shrink-0 text-xs"
          style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-rail)' }}
        >
          <div className="flex items-center gap-1.5">
            {[
              { id: 'month', label: '本月' },
              { id: 'year', label: '本年' },
              { id: 'all', label: '全部累计' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setScope(item.id)}
                className="px-2.5 py-1 rounded-lg font-medium cursor-pointer transition border"
                style={scope === item.id
                  ? { backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)', borderColor: 'var(--desk-accent)' }
                  : { backgroundColor: 'transparent', color: 'var(--desk-muted)', borderColor: 'transparent' }}
              >
                {item.label}
              </button>
            ))}
          </div>

          {scope !== 'all' && (
            <div className="flex items-center gap-2">
              <select
                value={year}
                onChange={(e) => setYear(Number(e.target.value))}
                className="px-2 py-1 rounded-lg border text-xs bg-transparent"
                style={{ borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
              >
                {[now.getFullYear(), now.getFullYear() - 1, now.getFullYear() - 2].map((y) => (
                  <option key={y} value={y}>{y} 年</option>
                ))}
              </select>
              {scope === 'month' && (
                <select
                  value={month}
                  onChange={(e) => setMonth(Number(e.target.value))}
                  className="px-2 py-1 rounded-lg border text-xs bg-transparent"
                  style={{ borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                >
                  {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                    <option key={m} value={m}>{m} 月</option>
                  ))}
                </select>
              )}
            </div>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto doc-scrollbar p-5">
          {loading && !report ? (
            <div className="h-64 flex flex-col items-center justify-center gap-2" style={{ color: 'var(--desk-muted)' }}>
              <Loader2 className="w-6 h-6 animate-spin" />
              <span className="text-xs">正在汇聚跨模块成长数据…</span>
            </div>
          ) : error ? (
            <div className="h-48 flex items-center justify-center text-xs text-rose-500">{error}</div>
          ) : tab === 'badges' ? (
            <div className="space-y-4">
              {/* Level & XP Banner */}
              <div
                className="rounded-2xl border p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4"
                style={{ backgroundColor: 'var(--desk-accent-soft)', borderColor: 'var(--desk-border)' }}
              >
                <div className="flex items-center gap-3.5">
                  <div
                    className="w-14 h-14 rounded-2xl flex flex-col items-center justify-center font-extrabold shadow-sm shrink-0"
                    style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
                  >
                    <span className="text-[10px] leading-none opacity-85">LEVEL</span>
                    <span className="text-xl leading-tight">{lvl.level || 1}</span>
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-base font-bold">{lvl.rankTitle || '苔原初芽探索者'}</span>
                      <span className="text-[11px] px-2 py-0.5 rounded-full font-semibold" style={{ backgroundColor: 'var(--desk-card)', color: 'var(--desk-accent-strong)' }}>
                        已解锁 {lvl.unlockedCount || 0} / {lvl.totalBadges || 16}
                      </span>
                    </div>
                    <p className="text-[11px] mt-1" style={{ color: 'var(--desk-muted)' }}>
                      {report?.periodLabel} · 累计 {lvl.xp || 0} XP（距下一级还差 {(lvl.nextLevelXp || 1000) - (lvl.xp || 0)} XP）
                    </p>
                    <div className="w-60 sm:w-80 h-2 rounded-full mt-2 overflow-hidden" style={{ backgroundColor: 'var(--desk-card)' }}>
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{ width: `${lvl.progressPct || 0}%`, backgroundColor: 'var(--desk-accent)' }}
                      />
                    </div>
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <div className="text-xs font-semibold">{report?.goldenWindow?.personaEmoji} {report?.goldenWindow?.personaTitle}</div>
                  <div className="text-[11px] mt-0.5" style={{ color: 'var(--desk-muted)' }}>
                    黄金时段：{report?.goldenWindow?.rangeLabel || '暂无数据'}
                  </div>
                </div>
              </div>

              {/* KPI Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                {[
                  { label: '总学习时长', value: `${s.totalStudyHours || 0}h` },
                  { label: '番茄专注', value: `${s.focusSessions || 0} 次` },
                  { label: '完成任务', value: `${s.tasksDone || 0} 项` },
                  { label: '复习单词', value: `${s.wordsReviewed || 0} 词` },
                  { label: '最长连击', value: `${s.longestStreak || 0} 天` },
                  { label: '沉淀笔记', value: `${s.notesCount || 0} 篇` },
                ].map((k) => (
                  <div
                    key={k.label}
                    className="rounded-2xl border px-3 py-2.5"
                    style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)' }}
                  >
                    <div className="text-[11px]" style={{ color: 'var(--desk-muted)' }}>{k.label}</div>
                    <div className="text-base font-extrabold mt-0.5" style={{ color: 'var(--desk-accent-strong)' }}>{k.value}</div>
                  </div>
                ))}
              </div>

              {/* Category filter */}
              <div className="flex flex-wrap items-center gap-1.5">
                {CATEGORIES.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setCategory(c)}
                    className="px-3 py-1 rounded-full text-xs font-medium cursor-pointer border transition"
                    style={category === c
                      ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)', borderColor: 'var(--desk-accent)' }
                      : { backgroundColor: 'transparent', color: 'var(--desk-muted)', borderColor: 'var(--desk-border)' }}
                  >
                    {c}
                  </button>
                ))}
              </div>

              {/* 16 Badge Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3" data-testid="achievements-badge-grid">
                {filteredBadges.map((b) => {
                  const ts = TIER_STYLES[b.tier] || TIER_STYLES.bronze;
                  return (
                    <div
                      key={b.id}
                      data-badge-id={b.id}
                      className={`rounded-2xl border p-3.5 transition ${b.unlocked ? 'shadow-sm' : 'opacity-75'}`}
                      style={{
                        borderColor: b.unlocked ? ts.ring : 'var(--desk-border)',
                        backgroundColor: b.unlocked ? ts.bg : 'var(--desk-rail)',
                      }}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="text-2xl leading-none">{b.icon}</div>
                        <span
                          className="text-[10px] font-bold px-1.5 py-0.5 rounded-full"
                          style={{ color: ts.ring, border: `1px solid ${ts.ring}` }}
                        >
                          {b.unlocked ? `已解锁 · ${ts.label}` : ts.label}
                        </span>
                      </div>
                      <div className="text-xs font-bold mt-2">{b.title}</div>
                      <p className="text-[11px] mt-0.5 leading-snug" style={{ color: 'var(--desk-muted)' }}>{b.desc}</p>
                      <div className="mt-2.5">
                        <div className="flex items-center justify-between text-[10px] mb-1" style={{ color: 'var(--desk-muted)' }}>
                          <span>{b.current} / {b.target} {b.unit}</span>
                          <span>{b.progress}%</span>
                        </div>
                        <div className="h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--desk-card)' }}>
                          <div
                            className="h-full rounded-full transition-all"
                            style={{ width: `${b.progress}%`, backgroundColor: b.unlocked ? ts.ring : 'var(--desk-accent)' }}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            /* Poster Report Tab */
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Left: Live Poster Preview */}
              <div className="lg:col-span-5 flex flex-col items-center gap-3">
                <div
                  className="w-full max-w-[360px] rounded-2xl border overflow-hidden shadow-lg"
                  style={{ borderColor: 'var(--desk-border)' }}
                >
                  {posterUrl ? (
                    <img
                      src={posterUrl}
                      alt="学习成长报告长图预览"
                      data-testid="poster-preview-img"
                      className="w-full h-auto block"
                    />
                  ) : (
                    <div className="h-96 flex items-center justify-center text-xs" style={{ color: 'var(--desk-muted)' }}>
                      正在绘制长图…
                    </div>
                  )}
                </div>
              </div>

              {/* Right: Controls + Interactive Data Breakdown */}
              <div className="lg:col-span-7 space-y-4">
                <div className="rounded-2xl border p-4 space-y-3" style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-rail)' }}>
                  <div className="text-xs font-bold">海报视觉风格与导出</div>
                  <div className="flex flex-wrap gap-2">
                    {POSTER_THEMES.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setThemeId(t.id)}
                        className="px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer flex items-center gap-1.5 transition"
                        style={themeId === t.id
                          ? { borderColor: 'var(--desk-accent)', backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }
                          : { borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)', color: 'var(--desk-muted)' }}
                      >
                        <span className="w-3 h-3 rounded-full" style={{ backgroundColor: t.accent }} />
                        {t.label}
                      </button>
                    ))}
                  </div>

                  <div>
                    <label className="text-[11px] block mb-1" style={{ color: 'var(--desk-muted)' }}>底部/副标题个性签名（可选）</label>
                    <input
                      type="text"
                      value={signature}
                      onChange={(e) => setSignature(e.target.value)}
                      placeholder="例如：把时间花在值得长期复利的事情上"
                      className="w-full px-3 py-1.5 rounded-xl border text-xs bg-transparent"
                      style={{ borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                    />
                  </div>

                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      onClick={handleDownloadPoster}
                      className="px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer hover:opacity-90"
                      style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
                    >
                      <Download className="w-3.5 h-3.5" />
                      一键下载高清长图 PNG
                    </button>
                    <button
                      type="button"
                      onClick={handleCopyPoster}
                      className="px-4 py-2 rounded-xl border text-xs font-semibold flex items-center gap-1.5 cursor-pointer hover:opacity-85"
                      style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)', color: 'var(--desk-text)' }}
                    >
                      <Copy className="w-3.5 h-3.5" />
                      复制图片
                    </button>
                  </div>
                </div>

                {/* Trend Chart */}
                <div className="rounded-2xl border p-4" style={{ borderColor: 'var(--desk-border)' }}>
                  <div className="text-xs font-bold mb-3">
                    {report?.scope === 'month' ? `${report.periodLabel} 每日学习趋势` : `${report?.periodLabel} 月度学习趋势`}
                  </div>
                  <div className="flex items-end gap-1.5 h-28">
                    {(report?.trend || []).map((pt, idx) => {
                      const pct = pt.minutes > 0 ? Math.max(8, Math.round((pt.minutes / maxTrend) * 100)) : 4;
                      const showLabel = (report?.trend?.length || 0) <= 12 || idx === 0 || (idx + 1) % 5 === 0 || idx === report.trend.length - 1;
                      return (
                        <div key={pt.label} className="flex-1 flex flex-col items-center gap-1 h-full justify-end" title={`${pt.label}: ${pt.minutes} 分钟`}>
                          <div
                            className="w-full rounded-t-md transition-all"
                            style={{
                              height: `${pct}%`,
                              backgroundColor: pt.minutes > 0 ? 'var(--desk-accent)' : 'var(--desk-border)',
                              opacity: pt.minutes > 0 ? 1 : 0.45,
                            }}
                          />
                          <span className="text-[9px] leading-none h-3" style={{ color: 'var(--desk-muted)' }}>
                            {showLabel ? pt.label : ''}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* 24h Golden Window + Tag Breakdown */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="rounded-2xl border p-4" style={{ borderColor: 'var(--desk-border)' }}>
                    <div className="text-xs font-bold mb-1">24 小时黄金专注分布</div>
                    <p className="text-[11px] mb-2.5" style={{ color: 'var(--desk-muted)' }}>
                      {report?.goldenWindow?.personaEmoji} {report?.goldenWindow?.personaTitle} · {report?.goldenWindow?.rangeLabel}
                    </p>
                    <div className="flex items-end gap-0.5 h-16">
                      {(report?.hourlyMinutes || []).map((v, h) => (
                        <div
                          key={h}
                          title={`${String(h).padStart(2, '0')}:00 · ${v} 分钟`}
                          className="flex-1 rounded-t-sm"
                          style={{
                            height: `${v > 0 ? Math.max(12, Math.round((v / maxHour) * 100)) : 8}%`,
                            backgroundColor: h === report?.goldenWindow?.peakHour && v > 0
                              ? 'var(--desk-accent)'
                              : v > 0 ? 'var(--desk-accent-soft)' : 'var(--desk-border)',
                          }}
                        />
                      ))}
                    </div>
                  </div>

                  <div className="rounded-2xl border p-4" style={{ borderColor: 'var(--desk-border)' }}>
                    <div className="text-xs font-bold mb-2.5">专注方向占比</div>
                    {(report?.tagBreakdown || []).length === 0 ? (
                      <div className="text-[11px] py-4 text-center" style={{ color: 'var(--desk-muted)' }}>暂无专注分类数据</div>
                    ) : (
                      <div className="space-y-2">
                        {report.tagBreakdown.slice(0, 4).map((t) => (
                          <div key={t.tag}>
                            <div className="flex justify-between text-[11px] mb-0.5">
                              <span>{t.tag}</span>
                              <span style={{ color: 'var(--desk-muted)' }}>{t.minutes}m · {t.pct}%</span>
                            </div>
                            <div className="h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--desk-rail)' }}>
                              <div className="h-full rounded-full" style={{ width: `${Math.max(4, t.pct)}%`, backgroundColor: 'var(--desk-accent)' }} />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
