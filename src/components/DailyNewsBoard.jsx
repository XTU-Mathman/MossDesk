import React, { useState } from 'react';
import {
  RefreshCw,
  ExternalLink,
  BookmarkPlus,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  Newspaper,
  Maximize2,
  X,
} from 'lucide-react';

const COLUMNS = [
  {
    id: 'china',
    title: '中国新闻',
    emoji: '🇨🇳',
    subtitle: '国内时政 · 民生 · 科技产业',
    taskModule: 'reading',
    pillBg: 'var(--desk-green-bg)',
    pillColor: 'var(--desk-green-text)',
    stripeColor: '#e11d48',
  },
  {
    id: 'world',
    title: '国际新闻',
    emoji: '🌍',
    subtitle: '全球局势 · 财经 · 重大事件',
    taskModule: 'reading',
    pillBg: 'var(--desk-amber-bg)',
    pillColor: 'var(--desk-amber-text)',
    stripeColor: '#0284c7',
  },
  {
    id: 'ai',
    title: 'AI圈新闻',
    emoji: '🤖',
    subtitle: '大模型 · 论文前沿 · 行业动态',
    taskModule: 'research',
    pillBg: 'var(--desk-accent-soft)',
    pillColor: 'var(--desk-accent-strong)',
    stripeColor: '#7c3aed',
  },
];

function formatNewsTime(isoStr, todayStr) {
  if (!isoStr) return '';
  try {
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return '';
    const datePart = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const timePart = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    return datePart === todayStr ? `今日 ${timePart}` : `${datePart.slice(5)} ${timePart}`;
  } catch {
    return '';
  }
}

export default function DailyNewsBoard({
  news,
  today,
  loading,
  refreshing,
  onShiftDate,
  onRefresh,
  onSaveAsTask,
}) {
  const [modalOpen, setModalOpen] = useState(false);
  const [focusCat, setFocusCat] = useState('all');

  const activeDate = news?.date || today;
  const isToday = activeDate === today;
  const shortDate = activeDate.slice(5).replace('-', '/');
  const totalCount = news?.totalCount || 0;
  const lastUpdated = news?.lastFetchedAt
    ? new Date(news.lastFetchedAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
    : '';

  const openModal = (cat = 'all') => {
    setFocusCat(cat);
    setModalOpen(true);
  };

  const visibleModalCols = focusCat === 'all' ? COLUMNS : COLUMNS.filter((c) => c.id === focusCat);

  return (
    <>
      {/* Compact Single-Headline Strip for Zero-Scroll Homepage */}
      <section className="desk-card rounded-2xl px-3 py-2.5 shrink-0 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="w-6 h-6 rounded-lg flex items-center justify-center shrink-0"
              style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}
            >
              <Newspaper className="w-3.5 h-3.5" />
            </span>
            <h2 className="text-xs font-bold tracking-tight shrink-0">每日要闻</h2>
            <span className="text-xs tabular-nums shrink-0" style={{ color: 'var(--desk-muted)' }}>
              {isToday ? `今日 ${shortDate}` : shortDate}
            </span>
            {news?.aiCurated && (
              <span
                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-xs font-medium shrink-0"
                style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}
              >
                <Sparkles className="w-3 h-3" /> AI 精选
              </span>
            )}
            <span className="hidden md:inline text-xs truncate" style={{ color: 'var(--desk-muted)' }}>
              {loading || refreshing
                ? '正在自动提取最新要闻...'
                : lastUpdated
                  ? `· ${lastUpdated} 自动更新 · 点击任意卡片展开全部推送`
                  : '· 点击任意卡片查看完整新闻推送'}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onRefresh}
              disabled={refreshing || loading}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-xs cursor-pointer transition hover:opacity-85 disabled:opacity-50"
              style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
              title="立即刷新三方向要闻"
            >
              <RefreshCw className={`w-3 h-3 ${refreshing || loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">{refreshing ? '刷新中' : '刷新'}</span>
            </button>
            <button
              type="button"
              onClick={() => openModal('all')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer transition hover:opacity-85"
              style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}
            >
              <Maximize2 className="w-3 h-3" />
              <span>展开全部 ({totalCount})</span>
            </button>
          </div>
        </div>

        {/* #12 Magazine Headline Cards: Left Vertical Color Accent + Hover Lift */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          {COLUMNS.map((col) => {
            const list = news?.items?.[col.id] || [];
            const topItem = list[0];
            return (
              <button
                key={col.id}
                type="button"
                onClick={() => openModal('all')}
                className="group text-left rounded-xl border px-3 py-2 flex flex-col justify-between gap-1.5 min-w-0 cursor-pointer transition-all hover:-translate-y-0.5 hover:shadow-sm relative overflow-hidden"
                style={{
                  backgroundColor: 'var(--desk-card-soft)',
                  borderColor: 'var(--desk-border)',
                  borderLeft: `3px solid ${col.stripeColor}`,
                }}
                title="点击展开完整新闻推送"
              >
                <div className="flex items-center justify-between gap-2 w-full">
                  <span
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold shrink-0"
                    style={{ backgroundColor: col.pillBg, color: col.pillColor }}
                  >
                    <span>{col.emoji}</span>
                    <span>{col.title}</span>
                  </span>
                  <span className="text-xs truncate" style={{ color: 'var(--desk-muted)' }}>
                    {topItem ? `${topItem.source} · 共 ${list.length} 条 ▸` : '等待拉取 ▸'}
                  </span>
                </div>

                <div className="text-xs font-medium leading-snug line-clamp-1 group-hover:underline" style={{ color: 'var(--desk-text)' }}>
                  {loading && !topItem
                    ? '正在提取今日头条...'
                    : topItem
                      ? topItem.title
                      : '暂无要闻，点击展开或刷新拉取'}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Full Daily News Push Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-[2px]"
          onClick={(e) => e.target === e.currentTarget && setModalOpen(false)}
        >
          <div className="w-full max-w-6xl max-h-[88vh] desk-card rounded-2xl overflow-hidden flex flex-col shadow-2xl">
            {/* Modal Header */}
            <div
              className="px-4 py-3 border-b flex flex-wrap items-center justify-between gap-2.5 shrink-0"
              style={{ backgroundColor: 'var(--desk-sidebar)', borderColor: 'var(--desk-border)' }}
            >
              <div className="flex flex-wrap items-center gap-2.5">
                <span
                  className="w-7 h-7 rounded-xl flex items-center justify-center"
                  style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}
                >
                  <Newspaper className="w-4 h-4" />
                </span>
                <h3 className="text-sm font-bold">每日要闻 · 完整推送</h3>

                {/* Archive Date Switcher */}
                <div
                  className="inline-flex items-center gap-1 p-0.5 rounded-xl border text-xs"
                  style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)' }}
                >
                  <button
                    type="button"
                    onClick={() => onShiftDate(-1)}
                    className="w-6 h-6 rounded-lg flex items-center justify-center cursor-pointer hover:opacity-75"
                    title="查看前一天已归档要闻"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onShiftDate(0)}
                    className="px-2 h-6 rounded-lg font-medium tabular-nums cursor-pointer"
                    style={{
                      backgroundColor: isToday ? 'var(--desk-accent-soft)' : 'transparent',
                      color: isToday ? 'var(--desk-accent-strong)' : 'var(--desk-text)',
                    }}
                  >
                    {isToday ? `今日 ${shortDate}` : shortDate}
                  </button>
                  <button
                    type="button"
                    onClick={() => onShiftDate(1)}
                    disabled={isToday}
                    className="w-6 h-6 rounded-lg flex items-center justify-center cursor-pointer hover:opacity-75 disabled:opacity-35"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Category Focus Pills */}
                <div className="hidden sm:inline-flex items-center gap-1">
                  {[
                    { id: 'all', label: '三栏全览' },
                    { id: 'china', label: '🇨🇳 中国' },
                    { id: 'world', label: '🌍 国际' },
                    { id: 'ai', label: '🤖 AI圈' },
                  ].map((pill) => {
                    const active = focusCat === pill.id;
                    return (
                      <button
                        key={pill.id}
                        type="button"
                        onClick={() => setFocusCat(pill.id)}
                        className="px-2.5 py-1 rounded-xl text-xs cursor-pointer transition"
                        style={{
                          backgroundColor: active ? 'var(--desk-accent-soft)' : 'var(--desk-card)',
                          color: active ? 'var(--desk-accent-strong)' : 'var(--desk-muted)',
                          fontWeight: active ? 600 : 400,
                        }}
                      >
                        {pill.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onRefresh}
                  disabled={refreshing || loading}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer transition hover:opacity-85 disabled:opacity-50"
                  style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${refreshing || loading ? 'animate-spin' : ''}`} />
                  <span>{refreshing ? '抓取中...' : '刷新要闻'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="w-8 h-8 rounded-xl border flex items-center justify-center cursor-pointer"
                  style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)', color: 'var(--desk-text)' }}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Modal Scrollable Full Feed */}
            <div className="flex-1 overflow-y-auto desk-scrollbar p-4">
              <div className={`grid gap-3.5 ${focusCat === 'all' ? 'grid-cols-1 lg:grid-cols-3' : 'grid-cols-1 max-w-3xl mx-auto'}`}>
                {visibleModalCols.map((col) => {
                  const list = news?.items?.[col.id] || [];
                  return (
                    <div
                      key={col.id}
                      className="rounded-xl border p-3 flex flex-col gap-2.5 min-w-0"
                      style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
                    >
                      <div className="flex items-center justify-between gap-2 pb-2 border-b" style={{ borderColor: 'var(--desk-border)' }}>
                        <div>
                          <div className="text-sm font-semibold flex items-center gap-1.5">
                            <span>{col.emoji}</span>
                            <span>{col.title}</span>
                          </div>
                          <div className="text-xs mt-0.5" style={{ color: 'var(--desk-muted)' }}>{col.subtitle}</div>
                        </div>
                        <span
                          className="px-2 py-0.5 rounded-full text-xs font-medium shrink-0 tabular-nums"
                          style={{ backgroundColor: col.pillBg, color: col.pillColor }}
                        >
                          {list.length} 条
                        </span>
                      </div>

                      {list.length === 0 ? (
                        <div className="py-10 text-center text-xs" style={{ color: 'var(--desk-muted)' }}>
                          {isToday ? '暂无今日新闻，点击右上角「刷新要闻」拉取' : `${activeDate} 无本地归档记录`}
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {list.map((item, idx) => (
                            <article
                              key={item.id || `${col.id}-${idx}`}
                              className="group rounded-xl p-2.5 border transition hover:opacity-95 space-y-1.5"
                              style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)' }}
                            >
                              <div className="flex items-start gap-2">
                                <span
                                  className="w-5 h-5 rounded-md text-xs font-semibold flex items-center justify-center shrink-0 mt-0.5 tabular-nums"
                                  style={{
                                    backgroundColor: idx < 2 ? col.pillBg : 'var(--desk-neutral-bg)',
                                    color: idx < 2 ? col.pillColor : 'var(--desk-muted)',
                                  }}
                                >
                                  {idx + 1}
                                </span>
                                <a
                                  href={item.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-xs font-medium leading-relaxed hover:underline flex-1 min-w-0 break-words"
                                  style={{ color: 'var(--desk-text)' }}
                                >
                                  {item.title}
                                </a>
                              </div>

                              {item.summary && (
                                <p className="text-xs leading-relaxed pl-7" style={{ color: 'var(--desk-muted)' }}>
                                  {item.summary}
                                </p>
                              )}

                              <div className="flex items-center justify-between gap-2 pl-7 pt-0.5 text-xs" style={{ color: 'var(--desk-muted)' }}>
                                <div className="flex items-center gap-1.5 min-w-0 truncate">
                                  <span className="px-1.5 py-0.5 rounded truncate max-w-[130px]" style={{ backgroundColor: 'var(--desk-neutral-bg)' }}>
                                    {item.source}
                                  </span>
                                  {item.published_at && (
                                    <span className="tabular-nums shrink-0">{formatNewsTime(item.published_at, today)}</span>
                                  )}
                                </div>

                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => onSaveAsTask(item, col.taskModule)}
                                    className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md cursor-pointer hover:opacity-80"
                                    style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}
                                    title="转为今日阅读/科研任务"
                                  >
                                    <BookmarkPlus className="w-3 h-3" />
                                    <span>转任务</span>
                                  </button>
                                  <a
                                    href={item.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="p-1 rounded-md hover:opacity-80"
                                    style={{ color: 'var(--desk-muted)' }}
                                    title="在浏览器打开原文"
                                  >
                                    <ExternalLink className="w-3.5 h-3.5" />
                                  </a>
                                </div>
                              </div>
                            </article>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
