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
  const maxMin = Math.max(30, ...days.map((d) => d.totalMinutes || 0));
  const activeHover = hoveredIdx !== null ? days[hoveredIdx] : null;

  // Build conic-gradient for the Pie/Donut chart
  const pieData = useMemo(() => {
    const total = breakdown.reduce((s, x) => s + Number(x.minutes || 0), 0);
    if (total <= 0) return { total: 0, items: [], gradient: '' };
    let acc = 0;
    const segments = [];
    const items = breakdown.slice(0, 6).map((item, i) => {
      const color = PIE_COLORS[i % PIE_COLORS.length];
      const pct = Math.max(1, Math.round((item.minutes / total) * 100));
      const start = acc;
      const end = i === Math.min(breakdown.length, 6) - 1 ? 100 : Math.min(100, acc + (item.minutes / total) * 100);
      acc = end;
      segments.push(`${color} ${start.toFixed(1)}% ${end.toFixed(1)}%`);
      return { ...item, color, pct };
    });
    return {
      total,
      items,
      gradient: `conic-gradient(${segments.join(', ')})`,
    };
  }, [breakdown]);

  return (
    <div className="h-full flex flex-col gap-2 min-h-0">
      {/* Top Half: 7-Day Daily Study Bar Chart */}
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

        <div className="flex-1 min-h-[54px] flex items-end justify-between gap-1.5 px-0.5 pt-1">
          {days.map((d, idx) => {
            const pct = d.totalMinutes > 0 ? Math.max(12, Math.round((d.totalMinutes / maxMin) * 100)) : 5;
            const isHovered = hoveredIdx === idx;
            return (
              <div
                key={d.date}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                className="flex-1 h-full flex flex-col items-center justify-end gap-0.5 cursor-pointer"
                title={`${d.shortDate}：专注 ${d.focusMinutes}m · 课程 ${d.courseMinutes}m · 英语 ${d.englishMinutes}m`}
              >
                <span
                  className="text-[9px] font-semibold tabular-nums leading-none"
                  style={{
                    color: d.isToday || isHovered ? 'var(--desk-accent-strong)' : 'var(--desk-muted)',
                    opacity: d.totalMinutes > 0 || isHovered ? 1 : 0.45,
                  }}
                >
                  {d.totalMinutes > 0 ? formatStudyMin(d.totalMinutes) : '0'}
                </span>
                <div
                  className="w-full max-w-[24px] flex-1 flex items-end rounded-md overflow-hidden p-[1.5px]"
                  style={{ backgroundColor: 'var(--desk-card-soft)' }}
                >
                  <div
                    className="w-full rounded transition-all duration-300"
                    style={{
                      height: `${pct}%`,
                      backgroundColor: d.totalMinutes === 0
                        ? 'var(--desk-border)'
                        : d.isToday || isHovered
                          ? 'var(--desk-accent)'
                          : 'var(--desk-accent-soft)',
                      border: d.totalMinutes > 0 && !d.isToday && !isHovered ? '1px solid var(--desk-accent)' : 'none',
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

      {/* Bottom Half: 7-Day Focus Category Pie / Donut Chart */}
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
            {/* Donut Pie */}
            <div
              className="w-[72px] h-[72px] rounded-full shrink-0 flex items-center justify-center shadow-inner"
              style={{ background: pieData.gradient }}
              title={pieData.items.map((x) => `${x.label}: ${formatStudyMin(x.minutes)} (${x.pct}%)`).join('\n')}
            >
              <div
                className="w-[42px] h-[42px] rounded-full flex flex-col items-center justify-center leading-tight"
                style={{ backgroundColor: 'var(--desk-card)' }}
              >
                <span className="text-[10px] font-bold tabular-nums" style={{ color: 'var(--desk-text)' }}>
                  {formatStudyMin(pieData.total)}
                </span>
                <span className="text-[8px]" style={{ color: 'var(--desk-muted)' }}>总计</span>
              </div>
            </div>

            {/* Category Legend (Duration + Percentage) */}
            <div className="flex-1 min-w-0 max-h-[82px] overflow-y-auto desk-scrollbar space-y-1 pr-0.5">
              {pieData.items.map((item) => (
                <div key={item.label} className="flex items-center justify-between gap-1.5 text-[10px]">
                  <span className="flex items-center gap-1.5 min-w-0">
                    <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: item.color }} />
                    <span className="truncate font-medium" style={{ color: 'var(--desk-text)' }}>{item.label}</span>
                  </span>
                  <span className="tabular-nums shrink-0" style={{ color: 'var(--desk-muted)' }}>
                    {formatStudyMin(item.minutes)} · <strong style={{ color: 'var(--desk-text)' }}>{item.pct}%</strong>
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
