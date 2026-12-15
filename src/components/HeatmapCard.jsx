import React from 'react';
import { ChevronLeft, ChevronRight, Flame } from 'lucide-react';

export default function HeatmapCard({ heatmap, today, onShiftMonth, compact = false }) {
  const { year, month, days } = heatmap;
  const firstDayJs = new Date(year, month - 1, 1).getDay();
  const offset = firstDayJs === 0 ? 6 : firstDayJs - 1;
  const daysInMonth = new Date(year, month, 0).getDate();
  const totalSlots = offset + daysInMonth;
  const rowCount = Math.ceil(totalSlots / 7);
  const trailing = rowCount * 7 - totalSlots;

  const todayY = Number(today.slice(0, 4));
  const todayM = Number(today.slice(5, 7));
  const todayD = Number(today.slice(8, 10));

  const activeDaysCount = Object.values(days || {}).filter((s) => (s?.done || 0) > 0).length;

  return (
    <div className={`desk-card rounded-2xl ${compact ? 'p-2.5 gap-1.5' : 'p-3 gap-2'} flex flex-col h-full overflow-hidden`}>
      {/* Header */}
      <div className="flex items-center justify-between gap-1.5 shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <h2 className="text-xs font-semibold shrink-0">月执行热力图</h2>
          <div className="flex items-center gap-0.5 text-[11px] shrink-0" style={{ color: 'var(--desk-muted)' }}>
            <button type="button" onClick={() => onShiftMonth(-1)} className="p-0.5 rounded hover:opacity-75 cursor-pointer">
              <ChevronLeft className="w-3 h-3" />
            </button>
            <span className="tabular-nums font-medium">{year}年{month}月</span>
            <button type="button" onClick={() => onShiftMonth(1)} className="p-0.5 rounded hover:opacity-75 cursor-pointer">
              <ChevronRight className="w-3 h-3" />
            </button>
          </div>
          {activeDaysCount > 0 && (
            <span
              className="hidden sm:inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded-full text-[9px] font-semibold tabular-nums shrink-0"
              style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}
            >
              <Flame className="w-2.5 h-2.5" /> {activeDaysCount}天
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 text-[10px] shrink-0" style={{ color: 'var(--desk-muted)' }}>
          <span>少</span>
          {[0, 1, 2, 3, 4].map((lv) => (
            <span
              key={lv}
              className="w-2.5 h-2.5 rounded-[4px]"
              style={{
                backgroundColor: `var(--desk-heat-${lv})`,
                border: lv === 0 ? '1px solid var(--desk-border)' : 'none',
              }}
            />
          ))}
          <span>多</span>
        </div>
      </div>

      {/* Weekday Labels */}
      <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-semibold leading-none shrink-0" style={{ color: 'var(--desk-muted)' }}>
        {['一', '二', '三', '四', '五', '六', '日'].map((w) => <div key={w}>{w}</div>)}
      </div>

      {/* Full-Height Tactile Tile Grid (No wasted vertical gaps!) */}
      <div
        className="grid grid-cols-7 gap-1 flex-1 min-h-0"
        style={{ gridTemplateRows: `repeat(${rowCount}, minmax(0, 1fr))` }}
      >
        {Array.from({ length: offset }).map((_, i) => (
          <div
            key={`sp-${i}`}
            className="rounded-lg opacity-30"
            style={{ backgroundColor: 'var(--desk-card-soft)' }}
          />
        ))}
        {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((d) => {
          const stat = days?.[d] || { done: 0, total: 0 };
          let level = 0;
          if (stat.done >= 5) level = 4;
          else if (stat.done === 4) level = 3;
          else if (stat.done >= 2) level = 2;
          else if (stat.done === 1) level = 1;

          const isToday = year === todayY && month === todayM && d === todayD;
          return (
            <div
              key={d}
              title={`${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}：完成 ${stat.done} / 总计 ${stat.total} 项`}
              className="w-full h-full min-h-[20px] rounded-lg flex items-center justify-center text-[11px] font-semibold tabular-nums transition-transform hover:scale-[1.05] cursor-default relative"
              style={{
                backgroundColor: level === 0 && isToday ? 'var(--desk-accent-soft)' : `var(--desk-heat-${level})`,
                border: isToday
                  ? '1.5px solid var(--desk-accent-strong)'
                  : level === 0
                    ? '1px solid var(--desk-border)'
                    : '1px solid transparent',
                color: level >= 3
                  ? 'var(--desk-accent-fg)'
                  : isToday
                    ? 'var(--desk-accent-strong)'
                    : level > 0
                      ? 'var(--desk-text)'
                      : 'var(--desk-muted)',
              }}
            >
              <span>{d}</span>
              {stat.done > 0 && !compact && (
                <span
                  className="absolute bottom-0.5 w-1 h-1 rounded-full"
                  style={{ backgroundColor: level >= 3 ? 'var(--desk-accent-fg)' : 'var(--desk-accent-strong)' }}
                />
              )}
            </div>
          );
        })}
        {Array.from({ length: trailing }).map((_, i) => (
          <div
            key={`tr-${i}`}
            className="rounded-lg opacity-30"
            style={{ backgroundColor: 'var(--desk-card-soft)' }}
          />
        ))}
      </div>
    </div>
  );
}
