import React, { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Eye,
  FileText,
  LayoutGrid,
  List,
  Maximize,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const PDF_FILTERS = [
  { id: 'none', label: '原色', cls: '' },
  { id: 'paper', label: '米纸', cls: 'pdf-filter-paper' },
  { id: 'sage', label: '豆沙', cls: 'pdf-filter-sage' },
  { id: 'night', label: '夜间', cls: 'pdf-filter-night' },
];

const HL_STYLES = {
  green: { bg: 'rgba(94, 139, 73, 0.28)', border: '#5e8b49' },
  amber: { bg: 'rgba(212, 148, 42, 0.32)', border: '#d4942a' },
  blue: { bg: 'rgba(74, 133, 181, 0.28)', border: '#4a85b5' },
  pink: { bg: 'rgba(201, 111, 132, 0.28)', border: '#c96f84' },
};

function PdfThumbnail({ pdfDoc, pageNum, isActive, onClick, palette }) {
  const canvasRef = useRef(null);
  const wrapRef = useRef(null);
  const [rendered, setRendered] = useState(false);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el || !pdfDoc || rendered) return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (!entries[0]?.isIntersecting) return;
        obs.disconnect();
        let cancelled = false;
        pdfDoc.getPage(pageNum).then((page) => {
          if (cancelled || !canvasRef.current) return;
          const vp = page.getViewport({ scale: 0.24 });
          const canvas = canvasRef.current;
          canvas.width = Math.max(1, Math.floor(vp.width));
          canvas.height = Math.max(1, Math.floor(vp.height));
          const ctx = canvas.getContext('2d');
          page.render({ canvasContext: ctx, viewport: vp }).promise.then(() => {
            if (!cancelled) setRendered(true);
          }).catch(() => {});
        }).catch(() => {});
        return () => { cancelled = true; };
      },
      { rootMargin: '120px' },
    );
    obs.observe(el);
    return () => {
      obs.disconnect();
      if (canvasRef.current) {
        canvasRef.current.width = 0;
        canvasRef.current.height = 0;
      }
    };
  }, [pdfDoc, pageNum, rendered]);

  return (
    <button
      ref={wrapRef}
      type="button"
      onClick={onClick}
      className="w-full p-1.5 rounded-xl border flex flex-col items-center gap-1 cursor-pointer transition hover:opacity-90"
      style={{
        borderColor: isActive ? palette.accent : palette.border,
        backgroundColor: isActive ? palette.codeBg : palette.bg,
        boxShadow: isActive ? `0 0 0 1.5px ${palette.accent}` : 'none',
      }}
    >
      <canvas ref={canvasRef} className="max-w-full rounded shadow-sm bg-white" style={{ minHeight: '92px' }} />
      <span className="text-[11px] tabular-nums font-medium" style={{ color: isActive ? palette.accent : palette.muted }}>
        第 {pageNum} 页
      </span>
    </button>
  );
}

function PdfPageCanvas({
  pdfDoc,
  pageNum,
  scale,
  filterCls,
  pageHighlights,
  snipMode,
  onTextSelected,
  onSnipCaptured,
  onClickHighlight,
}) {
  const hostRef = useRef(null);
  const canvasRef = useRef(null);
  const textLayerRef = useRef(null);
  const renderTaskRef = useRef(null);
  const [visible, setVisible] = useState(false);
  const [dims, setDims] = useState({ width: 620, height: 860 });
  const [snipRect, setSnipRect] = useState(null); // { x1, y1, x2, y2 }
  const draggingRef = useRef(false);

  // #3.2 Continuous visibility observer: render near viewport, reclaim GPU canvas backing store when far off-screen
  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      (entries) => {
        const isNear = Boolean(entries[0]?.isIntersecting);
        setVisible(isNear);
        if (!isNear) {
          if (renderTaskRef.current) {
            try { renderTaskRef.current.cancel(); } catch { /* ignore */ }
            renderTaskRef.current = null;
          }
          if (canvasRef.current) {
            canvasRef.current.width = 0;
            canvasRef.current.height = 0;
          }
          if (textLayerRef.current) {
            textLayerRef.current.innerHTML = '';
          }
        }
      },
      { rootMargin: '900px 0px' },
    );
    obs.observe(el);
    return () => {
      obs.disconnect();
      if (renderTaskRef.current) {
        try { renderTaskRef.current.cancel(); } catch { /* ignore */ }
      }
      if (canvasRef.current) {
        canvasRef.current.width = 0;
        canvasRef.current.height = 0;
      }
    };
  }, []);

  // Render canvas + TextLayer whenever page becomes visible or scale changes
  useEffect(() => {
    if (!pdfDoc || !visible) return;
    let alive = true;

    pdfDoc.getPage(pageNum).then(async (page) => {
      if (!alive || !canvasRef.current) return;
      const viewport = page.getViewport({ scale });
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cssW = Math.round(viewport.width);
      const cssH = Math.round(viewport.height);
      setDims({ width: cssW, height: cssH });

      const canvas = canvasRef.current;
      canvas.width = Math.max(1, Math.floor(cssW * dpr));
      canvas.height = Math.max(1, Math.floor(cssH * dpr));
      canvas.style.width = `${cssW}px`;
      canvas.style.height = `${cssH}px`;

      const ctx = canvas.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      if (renderTaskRef.current) {
        try { renderTaskRef.current.cancel(); } catch { /* ignore */ }
      }
      const task = page.render({ canvasContext: ctx, viewport });
      renderTaskRef.current = task;
      try {
        await task.promise;
      } catch {
        return;
      }

      if (!alive || !textLayerRef.current) return;
      const tlDiv = textLayerRef.current;
      tlDiv.innerHTML = '';
      tlDiv.style.setProperty('--scale-factor', String(scale));
      try {
        const textContent = await page.getTextContent();
        if (!alive || !textLayerRef.current) return;
        const textLayer = new pdfjsLib.TextLayer({
          textContentSource: textContent,
          container: tlDiv,
          viewport,
        });
        await textLayer.render();
      } catch {
        // TextLayer optional if PDF is scanned image
      }
    }).catch(() => {});

    return () => {
      alive = false;
      if (renderTaskRef.current) {
        try { renderTaskRef.current.cancel(); } catch { /* ignore */ }
      }
    };
  }, [pdfDoc, pageNum, scale, visible]);

  // Text selection inside TextLayer -> normalized rects + floating action bar
  const handleMouseUpText = () => {
    if (snipMode) return;
    const sel = window.getSelection();
    const text = sel ? sel.toString().trim() : '';
    if (!text || text.length < 2 || !hostRef.current) return;
    if (!sel.anchorNode || !hostRef.current.contains(sel.anchorNode)) return;

    const range = sel.getRangeAt(0);
    const pageRect = hostRef.current.getBoundingClientRect();
    const rawRects = Array.from(range.getClientRects()).filter((r) => r.width > 2 && r.height > 2);
    const normRects = rawRects.slice(0, 40).map((r) => ({
      x: Number(((r.left - pageRect.left) / pageRect.width).toFixed(4)),
      y: Number(((r.top - pageRect.top) / pageRect.height).toFixed(4)),
      w: Number((r.width / pageRect.width).toFixed(4)),
      h: Number((r.height / pageRect.height).toFixed(4)),
    }));
    const unionRect = range.getBoundingClientRect();
    onTextSelected?.({
      text: text.slice(0, 800),
      x: Math.max(120, Math.min(window.innerWidth - 160, unionRect.left + unionRect.width / 2)),
      y: Math.max(64, unionRect.top - 46),
      pageNum,
      rects: normRects,
    });
  };

  // Region snipping for Multimodal Vision AI (Feature #5)
  const handleSnipMouseDown = (e) => {
    if (!snipMode || e.button !== 0 || !hostRef.current) return;
    e.preventDefault();
    const box = hostRef.current.getBoundingClientRect();
    const x = Math.max(0, Math.min(box.width, e.clientX - box.left));
    const y = Math.max(0, Math.min(box.height, e.clientY - box.top));
    draggingRef.current = true;
    setSnipRect({ x1: x, y1: y, x2: x, y2: y });
  };

  const handleSnipMouseMove = (e) => {
    if (!snipMode || !draggingRef.current || !hostRef.current) return;
    const box = hostRef.current.getBoundingClientRect();
    const x = Math.max(0, Math.min(box.width, e.clientX - box.left));
    const y = Math.max(0, Math.min(box.height, e.clientY - box.top));
    setSnipRect((prev) => (prev ? { ...prev, x2: x, y2: y } : null));
  };

  const handleSnipMouseUp = () => {
    if (!snipMode || !draggingRef.current) return;
    draggingRef.current = false;
    if (!snipRect || !canvasRef.current || !hostRef.current) {
      setSnipRect(null);
      return;
    }
    const left = Math.min(snipRect.x1, snipRect.x2);
    const top = Math.min(snipRect.y1, snipRect.y2);
    const width = Math.abs(snipRect.x2 - snipRect.x1);
    const height = Math.abs(snipRect.y2 - snipRect.y1);
    setSnipRect(null);

    if (width < 16 || height < 16) return;

    const srcCanvas = canvasRef.current;
    const ratioX = srcCanvas.width / dims.width;
    const ratioY = srcCanvas.height / dims.height;

    const cropCanvas = document.createElement('canvas');
    cropCanvas.width = Math.max(1, Math.round(width * ratioX));
    cropCanvas.height = Math.max(1, Math.round(height * ratioY));
    const ctx = cropCanvas.getContext('2d');
    ctx.drawImage(
      srcCanvas,
      Math.round(left * ratioX),
      Math.round(top * ratioY),
      cropCanvas.width,
      cropCanvas.height,
      0,
      0,
      cropCanvas.width,
      cropCanvas.height,
    );
    const dataUrl = cropCanvas.toDataURL('image/png');
    onSnipCaptured?.({ dataUrl, pageNum });
  };

  return (
    <div
      ref={hostRef}
      data-pdf-page={pageNum}
      onMouseUp={snipMode ? handleSnipMouseUp : handleMouseUpText}
      onMouseDown={snipMode ? handleSnipMouseDown : undefined}
      onMouseMove={snipMode ? handleSnipMouseMove : undefined}
      className={`relative mx-auto shadow-lg rounded-sm overflow-hidden bg-white select-text ${snipMode ? 'cursor-crosshair select-none' : ''}`}
      style={{ width: `${dims.width}px`, height: `${dims.height}px` }}
    >
      <canvas ref={canvasRef} className={`block ${filterCls}`} />

      {/* Persistent Colored Highlights for saved PDF notes */}
      {pageHighlights.length > 0 && (
        <div className="absolute inset-0 pointer-events-none z-10">
          {pageHighlights.map((hl) => {
            const st = HL_STYLES[hl.color] || HL_STYLES.green;
            return hl.rects.map((r, idx) => (
              <div
                key={`${hl.id}-${idx}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onClickHighlight?.(hl, e.clientX, e.clientY);
                }}
                className="absolute pointer-events-auto cursor-pointer rounded-[2px] hover:opacity-90"
                style={{
                  left: `${r.x * 100}%`,
                  top: `${r.y * 100}%`,
                  width: `${r.w * 100}%`,
                  height: `${r.h * 100}%`,
                  backgroundColor: st.bg,
                  borderBottom: `2px solid ${st.border}`,
                }}
                title={hl.note || hl.quote || '点击查看 PDF 划线批注'}
              />
            ));
          })}
        </div>
      )}

      {/* Selectable PDF.js TextLayer */}
      <div
        ref={textLayerRef}
        className="pdf-text-layer z-20"
        style={{ pointerEvents: snipMode ? 'none' : 'auto' }}
      />

      {/* Interactive Region Snipping Box */}
      {snipMode && snipRect && (
        <div
          className="absolute z-30 border-2 border-dashed border-[#5e8b49] bg-[#5e8b49]/15 pointer-events-none"
          style={{
            left: `${Math.min(snipRect.x1, snipRect.x2)}px`,
            top: `${Math.min(snipRect.y1, snipRect.y2)}px`,
            width: `${Math.abs(snipRect.x2 - snipRect.x1)}px`,
            height: `${Math.abs(snipRect.y2 - snipRect.y1)}px`,
          }}
        />
      )}

      <div className="absolute bottom-1.5 right-2.5 z-20 px-1.5 py-0.5 rounded bg-black/45 text-white text-[10px] tabular-nums pointer-events-none">
        {pageNum}
      </div>
    </div>
  );
}

const PdfReaderView = React.forwardRef(function PdfReaderView(
  {
    fileId,
    initialPage = 1,
    initialScrollRatio = 0,
    notes = [],
    palette,
    leftPanelOpen,
    onToggleLeftPanel,
    onPositionChange,
    onTextSelected,
    onSnipCaptured,
    onClickHighlight,
    onBanner,
  },
  ref,
) {
  const [pdfDoc, setPdfDoc] = useState(null);
  const [numPages, setNumPages] = useState(0);
  const [currentPage, setCurrentPage] = useState(Math.max(1, initialPage || 1));
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [zoomMode, setZoomMode] = useState('fit-width'); // 'fit-width' | 'fit-page' | 'manual'
  const [scale, setScale] = useState(1.2);
  const [viewMode, setViewMode] = useState('single'); // 'single' | 'spread'
  const [pdfFilter, setPdfFilter] = useState('none'); // 'none' | 'paper' | 'sage' | 'night'
  const [snipMode, setSnipMode] = useState(false);

  const [leftTab, setLeftTab] = useState('outline'); // 'outline' | 'thumbs'
  const [outline, setOutline] = useState([]);
  const [pageInput, setPageInput] = useState(String(Math.max(1, initialPage || 1)));

  const scrollRef = useRef(null);
  const restoredRef = useRef(false);
  const firstPageSizeRef = useRef({ width: 595, height: 842 });

  // Resolve PDF outline recursively to 1-based page numbers
  const resolveOutlineItems = useCallback(async (doc, items, level = 0) => {
    const out = [];
    for (const item of items || []) {
      let pageNum = 1;
      try {
        let dest = item.dest;
        if (typeof dest === 'string') dest = await doc.getDestination(dest);
        if (Array.isArray(dest) && dest[0]) {
          const idx = await doc.getPageIndex(dest[0]);
          pageNum = idx + 1;
        }
      } catch {
        pageNum = 1;
      }
      out.push({ title: item.title || '未命名章节', pageNum, level });
      if (item.items?.length) {
        const sub = await resolveOutlineItems(doc, item.items, level + 1);
        out.push(...sub);
      }
    }
    return out;
  }, []);

  // Load PDF document
  useEffect(() => {
    let alive = true;
    setLoading(true);
    setLoadError('');
    restoredRef.current = false;

    const loadingTask = pdfjsLib.getDocument({
      url: `/api/files/${fileId}/content`,
      isEvalSupported: false,
    });

    loadingTask.promise
      .then(async (doc) => {
        if (!alive) {
          doc.destroy();
          return;
        }
        setPdfDoc(doc);
        setNumPages(doc.numPages);

        // Read page 1 base viewport for fit-width / fit-page calculation
        try {
          const p1 = await doc.getPage(1);
          const vp1 = p1.getViewport({ scale: 1 });
          firstPageSizeRef.current = { width: vp1.width, height: vp1.height };
        } catch {
          // keep default A4
        }

        // Load PDF native bookmarks / outline
        try {
          const rawOutline = await doc.getOutline();
          if (alive && rawOutline?.length) {
            const flat = await resolveOutlineItems(doc, rawOutline);
            if (alive) setOutline(flat);
          } else if (alive) {
            setOutline([]);
            setLeftTab('thumbs');
          }
        } catch {
          if (alive) {
            setOutline([]);
            setLeftTab('thumbs');
          }
        }

        if (alive) setLoading(false);
      })
      .catch((err) => {
        if (alive) {
          setLoadError(`PDF 加载失败：${err.message || '文件可能已损坏'}`);
          setLoading(false);
        }
      });

    return () => {
      alive = false;
      loadingTask.destroy().catch(() => {});
    };
  }, [fileId, resolveOutlineItems]);

  // Compute responsive scale for fit-width / fit-page
  const recalcScale = useCallback(() => {
    const el = scrollRef.current;
    if (!el || zoomMode === 'manual') return;
    const base = firstPageSizeRef.current;
    const availW = Math.max(320, el.clientWidth - (viewMode === 'spread' ? 80 : 56));
    const availH = Math.max(320, el.clientHeight - 40);
    if (zoomMode === 'fit-width') {
      const targetW = viewMode === 'spread' ? (availW - 16) / 2 : availW;
      setScale(Math.max(0.5, Math.min(2.4, Number((targetW / base.width).toFixed(2)))));
    } else if (zoomMode === 'fit-page') {
      const sW = (viewMode === 'spread' ? (availW - 16) / 2 : availW) / base.width;
      const sH = availH / base.height;
      setScale(Math.max(0.45, Math.min(2.2, Number(Math.min(sW, sH).toFixed(2)))));
    }
  }, [zoomMode, viewMode]);

  useEffect(() => {
    recalcScale();
    const el = scrollRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => recalcScale());
    ro.observe(el);
    return () => ro.disconnect();
  }, [recalcScale, loading]);

  const jumpToPage = useCallback((targetPage) => {
    const clamped = Math.max(1, Math.min(numPages || 1, Math.round(Number(targetPage) || 1)));
    setCurrentPage(clamped);
    setPageInput(String(clamped));
    const el = scrollRef.current;
    if (!el) return;
    const pageNode = el.querySelector(`[data-pdf-page="${clamped}"]`);
    if (pageNode) {
      pageNode.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [numPages]);

  // Restore last exit page / scroll ratio after pages mount
  useEffect(() => {
    if (loading || !numPages || restoredRef.current) return;
    const timer = setTimeout(() => {
      restoredRef.current = true;
      const target = Math.max(1, Math.min(numPages, initialPage || Math.round((initialScrollRatio || 0) * numPages) || 1));
      if (target > 1) {
        const el = scrollRef.current;
        const node = el?.querySelector(`[data-pdf-page="${target}"]`);
        if (node) {
          node.scrollIntoView({ behavior: 'auto', block: 'start' });
          setCurrentPage(target);
          setPageInput(String(target));
          onBanner?.(`已自动定位到上次退出位置 · 第 ${target} / ${numPages} 页`);
        }
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [loading, numPages, initialPage, initialScrollRatio, onBanner]);

  // Expose imperative navigation methods to BookReaderModal
  useImperativeHandle(ref, () => ({
    jumpToPage,
    jumpToRatio: (ratio) => {
      const target = Math.max(1, Math.min(numPages || 1, Math.round(ratio * (numPages || 1)) || 1));
      jumpToPage(target);
    },
    turnPage: (delta) => {
      const step = viewMode === 'spread' ? delta * 2 : delta;
      jumpToPage(currentPage + step);
    },
    getCurrentPage: () => currentPage,
    getNumPages: () => numPages,
  }), [jumpToPage, numPages, currentPage, viewMode]);

  // Scroll tracking -> exact currentPage & ratio
  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el || !numPages) return;
    const maxScroll = Math.max(1, el.scrollHeight - el.clientHeight);
    const ratio = Math.max(0, Math.min(1, el.scrollTop / maxScroll));

    const containerTop = el.getBoundingClientRect().top + 80;
    const nodes = el.querySelectorAll('[data-pdf-page]');
    let detected = currentPage;
    for (const node of nodes) {
      const r = node.getBoundingClientRect();
      if (r.top <= containerTop && r.bottom >= containerTop - 60) {
        detected = Number(node.getAttribute('data-pdf-page')) || detected;
        break;
      }
    }
    if (detected !== currentPage) {
      setCurrentPage(detected);
      setPageInput(String(detected));
    }

    onPositionChange?.({
      pageNum: detected,
      numPages,
      ratio,
      scrollTop: Math.round(el.scrollTop),
    });
  };

  // Group persisted PDF highlights by pageNum
  const highlightsByPage = useMemo(() => {
    const map = new Map();
    for (const n of notes) {
      if (!n.page_num || !n.anchor_json) continue;
      try {
        const parsed = JSON.parse(n.anchor_json);
        if (Array.isArray(parsed?.rects) && parsed.rects.length > 0) {
          if (!map.has(n.page_num)) map.set(n.page_num, []);
          map.get(n.page_num).push({ ...n, rects: parsed.rects });
        }
      } catch {
        // ignore invalid anchor json
      }
    }
    return map;
  }, [notes]);

  const activeFilterObj = PDF_FILTERS.find((f) => f.id === pdfFilter) || PDF_FILTERS[0];
  const pageNumbers = useMemo(() => Array.from({ length: numPages }, (_, i) => i + 1), [numPages]);

  return (
    <div className="w-full h-full flex flex-col overflow-hidden">
      {/* Dedicated PDF Sub-Toolbar */}
      <div
        className="px-3 py-1.5 border-b flex flex-wrap items-center justify-between gap-2 text-xs shrink-0 select-none"
        style={{ backgroundColor: palette.panelBg, borderColor: palette.border }}
      >
        {/* Left: Outline/Thumbs toggle + Page Jumper */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleLeftPanel}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border cursor-pointer"
            style={{
              borderColor: palette.border,
              backgroundColor: leftPanelOpen ? palette.accent : palette.bg,
              color: leftPanelOpen ? '#ffffff' : palette.text,
            }}
            title="PDF 目录与缩略图导航"
          >
            <List className="w-3.5 h-3.5" />
            <span>目录/缩略图</span>
          </button>

          <div className="flex items-center gap-1 ml-1">
            <button
              type="button"
              onClick={() => jumpToPage(currentPage - (viewMode === 'spread' ? 2 : 1))}
              disabled={currentPage <= 1}
              className="p-1 rounded-lg border cursor-pointer disabled:opacity-40"
              style={{ borderColor: palette.border, backgroundColor: palette.bg }}
              title="上一页"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <input
              type="text"
              value={pageInput}
              onChange={(e) => setPageInput(e.target.value.replace(/[^\d]/g, ''))}
              onKeyDown={(e) => {
                if (e.key === 'Enter') jumpToPage(Number(pageInput) || 1);
              }}
              onBlur={() => setPageInput(String(currentPage))}
              className="w-11 text-center py-0.5 rounded-lg border outline-none tabular-nums"
              style={{ borderColor: palette.border, backgroundColor: palette.bg, color: palette.text }}
            />
            <span className="tabular-nums opacity-70">/ {numPages || '—'}</span>
            <button
              type="button"
              onClick={() => jumpToPage(currentPage + (viewMode === 'spread' ? 2 : 1))}
              disabled={currentPage >= numPages}
              className="p-1 rounded-lg border cursor-pointer disabled:opacity-40"
              style={{ borderColor: palette.border, backgroundColor: palette.bg }}
              title="下一页"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Center: Zoom + Fit Width/Page + Single/Spread */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => { setZoomMode('manual'); setScale((s) => Math.max(0.5, Number((s - 0.15).toFixed(2)))); }}
            className="p-1 rounded-lg border cursor-pointer"
            style={{ borderColor: palette.border, backgroundColor: palette.bg }}
            title="缩小"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="w-11 text-center tabular-nums font-medium">{Math.round(scale * 100)}%</span>
          <button
            type="button"
            onClick={() => { setZoomMode('manual'); setScale((s) => Math.min(2.6, Number((s + 0.15).toFixed(2)))); }}
            className="p-1 rounded-lg border cursor-pointer"
            style={{ borderColor: palette.border, backgroundColor: palette.bg }}
            title="放大"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setZoomMode(zoomMode === 'fit-width' ? 'fit-page' : 'fit-width')}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border cursor-pointer ml-1"
            style={{
              borderColor: palette.border,
              backgroundColor: zoomMode !== 'manual' ? palette.codeBg : palette.bg,
              color: palette.text,
            }}
            title="切换适合宽度 / 适合整页"
          >
            <Maximize className="w-3 h-3" />
            <span>{zoomMode === 'fit-page' ? '适合整页' : '适合宽度'}</span>
          </button>

          <button
            type="button"
            onClick={() => setViewMode((v) => (v === 'single' ? 'spread' : 'single'))}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border cursor-pointer"
            style={{
              borderColor: palette.border,
              backgroundColor: viewMode === 'spread' ? palette.accent : palette.bg,
              color: viewMode === 'spread' ? '#ffffff' : palette.text,
            }}
            title="切换单页滚动 / 双页对开"
          >
            <Columns2 className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">{viewMode === 'spread' ? '双页对开' : '单页'}</span>
          </button>
        </div>

        {/* Right: Eye-Care Filter + Multimodal Vision Snip Button */}
        <div className="flex items-center gap-1.5">
          <div className="inline-flex items-center rounded-lg border overflow-hidden" style={{ borderColor: palette.border }}>
            <span className="px-1.5 opacity-65 hidden xl:inline-flex items-center">
              <Eye className="w-3 h-3" />
            </span>
            {PDF_FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setPdfFilter(f.id)}
                className="px-2 py-1 cursor-pointer transition"
                style={{
                  backgroundColor: pdfFilter === f.id ? palette.accent : palette.bg,
                  color: pdfFilter === f.id ? '#ffffff' : palette.text,
                }}
              >
                {f.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              const next = !snipMode;
              setSnipMode(next);
              if (next) onBanner?.('已开启「框选识图」：在 PDF 页面上拖动框选公式或图表即可发给 AI 解读');
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border font-medium cursor-pointer transition"
            style={{
              borderColor: snipMode ? palette.accent : palette.border,
              backgroundColor: snipMode ? palette.accent : palette.codeBg,
              color: snipMode ? '#ffffff' : palette.accent,
            }}
            title="拖动框选 PDF 中的公式或图表，发送给多模态 AI 识别解读"
          >
            <Camera className="w-3.5 h-3.5" />
            <span>{snipMode ? '退出框选' : '框选识图'}</span>
          </button>
        </div>
      </div>

      {/* PDF Main Body: Optional Left Outline/Thumbnails + Scrollable Canvas Stack */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {leftPanelOpen && (
          <aside
            className="w-56 shrink-0 border-r flex flex-col overflow-hidden text-xs"
            style={{ backgroundColor: palette.panelBg, borderColor: palette.border }}
          >
            <div className="p-2 border-b grid grid-cols-2 gap-1 shrink-0" style={{ borderColor: palette.border }}>
              <button
                type="button"
                onClick={() => setLeftTab('outline')}
                className="inline-flex items-center justify-center gap-1 py-1 rounded-lg font-medium cursor-pointer"
                style={{
                  backgroundColor: leftTab === 'outline' ? palette.accent : palette.bg,
                  color: leftTab === 'outline' ? '#ffffff' : palette.text,
                }}
              >
                <FileText className="w-3 h-3" />
                <span>目录 ({outline.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setLeftTab('thumbs')}
                className="inline-flex items-center justify-center gap-1 py-1 rounded-lg font-medium cursor-pointer"
                style={{
                  backgroundColor: leftTab === 'thumbs' ? palette.accent : palette.bg,
                  color: leftTab === 'thumbs' ? '#ffffff' : palette.text,
                }}
              >
                <LayoutGrid className="w-3 h-3" />
                <span>缩略图</span>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto desk-scrollbar p-2 space-y-1.5">
              {leftTab === 'outline' ? (
                outline.length === 0 ? (
                  <div className="py-8 text-center opacity-70 px-2 leading-relaxed">
                    该 PDF 未内嵌目录书签，可切换至「缩略图」快速浏览每一页。
                  </div>
                ) : (
                  outline.map((item, idx) => {
                    const isCur = currentPage === item.pageNum;
                    return (
                      <button
                        key={`${item.title}-${idx}`}
                        type="button"
                        onClick={() => jumpToPage(item.pageNum)}
                        className="w-full text-left py-1 px-2 rounded-lg flex items-center justify-between gap-1 cursor-pointer hover:opacity-85"
                        style={{
                          paddingLeft: `${Math.min(item.level, 3) * 10 + 8}px`,
                          backgroundColor: isCur ? palette.codeBg : 'transparent',
                          color: isCur ? palette.accent : palette.text,
                          fontWeight: isCur || item.level === 0 ? 600 : 400,
                        }}
                        title={item.title}
                      >
                        <span className="truncate">{item.title}</span>
                        <span className="tabular-nums opacity-60 shrink-0">{item.pageNum}</span>
                      </button>
                    );
                  })
                )
              ) : (
                <div className="grid grid-cols-1 gap-2">
                  {pageNumbers.map((p) => (
                    <PdfThumbnail
                      key={p}
                      pdfDoc={pdfDoc}
                      pageNum={p}
                      isActive={currentPage === p}
                      onClick={() => jumpToPage(p)}
                      palette={palette}
                    />
                  ))}
                </div>
              )}
            </div>
          </aside>
        )}

        {/* Center PDF Pages Viewport */}
        <div
          ref={scrollRef}
          onScroll={handleScroll}
          className="flex-1 min-w-0 h-full overflow-auto desk-scrollbar p-4 sm:p-6"
          style={{ backgroundColor: pdfFilter === 'night' ? '#141916' : palette.bg }}
        >
          {loading ? (
            <div className="py-20 text-center text-sm opacity-75">正在使用 PDF.js 高清渲染引擎加载文档...</div>
          ) : loadError ? (
            <div className="py-20 text-center text-sm text-red-500">{loadError}</div>
          ) : (
            <div
              className={
                viewMode === 'spread'
                  ? 'grid grid-cols-1 xl:grid-cols-2 gap-4 items-start justify-items-center mx-auto w-fit'
                  : 'flex flex-col items-center gap-4'
              }
            >
              {pageNumbers.map((p) => (
                <PdfPageCanvas
                  key={p}
                  pdfDoc={pdfDoc}
                  pageNum={p}
                  scale={scale}
                  filterCls={activeFilterObj.cls}
                  pageHighlights={highlightsByPage.get(p) || []}
                  snipMode={snipMode}
                  onTextSelected={onTextSelected}
                  onSnipCaptured={(info) => {
                    setSnipMode(false);
                    onSnipCaptured?.(info);
                  }}
                  onClickHighlight={onClickHighlight}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
});

export default PdfReaderView;
