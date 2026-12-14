import React, { useState } from 'react';
import { Pencil, Check } from 'lucide-react';

export default function HeroBanner({ theme = 'matcha', quote, onSaveQuote, weeklyRate, weeklyDone, weeklyTotal, todayDone, todayTotal, recordedDays }) {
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
      className="desk-card desk-hero relative rounded-2xl overflow-hidden border shrink-0"
      style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-banner-sky)' }}
    >
      {/* Theme-specific Hero Artwork */}
      {theme === 'cyber' ? (
        <svg className="absolute inset-0 w-full h-full object-cover pointer-events-none" viewBox="0 0 1200 180" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <defs>
            <pattern id="cyberGrid" width="32" height="32" patternUnits="userSpaceOnUse">
              <path d="M 32 0 L 0 0 0 32" fill="none" stroke="#22d3ee" strokeWidth="0.6" opacity="0.22" />
            </pattern>
          </defs>
          <rect width="1200" height="180" fill="#071022" />
          <rect width="1200" height="180" fill="url(#cyberGrid)" />
          <circle cx="960" cy="90" r="78" fill="none" stroke="#22d3ee" strokeWidth="1" strokeDasharray="6 4" opacity="0.38" />
          <circle cx="960" cy="90" r="48" fill="none" stroke="#f43f5e" strokeWidth="1" opacity="0.32" />
          <line x1="0" y1="150" x2="1200" y2="150" stroke="#22d3ee" strokeWidth="1.5" opacity="0.45" />
          <polygon points="360,150 420,90 480,150" fill="none" stroke="#22d3ee" strokeWidth="1" opacity="0.22" />
        </svg>
      ) : theme === 'retro' ? (
        <svg className="absolute inset-0 w-full h-full object-cover pointer-events-none" viewBox="0 0 1200 180" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <rect width="1200" height="180" fill="#fef08a" />
          <circle cx="520" cy="64" r="44" fill="#fb923c" stroke="#111" strokeWidth="3" />
          <path d="M0,145 L320,85 L620,145 L910,75 L1200,135 L1200,180 L0,180 Z" fill="#fde047" stroke="#111" strokeWidth="3" />
          <rect x="38" y="24" width="24" height="24" fill="#4ade80" stroke="#111" strokeWidth="2.5" />
          <rect x="74" y="34" width="14" height="14" fill="#60a5fa" stroke="#111" strokeWidth="2.5" />
        </svg>
      ) : theme === 'aurora' ? (
        <svg className="absolute inset-0 w-full h-full object-cover pointer-events-none" viewBox="0 0 1200 180" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <defs>
            <linearGradient id="aur1" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#a5b4fc" stopOpacity="0.45" />
              <stop offset="50%" stopColor="#6ee7b7" stopOpacity="0.4" />
              <stop offset="100%" stopColor="#f9a8d4" stopOpacity="0.45" />
            </linearGradient>
          </defs>
          <rect width="1200" height="180" fill="url(#aur1)" />
          <path d="M0,115 C240,35 480,175 780,75 C980,15 1100,95 1200,60 L1200,180 L0,180 Z" fill="#ffffff" opacity="0.28" />
          <circle cx="440" cy="48" r="3" fill="#fff" opacity="0.8" />
          <circle cx="515" cy="72" r="2" fill="#fff" opacity="0.7" />
          <circle cx="670" cy="36" r="2.5" fill="#fff" opacity="0.8" />
        </svg>
      ) : (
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
            <circle cx="270" cy="90" r="5.5" fill={theme === 'ink' ? '#b83b32' : '#f7d6d0'} /><circle cx="270" cy="90" r="2" fill="#d97b72" />
            <circle cx="305" cy="58" r="6.5" fill={theme === 'ink' ? '#c84b42' : '#fbe4df'} /><circle cx="305" cy="58" r="2.2" fill="#d97b72" />
            <circle cx="425" cy="64" r="5" fill={theme === 'ink' ? '#b83b32' : '#f7d6d0'} /><circle cx="425" cy="64" r="1.8" fill="#d97b72" />
            <circle cx="510" cy="46" r="4.8" fill={theme === 'ink' ? '#c84b42' : '#fbe4df'} /><circle cx="510" cy="46" r="1.7" fill="#d97b72" />
          </g>
          <g style={{ fill: 'var(--desk-accent-strong)', opacity: 0.2 }}>
            <polygon points="880,154 892,114 904,154" />
            <polygon points="900,156 910,124 920,156" />
            <polygon points="1080,152 1094,106 1108,152" />
          </g>
        </svg>
      )}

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
