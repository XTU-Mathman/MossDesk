import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  FileOutput,
  List,
  Maximize2,
  Minimize2,
  NotebookPen,
  Search,
  Trash2,
  Type,
  X,
} from 'lucide-react';
import { api } from '../api.js';
import { looksLikeMarkdownOrLatex, renderMarkdownWithLatex } from '../utils/renderMarkdown.js';

const READER_THEMES = [
  {
    id: 'paper',
    label: '护眼米纸',
    bg: '#f6f1e6',
    panelBg: '#efe9db',
    text: '#2e2923',
    muted: '#756b5e',
    border: '#e2d7c2',
    codeBg: '#ece4d3',
    quoteBg: '#efe8d9',
    accent: '#7a5c36',
  },
  {
    id: 'sage',
    label: '浅豆沙绿',
    bg: '#e9f1e5',
    panelBg: '#dfead9',
    text: '#243123',
    muted: '#5f715d',
    border: '#cde0c6',
    codeBg: '#dce8d7',
    quoteBg: '#e1ecd9',
    accent: '#466e34',
  },
  {
    id: 'parchment',
    label: '暖灰羊皮',
    bg: '#eceae4',
    panelBg: '#e2dfd8',
    text: '#2d2d2a',
    muted: '#6e6e68',
    border: '#d6d2c8',
    codeBg: '#e1ded6',
    quoteBg: '#e4e1da',
    accent: '#596b54',
  },
  {
    id: 'night',
    label: '夜间深墨',
    bg: '#191f1b',
    panelBg: '#141a16',
    text: '#dde5dd',
    muted: '#94a495',
    border: '#2d3930',
    codeBg: '#222c25',
    quoteBg: '#1f2822',
    accent: '#8ec07c',
  },
];

const NOTE_COLORS = [
  { id: 'green', label: '抹茶绿', bar: '#5e8b49', bg: 'rgba(94, 139, 73, 0.12)' },
  { id: 'amber', label: '琥珀黄', bar: '#d4942a', bg: 'rgba(212, 148, 42, 0.14)' },
  { id: 'blue', label: '天空蓝', bar: '#4a85b5', bg: 'rgba(74, 133, 181, 0.13)' },
  { id: 'pink', label: '樱花粉', bar: '#c96f84', bg: 'rgba(201, 111, 132, 0.13)' },
];

const PREFS_KEY = 'mossdesk_reader_prefs_v1';

function loadPrefs() {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export default function BookReaderModal({ book, onClose, onBookMutated, onNotify }) {
  const isPdf = Boolean(book.file_category === 'pdf' || /\.pdf$/i.test(book.file_name || ''));

  // Reader Typography & Layout Preferences (persisted locally)
  const initialPrefs = useMemo(() => loadPrefs(), []);
  const [readerTheme, setReaderTheme] = useState(initialPrefs.theme || 'paper');
  const [fontSize, setFontSize] = useState(initialPrefs.fontSize || 16);
  const [lineHeight, setLineHeight] = useState(initialPrefs.lineHeight || 1.85);
  const [fontFamily, setFontFamily] = useState(initialPrefs.fontFamily || 'sans');
  const [pageWidth, setPageWidth] = useState(initialPrefs.pageWidth || 'standard'); // 'narrow' | 'standard' | 'wide'
  const [renderMode, setRenderMode] = useState('markdown'); // 'markdown' | 'plain'
  const [fullscreen, setFullscreen] = useState(false);

  // Panels & Popovers
  const [tocOpen, setTocOpen] = useState(false);
  const [rightDrawerOpen, setRightDrawerOpen] = useState(false);
  const [rightTab, setRightTab] = useState('notes'); // 'notes' | 'bookmarks'
  const [aaOpen, setAaOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  // Book Content & SQLite Reader State
  const [bookMeta, setBookMeta] = useState(book);
  const [rawText, setRawText] = useState('');
  const [contentLoading, setContentLoading] = useState(!isPdf);
  const [bookmarks, setBookmarks] = useState([]);
  const [notes, setNotes] = useState([]);

  // Reading Position, Active Chapter & Timer
  const [scrollRatio, setScrollRatio] = useState(book.last_scroll_ratio || (book.progress || 0) / 100);
  const [progressPct, setProgressPct] = useState(book.progress || 0);
  const [activeHeading, setActiveHeading] = useState({ id: '', title: '' });
  const [sessionMinutes, setSessionMinutes] = useState(0);
  const [readerBanner, setReaderBanner] = useState('');

  // Selection Floating Popover
  const [selectionBar, setSelectionBar] = useState(null); // { text, x, y }

  // Note & Bookmark Composer
  const [draftQuote, setDraftQuote] = useState('');
  const [draftNote, setDraftNote] = useState('');
  const [draftColor, setDraftColor] = useState('green');
  const [bookmarkLabel, setBookmarkLabel] = useState('');
  const [exportingKb, setExportingKb] = useState(false);

  // In-Book Search State
  const [searchQuery, setSearchQuery] = useState('');
  const [matchCount, setMatchCount] = useState(0);
  const [activeMatchIdx, setActiveMatchIdx] = useState(0);

  const scrollContainerRef = useRef(null);
  const contentArticleRef = useRef(null);
  const noteInputRef = useRef(null);
  const searchInputRef = useRef(null);
  const restoredOnceRef = useRef(false);
  const saveTimerRef = useRef(null);
  const pendingMinutesRef = useRef(0);
  const latestPosRef = useRef({
    ratio: book.last_scroll_ratio || 0,
    scrollTop: book.last_scroll_top || 0,
    progress: book.progress || 0,
    headingId: book.last_heading_id || '',
  });

  const palette = READER_THEMES.find((t) => t.id === readerTheme) || READER_THEMES[0];

  const showBanner = useCallback((msg) => {
    setReaderBanner(msg);
    clearTimeout(window.__readerBannerTimer);
    window.__readerBannerTimer = setTimeout(() => setReaderBanner(''), 2600);
  }, []);

  // Save typography preferences
  useEffect(() => {
    try {
      localStorage.setItem(
        PREFS_KEY,
        JSON.stringify({ theme: readerTheme, fontSize, lineHeight, fontFamily, pageWidth }),
      );
    } catch {
      // ignore storage errors
    }
  }, [readerTheme, fontSize, lineHeight, fontFamily, pageWidth]);

  // Load reader metadata (bookmarks, notes, last exit position) + file content
  useEffect(() => {
    let alive = true;
    restoredOnceRef.current = false;

    api.getBookReaderData(book.id)
      .then((res) => {
        if (!alive) return;
        setBookMeta(res.book);
        setBookmarks(res.bookmarks || []);
        setNotes(res.notes || []);
        const initRatio = res.book.last_scroll_ratio || (res.book.progress || 0) / 100;
        setScrollRatio(initRatio);
        setProgressPct(res.book.progress || 0);
        latestPosRef.current = {
          ratio: initRatio,
          scrollTop: res.book.last_scroll_top || 0,
          progress: res.book.progress || 0,
          headingId: res.book.last_heading_id || '',
        };
      })
      .catch(() => {});

    if (!isPdf && book.file_id) {
      setContentLoading(true);
      fetch(`/api/files/${book.file_id}/content`)
        .then((r) => r.text())
        .then((txt) => {
          if (!alive) return;
          setRawText(txt);
          const isRich = looksLikeMarkdownOrLatex(book.file_name || '', txt);
          setRenderMode(isRich ? 'markdown' : 'plain');
          setTocOpen(isRich);
        })
        .catch(() => {
          if (alive) setRawText('读取本地电子书正文失败，请确认文件仍在本地资料库中。');
        })
        .finally(() => {
          if (alive) setContentLoading(false);
        });
    }

    return () => { alive = false; };
  }, [book.id, book.file_id, book.file_name, isPdf]);

  // Markdown + LaTeX rendering & TOC extraction
  const rendered = useMemo(() => {
    if (isPdf || renderMode !== 'markdown' || !rawText) {
      return { html: '', toc: [] };
    }
    return renderMarkdownWithLatex(rawText);
  }, [isPdf, renderMode, rawText]);

  // Text metrics: character count & estimated remaining reading minutes (~400 chars/min)
  const textStats = useMemo(() => {
    const cleanLen = rawText.replace(/\s+/g, '').length;
    const totalEstMin = Math.max(1, Math.ceil(cleanLen / 400));
    const remainMin = Math.max(0, Math.ceil(totalEstMin * (1 - progressPct / 100)));
    return { chars: cleanLen, remainMin };
  }, [rawText, progressPct]);

  // Restore last exit reading position once content is mounted
  useEffect(() => {
    if (isPdf || contentLoading || restoredOnceRef.current) return;
    const el = scrollContainerRef.current;
    if (!el) return;

    const timer = setTimeout(() => {
      const targetRatio = bookMeta.last_scroll_ratio || 0;
      const maxScroll = el.scrollHeight - el.clientHeight;
      if (targetRatio > 0.005 && maxScroll > 40) {
        el.scrollTop = Math.round(targetRatio * maxScroll);
        showBanner(`已自动定位到上次退出位置 · ${Math.round(targetRatio * 100)}%`);
      }
      restoredOnceRef.current = true;
    }, 120);

    return () => clearTimeout(timer);
  }, [isPdf, contentLoading, rendered.html, bookMeta.last_scroll_ratio, showBanner]);

  // Flush reading position + elapsed minutes to SQLite
  const flushPosition = useCallback(async (forceMinutes = false) => {
    const pos = latestPosRef.current;
    const deltaMin = forceMinutes ? pendingMinutesRef.current : 0;
    if (forceMinutes) pendingMinutesRef.current = 0;

    try {
      const res = await api.saveBookPosition(book.id, {
        scroll_ratio: pos.ratio,
        scroll_top: pos.scrollTop,
        progress: pos.progress,
        heading_id: pos.headingId,
        delta_minutes: deltaMin,
      });
      if (res.book) setBookMeta(res.book);
    } catch {
      // ignore transient errors on exit
    }
  }, [book.id]);

  // Track real elapsed reading minutes every 60 seconds
  useEffect(() => {
    const interval = setInterval(() => {
      setSessionMinutes((m) => m + 1);
      pendingMinutesRef.current += 1;
      flushPosition(true);
    }, 60000);
    return () => clearInterval(interval);
  }, [flushPosition]);

  // Handle smooth close with guaranteed exit-position save
  const handleExitReader = useCallback(async () => {
    clearTimeout(saveTimerRef.current);
    await flushPosition(true);
    onBookMutated?.();
    onClose();
  }, [flushPosition, onBookMutated, onClose]);

  // Scroll listener: updates progress %, active heading, and debounced auto-save
  const handleScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    setSelectionBar(null);

    const maxScroll = el.scrollHeight - el.clientHeight;
    const ratio = maxScroll <= 10 ? 1 : Math.max(0, Math.min(1, el.scrollTop / maxScroll));
    const pct = Math.round(ratio * 100);
    setScrollRatio(ratio);
    setProgressPct(pct);

    // Detect active chapter heading
    let curHeading = { id: '', title: '' };
    if (rendered.toc.length > 0) {
      const topThreshold = el.getBoundingClientRect().top + 110;
      for (const h of rendered.toc) {
        const node = el.querySelector(`#${h.id}`);
        if (node && node.getBoundingClientRect().top <= topThreshold) {
          curHeading = { id: h.id, title: h.text };
        } else {
          break;
        }
      }
      setActiveHeading(curHeading);
    }

    latestPosRef.current = {
      ratio,
      scrollTop: Math.round(el.scrollTop),
      progress: pct,
      headingId: curHeading.id,
    };

    clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      flushPosition(false);
    }, 2000);
  };

  // Smooth jump helpers
  const jumpToRatio = (targetRatio) => {
    const clamped = Math.max(0, Math.min(1, Number(targetRatio) || 0));
    setScrollRatio(clamped);
    setProgressPct(Math.round(clamped * 100));
    latestPosRef.current = { ...latestPosRef.current, ratio: clamped, progress: Math.round(clamped * 100) };

    if (!isPdf && scrollContainerRef.current) {
      const el = scrollContainerRef.current;
      const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
      el.scrollTo({ top: Math.round(clamped * maxScroll), behavior: 'smooth' });
    } else {
      flushPosition(false);
    }
  };

  const jumpToHeading = (headingId) => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const node = el.querySelector(`#${headingId}`);
    if (node) node.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const turnPage = (dir) => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const delta = Math.round(el.clientHeight * 0.85) * dir;
    el.scrollBy({ top: delta, behavior: 'smooth' });
  };

  // Grab a short excerpt near the current top of viewport for automatic bookmarks
  const getVisibleExcerpt = () => {
    const el = scrollContainerRef.current;
    if (!el) return '';
    const rectTop = el.getBoundingClientRect().top + 40;
    const candidates = el.querySelectorAll('p, li, h1, h2, h3');
    for (const node of candidates) {
      const r = node.getBoundingClientRect();
      if (r.bottom >= rectTop && node.innerText.trim().length > 6) {
        return node.innerText.trim().replace(/\s+/g, ' ').slice(0, 90);
      }
    }
    if (rawText) {
      const approxIdx = Math.floor(rawText.length * latestPosRef.current.ratio);
      return rawText.slice(approxIdx, approxIdx + 90).replace(/\s+/g, ' ').trim();
    }
    return '';
  };

  // Bookmarks CRUD
  const handleAddBookmark = async (customExcerpt = '', customLabel = '') => {
    const pos = latestPosRef.current;
    const excerpt = customExcerpt || getVisibleExcerpt();
    const label = customLabel.trim() || activeHeading.title || `书签 · ${pos.progress}%`;
    try {
      const res = await api.createBookmark(book.id, {
        label,
        heading_title: activeHeading.title || '',
        excerpt,
        scroll_ratio: pos.ratio,
        progress: pos.progress,
      });
      setBookmarks((prev) => [...prev, res.bookmark].sort((a, b) => a.scroll_ratio - b.scroll_ratio));
      setBookmarkLabel('');
      showBanner(`已添加书签（${pos.progress}%）`);
    } catch (err) {
      showBanner(err.message);
    }
  };

  const handleDeleteBookmark = async (id) => {
    await api.deleteBookmark(id);
    setBookmarks((prev) => prev.filter((b) => b.id !== id));
    showBanner('已删除书签');
  };

  // Notes & Highlights CRUD
  const handleSaveNote = async (e) => {
    e?.preventDefault();
    if (!draftQuote.trim() && !draftNote.trim()) return;
    const pos = latestPosRef.current;
    try {
      const res = await api.createBookNote(book.id, {
        quote: draftQuote.trim(),
        note: draftNote.trim(),
        color: draftColor,
        heading_title: activeHeading.title || '',
        scroll_ratio: pos.ratio,
        progress: pos.progress,
      });
      setNotes((prev) => [res.note, ...prev]);
      setDraftQuote('');
      setDraftNote('');
      showBanner('已保存划线与读书笔记');
      onBookMutated?.();
    } catch (err) {
      showBanner(err.message);
    }
  };

  const handleDeleteNote = async (id) => {
    await api.deleteBookNote(id);
    setNotes((prev) => prev.filter((n) => n.id !== id));
    showBanner('已删除笔记');
    onBookMutated?.();
  };

  const handleExportToKb = async () => {
    setExportingKb(true);
    try {
      const res = await api.exportBookNotesToKb(book.id);
      showBanner(`已导出至「03 我的知识库 / 读书笔记」`);
      onNotify?.(`已导出《${book.title}》笔记至知识库：${res.note.rel_path}`);
      onBookMutated?.();
    } catch (err) {
      showBanner(err.message);
    } finally {
      setExportingKb(false);
    }
  };

  // Text selection floating toolbar inside reader
  const handleMouseUp = () => {
    if (isPdf) return;
    const sel = window.getSelection();
    const text = sel ? sel.toString().trim() : '';
    if (!text || text.length < 2 || !scrollContainerRef.current) {
      setSelectionBar(null);
      return;
    }
    const anchor = sel.anchorNode;
    if (!anchor || !scrollContainerRef.current.contains(anchor)) {
      setSelectionBar(null);
      return;
    }
    const range = sel.getRangeAt(0);
    const rect = range.getBoundingClientRect();
    setSelectionBar({
      text: text.slice(0, 800),
      x: Math.max(120, Math.min(window.innerWidth - 160, rect.left + rect.width / 2)),
      y: Math.max(64, rect.top - 46),
    });
  };

  // In-book live search highlighting (DOM TreeWalker on contentArticleRef)
  useEffect(() => {
    const container = contentArticleRef.current;
    if (!container || isPdf) return;

    // Clear previous <mark> tags cleanly
    container.querySelectorAll('mark.reader-search-hit').forEach((mark) => {
      const parent = mark.parentNode;
      if (!parent) return;
      parent.replaceChild(document.createTextNode(mark.textContent || ''), mark);
      parent.normalize();
    });

    const q = searchQuery.trim();
    if (!q || !searchOpen) {
      setMatchCount(0);
      setActiveMatchIdx(0);
      return;
    }

    const lowerQ = q.toLowerCase();
    const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, {
      acceptNode: (node) => {
        const p = node.parentElement;
        if (!p || p.closest('.katex') || p.tagName === 'SCRIPT' || p.tagName === 'STYLE') {
          return NodeFilter.FILTER_REJECT;
        }
        return node.nodeValue && node.nodeValue.toLowerCase().includes(lowerQ)
          ? NodeFilter.FILTER_ACCEPT
          : NodeFilter.FILTER_SKIP;
      },
    });

    const textNodes = [];
    while (walker.nextNode()) textNodes.push(walker.currentNode);

    const marks = [];
    for (const node of textNodes) {
      const val = node.nodeValue;
      const lower = val.toLowerCase();
      let idx = 0;
      const frag = document.createDocumentFragment();
      while (true) {
        const hit = lower.indexOf(lowerQ, idx);
        if (hit === -1) break;
        if (hit > idx) frag.appendChild(document.createTextNode(val.slice(idx, hit)));
        const mark = document.createElement('mark');
        mark.className = 'reader-search-hit';
        mark.textContent = val.slice(hit, hit + q.length);
        frag.appendChild(mark);
        marks.push(mark);
        idx = hit + q.length;
      }
      if (idx < val.length) frag.appendChild(document.createTextNode(val.slice(idx)));
      node.parentNode?.replaceChild(frag, node);
    }

    setMatchCount(marks.length);
    setActiveMatchIdx(marks.length > 0 ? 0 : 0);
    if (marks[0]) {
      marks[0].classList.add('reader-search-active');
      marks[0].scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [searchQuery, searchOpen, rendered.html, renderMode, rawText, isPdf]);

  const stepSearchMatch = (delta) => {
    const container = contentArticleRef.current;
    if (!container) return;
    const marks = Array.from(container.querySelectorAll('mark.reader-search-hit'));
    if (!marks.length) return;
    marks.forEach((m) => m.classList.remove('reader-search-active'));
    const nextIdx = (activeMatchIdx + delta + marks.length) % marks.length;
    setActiveMatchIdx(nextIdx);
    marks[nextIdx].classList.add('reader-search-active');
    marks[nextIdx].scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  // Keyboard shortcuts inside reader
  useEffect(() => {
    const onKey = (e) => {
      const tag = document.activeElement?.tagName;
      const inInput = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

      if (e.key === 'Escape') {
        e.stopPropagation();
        if (aaOpen) setAaOpen(false);
        else if (searchOpen) { setSearchOpen(false); setSearchQuery(''); }
        else handleExitReader();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        if (!isPdf) {
          e.preventDefault();
          e.stopPropagation();
          setSearchOpen(true);
          setTimeout(() => searchInputRef.current?.focus(), 40);
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        e.stopPropagation();
        handleAddBookmark();
        return;
      }
      if (!inInput && !isPdf) {
        if (e.key === 'ArrowRight' || e.key === 'PageDown') {
          e.preventDefault();
          turnPage(1);
        } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
          e.preventDefault();
          turnPage(-1);
        }
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [aaOpen, searchOpen, isPdf, handleExitReader]);

  const widthClass = pageWidth === 'narrow' ? 'max-w-2xl' : pageWidth === 'wide' ? 'max-w-5xl' : 'max-w-3xl';
  const fontStack = fontFamily === 'serif'
    ? '"Songti SC", "Noto Serif SC", "SimSun", Georgia, serif'
    : '"PingFang SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-[2px] ${fullscreen ? 'p-0' : 'p-2 sm:p-4'}`}
      onClick={(e) => e.target === e.currentTarget && handleExitReader()}
    >
      <div
        className={`relative flex flex-col overflow-hidden shadow-2xl border transition-all ${
          fullscreen ? 'w-screen h-screen rounded-none' : 'w-full max-w-[1320px] h-[94vh] rounded-2xl'
        }`}
        style={{ backgroundColor: palette.bg, borderColor: palette.border, color: palette.text }}
      >
        {/* Top Professional Reader Toolbar */}
        <header
          className="px-3.5 py-2 border-b flex flex-wrap items-center justify-between gap-2 shrink-0 select-none relative z-20"
          style={{ backgroundColor: palette.panelBg, borderColor: palette.border }}
        >
          {/* Left: Exit + Book Identity + Session Timer */}
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={handleExitReader}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border text-xs font-medium cursor-pointer hover:opacity-80 shrink-0"
              style={{ borderColor: palette.border, backgroundColor: palette.bg, color: palette.text }}
              title="保存当前阅读位置并返回书架 (Esc)"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>返回</span>
            </button>

            <div className="min-w-0">
              <div className="text-sm font-semibold truncate">《{bookMeta.title}》</div>
            </div>

            <span
              className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-full text-xs tabular-nums shrink-0"
              style={{ backgroundColor: palette.codeBg, color: palette.muted }}
              title="本次连续阅读计时（每分钟自动写入本地数据库）"
            >
              本次 {sessionMinutes} 分钟 · 累计 {(bookMeta.minutes || 0)} 分钟
            </span>
          </div>

          {/* Right: Reader Actions */}
          <div className="flex items-center gap-1.5 shrink-0 text-xs">
            {!isPdf && renderMode === 'markdown' && rendered.toc.length > 0 && (
              <button
                type="button"
                onClick={() => setTocOpen((v) => !v)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border cursor-pointer transition"
                style={{
                  borderColor: palette.border,
                  backgroundColor: tocOpen ? palette.accent : palette.bg,
                  color: tocOpen ? '#ffffff' : palette.text,
                }}
                title="章节目录大纲"
              >
                <List className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">目录</span>
              </button>
            )}

            {!isPdf && (
              <button
                type="button"
                onClick={() => {
                  setSearchOpen((v) => !v);
                  setTimeout(() => searchInputRef.current?.focus(), 40);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border cursor-pointer transition"
                style={{
                  borderColor: palette.border,
                  backgroundColor: searchOpen ? palette.accent : palette.bg,
                  color: searchOpen ? '#ffffff' : palette.text,
                }}
                title="书内全文搜索 (Ctrl+F)"
              >
                <Search className="w-3.5 h-3.5" />
                <span className="hidden md:inline">搜书</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => handleAddBookmark()}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border cursor-pointer transition hover:opacity-85"
              style={{ borderColor: palette.border, backgroundColor: palette.bg, color: palette.text }}
              title="在当前阅读位置添加书签 (Ctrl+D)"
            >
              <Bookmark className="w-3.5 h-3.5" />
              <span className="hidden md:inline">加书签</span>
            </button>

            <button
              type="button"
              onClick={() => setRightDrawerOpen((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border cursor-pointer transition"
              style={{
                borderColor: palette.border,
                backgroundColor: rightDrawerOpen ? palette.accent : palette.bg,
                color: rightDrawerOpen ? '#ffffff' : palette.text,
              }}
              title="打开笔记、摘录与书签侧栏"
            >
              <NotebookPen className="w-3.5 h-3.5" />
              <span>笔记/书签 ({notes.length + bookmarks.length})</span>
            </button>

            {!isPdf && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setAaOpen((v) => !v)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border font-semibold cursor-pointer transition"
                  style={{
                    borderColor: palette.border,
                    backgroundColor: aaOpen ? palette.accent : palette.bg,
                    color: aaOpen ? '#ffffff' : palette.text,
                  }}
                  title="排版、主题、字体与渲染模式设置"
                >
                  <Type className="w-3.5 h-3.5" />
                  <span>Aa</span>
                </button>

                {/* Aa Typography Settings Popover */}
                {aaOpen && (
                  <div
                    className="absolute right-0 top-10 w-80 rounded-2xl border shadow-2xl p-4 space-y-3.5 z-40 text-xs"
                    style={{ backgroundColor: palette.panelBg, borderColor: palette.border, color: palette.text }}
                  >
                    <div className="flex items-center justify-between font-semibold">
                      <span>排版与护眼设置</span>
                      <button type="button" onClick={() => setAaOpen(false)} className="cursor-pointer opacity-70 hover:opacity-100">
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {/* Render Mode */}
                    <div className="space-y-1.5">
                      <div style={{ color: palette.muted }}>渲染模式</div>
                      <div className="grid grid-cols-2 gap-1.5">
                        {[
                          { id: 'markdown', label: 'MD + LaTeX 排版' },
                          { id: 'plain', label: '纯文本小说模式' },
                        ].map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => setRenderMode(m.id)}
                            className="py-1.5 rounded-xl border font-medium cursor-pointer"
                            style={{
                              borderColor: renderMode === m.id ? palette.accent : palette.border,
                              backgroundColor: renderMode === m.id ? palette.accent : palette.bg,
                              color: renderMode === m.id ? '#ffffff' : palette.text,
                            }}
                          >
                            {m.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* 4 Eye-care Themes */}
                    <div className="space-y-1.5">
                      <div style={{ color: palette.muted }}>护眼纸张主题</div>
                      <div className="grid grid-cols-4 gap-1.5">
                        {READER_THEMES.map((rt) => (
                          <button
                            key={rt.id}
                            type="button"
                            onClick={() => setReaderTheme(rt.id)}
                            className="py-1.5 rounded-xl border text-center cursor-pointer font-medium"
                            style={{
                              backgroundColor: rt.bg,
                              color: rt.text,
                              borderColor: readerTheme === rt.id ? rt.accent : rt.border,
                              boxShadow: readerTheme === rt.id ? `0 0 0 1.5px ${rt.accent}` : 'none',
                            }}
                          >
                            {rt.label.slice(0, 2)}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Font Size */}
                    <div className="space-y-1.5">
                      <div className="flex justify-between">
                        <span style={{ color: palette.muted }}>字号大小</span>
                        <span className="font-semibold tabular-nums">{fontSize}px</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setFontSize((s) => Math.max(13, s - 1))}
                          className="px-3 py-1 rounded-lg border cursor-pointer font-semibold"
                          style={{ borderColor: palette.border, backgroundColor: palette.bg }}
                        >
                          A-
                        </button>
                        <input
                          type="range"
                          min="13"
                          max="24"
                          value={fontSize}
                          onChange={(e) => setFontSize(Number(e.target.value))}
                          className="flex-1 cursor-pointer"
                          style={{ accentColor: palette.accent }}
                        />
                        <button
                          type="button"
                          onClick={() => setFontSize((s) => Math.min(24, s + 1))}
                          className="px-3 py-1 rounded-lg border cursor-pointer font-semibold"
                          style={{ borderColor: palette.border, backgroundColor: palette.bg }}
                        >
                          A+
                        </button>
                      </div>
                    </div>

                    {/* Line Height & Font Family */}
                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1.5">
                        <div style={{ color: palette.muted }}>行距</div>
                        <div className="grid grid-cols-3 gap-1">
                          {[
                            { v: 1.6, l: '紧' },
                            { v: 1.85, l: '适' },
                            { v: 2.15, l: '宽' },
                          ].map((lh) => (
                            <button
                              key={lh.v}
                              type="button"
                              onClick={() => setLineHeight(lh.v)}
                              className="py-1 rounded-lg border cursor-pointer"
                              style={{
                                borderColor: lineHeight === lh.v ? palette.accent : palette.border,
                                backgroundColor: lineHeight === lh.v ? palette.accent : palette.bg,
                                color: lineHeight === lh.v ? '#ffffff' : palette.text,
                              }}
                            >
                              {lh.l}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <div style={{ color: palette.muted }}>字体</div>
                        <div className="grid grid-cols-2 gap-1">
                          {[
                            { v: 'sans', l: '黑体' },
                            { v: 'serif', l: '宋体' },
                          ].map((ff) => (
                            <button
                              key={ff.v}
                              type="button"
                              onClick={() => setFontFamily(ff.v)}
                              className="py-1 rounded-lg border cursor-pointer"
                              style={{
                                borderColor: fontFamily === ff.v ? palette.accent : palette.border,
                                backgroundColor: fontFamily === ff.v ? palette.accent : palette.bg,
                                color: fontFamily === ff.v ? '#ffffff' : palette.text,
                              }}
                            >
                              {ff.l}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Page Width */}
                    <div className="space-y-1.5">
                      <div style={{ color: palette.muted }}>阅读版心宽度</div>
                      <div className="grid grid-cols-3 gap-1.5">
                        {[
                          { id: 'narrow', label: '窄版小说' },
                          { id: 'standard', label: '标准阅读' },
                          { id: 'wide', label: '宽屏公式' },
                        ].map((w) => (
                          <button
                            key={w.id}
                            type="button"
                            onClick={() => setPageWidth(w.id)}
                            className="py-1 rounded-lg border cursor-pointer"
                            style={{
                              borderColor: pageWidth === w.id ? palette.accent : palette.border,
                              backgroundColor: pageWidth === w.id ? palette.accent : palette.bg,
                              color: pageWidth === w.id ? '#ffffff' : palette.text,
                            }}
                          >
                            {w.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => setFullscreen((v) => !v)}
              className="w-7 h-7 rounded-xl border flex items-center justify-center cursor-pointer"
              style={{ borderColor: palette.border, backgroundColor: palette.bg, color: palette.text }}
              title={fullscreen ? '退出专注全屏' : '专注全屏阅读'}
            >
              {fullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>
          </div>
        </header>

        {/* In-Book Search Bar (Ctrl+F) */}
        {searchOpen && !isPdf && (
          <div
            className="px-4 py-2 border-b flex items-center justify-between gap-2 text-xs shrink-0"
            style={{ backgroundColor: palette.panelBg, borderColor: palette.border }}
          >
            <div className="flex items-center gap-2 flex-1 max-w-md">
              <Search className="w-3.5 h-3.5 shrink-0" style={{ color: palette.muted }} />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') stepSearchMatch(e.shiftKey ? -1 : 1);
                }}
                placeholder="输入书内关键词搜索，回车跳转下一处..."
                className="flex-1 px-2.5 py-1 rounded-lg border outline-none"
                style={{ backgroundColor: palette.bg, borderColor: palette.border, color: palette.text }}
              />
            </div>

            <div className="flex items-center gap-1.5">
              <span className="tabular-nums" style={{ color: palette.muted }}>
                {matchCount > 0 ? `${activeMatchIdx + 1} / ${matchCount}` : (searchQuery ? '无匹配' : '')}
              </span>
              <button
                type="button"
                onClick={() => stepSearchMatch(-1)}
                disabled={matchCount === 0}
                className="px-2 py-1 rounded-lg border cursor-pointer disabled:opacity-40"
                style={{ borderColor: palette.border, backgroundColor: palette.bg }}
              >
                上一处
              </button>
              <button
                type="button"
                onClick={() => stepSearchMatch(1)}
                disabled={matchCount === 0}
                className="px-2 py-1 rounded-lg border cursor-pointer disabled:opacity-40"
                style={{ borderColor: palette.border, backgroundColor: palette.bg }}
              >
                下一处
              </button>
              <button
                type="button"
                onClick={() => { setSearchOpen(false); setSearchQuery(''); }}
                className="p-1 rounded-lg cursor-pointer opacity-70 hover:opacity-100"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Thin Top Progress Line */}
        <div className="h-0.5 w-full shrink-0" style={{ backgroundColor: palette.border }}>
          <div className="h-full transition-all duration-150" style={{ width: `${progressPct}%`, backgroundColor: palette.accent }} />
        </div>

        {/* Main 3-Pane Body: Left TOC | Center Reader Canvas | Right Notes & Bookmarks Drawer */}
        <div className="flex-1 min-h-0 flex overflow-hidden relative">
          {/* Left TOC Sidebar */}
          {!isPdf && renderMode === 'markdown' && tocOpen && rendered.toc.length > 0 && (
            <aside
              className="hidden md:flex w-60 shrink-0 border-r flex-col overflow-y-auto desk-scrollbar p-3 space-y-1 text-xs"
              style={{ backgroundColor: palette.panelBg, borderColor: palette.border }}
            >
              <div className="font-semibold pb-1.5 mb-1 border-b" style={{ borderColor: palette.border, color: palette.muted }}>
                目录大纲 ({rendered.toc.length})
              </div>
              {rendered.toc.map((item) => {
                const isCur = activeHeading.id === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => jumpToHeading(item.id)}
                    className="w-full text-left py-1 px-2 rounded-lg truncate cursor-pointer transition"
                    style={{
                      paddingLeft: `${(item.level - 1) * 12 + 8}px`,
                      backgroundColor: isCur ? palette.codeBg : 'transparent',
                      color: isCur ? palette.accent : (item.level === 1 ? palette.text : palette.muted),
                      fontWeight: isCur || item.level === 1 ? 600 : 400,
                    }}
                    title={item.text}
                  >
                    {item.text}
                  </button>
                );
              })}
            </aside>
          )}

          {/* Center Reading Area */}
          <div className="flex-1 min-w-0 h-full overflow-hidden relative">
            {isPdf ? (
              <iframe
                src={`/api/files/${bookMeta.file_id}/content`}
                title={bookMeta.title}
                className="w-full h-full border-0"
              />
            ) : (
              <div
                ref={scrollContainerRef}
                onScroll={handleScroll}
                onMouseUp={handleMouseUp}
                className="w-full h-full overflow-y-auto desk-scrollbar px-6 sm:px-14 py-8"
                style={{
                  backgroundColor: palette.bg,
                  color: palette.text,
                  '--reader-border': palette.border,
                  '--reader-code-bg': palette.codeBg,
                  '--reader-quote-bg': palette.quoteBg,
                  '--reader-muted': palette.muted,
                  '--reader-accent': palette.accent,
                }}
              >
                <div className={`mx-auto ${widthClass}`} ref={contentArticleRef}>
                  {contentLoading ? (
                    <div className="py-16 text-center text-sm opacity-65">正在加载本地电子书并定位上次阅读位置...</div>
                  ) : renderMode === 'markdown' ? (
                    <article
                      className="md-reader-prose"
                      style={{ fontSize: `${fontSize}px`, lineHeight, fontFamily: fontStack }}
                      dangerouslySetInnerHTML={{ __html: rendered.html }}
                    />
                  ) : (
                    <div
                      className="whitespace-pre-wrap tracking-wide"
                      style={{ fontSize: `${fontSize}px`, lineHeight, fontFamily: fontStack }}
                    >
                      {rawText}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Floating Notification Pill inside Reader */}
            {readerBanner && (
              <div
                className="absolute top-3 left-1/2 -translate-x-1/2 z-30 px-3.5 py-1.5 rounded-full shadow-lg text-xs font-medium pointer-events-none"
                style={{ backgroundColor: palette.accent, color: '#ffffff' }}
              >
                {readerBanner}
              </div>
            )}
          </div>

          {/* Right Notes & Bookmarks Drawer */}
          {rightDrawerOpen && (
            <aside
              className="w-full sm:w-80 lg:w-96 shrink-0 border-l flex flex-col overflow-hidden text-xs"
              style={{ backgroundColor: palette.panelBg, borderColor: palette.border }}
            >
              {/* Drawer Tabs */}
              <div className="p-2.5 border-b flex items-center justify-between gap-2 shrink-0" style={{ borderColor: palette.border }}>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setRightTab('notes')}
                    className="px-2.5 py-1 rounded-xl font-medium cursor-pointer"
                    style={{
                      backgroundColor: rightTab === 'notes' ? palette.accent : palette.bg,
                      color: rightTab === 'notes' ? '#ffffff' : palette.text,
                    }}
                  >
                    划线与笔记 ({notes.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setRightTab('bookmarks')}
                    className="px-2.5 py-1 rounded-xl font-medium cursor-pointer"
                    style={{
                      backgroundColor: rightTab === 'bookmarks' ? palette.accent : palette.bg,
                      color: rightTab === 'bookmarks' ? '#ffffff' : palette.text,
                    }}
                  >
                    书签 ({bookmarks.length})
                  </button>
                </div>
                <button type="button" onClick={() => setRightDrawerOpen(false)} className="p-1 rounded-lg cursor-pointer opacity-70 hover:opacity-100">
                  <X className="w-4 h-4" />
                </button>
              </div>

              {rightTab === 'notes' ? (
                <>
                  {/* Note Composer */}
                  <form onSubmit={handleSaveNote} className="p-3 border-b space-y-2 shrink-0" style={{ borderColor: palette.border }}>
                    {draftQuote && (
                      <div
                        className="p-2 rounded-xl border-l-3 flex items-start justify-between gap-2"
                        style={{
                          backgroundColor: palette.bg,
                          borderLeft: `3px solid ${NOTE_COLORS.find((c) => c.id === draftColor)?.bar || palette.accent}`,
                        }}
                      >
                        <span className="line-clamp-3 leading-relaxed opacity-90">“{draftQuote}”</span>
                        <button type="button" onClick={() => setDraftQuote('')} className="cursor-pointer opacity-60 shrink-0">
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}

                    <textarea
                      ref={noteInputRef}
                      rows={3}
                      value={draftNote}
                      onChange={(e) => setDraftNote(e.target.value)}
                      placeholder="写下你的想法、公式推导或批注（或在正文选中文字划线摘录）..."
                      className="w-full p-2.5 rounded-xl border outline-none resize-none leading-relaxed"
                      style={{ backgroundColor: palette.bg, borderColor: palette.border, color: palette.text }}
                    />

                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        {NOTE_COLORS.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => setDraftColor(c.id)}
                            className="w-4 h-4 rounded-full cursor-pointer"
                            style={{
                              backgroundColor: c.bar,
                              outline: draftColor === c.id ? `2px solid ${palette.text}` : 'none',
                              outlineOffset: '1.5px',
                            }}
                            title={c.label}
                          />
                        ))}
                      </div>
                      <button
                        type="submit"
                        disabled={!draftQuote.trim() && !draftNote.trim()}
                        className="px-3 py-1 rounded-xl font-semibold cursor-pointer disabled:opacity-40"
                        style={{ backgroundColor: palette.accent, color: '#ffffff' }}
                      >
                        保存笔记
                      </button>
                    </div>
                  </form>

                  {/* Saved Notes List */}
                  <div className="flex-1 overflow-y-auto desk-scrollbar p-3 space-y-2.5">
                    {notes.length === 0 ? (
                      <div className="py-10 text-center space-y-1 opacity-70">
                        <div>还没有本书的划线或笔记</div>
                        <div>在正文里选中任意段落即可弹出划线工具栏</div>
                      </div>
                    ) : (
                      notes.map((item) => {
                        const colObj = NOTE_COLORS.find((c) => c.id === item.color) || NOTE_COLORS[0];
                        return (
                          <div
                            key={item.id}
                            className="rounded-xl p-2.5 border space-y-1.5"
                            style={{
                              backgroundColor: palette.bg,
                              borderColor: palette.border,
                              borderLeft: `3px solid ${colObj.bar}`,
                            }}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <button
                                type="button"
                                onClick={() => jumpToRatio(item.scroll_ratio)}
                                className="truncate font-medium hover:underline cursor-pointer"
                                style={{ color: palette.accent }}
                                title="点击回跳到该笔记所在阅读位置"
                              >
                                📍 {item.heading_title || '定位回跳'} · {item.progress}%
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteNote(item.id)}
                                className="p-0.5 rounded cursor-pointer opacity-60 hover:opacity-100 shrink-0"
                                title="删除该条笔记"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            {item.quote && (
                              <div
                                className="px-2 py-1.5 rounded-lg leading-relaxed"
                                style={{ backgroundColor: colObj.bg }}
                              >
                                “{item.quote}”
                              </div>
                            )}

                            {item.note && (
                              <div className="leading-relaxed whitespace-pre-wrap">{item.note}</div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>

                  {/* Export All Book Notes to Knowledge Base */}
                  <div className="p-2.5 border-t shrink-0" style={{ borderColor: palette.border }}>
                    <button
                      type="button"
                      onClick={handleExportToKb}
                      disabled={exportingKb || (notes.length === 0 && bookmarks.length === 0)}
                      className="w-full py-1.5 rounded-xl border font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45"
                      style={{ backgroundColor: palette.bg, borderColor: palette.border, color: palette.accent }}
                    >
                      <FileOutput className="w-3.5 h-3.5" />
                      <span>{exportingKb ? '正在导出...' : '一键导出全部笔记至「03 我的知识库」'}</span>
                    </button>
                  </div>
                </>
              ) : (
                <>
                  {/* Bookmark Quick Add */}
                  <div className="p-3 border-b flex items-center gap-2 shrink-0" style={{ borderColor: palette.border }}>
                    <input
                      type="text"
                      value={bookmarkLabel}
                      onChange={(e) => setBookmarkLabel(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && handleAddBookmark('', bookmarkLabel)}
                      placeholder="书签名称（留空则自动用当前章节名）"
                      className="flex-1 px-2.5 py-1.5 rounded-xl border outline-none"
                      style={{ backgroundColor: palette.bg, borderColor: palette.border, color: palette.text }}
                    />
                    <button
                      type="button"
                      onClick={() => handleAddBookmark('', bookmarkLabel)}
                      className="px-3 py-1.5 rounded-xl font-semibold cursor-pointer shrink-0"
                      style={{ backgroundColor: palette.accent, color: '#ffffff' }}
                    >
                      添加
                    </button>
                  </div>

                  {/* Saved Bookmarks List */}
                  <div className="flex-1 overflow-y-auto desk-scrollbar p-3 space-y-2">
                    {bookmarks.length === 0 ? (
                      <div className="py-10 text-center space-y-1 opacity-70">
                        <div>暂无书签</div>
                        <div>点击顶栏「加书签」或按 Ctrl+D 记录当前位置</div>
                      </div>
                    ) : (
                      bookmarks.map((bm) => (
                        <div
                          key={bm.id}
                          className="rounded-xl p-2.5 border space-y-1"
                          style={{ backgroundColor: palette.bg, borderColor: palette.border }}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => jumpToRatio(bm.scroll_ratio)}
                              className="flex items-center gap-1.5 font-semibold truncate hover:underline cursor-pointer"
                              style={{ color: palette.accent }}
                            >
                              <BookmarkCheck className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">{bm.label}</span>
                            </button>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <span className="tabular-nums" style={{ color: palette.muted }}>{bm.progress}%</span>
                              <button
                                type="button"
                                onClick={() => handleDeleteBookmark(bm.id)}
                                className="p-0.5 cursor-pointer opacity-60 hover:opacity-100"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                          {bm.excerpt && (
                            <div className="line-clamp-2 opacity-75 leading-relaxed">{bm.excerpt}</div>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </>
              )}
            </aside>
          )}
        </div>

        {/* Floating Selection Highlight Popover */}
        {selectionBar && (
          <div
            className="fixed z-50 -translate-x-1/2 flex items-center gap-1 px-2 py-1.5 rounded-xl shadow-2xl border text-xs"
            style={{
              left: `${selectionBar.x}px`,
              top: `${selectionBar.y}px`,
              backgroundColor: '#232b22',
              borderColor: '#3f4f3d',
              color: '#f4f7f2',
            }}
          >
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setDraftQuote(selectionBar.text);
                setRightTab('notes');
                setRightDrawerOpen(true);
                setSelectionBar(null);
                setTimeout(() => noteInputRef.current?.focus(), 60);
              }}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg hover:bg-white/15 cursor-pointer font-medium"
            >
              <NotebookPen className="w-3.5 h-3.5" />
              <span>划线记笔记</span>
            </button>
            <span className="opacity-30">|</span>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                handleAddBookmark(selectionBar.text, selectionBar.text.slice(0, 18));
                setSelectionBar(null);
              }}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg hover:bg-white/15 cursor-pointer"
            >
              <Bookmark className="w-3.5 h-3.5" />
              <span>存书签</span>
            </button>
            <span className="opacity-30">|</span>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                navigator.clipboard?.writeText(selectionBar.text).catch(() => {});
                setSelectionBar(null);
                showBanner('已复制选中文字');
              }}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg hover:bg-white/15 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>复制</span>
            </button>
          </div>
        )}

        {/* Bottom Professional Reading Status Bar */}
        <footer
          className="px-4 py-2 border-t flex flex-wrap items-center justify-between gap-3 text-xs shrink-0 select-none"
          style={{ backgroundColor: palette.panelBg, borderColor: palette.border, color: palette.muted }}
        >
          <div className="flex items-center gap-2 min-w-0 max-w-[34%]">
            <span className="truncate font-medium" style={{ color: palette.text }}>
              {activeHeading.title || (isPdf ? 'PDF 原版视图' : '正文阅读中')}
            </span>
            {!isPdf && textStats.chars > 0 && (
              <span className="hidden xl:inline shrink-0 tabular-nums">
                · 约 {textStats.chars.toLocaleString()} 字 · 预计还需 {textStats.remainMin} 分钟
              </span>
            )}
          </div>

          {/* Interactive Progress Scrubber */}
          <div className="flex items-center gap-2.5 flex-1 max-w-md min-w-[160px]">
            <input
              type="range"
              min="0"
              max="100"
              value={progressPct}
              onChange={(e) => jumpToRatio(Number(e.target.value) / 100)}
              className="flex-1 cursor-pointer"
              style={{ accentColor: palette.accent }}
              title="拖动快速跳转阅读进度"
            />
            <span className="font-semibold tabular-nums w-10 text-right" style={{ color: palette.accent }}>
              {progressPct}%
            </span>
          </div>

          {/* Page Turn Controls */}
          <div className="flex items-center gap-1.5 shrink-0">
            {!isPdf ? (
              <>
                <button
                  type="button"
                  onClick={() => turnPage(-1)}
                  className="inline-flex items-center gap-0.5 px-2.5 py-1 rounded-lg border cursor-pointer hover:opacity-80"
                  style={{ borderColor: palette.border, backgroundColor: palette.bg, color: palette.text }}
                  title="上一页 (← / PageUp)"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>上一页</span>
                </button>
                <button
                  type="button"
                  onClick={() => turnPage(1)}
                  className="inline-flex items-center gap-0.5 px-2.5 py-1 rounded-lg border cursor-pointer hover:opacity-80"
                  style={{ borderColor: palette.border, backgroundColor: palette.bg, color: palette.text }}
                  title="下一页 (→ / PageDown)"
                >
                  <span>下一页</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => { flushPosition(true); showBanner(`已保存 PDF 阅读进度 ${progressPct}%`); }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-medium cursor-pointer"
                style={{ backgroundColor: palette.accent, color: '#ffffff' }}
              >
                <Check className="w-3.5 h-3.5" /> 保存进度
              </button>
            )}
          </div>
        </footer>
      </div>
    </div>
  );
}
