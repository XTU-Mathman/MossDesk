import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export default function HeatmapCard({ heatmap, today, onShiftMonth }) {
  const { year, month, days } = heatmap;
  const firstDayJs = new Date(year, month - 1, 1).getDay();
  const offset = firstDayJs === 0 ? 6 : firstDayJs - 1;
  const daysInMonth = new Date(year, month, 0).getDate();

  const todayY = Number(today.slice(0, 4));
  const todayM = Number(today.slice(5, 7));
  const todayD = Number(today.slice(8, 10));

  return (
    <div className="desk-card rounded-2xl p-3 flex flex-col justify-between gap-1.5 h-full">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-xs font-semibold">月执行热力图</h2>
          <div className="flex items-center gap-0.5 text-xs" style={{ color: 'var(--desk-muted)' }}>
            <button type="button" onClick={() => onShiftMonth(-1)} className="p-0.5 rounded hover:opacity-75 cursor-pointer">
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <span className="tabular-nums font-medium">{year}年{month}月</span>
            <button type="button" onClick={() => onShiftMonth(1)} className="p-0.5 rounded hover:opacity-75 cursor-pointer">
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1 text-xs" style={{ color: 'var(--desk-muted)' }}>
          <span>少</span>
          {[0, 1, 2, 3, 4].map((lv) => (
            <span key={lv} className="w-2.5 h-2.5 rounded" style={{ backgroundColor: `var(--desk-heat-${lv})` }} />
          ))}
          <span>多</span>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center text-xs font-medium leading-none" style={{ color: 'var(--desk-muted)' }}>
        {['一', '二', '三', '四', '五', '六', '日'].map((w) => <div key={w}>{w}</div>)}
      </div>

      <div className="grid grid-cols-7 gap-1 flex-1 items-center">
        {Array.from({ length: offset }).map((_, i) => <div key={`sp-${i}`} />)}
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
              title={`${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}：完成 ${stat.done} / 总计 ${stat.total} 项任务`}
              className="h-6 rounded-md flex items-center justify-center text-xs font-medium transition cursor-default"
              style={{
                backgroundColor: `var(--desk-heat-${level})`,
                border: isToday ? '2px solid var(--desk-accent-strong)' : '1px solid transparent',
                color: level >= 3 ? 'var(--desk-accent-fg)' : 'var(--desk-text)',
              }}
            >
              {d}
            </div>
          );
        })}
      </div>
    </div>
  );
}
