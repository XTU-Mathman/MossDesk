import React, { useMemo, useRef, useState } from 'react';

/**
 * Lightweight zero-dependency windowing list for keeping large datasets (500–5,000+ rows) at 60fps.
 * Falls back to normal flow when items.length <= threshold so small lists stay crisp and auto-sized.
 */
export default function VirtualList({
  items = [],
  rowHeight = 64,
  overscan = 5,
  threshold = 30,
  className = '',
  containerClassName = '',
  itemGap = 8,
  getKey = (item, idx) => item?.id ?? idx,
  renderItem,
}) {
  const scrollerRef = useRef(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportH, setViewportH] = useState(520);

  const stride = rowHeight + itemGap;
  const useVirtual = items.length > threshold;

  const { startIdx, endIdx, totalHeight } = useMemo(() => {
    if (!useVirtual) {
      return { startIdx: 0, endIdx: items.length, totalHeight: 0 };
    }
    const start = Math.max(0, Math.floor(scrollTop / stride) - overscan);
    const visibleCount = Math.ceil(viewportH / stride) + overscan * 2;
    const end = Math.min(items.length, start + visibleCount);
    return { startIdx: start, endIdx: end, totalHeight: items.length * stride - itemGap };
  }, [useVirtual, items.length, scrollTop, viewportH, stride, overscan, itemGap]);

  if (!useVirtual) {
    return (
      <div className={containerClassName} style={{ display: 'flex', flexDirection: 'column', gap: `${itemGap}px` }}>
        {items.map((item, idx) => (
          <React.Fragment key={getKey(item, idx)}>{renderItem(item, idx)}</React.Fragment>
        ))}
      </div>
    );
  }

  return (
    <div
      ref={scrollerRef}
      onScroll={(e) => {
        setScrollTop(e.currentTarget.scrollTop);
        if (e.currentTarget.clientHeight && e.currentTarget.clientHeight !== viewportH) {
          setViewportH(e.currentTarget.clientHeight);
        }
      }}
      className={`overflow-y-auto doc-scrollbar ${className}`}
      style={{ maxHeight: '62vh' }}
    >
      <div className={`relative w-full ${containerClassName}`} style={{ height: `${totalHeight}px` }}>
        {items.slice(startIdx, endIdx).map((item, offset) => {
          const idx = startIdx + offset;
          return (
            <div
              key={getKey(item, idx)}
              className="absolute left-0 right-0"
              style={{
                transform: `translate3d(0, ${idx * stride}px, 0)`,
                height: `${rowHeight}px`,
              }}
            >
              {renderItem(item, idx)}
            </div>
          );
        })}
      </div>
    </div>
  );
}
