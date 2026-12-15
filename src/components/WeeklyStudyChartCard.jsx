import React, { useMemo, useState } from 'react';
import { BarChart3, PieChart, Timer } from 'lucide-react';

const PIE_COLORS = [
  '#6366f1', // indigo
  '#10b981', // emerald
  '#f59e0b', // amber
  '#ec4899', // pink
  '#06b6d4', // cyan
  '#8b5cf6', // violet
  '#f97316', // orange
];

const DAILY_GOAL_MIN = 60;

function formatStudyMin(mins = 0) {
  const m = Math.round(Number(mins || 0));
  if (m >= 60) {
    const h = Math.floor(m / 60);
    const rem = m % 60;
    return rem > 0 ? `${h}h${rem}m` : `${h}h`;
  }
  return `${m}m`;
}

export default function WeeklyStudyChartCard({
  trend = [],
  breakdown = [],
  onGoFocus,
}) {
  const [hoveredIdx, setHoveredIdx] = useState(null);
  const [hoveredSlice, setHoveredSlice] = useState(null);

  const days = trend.length === 7
    ? trend
    : Array.from({ length: 7 }, (_, i) => ({
        date: `day-${i}`,
        shortDate: '--',
        weekday: ['一', '二', '三', '四', '五', '六', '日'][i],
        totalMinutes: 0,
        focusMinutes: 0,
        courseMinutes: 0,
        englishMinutes: 0,
        isToday: i === 6,
      }));

  const totalWeekMin = days.reduce((s, d) => s + (d.totalMinutes || 0), 0);
  const avgMin = Math.round(totalWeekMin / 7);
  const maxMin = Math.max(DAILY_GOAL_MIN, ...days.map((d) => d.totalMinutes || 0));
  const goalLineBottomPct = Math.min(92, Math.round((DAILY_GOAL_MIN / maxMin) * 100));
  const activeHover = hoveredIdx !== null ? days[hoveredIdx] : null;

  // #16 Interactive SVG Donut Arcs
  const pieData = useMemo(() => {
    const total = breakdown.reduce((s, x) => s + Number(x.minutes || 0), 0);
    if (total <= 0) return { total: 0, items: [] };
    const radius = 31;
    const circumference = 2 * Math.PI * radius;
    let offsetAcc = 0;
    const items = breakdown.slice(0, 6).map((item, i) => {
      const color = PIE_COLORS[i % PIE_COLORS.length];
      const frac = item.minutes / total;
      const pct = Math.max(1, Math.round(frac * 100));
      const dashLen = Math.max(2, frac * circumference);
      const dashOffset = -offsetAcc;
      offsetAcc += frac * circumference;
      return { ...item, color, pct, dashLen, dashOffset, circumference, radius };
    });
    return { total, items };
  }, [breakdown]);

  const activePieItem = hoveredSlice !== null ? pieData.items[hoveredSlice] : null;

  return (
    <div className="h-full flex flex-col gap-2 min-h-0">
      {/* Top Half: #15 7-Day Gradient Bar Chart + 60m Dashed Goal Line + Star Badge */}
      <div className="desk-card rounded-2xl p-2.5 flex flex-col justify-between gap-1.5 flex-[1.08] min-h-0">
        <div className="flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <BarChart3 className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--desk-accent-strong)' }} />
            <h2 className="text-xs font-semibold truncate">近一周学习时长</h2>
          </div>
          <div className="flex items-center gap-1.5 shrink-0 text-[10px]">
            <span
              className="px-1.5 py-0.5 rounded-full font-semibold tabular-nums"
              style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}
            >
              共 {formatStudyMin(totalWeekMin)}
            </span>
            <span className="tabular-nums hidden sm:inline" style={{ color: 'var(--desk-muted)' }}>
              日均 {avgMin}m
            </span>
          </div>
        </div>

        <div className="flex-1 min-h-[58px] relative flex items-end justify-between gap-1.5 px-0.5 pt-2">
          {/* Dashed Daily Goal Line (60m) */}
          <div
            className="absolute left-0 right-0 pointer-events-none flex items-center"
            style={{ bottom: `calc(${goalLineBottomPct}% * 0.72 + 12px)` }}
          >
            <div className="w-full border-t border-dashed opacity-45" style={{ borderColor: 'var(--desk-accent-strong)' }} />
            <span className="text-[8px] font-mono px-1 rounded shrink-0 opacity-70" style={{ color: 'var(--desk-accent-strong)', backgroundColor: 'var(--desk-card)' }}>
              60m
            </span>
          </div>

          {days.map((d, idx) => {
            const pct = d.totalMinutes > 0 ? Math.max(12, Math.round((d.totalMinutes / maxMin) * 100)) : 5;
            const reachedGoal = d.totalMinutes >= DAILY_GOAL_MIN;
            const isHovered = hoveredIdx === idx;
            return (
              <div
                key={d.date}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                className="flex-1 h-full flex flex-col items-center justify-end gap-0.5 cursor-pointer relative z-10"
                title={`${d.shortDate}：专注 ${d.focusMinutes}m · 课程 ${d.courseMinutes}m · 英语 ${d.englishMinutes}m`}
              >
                <span
                  className="text-[9px] font-semibold tabular-nums leading-none flex items-center gap-0.5"
                  style={{
                    color: reachedGoal ? '#d97706' : d.isToday || isHovered ? 'var(--desk-accent-strong)' : 'var(--desk-muted)',
                    opacity: d.totalMinutes > 0 || isHovered ? 1 : 0.45,
                  }}
                >
                  {reachedGoal && <span className="text-[8px]">★</span>}
                  <span>{d.totalMinutes > 0 ? formatStudyMin(d.totalMinutes) : '0'}</span>
                </span>
                <div
                  className="w-full max-w-[24px] flex-1 flex items-end rounded-md overflow-hidden p-[1.5px]"
                  style={{ backgroundColor: 'var(--desk-card-soft)' }}
                >
                  <div
                    className="w-full rounded transition-all duration-300"
                    style={{
                      height: `${pct}%`,
                      background: d.totalMinutes === 0
                        ? 'var(--desk-border)'
                        : d.isToday || isHovered
                          ? 'linear-gradient(to top, var(--desk-accent-strong), var(--desk-accent))'
                          : 'linear-gradient(to top, color-mix(in srgb, var(--desk-accent) 55%, transparent), var(--desk-accent-soft))',
                      boxShadow: d.totalMinutes > 0 && (d.isToday || isHovered) ? '0 2px 8px -2px var(--desk-accent)' : 'none',
                    }}
                  />
                </div>
                <span
                  className="text-[9px] font-medium leading-none"
                  style={{ color: d.isToday ? 'var(--desk-accent-strong)' : 'var(--desk-muted)' }}
                >
                  {d.isToday ? '今' : d.weekday.replace('周', '')}
                </span>
              </div>
            );
          })}
        </div>

        {activeHover && (
          <div className="text-[9px] tabular-nums truncate text-center" style={{ color: 'var(--desk-accent-strong)' }}>
            {activeHover.shortDate}：专注 {activeHover.focusMinutes}m · 课程 {activeHover.courseMinutes}m · 英语 {activeHover.englishMinutes}m
          </div>
        )}
      </div>

      {/* Bottom Half: #16 Interactive SVG Donut Pie Chart */}
      <div className="desk-card rounded-2xl p-2.5 flex flex-col justify-between gap-1.5 flex-[0.92] min-h-0">
        <div className="flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <PieChart className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--desk-accent-strong)' }} />
            <h2 className="text-xs font-semibold truncate">近一周各项专注占比</h2>
          </div>
          {onGoFocus && (
            <button
              type="button"
              onClick={onGoFocus}
              className="inline-flex items-center gap-0.5 text-[10px] font-semibold cursor-pointer hover:underline shrink-0"
              style={{ color: 'var(--desk-accent-strong)' }}
            >
              <Timer className="w-3 h-3" /> 去专注
            </button>
          )}
        </div>

        {pieData.total === 0 ? (
          <div className="flex-1 flex items-center justify-center gap-3 px-2">
            <div
              className="w-16 h-16 rounded-full flex items-center justify-center shrink-0"
              style={{ border: '6px dashed var(--desk-border)' }}
            >
              <span className="text-[10px] tabular-nums" style={{ color: 'var(--desk-muted)' }}>0m</span>
            </div>
            <div className="text-[11px] space-y-0.5" style={{ color: 'var(--desk-muted)' }}>
              <div className="font-medium" style={{ color: 'var(--desk-text)' }}>近 7 天暂无专注分布</div>
              <div className="text-[10px]">完成番茄专注、看课或背词后自动生成饼图</div>
            </div>
          </div>
        ) : (
          <div className="flex-1 min-h-0 flex items-center gap-3 px-1">
            {/* Interactive SVG Donut */}
            <div className="relative w-[80px] h-[80px] shrink-0 flex items-center justify-center">
              <svg viewBox="0 0 88 88" className="w-full h-full -rotate-90 overflow-visible">
                <circle cx="44" cy="44" r="31" fill="none" stroke="var(--desk-card-soft)" strokeWidth="12" />
                {pieData.items.map((item, idx) => {
                  const isHov = hoveredSlice === idx;
                  return (
                    <circle
                      key={item.label}
                      cx="44"
                      cy="44"
                      r={item.radius}
                      fill="none"
                      stroke={item.color}
                      strokeWidth={isHov ? 15 : 12}
                      strokeDasharray={`${item.dashLen} ${item.circumference}`}
                      strokeDashoffset={item.dashOffset}
                      strokeLinecap="butt"
                      onMouseEnter={() => setHoveredSlice(idx)}
                      onMouseLeave={() => setHoveredSlice(null)}
                      className="cursor-pointer transition-all duration-200"
                      style={{
                        opacity: hoveredSlice !== null && !isHov ? 0.45 : 1,
                        filter: isHov ? `drop-shadow(0 0 5px ${item.color})` : 'none',
                      }}
                    />
                  );
                })}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-center px-1 leading-tight">
                <span className="text-[10px] font-bold font-mono tabular-nums" style={{ color: activePieItem ? activePieItem.color : 'var(--desk-text)' }}>
                  {activePieItem ? `${activePieItem.pct}%` : formatStudyMin(pieData.total)}
                </span>
                <span className="text-[8px] truncate max-w-[44px]" style={{ color: 'var(--desk-muted)' }}>
                  {activePieItem ? activePieItem.label : '总计'}
                </span>
              </div>
            </div>

            {/* Interactive Category Legend */}
            <div className="flex-1 min-w-0 max-h-[84px] overflow-y-auto desk-scrollbar space-y-1 pr-0.5">
              {pieData.items.map((item, idx) => {
                const isHov = hoveredSlice === idx;
                return (
                  <div
                    key={item.label}
                    onMouseEnter={() => setHoveredSlice(idx)}
                    onMouseLeave={() => setHoveredSlice(null)}
                    className="flex items-center justify-between gap-1.5 text-[10px] px-1.5 py-0.5 rounded-lg cursor-pointer transition"
                    style={isHov ? { backgroundColor: 'var(--desk-accent-soft)' } : undefined}
                  >
                    <span className="flex items-center gap-1.5 min-w-0">
                      <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: item.color }} />
                      <span className="truncate font-medium" style={{ color: 'var(--desk-text)' }}>{item.label}</span>
                    </span>
                    <span className="tabular-nums shrink-0" style={{ color: 'var(--desk-muted)' }}>
                      {formatStudyMin(item.minutes)} · <strong style={{ color: 'var(--desk-text)' }}>{item.pct}%</strong>
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
