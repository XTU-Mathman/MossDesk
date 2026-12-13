import React, { useState } from 'react';
import { Pencil, Check } from 'lucide-react';

export default function HeroBanner({ quote, onSaveQuote, weeklyRate, weeklyDone, weeklyTotal, todayDone, todayTotal, recordedDays }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(quote || '');

  const startEdit = () => {
    setDraft(quote || '');
    setEditing(true);
  };

  const commit = () => {
    const cleaned = draft.trim();
    if (cleaned && cleaned !== quote) {
      onSaveQuote(cleaned);
    }
    setEditing(false);
  };

  return (
    <section
      className="relative rounded-2xl overflow-hidden border shrink-0"
      style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-banner-sky)' }}
    >
      {/* Inline SVG Watercolor Winter Plum & Misty Hills */}
      <svg
        className="absolute inset-0 w-full h-full object-cover pointer-events-none"
        viewBox="0 0 1200 180"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="mossSkyWash" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" style={{ stopColor: 'var(--desk-banner-sky)', stopOpacity: 1 }} />
            <stop offset="100%" style={{ stopColor: 'var(--desk-banner-hill1)', stopOpacity: 0.72 }} />
          </linearGradient>
        </defs>
        <rect width="1200" height="180" fill="url(#mossSkyWash)" />
        <path d="M0,128 C210,82 390,140 620,104 C840,68 1010,118 1200,90 L1200,180 L0,180 Z" style={{ fill: 'var(--desk-banner-hill1)', opacity: 0.85 }} />
        <path d="M0,148 C260,108 500,158 760,122 C960,92 1090,134 1200,118 L1200,180 L0,180 Z" style={{ fill: 'var(--desk-banner-hill2)', opacity: 0.72 }} />
        <path d="M0,165 C320,138 610,170 920,144 C1060,132 1140,148 1200,140 L1200,180 L0,180 Z" style={{ fill: 'var(--desk-banner-hill3)', opacity: 0.55 }} />
        <circle cx="480" cy="56" r="46" fill="#ffffff" opacity="0.28" />
        <path d="M-10,152 Q140,112 270,90 T510,46" fill="none" stroke="#6c5b4b" strokeWidth="3" strokeLinecap="round" opacity="0.42" />
        <path d="M195,102 Q245,70 305,58" fill="none" stroke="#6c5b4b" strokeWidth="1.8" strokeLinecap="round" opacity="0.38" />
        <g opacity="0.72">
          <circle cx="270" cy="90" r="5.5" fill="#f7d6d0" /><circle cx="270" cy="90" r="2" fill="#d97b72" />
          <circle cx="305" cy="58" r="6.5" fill="#fbe4df" /><circle cx="305" cy="58" r="2.2" fill="#d97b72" />
          <circle cx="425" cy="64" r="5" fill="#f7d6d0" /><circle cx="425" cy="64" r="1.8" fill="#d97b72" />
          <circle cx="510" cy="46" r="4.8" fill="#fbe4df" /><circle cx="510" cy="46" r="1.7" fill="#d97b72" />
        </g>
        <g style={{ fill: 'var(--desk-accent-strong)', opacity: 0.2 }}>
          <polygon points="880,154 892,114 904,154" />
          <polygon points="900,156 910,124 920,156" />
          <polygon points="1080,152 1094,106 1108,152" />
        </g>
      </svg>

      <div className="relative z-10 px-4 py-2.5 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
        <div className="min-w-0 flex-1 space-y-1">
          {editing ? (
            <div className="flex items-center gap-2 max-w-xl">
              <input
                type="text"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && commit()}
                autoFocus
                className="flex-1 px-2.5 py-1 rounded-xl border text-sm font-medium outline-none"
                style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-accent)', color: 'var(--desk-text)' }}
              />
              <button
                type="button"
                onClick={commit}
                className="px-2.5 py-1 rounded-xl text-xs font-medium cursor-pointer inline-flex items-center gap-1"
                style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
              >
                <Check className="w-3.5 h-3.5" /> 保存
              </button>
            </div>
          ) : (
            <div className="group flex items-center gap-2">
              <h1
                onClick={startEdit}
                className="text-base sm:text-lg font-bold tracking-tight cursor-pointer hover:opacity-80 transition truncate"
                title="点击编辑座右铭"
              >
                {quote}
              </h1>
              <button
                type="button"
                onClick={startEdit}
                className="opacity-0 group-hover:opacity-100 p-1 rounded-lg transition cursor-pointer shrink-0"
                style={{ color: 'var(--desk-muted)' }}
                title="编辑座右铭"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* 4 Compact Frosted KPI Cards */}
        <div className="grid grid-cols-4 gap-2 shrink-0">
          <div className="desk-glass rounded-xl px-3 py-1.5 min-w-[92px]">
            <div className="text-xs leading-tight" style={{ color: 'var(--desk-muted)' }}>本周执行率</div>
            <div className="text-base sm:text-lg font-bold tabular-nums leading-tight mt-0.5">{weeklyRate}%</div>
          </div>
          <div className="desk-glass rounded-xl px-3 py-1.5 min-w-[92px]">
            <div className="text-xs leading-tight" style={{ color: 'var(--desk-muted)' }}>已完成任务</div>
            <div className="text-base sm:text-lg font-bold tabular-nums leading-tight mt-0.5">{weeklyDone}/{weeklyTotal}</div>
          </div>
          <div className="desk-glass rounded-xl px-3 py-1.5 min-w-[92px]">
            <div className="text-xs leading-tight" style={{ color: 'var(--desk-muted)' }}>今日完成</div>
            <div className="text-base sm:text-lg font-bold tabular-nums leading-tight mt-0.5">{todayDone}/{todayTotal}</div>
          </div>
          <div className="desk-glass rounded-xl px-3 py-1.5 min-w-[92px]">
            <div className="text-xs leading-tight" style={{ color: 'var(--desk-muted)' }}>已记录天数</div>
            <div className="text-base sm:text-lg font-bold tabular-nums leading-tight mt-0.5">{recordedDays} 天</div>
          </div>
        </div>
      </div>
    </section>
  );
}
