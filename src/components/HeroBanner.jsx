import React, { useMemo, useState } from 'react';
import { Pencil, Check, RefreshCw } from 'lucide-react';
import AnimatedNumber from './AnimatedNumber.jsx';

const DEFAULT_LEGACY_QUOTE = '坚冰还盖着北海的时候，我看见了怒放的梅花';

const MAO_DAILY_QUOTES = [
  { text: '世上无难事，只要肯登攀。', source: '《水调歌头·重上井冈山》' },
  { text: '没有调查，没有发言权。', source: '《反对本本主义》' },
  { text: '星星之火，可以燎原。', source: '《星星之火，可以燎原》' },
  { text: '实践、认识、再实践、再认识，这种形式，循环往复以至无穷。', source: '《实践论》' },
  { text: '外因是变化的条件，内因是变化的根据，外因通过内因而起作用。', source: '《矛盾论》' },
  { text: '战略上要藐视敌人，战术上要重视敌人。', source: '《毛泽东选集》' },
  { text: '前途是光明的，道路是曲折的。', source: '《关于重庆谈判》' },
  { text: '我们的同志在困难的时候，要看到成绩，要看到光明，要提高我们的勇气。', source: '《为人民服务》' },
  { text: '一万年太久，只争朝夕。', source: '《满江红·和郭沫若同志》' },
  { text: '多少事，从来急；天地转，光阴迫。', source: '《满江红·和郭沫若同志》' },
  { text: '踏遍青山人未老，风景这边独好。', source: '《清平乐·会昌》' },
  { text: '自信人生二百年，会当水击三千里。', source: '《七古·残句》' },
  { text: '文明其精神，野蛮其体魄。', source: '《体育之研究》' },
  { text: '下定决心，不怕牺牲，排除万难，去争取胜利。', source: '《愚公移山》' },
  { text: '读书是学习，使用也是学习，而且是更重要的学习。', source: '《中国革命战争的战略问题》' },
  { text: '在战略上我们要藐视一切敌人，在战术上我们要重视一切敌人。', source: '《论持久战》' },
  { text: '发扬勇敢战斗、不怕牺牲、不怕疲劳和连续作战的作风。', source: '《目前形势和我们的任务》' },
  { text: '不管风吹浪打，胜似闲庭信步。', source: '《水调歌头·游泳》' },
  { text: '牢骚太盛防肠断，风物长宜放眼量。', source: '《七律·和柳亚子先生》' },
  { text: '虚心使人进步，骄傲使人落后，我们应当永远记住这个真理。', source: '《中国共产党第八次全国代表大会开幕词》' },
  { text: '世界是你们的，也是我们的，但是归根结底是你们的。', source: '1957年莫斯科大学讲话' },
  { text: '自己动手，丰衣足食。', source: '《开展根据地的减租、生产和拥政爱民运动》' },
  { text: '凡是敌人反对的，我们就要拥护；凡是敌人拥护的，我们就要反对。', source: '《和中央社、扫荡报、新民报三记者的谈话》' },
  { text: '务必使同志们继续地保持谦虚、谨慎、不骄、不躁的作风，务必使同志们继续地保持艰苦奋斗的作风。', source: '《在中国共产党第七届中央委员会第二次全体会议上的报告》' },
  { text: '研究任何过程，如果是存在着两个以上矛盾的复杂过程的话，就要用全力找出它的主要矛盾。', source: '《矛盾论》' },
  { text: '实事求是：实事就是客观存在着的一切事物，是就是客观事物的内部联系，求就是我们去研究。', source: '《改造我们的学习》' },
  { text: '要奋斗就会有牺牲，死人的事是经常发生的。但是我们想到人民的利益，想到大多数人民的痛苦，我们为人民而死，就是死得其所。', source: '《为人民服务》' },
  { text: '与天奋斗，其乐无穷！与地奋斗，其乐无穷！与人奋斗，其乐无穷！', source: '《奋斗自勉》' },
  { text: '雄关漫道真如铁，而今迈步从头越。', source: '《忆秦娥·娄山关》' },
  { text: '待到山花烂漫时，她在丛中笑。', source: '《卜算子·咏梅》' },
  { text: '今日长缨在手，何时缚住苍龙？', source: '《清平乐·六盘山》' },
  { text: '恰同学少年，风华正茂；书生意气，挥斥方遒。', source: '《沁园春·长沙》' },
];

function getDailyQuoteIndex(dateStr = '') {
  const s = String(dateStr || new Date().toISOString().slice(0, 10));
  let h = 0;
  for (let i = 0; i < s.length; i++) {
    h = (h * 37 + s.charCodeAt(i)) >>> 0;
  }
  return h % MAO_DAILY_QUOTES.length;
}

export default function HeroBanner({ theme = 'matcha', today = '', quote, onSaveQuote, weeklyRate, weeklyDone, weeklyTotal, todayDone, todayTotal, recordedDays }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [offset, setOffset] = useState(0);

  const hasCustomQuote = Boolean(quote && quote.trim() && quote.trim() !== DEFAULT_LEGACY_QUOTE);
  const dailyIdx = useMemo(() => getDailyQuoteIndex(today), [today]);
  const currentMao = MAO_DAILY_QUOTES[(dailyIdx + offset) % MAO_DAILY_QUOTES.length];
  const displayQuote = hasCustomQuote ? quote : currentMao.text;
  const displaySource = hasCustomQuote ? '' : `—— 毛泽东 ${currentMao.source}`;

  const startEdit = () => {
    setDraft(hasCustomQuote ? quote : currentMao.text);
    setEditing(true);
  };

  const commit = () => {
    const cleaned = draft.trim();
    if (!cleaned) {
      // Clear custom override to resume daily Mao quote push
      onSaveQuote('');
    } else if (cleaned !== quote) {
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
          <circle className="hero-float" cx="960" cy="90" r="78" fill="none" stroke="#22d3ee" strokeWidth="1" strokeDasharray="6 4" opacity="0.38" />
          <circle className="hero-float" cx="960" cy="90" r="48" fill="none" stroke="#f43f5e" strokeWidth="1" opacity="0.32" />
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
          <path className="hero-drift" d="M0,115 C240,35 480,175 780,75 C980,15 1100,95 1200,60 L1200,180 L0,180 Z" fill="#ffffff" opacity="0.28" />
          <circle className="hero-float" cx="440" cy="48" r="3" fill="#fff" opacity="0.8" />
          <circle className="hero-float" cx="515" cy="72" r="2" fill="#fff" opacity="0.7" />
          <circle className="hero-float" cx="670" cy="36" r="2.5" fill="#fff" opacity="0.8" />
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
          <path className="hero-drift" d="M0,148 C260,108 500,158 760,122 C960,92 1090,134 1200,118 L1200,180 L0,180 Z" style={{ fill: 'var(--desk-banner-hill2)', opacity: 0.72 }} />
          <path d="M0,165 C320,138 610,170 920,144 C1060,132 1140,148 1200,140 L1200,180 L0,180 Z" style={{ fill: 'var(--desk-banner-hill3)', opacity: 0.55 }} />
          <circle className="hero-float" cx="480" cy="56" r="46" fill="#ffffff" opacity="0.28" />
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
            <div className="group flex flex-col gap-0.5">
              <div className="flex items-center gap-2">
                <h1
                  onClick={() => { if (!hasCustomQuote) setOffset((o) => o + 1); else startEdit(); }}
                  className="text-base sm:text-lg font-bold tracking-tight cursor-pointer hover:opacity-80 transition truncate"
                  title={hasCustomQuote ? '点击编辑座右铭（清空可恢复每日毛选语录推送）' : '每日毛泽东语录 / 毛选 / 诗词推送（点击换一句）'}
                >
                  {displayQuote}
                </h1>
                {!hasCustomQuote && (
                  <button
                    type="button"
                    onClick={() => setOffset((o) => o + 1)}
                    className="opacity-0 group-hover:opacity-100 p-1 rounded-lg transition cursor-pointer shrink-0"
                    style={{ color: 'var(--desk-muted)' }}
                    title="换一句毛选语录"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={startEdit}
                  className="opacity-0 group-hover:opacity-100 p-1 rounded-lg transition cursor-pointer shrink-0"
                  style={{ color: 'var(--desk-muted)' }}
                  title="自定义固定座右铭（清空恢复每日推送）"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
              </div>
              {displaySource && (
                <div className="text-[11px] font-medium truncate" style={{ color: 'var(--desk-muted)' }}>
                  {displaySource}
                </div>
              )}
            </div>
          )}
        </div>

        {/* 4 Compact Frosted KPI Cards (#7 Animated Monospace Metrics) */}
        <div className="grid grid-cols-4 gap-2 shrink-0">
          <div className="desk-glass rounded-xl px-3 py-1.5 min-w-[92px]">
            <div className="text-[11px] leading-tight" style={{ color: 'var(--desk-muted)' }}>本周执行率</div>
            <div
              className="text-base sm:text-lg font-bold font-mono tabular-nums leading-tight mt-0.5"
              style={{ color: weeklyRate >= 80 ? 'var(--desk-green-text)' : weeklyRate >= 40 ? 'var(--desk-accent-strong)' : 'var(--desk-text)' }}
            >
              <AnimatedNumber value={weeklyRate} />%
            </div>
          </div>
          <div className="desk-glass rounded-xl px-3 py-1.5 min-w-[92px]">
            <div className="text-[11px] leading-tight" style={{ color: 'var(--desk-muted)' }}>已完成任务</div>
            <div className="text-base sm:text-lg font-bold font-mono tabular-nums leading-tight mt-0.5">
              <AnimatedNumber value={weeklyDone} />
              <span className="text-xs font-normal opacity-55">/{weeklyTotal}</span>
            </div>
          </div>
          <div className="desk-glass rounded-xl px-3 py-1.5 min-w-[92px]">
            <div className="text-[11px] leading-tight" style={{ color: 'var(--desk-muted)' }}>今日完成</div>
            <div className="text-base sm:text-lg font-bold font-mono tabular-nums leading-tight mt-0.5">
              <AnimatedNumber value={todayDone} />
              <span className="text-xs font-normal opacity-55">/{todayTotal}</span>
            </div>
          </div>
          <div className="desk-glass rounded-xl px-3 py-1.5 min-w-[92px]">
            <div className="text-[11px] leading-tight" style={{ color: 'var(--desk-muted)' }}>已记录天数</div>
            <div className="text-base sm:text-lg font-bold font-mono tabular-nums leading-tight mt-0.5">
              <AnimatedNumber value={recordedDays} />
              <span className="text-xs font-normal ml-0.5 opacity-70">天</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
