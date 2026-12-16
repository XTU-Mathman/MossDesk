import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Plus,
  Upload,
  Search,
  BookOpen,
  Star,
  Check,
  CheckSquare,
  Square,
  Trash2,
  X,
  Save,
  NotebookPen,
  Download,
  Pin,
  Rss,
  Image as ImageIcon,
  Trophy,
  LayoutGrid,
  List as ListIcon,
  Tag,
  FolderInput,
  SlidersHorizontal,
} from 'lucide-react';
import { api } from '../api.js';
import { renderMarkdownWithLatex } from '../utils/renderMarkdown.js';
import { POSTER_THEMES, renderQuotePosterDataUrl, renderReadingReportDataUrl } from '../utils/quotePoster.js';
import BookReaderModal from './BookReaderModal.jsx';
import { confirmDelete } from '../utils/confirmDialog.js';

const DEFAULT_BOOK_CATEGORIES = ['小说文学', '专业技术', '科研专著', '社科人文', '人物传记', '随笔杂谈'];
const BOOK_CAT_SEP = ' / ';
const MAX_BOOK_CAT_DEPTH = 3;

function getBookCatDepth(path = '') {
  return String(path || '').split(BOOK_CAT_SEP).filter(Boolean).length;
}

function getBookCatShortName(path = '') {
  const parts = String(path || '').split(BOOK_CAT_SEP).filter(Boolean);
  return parts[parts.length - 1] || String(path || '');
}

function isInBookCatOrDescendant(bookCat = '', filterCat = '') {
  if (!filterCat || filterCat === '全部') return true;
  const bc = String(bookCat || '');
  return bc === filterCat || bc.startsWith(`${filterCat}${BOOK_CAT_SEP}`);
}

function buildBookCatTree(paths = []) {
  const roots = [];
  const map = new Map();
  const ensure = (raw) => {
    const parts = String(raw || '').split(BOOK_CAT_SEP).filter(Boolean).slice(0, MAX_BOOK_CAT_DEPTH);
    if (!parts.length) return null;
    const norm = parts.join(BOOK_CAT_SEP);
    if (map.has(norm)) return map.get(norm);
    const node = { path: norm, name: parts[parts.length - 1], depth: parts.length, children: [] };
    map.set(norm, node);
    if (parts.length === 1) {
      roots.push(node);
    } else {
      const parent = ensure(parts.slice(0, -1).join(BOOK_CAT_SEP));
      if (parent && !parent.children.some((c) => c.path === norm)) {
        parent.children.push(node);
      }
    }
    return node;
  };
  for (const p of paths) ensure(p);
  return roots;
}

function flattenBookCatTree(nodes = [], out = []) {
  for (const n of nodes) {
    out.push(n);
    if (n.children?.length) flattenBookCatTree(n.children, out);
  }
  return out;
}

const STATUS_TABS = [
  { id: 'all', label: '全部藏书' },
  { id: 'reading', label: '正在阅读' },
  { id: 'want', label: '想读清单' },
  { id: 'finished', label: '已读完' },
];

const COVER_THEMES = {
  matcha: {
    label: '森系青苔',
    bg: 'linear-gradient(155deg, #dfead5 0%, #bdd4ae 100%)',
    spine: 'rgba(65, 96, 51, 0.24)',
    text: '#23331e',
    sub: '#486040',
    sealBg: 'rgba(255,255,255,0.62)',
  },
  indigo: {
    label: '靛蓝夜空',
    bg: 'linear-gradient(155deg, #2b3f63 0%, #1a2740 100%)',
    spine: 'rgba(0, 0, 0, 0.30)',
    text: '#f4efe6',
    sub: '#b9c6db',
    sealBg: 'rgba(255,255,255,0.16)',
  },
  amber: {
    label: '暖茶米纸',
    bg: 'linear-gradient(155deg, #f3e7d1 0%, #dfc69c 100%)',
    spine: 'rgba(122, 86, 40, 0.22)',
    text: '#3c2a16',
    sub: '#6f5332',
    sealBg: 'rgba(255,255,255,0.62)',
  },
  terracotta: {
    label: '陶土夕阳',
    bg: 'linear-gradient(155deg, #c17665 0%, #945142 100%)',
    spine: 'rgba(0, 0, 0, 0.24)',
    text: '#fdf6f0',
    sub: '#f1d2c8',
    sealBg: 'rgba(255,255,255,0.18)',
  },
  forest: {
    label: '暮夜松墨',
    bg: 'linear-gradient(155deg, #325340 0%, #1e3729 100%)',
    spine: 'rgba(0, 0, 0, 0.30)',
    text: '#eef5ee',
    sub: '#b6ceb9',
    sealBg: 'rgba(255,255,255,0.16)',
  },
  plum: {
    label: '烟紫诗集',
    bg: 'linear-gradient(155deg, #695075 0%, #463352 100%)',
    spine: 'rgba(0, 0, 0, 0.28)',
    text: '#f7f2fa',
    sub: '#d3c3dc',
    sealBg: 'rgba(255,255,255,0.16)',
  },
  slate: {
    label: '岩灰极简',
    bg: 'linear-gradient(155deg, #54646e 0%, #38444c 100%)',
    spine: 'rgba(0, 0, 0, 0.28)',
    text: '#f2f5f7',
    sub: '#c2ced6',
    sealBg: 'rgba(255,255,255,0.16)',
  },
};

function parseSavedCategories(raw = '') {
  if (!raw) return [...DEFAULT_BOOK_CATEGORIES];
  try {
    const arr = JSON.parse(raw);
    if (Array.isArray(arr) && arr.length > 0) {
      return Array.from(new Set(arr.map((s) => String(s || '').trim()).filter(Boolean)));
    }
  } catch {
    // ignore malformed json
  }
  return [...DEFAULT_BOOK_CATEGORIES];
}

function BookCover({ book, compact = false, mini = false }) {
  const palette = COVER_THEMES[book.cover_color] || COVER_THEMES.matcha;
  const statusLabel =
    book.status === 'finished'
      ? '已读完'
      : book.status === 'want'
        ? '想读'
        : `${book.progress || 0}%`;

  if (book.cover_image) {
    return (
      <div
        className={`relative aspect-[3/4] w-full ${mini ? 'rounded-r-md rounded-l-[2px]' : 'rounded-r-xl rounded-l-[4px]'} overflow-hidden select-none flex flex-col justify-between transition-all duration-300 bg-black/10`}
        style={{
          boxShadow: mini
            ? 'inset 4px 0 6px -3px rgba(0,0,0,0.28), 2px 4px 10px -2px rgba(20, 28, 20, 0.22)'
            : 'inset 11px 0 16px -8px rgba(0,0,0,0.34), 6px 14px 26px -8px rgba(20, 28, 20, 0.30), 1px 0 0 0 rgba(255,255,255,0.35)',
        }}
      >
        <img src={book.cover_image} alt={book.title} className="absolute inset-0 w-full h-full object-cover" />
        <div
          className={`absolute inset-y-0 left-0 ${mini ? 'w-1.5' : 'w-3.5'} pointer-events-none`}
          style={{ background: 'linear-gradient(90deg, rgba(0,0,0,0.34) 0%, rgba(255,255,255,0.22) 55%, rgba(0,0,0,0.08) 100%)' }}
        />
        {!mini && (
          <>
            <div className="relative z-10 p-2.5 flex items-center justify-between gap-1">
              <span className="px-1.5 py-0.5 rounded-md bg-black/50 backdrop-blur-[4px] text-white text-[10px] font-medium truncate max-w-[84px]">
                {book.is_pinned === 1 ? '📌 置顶' : (book.category || '书籍')}
              </span>
              <span className="px-1.5 py-0.5 rounded-md bg-black/50 backdrop-blur-[4px] text-white text-[10px] font-semibold tabular-nums">
                {statusLabel}
              </span>
            </div>
            <div className="relative z-10 p-2.5 pt-10 bg-gradient-to-t from-black/75 via-black/30 to-transparent space-y-1.5 text-white">
              <div className="text-xs font-semibold truncate">{book.title}</div>
              <div className="w-full h-1 rounded-full overflow-hidden bg-white/25">
                <div className="h-full rounded-full bg-white/95" style={{ width: `${book.progress || 0}%` }} />
              </div>
            </div>
          </>
        )}
      </div>
    );
  }

  return (
    <div
      className={`relative aspect-[3/4] w-full ${mini ? 'rounded-r-md rounded-l-[2px] p-1' : `rounded-r-xl rounded-l-[4px] ${compact ? 'p-3' : 'p-4'}`} overflow-hidden select-none flex flex-col justify-between transition-all duration-300`}
      style={{
        background: palette.bg,
        color: palette.text,
        boxShadow: mini
          ? 'inset 4px 0 6px -3px rgba(0,0,0,0.22), 2px 4px 10px -2px rgba(30, 38, 28, 0.22)'
          : 'inset 11px 0 16px -8px rgba(0,0,0,0.24), 6px 14px 26px -8px rgba(30, 38, 28, 0.28), 1px 0 0 0 rgba(255,255,255,0.40)',
      }}
    >
      {/* Realistic Left Spine Crease + Subtle Top Paper Highlight */}
      <div
        className={`absolute inset-y-0 left-0 ${mini ? 'w-1.5' : 'w-3.5'} pointer-events-none`}
        style={{
          background: `linear-gradient(90deg, ${palette.spine} 0%, rgba(255,255,255,0.28) 55%, rgba(0,0,0,0.08) 100%)`,
        }}
      />
      <div
        className="absolute inset-x-0 top-0 h-16 pointer-events-none"
        style={{ background: 'linear-gradient(180deg, rgba(255,255,255,0.22) 0%, transparent 100%)' }}
      />

      {mini ? (
        <div className="relative z-10 pl-1 my-auto text-center text-[9px] font-bold leading-tight line-clamp-2" style={{ fontFamily: '"Songti SC", "Noto Serif SC", serif' }}>
          {book.title}
        </div>
      ) : (
        <>
          <div
            className="absolute inset-2.5 left-4 rounded-md border pointer-events-none opacity-25"
            style={{ borderColor: palette.text }}
          />
          <div className="relative z-10 flex items-center justify-between gap-1 pl-2">
            <span
              className="px-1.5 py-0.5 rounded-md text-[10px] font-medium leading-none truncate max-w-[82px]"
              style={{ backgroundColor: palette.sealBg, color: palette.text }}
            >
              {book.is_pinned === 1 ? '📌 置顶' : (book.category || '书籍')}
            </span>
            <span
              className="px-1.5 py-0.5 rounded-md text-[10px] font-semibold leading-none shrink-0 tabular-nums"
              style={{ backgroundColor: palette.sealBg, color: palette.text }}
            >
              {statusLabel}
            </span>
          </div>

          <div className="relative z-10 pl-2 pr-1 my-auto space-y-2 text-center">
            <div
              className={`${compact ? 'text-sm' : 'text-base'} font-bold leading-snug line-clamp-3 tracking-wide`}
              style={{ fontFamily: '"Songti SC", "Noto Serif SC", "SimSun", Georgia, serif' }}
            >
              {book.title}
            </div>
            <div className="w-8 h-[1px] mx-auto opacity-35" style={{ backgroundColor: palette.text }} />
            <div className="text-xs truncate opacity-90" style={{ color: palette.sub }}>
              {book.author || '佚名'}
            </div>
          </div>

          <div className="relative z-10 pl-2 space-y-1.5">
            <div className="flex items-center justify-between text-[11px] opacity-85" style={{ color: palette.sub }}>
              <span className="truncate">{book.file_id ? '📎 本地原书' : '手记书目'}</span>
              {book.is_current === 1 && <span className="font-semibold shrink-0">★ 在读</span>}
            </div>
            <div className="w-full h-1 rounded-full overflow-hidden bg-black/15">
              <div
                className="h-full rounded-full transition-all"
                style={{ width: `${book.progress || 0}%`, backgroundColor: palette.text, opacity: 0.8 }}
              />
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export default function BookshelfView({
  books,
  files,
  savedCategories = '',
  onSaveCategories,
  aiConfigured,
  aiModel,
  initialStatusFilter = 'all',
  onCreateBook,
  onUpdateBook,
  onDeleteBook,
  onImportBookFile,
  onRefreshAll,
  onNotify,
  onOpenAiSettings,
}) {
  // Custom Book Categories (persisted in SQLite settings + merged with existing book categories)
  const [customCategories, setCustomCategories] = useState(() => parseSavedCategories(savedCategories));
  const [catManagerOpen, setCatManagerOpen] = useState(false);
  const [newCategoryInput, setNewCategoryInput] = useState('');
  const [newCategoryParent, setNewCategoryParent] = useState('');
  const [ctxMenu, setCtxMenu] = useState(null); // { book, x, y }

  useEffect(() => {
    if (!ctxMenu) return undefined;
    const close = () => setCtxMenu(null);
    window.addEventListener('click', close);
    window.addEventListener('scroll', close, true);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('scroll', close, true);
    };
  }, [ctxMenu]);

  const openBookCtxMenu = (e, book) => {
    e.preventDefault();
    e.stopPropagation();
    const x = Math.min(e.clientX, window.innerWidth - 210);
    const y = Math.min(e.clientY, window.innerHeight - 260);
    setCtxMenu({ book, x: Math.max(8, x), y: Math.max(8, y) });
  };

  useEffect(() => {
    setCustomCategories(parseSavedCategories(savedCategories));
  }, [savedCategories]);

  const bookCatTree = useMemo(() => {
    const set = new Set(customCategories);
    for (const b of books) {
      if (b.category && b.category.trim()) set.add(b.category.trim());
    }
    return buildBookCatTree(Array.from(set));
  }, [customCategories, books]);

  const flatBookCatNodes = useMemo(() => flattenBookCatTree(bookCatTree), [bookCatTree]);

  const allCategories = useMemo(() => flatBookCatNodes.map((n) => n.path), [flatBookCatNodes]);

  const customBookCatTree = useMemo(() => buildBookCatTree(customCategories), [customCategories]);
  const flatCustomBookCatNodes = useMemo(() => flattenBookCatTree(customBookCatTree), [customBookCatTree]);

  const persistCategories = async (nextList) => {
    const clean = Array.from(new Set(nextList.map((s) => s.trim()).filter(Boolean)));
    setCustomCategories(clean);
    await onSaveCategories?.(clean);
  };

  // Filters, View Mode & Display Layout
  const [viewMode, setViewMode] = useState('shelf'); // 'shelf' | 'plaza'
  const [displayMode, setDisplayMode] = useState(() => {
    try { return localStorage.getItem('mossdesk_shelf_display') || 'grid'; } catch { return 'grid'; }
  }); // 'grid' | 'list'
  const [statusFilter, setStatusFilter] = useState(initialStatusFilter);
  const [categoryFilter, setCategoryFilter] = useState(() => {
    try { return sessionStorage.getItem('mossdesk_books_cat') || '全部'; } catch { return '全部'; }
  });
  const [dragBookId, setDragBookId] = useState(null);
  const [dropCatPath, setDropCatPath] = useState('');

  useEffect(() => {
    try { sessionStorage.setItem('mossdesk_books_cat', categoryFilter); } catch { /* ignore */ }
  }, [categoryFilter]);

  const handleDropBookOnCat = async (catPath) => {
    if (!dragBookId || !catPath) return;
    const bid = dragBookId;
    setDragBookId(null);
    setDropCatPath('');
    await onUpdateBook?.(bid, { category: catPath });
    onNotify?.(`📚 已将书籍移至「${catPath}」`);
  };

  const recentReadingBooks = useMemo(() => {
    return [...books]
      .filter((b) => b.status === 'reading' || b.last_read_at || (b.progress || 0) > 0)
      .sort((a, b) => String(b.last_read_at || b.updated_at || '').localeCompare(String(a.last_read_at || a.updated_at || '')))
      .slice(0, 2);
  }, [books]);
  const [groupFilter, setGroupFilter] = useState('全部');
  const [sortBy, setSortBy] = useState('pinned');
  const [query, setQuery] = useState('');
  const [importing, setImporting] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);

  // Drag & Drop File Import Overlay State
  const [dragActive, setDragActive] = useState(false);
  const dragDepthRef = useRef(0);

  // Batch Management State
  const [batchMode, setBatchMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [batchBusy, setBatchBusy] = useState(false);
  const [batchGroupInput, setBatchGroupInput] = useState('');
  const [batchCategoryVal, setBatchCategoryVal] = useState('');

  // OPDS Library Modal State
  const [opdsOpen, setOpdsOpen] = useState(false);
  const [opdsUrl, setOpdsUrl] = useState('https://standardebooks.org/feeds/opds/new-releases');
  const [opdsLoading, setOpdsLoading] = useState(false);
  const [opdsFeed, setOpdsFeed] = useState(null);
  const [opdsError, setOpdsError] = useState('');
  const [opdsImportingIdx, setOpdsImportingIdx] = useState(-1);

  // Quote Poster & Report Modals
  const [plazaPoster, setPlazaPoster] = useState(null);
  const [reportBook, setReportBook] = useState(null);
  const [reportTheme, setReportTheme] = useState('matcha');

  // Add Book Modal state
  const [addOpen, setAddOpen] = useState(false);
  const [newBook, setNewBook] = useState({
    title: '',
    author: '',
    category: '小说文学',
    status: 'reading',
    progress: 0,
    cover_color: 'matcha',
    shelf_group: '',
    file_id: '',
    notes: '',
    is_current: false,
  });

  // Detail / Edit Modal state
  const [selectedBook, setSelectedBook] = useState(null);
  const [editForm, setEditForm] = useState(null);
  const [savingEdit, setSavingEdit] = useState(false);

  // Built-in Reader Modal state
  const [readerBook, setReaderBook] = useState(null);
  const [readerJump, setReaderJump] = useState(null);

  // Cross-Book Notes Plaza State
  const [plazaNotes, setPlazaNotes] = useState([]);
  const [plazaLoading, setPlazaLoading] = useState(false);
  const [plazaColor, setPlazaColor] = useState('all');
  const [plazaQuery, setPlazaQuery] = useState('');

  const importInputRef = useRef(null);
  const coverInputRef = useRef(null);

  useEffect(() => {
    try { localStorage.setItem('mossdesk_shelf_display', displayMode); } catch { /* ignore */ }
  }, [displayMode]);

  useEffect(() => {
    if (viewMode !== 'plaza') return;
    setPlazaLoading(true);
    api.getAllBookNotes()
      .then((res) => setPlazaNotes(res.notes || []))
      .catch(() => {})
      .finally(() => setPlazaLoading(false));
  }, [viewMode, books]);

  const filteredPlazaNotes = useMemo(() => {
    const kw = plazaQuery.trim().toLowerCase();
    return plazaNotes.filter((n) => {
      if (plazaColor !== 'all' && (n.color || 'green') !== plazaColor) return false;
      if (kw) {
        const hay = `${n.book_title || ''} ${n.book_author || ''} ${n.quote || ''} ${n.note || ''} ${n.tags || ''}`.toLowerCase();
        if (!hay.includes(kw)) return false;
      }
      return true;
    });
  }, [plazaNotes, plazaColor, plazaQuery]);

  const stats = useMemo(() => {
    const readingCount = books.filter((b) => b.status === 'reading').length;
    const wantCount = books.filter((b) => b.status === 'want').length;
    const finishedCount = books.filter((b) => b.status === 'finished').length;
    const totalMinutes = books.reduce((sum, b) => sum + (Number(b.minutes) || 0), 0);
    return {
      total: books.length,
      readingCount,
      wantCount,
      finishedCount,
      hours: (totalMinutes / 60).toFixed(1),
    };
  }, [books]);

  const statusCounts = {
    all: stats.total,
    reading: stats.readingCount,
    want: stats.wantCount,
    finished: stats.finishedCount,
  };

  const shelfGroups = useMemo(() => {
    const set = new Set();
    for (const b of books) {
      if (b.shelf_group && b.shelf_group.trim()) set.add(b.shelf_group.trim());
    }
    return ['全部', ...Array.from(set)];
  }, [books]);

  const filteredBooks = useMemo(() => {
    const kw = query.trim().toLowerCase();
    const list = books.filter((b) => {
      if (statusFilter !== 'all' && b.status !== statusFilter) return false;
      if (categoryFilter !== '全部' && !isInBookCatOrDescendant(b.category, categoryFilter)) return false;
      if (groupFilter !== '全部' && (b.shelf_group || '') !== groupFilter) return false;
      if (kw && !b.title.toLowerCase().includes(kw) && !(b.author || '').toLowerCase().includes(kw) && !(b.shelf_group || '').toLowerCase().includes(kw)) return false;
      return true;
    });
    return [...list].sort((a, b) => {
      if (sortBy === 'pinned') {
        if ((b.is_pinned || 0) !== (a.is_pinned || 0)) return (b.is_pinned || 0) - (a.is_pinned || 0);
        return String(b.last_read_at || b.updated_at || '').localeCompare(String(a.last_read_at || a.updated_at || ''));
      }
      if (sortBy === 'recent') return String(b.last_read_at || b.updated_at || '').localeCompare(String(a.last_read_at || a.updated_at || ''));
      if (sortBy === 'progress') return (b.progress || 0) - (a.progress || 0);
      if (sortBy === 'rating') return (b.rating || 0) - (a.rating || 0);
      if (sortBy === 'title') return String(a.title || '').localeCompare(String(b.title || ''), 'zh-CN');
      return 0;
    });
  }, [books, statusFilter, categoryFilter, groupFilter, sortBy, query]);

  // Drag & Drop Handlers for Instant Ebook Import
  const handleDragEnter = (e) => {
    if (!e.dataTransfer?.types?.includes('Files')) return;
    e.preventDefault();
    dragDepthRef.current += 1;
    setDragActive(true);
  };
  const handleDragOver = (e) => {
    if (!e.dataTransfer?.types?.includes('Files')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  };
  const handleDragLeave = (e) => {
    if (!e.dataTransfer?.types?.includes('Files')) return;
    e.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setDragActive(false);
  };
  const handleDropFiles = async (e) => {
    e.preventDefault();
    dragDepthRef.current = 0;
    setDragActive(false);
    const dropped = Array.from(e.dataTransfer?.files || []).filter((f) =>
      /\.(pdf|epub|txt|md|markdown|tex)$/i.test(f.name || ''),
    );
    if (!dropped.length) {
      onNotify?.('请拖入 PDF、EPUB、TXT、MD 或 TEX 格式的电子书文件');
      return;
    }
    await handleDirectImport(dropped);
  };

  // Batch Operations Handlers
  const toggleSelectBook = (id) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleBatchUpdate = async (patch, successMsg) => {
    if (!selectedIds.size || batchBusy) return;
    setBatchBusy(true);
    try {
      for (const id of Array.from(selectedIds)) {
        await api.updateBook(id, patch);
      }
      await onRefreshAll?.();
      onNotify?.(`已批量更新 ${selectedIds.size} 本书籍${successMsg ? `（${successMsg}）` : ''}`);
      setSelectedIds(new Set());
    } catch (err) {
      onNotify?.(err.message);
    } finally {
      setBatchBusy(false);
    }
  };

  const handleBatchDelete = async () => {
    if (!selectedIds.size || batchBusy) return;
    if (!(await confirmDelete(`选中的 ${selectedIds.size} 本书籍`, '移出后相关阅读进度与笔记将一并移除。'))) return;
    setBatchBusy(true);
    try {
      for (const id of Array.from(selectedIds)) {
        await api.deleteBook(id, { skipConfirm: true });
      }
      await onRefreshAll?.();
      onNotify?.(`已批量移出 ${selectedIds.size} 本书籍`);
      setSelectedIds(new Set());
      setBatchMode(false);
    } catch (err) {
      onNotify?.(err.message);
    } finally {
      setBatchBusy(false);
    }
  };

  const handleFetchOpds = async (targetUrl = opdsUrl) => {
    setOpdsLoading(true);
    setOpdsError('');
    try {
      const res = await api.fetchOpdsFeed(targetUrl);
      setOpdsFeed(res);
      setOpdsUrl(targetUrl);
    } catch (err) {
      setOpdsError(err.message || '拉取 OPDS 书库失败');
    } finally {
      setOpdsLoading(false);
    }
  };

  const handleImportOpdsEntry = async (entry, idx) => {
    if (!entry.downloadUrl || opdsImportingIdx !== -1) return;
    setOpdsImportingIdx(idx);
    try {
      const res = await api.importOpdsBook({
        title: entry.title,
        author: entry.author,
        downloadUrl: entry.downloadUrl,
        downloadType: entry.downloadType,
      });
      onRefreshAll?.();
      onNotify?.(`已从 OPDS 导入《${res.book?.title || entry.title}》到书架`);
    } catch (err) {
      onNotify?.(err.message || 'OPDS 导入失败');
    } finally {
      setOpdsImportingIdx(-1);
    }
  };

  const openBookDetail = (book) => {
    setSelectedBook(book);
    setEditForm({
      title: book.title || '',
      author: book.author || '',
      category: book.category || allCategories[0] || '小说文学',
      status: book.status || 'reading',
      progress: book.progress || 0,
      minutes: book.minutes || 0,
      excerpts: book.excerpts || 0,
      cover_color: book.cover_color || 'matcha',
      cover_image: book.cover_image || '',
      shelf_group: book.shelf_group || '',
      is_pinned: book.is_pinned === 1,
      rating: book.rating || 0,
      file_id: book.file_id || '',
      notes: book.notes || '',
      is_current: book.is_current === 1,
    });
  };

  const handleSaveEdit = async () => {
    if (!selectedBook || !editForm || savingEdit) return;
    setSavingEdit(true);
    try {
      const updated = await onUpdateBook(selectedBook.id, {
        ...editForm,
        progress: Number(editForm.progress),
        minutes: Number(editForm.minutes),
        excerpts: Number(editForm.excerpts),
        rating: Number(editForm.rating),
        file_id: editForm.file_id ? Number(editForm.file_id) : null,
        is_current: editForm.is_current ? 1 : 0,
        is_pinned: editForm.is_pinned ? 1 : 0,
      });
      if (updated) setSelectedBook(updated);
      setSelectedBook(null);
    } finally {
      setSavingEdit(false);
    }
  };

  const handleCreateSubmit = async (e) => {
    e.preventDefault();
    if (!newBook.title.trim()) return;
    await onCreateBook({
      ...newBook,
      progress: Number(newBook.progress),
      file_id: newBook.file_id ? Number(newBook.file_id) : null,
      is_current: newBook.is_current ? 1 : 0,
    });
    setAddOpen(false);
    setNewBook({
      title: '',
      author: '',
      category: allCategories[0] || '小说文学',
      status: 'reading',
      progress: 0,
      cover_color: 'matcha',
      shelf_group: '',
      file_id: '',
      notes: '',
      is_current: false,
    });
  };

  const handleDirectImport = async (fileList) => {
    if (!fileList?.length) return;
    setImporting(true);
    try {
      const colorKeys = Object.keys(COVER_THEMES);
      let idx = books.length;
      for (const file of Array.from(fileList)) {
        await onImportBookFile(file, colorKeys[idx % colorKeys.length]);
        idx += 1;
      }
    } finally {
      setImporting(false);
    }
  };

  const openBuiltInReader = (book, jump = null) => {
    if (!book.file_id) {
      openBookDetail(book);
      return;
    }
    setSelectedBook(null);
    setReaderJump(jump);
    setReaderBook(book);
  };

  return (
    <section
      className="space-y-4 pb-8 relative"
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDropFiles}
    >
      {/* Drag & Drop Full-Page Overlay */}
      {dragActive && (
        <div
          className="fixed inset-4 z-50 rounded-3xl border-2 border-dashed flex flex-col items-center justify-center gap-3 backdrop-blur-md pointer-events-none transition-all"
          style={{
            borderColor: 'var(--desk-accent)',
            backgroundColor: 'rgba(94, 139, 73, 0.14)',
            color: 'var(--desk-text)',
          }}
        >
          <div
            className="w-16 h-16 rounded-2xl flex items-center justify-center shadow-lg"
            style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
          >
            <Upload className="w-8 h-8" />
          </div>
          <div className="text-lg font-bold">松手即可将电子书上架到「我的书库」</div>
          <div className="text-xs opacity-80">支持多文件批量拖入 · PDF / EPUB（自动提取封面与目录）/ TXT（GBK 防乱码）/ Markdown</div>
        </div>
      )}

      {/* Editorial Hero Header Card */}
      <div
        className="desk-card rounded-2xl p-4 sm:p-5 space-y-4 overflow-hidden relative"
        style={{
          backgroundImage: 'radial-gradient(circle at top right, var(--desk-accent-soft) 0%, transparent 48%)',
        }}
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h2 className="text-lg font-bold tracking-tight flex items-center gap-2">
                <span>📚</span>
                <span>我的书库</span>
              </h2>
              <div className="flex items-center gap-1.5 text-xs">
                <span className="px-2.5 py-0.5 rounded-full font-medium tabular-nums" style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}>
                  藏书 {stats.total}
                </span>
                <span className="px-2.5 py-0.5 rounded-full tabular-nums" style={{ backgroundColor: 'var(--desk-card-soft)', color: 'var(--desk-muted)', border: '1px solid var(--desk-border)' }}>
                  在读 {stats.readingCount}
                </span>
                <span className="px-2.5 py-0.5 rounded-full tabular-nums" style={{ backgroundColor: 'var(--desk-card-soft)', color: 'var(--desk-muted)', border: '1px solid var(--desk-border)' }}>
                  已完读 {stats.finishedCount}
                </span>
                <span className="hidden sm:inline-flex px-2.5 py-0.5 rounded-full tabular-nums" style={{ backgroundColor: 'var(--desk-card-soft)', color: 'var(--desk-muted)', border: '1px solid var(--desk-border)' }}>
                  累计 {stats.hours}h
                </span>
              </div>
            </div>
            <p className="text-xs" style={{ color: 'var(--desk-muted)' }}>
              直接将本地 PDF / EPUB / TXT / MD 拖入页面即可入库 · 支持自研 PDF 高亮识图、原生 EPUB 与 AI 伴读
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              className="inline-flex rounded-xl border p-0.5 text-xs"
              style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card-soft)' }}
            >
              <button
                type="button"
                onClick={() => setViewMode('shelf')}
                className="px-2.5 py-1 rounded-lg font-medium cursor-pointer transition"
                style={
                  viewMode === 'shelf'
                    ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }
                    : { color: 'var(--desk-muted)' }
                }
              >
                书架
              </button>
              <button
                type="button"
                onClick={() => setViewMode('plaza')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-medium cursor-pointer transition"
                style={
                  viewMode === 'plaza'
                    ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }
                    : { color: 'var(--desk-muted)' }
                }
              >
                <NotebookPen className="w-3.5 h-3.5" />
                <span>书摘广场</span>
              </button>
            </div>

            {viewMode === 'shelf' && (
              <button
                type="button"
                onClick={() => {
                  setBatchMode((v) => !v);
                  setSelectedIds(new Set());
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-xs font-medium cursor-pointer transition"
                style={{
                  backgroundColor: batchMode ? 'var(--desk-accent-soft)' : 'var(--desk-card-soft)',
                  borderColor: batchMode ? 'var(--desk-accent)' : 'var(--desk-border)',
                  color: batchMode ? 'var(--desk-accent-strong)' : 'var(--desk-text)',
                }}
              >
                <CheckSquare className="w-3.5 h-3.5" />
                <span>{batchMode ? '退出批量' : '批量管理'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setOpdsOpen(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-xs font-medium cursor-pointer transition hover:opacity-85"
              style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
              title="连接 Calibre-Web / Standard Ebooks 等 OPDS 个人书库"
            >
              <Rss className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">OPDS</span>
            </button>

            <input
              ref={importInputRef}
              type="file"
              accept=".pdf,.txt,.md,.markdown,.tex,.epub"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) handleDirectImport(e.target.files);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              disabled={importing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium cursor-pointer transition hover:opacity-85 disabled:opacity-50"
              style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border-strong)', color: 'var(--desk-text)' }}
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{importing ? '导入中...' : '导入电子书'}</span>
            </button>

            <button
              type="button"
              onClick={() => setAddOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold cursor-pointer shadow-sm transition hover:opacity-90"
              style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>添加书籍</span>
            </button>
          </div>
        </div>

        {/* Filter & View Controls (only in Shelf view) */}
        {viewMode === 'shelf' && (
          <div className="space-y-2.5 pt-3 border-t" style={{ borderColor: 'var(--desk-border)' }}>
            {/* Row 1: Status Tabs + Search + Sort + Grid/List Toggle */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {STATUS_TABS.map((t) => {
                  const active = statusFilter === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setStatusFilter(t.id)}
                      className="px-3 py-1 rounded-xl text-xs font-medium cursor-pointer transition inline-flex items-center gap-1.5"
                      style={{
                        backgroundColor: active ? 'var(--desk-accent)' : 'var(--desk-card-soft)',
                        color: active ? 'var(--desk-accent-fg)' : 'var(--desk-muted)',
                      }}
                    >
                      <span>{t.label}</span>
                      <span className="text-[10px] opacity-80 tabular-nums">{statusCounts[t.id]}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {shelfGroups.length > 1 && (
                  <select
                    value={groupFilter}
                    onChange={(e) => setGroupFilter(e.target.value)}
                    className="px-2.5 py-1 rounded-xl border text-xs outline-none cursor-pointer"
                    style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                  >
                    {shelfGroups.map((g) => (
                      <option key={g} value={g}>{g === '全部' ? '全部书单' : `📂 ${g}`}</option>
                    ))}
                  </select>
                )}

                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                  className="px-2.5 py-1 rounded-xl border text-xs outline-none cursor-pointer"
                  style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                  title="书架排序方式"
                >
                  <option value="pinned">置顶优先</option>
                  <option value="recent">最近阅读</option>
                  <option value="progress">按进度</option>
                  <option value="rating">按评分</option>
                  <option value="title">按书名</option>
                </select>

                {/* Grid / Compact List View Toggle */}
                <div
                  className="inline-flex rounded-xl border p-0.5"
                  style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card-soft)' }}
                >
                  <button
                    type="button"
                    onClick={() => setDisplayMode('grid')}
                    className="p-1 rounded-lg cursor-pointer transition"
                    style={displayMode === 'grid' ? { backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' } : { color: 'var(--desk-muted)' }}
                    title="书架封面网格视图"
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDisplayMode('list')}
                    className="p-1 rounded-lg cursor-pointer transition"
                    style={displayMode === 'list' ? { backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' } : { color: 'var(--desk-muted)' }}
                    title="高密度紧凑列表视图"
                  >
                    <ListIcon className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div
                  className="flex items-center gap-2 px-3 py-1 rounded-xl border w-full sm:w-52 text-xs"
                  style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
                >
                  <Search className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--desk-muted)' }} />
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="搜索书名、作者或书单..."
                    className="flex-1 bg-transparent outline-none min-w-0"
                    style={{ color: 'var(--desk-text)' }}
                  />
                  {query && (
                    <button type="button" onClick={() => setQuery('')} className="cursor-pointer opacity-60 hover:opacity-100">
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Row 2: Hierarchical Custom Category Navigation (Up to 3 levels) */}
            {(() => {
              const activeParts = categoryFilter === '全部' ? [] : categoryFilter.split(BOOK_CAT_SEP).filter(Boolean);
              const activeL1 = activeParts[0] || '';
              const activeL2Path = activeParts.length >= 2 ? `${activeParts[0]}${BOOK_CAT_SEP}${activeParts[1]}` : '';
              const l1Node = bookCatTree.find((n) => n.path === activeL1) || null;
              const l2Node = l1Node?.children?.find((n) => n.path === activeL2Path) || null;
              const canQuickAddChild = categoryFilter !== '全部' && getBookCatDepth(categoryFilter) < MAX_BOOK_CAT_DEPTH;

              return (
                <div className="space-y-1.5 text-xs">
                  <div className="flex items-center gap-1.5 overflow-x-auto desk-scrollbar pb-0.5">
                    <span className="inline-flex items-center gap-1 text-[11px] shrink-0 mr-0.5" style={{ color: 'var(--desk-muted)' }}>
                      <Tag className="w-3 h-3" /> 分类:
                    </span>
                    <button
                      type="button"
                      onClick={() => setCategoryFilter('全部')}
                      className="px-2.5 py-0.5 rounded-full border shrink-0 cursor-pointer transition"
                      style={{
                        borderColor: categoryFilter === '全部' ? 'var(--desk-accent)' : 'var(--desk-border)',
                        backgroundColor: categoryFilter === '全部' ? 'var(--desk-accent-soft)' : 'transparent',
                        color: categoryFilter === '全部' ? 'var(--desk-accent-strong)' : 'var(--desk-muted)',
                        fontWeight: categoryFilter === '全部' ? 600 : 400,
                      }}
                    >
                      全部 ({books.length})
                    </button>
                    {bookCatTree.map((node) => {
                      const active = activeL1 === node.path;
                      const isDrop = dropCatPath === node.path;
                      const cnt = books.filter((b) => isInBookCatOrDescendant(b.category, node.path)).length;
                      return (
                        <button
                          key={node.path}
                          type="button"
                          onDragOver={(e) => { if (dragBookId) { e.preventDefault(); setDropCatPath(node.path); } }}
                          onDragLeave={() => setDropCatPath('')}
                          onDrop={(e) => { e.preventDefault(); handleDropBookOnCat(node.path); }}
                          onClick={() => setCategoryFilter(categoryFilter === node.path ? '全部' : node.path)}
                          className="px-2.5 py-0.5 rounded-full border shrink-0 cursor-pointer transition inline-flex items-center gap-1"
                          style={{
                            borderColor: isDrop || active ? 'var(--desk-accent)' : 'var(--desk-border)',
                            backgroundColor: isDrop ? 'var(--desk-accent)' : active ? 'var(--desk-accent-soft)' : 'transparent',
                            color: isDrop ? 'var(--desk-accent-fg)' : active ? 'var(--desk-accent-strong)' : 'var(--desk-muted)',
                            fontWeight: isDrop || active ? 600 : 400,
                          }}
                          title="点击筛选，或直接拖入书籍改分类"
                        >
                          <span>{node.name}</span>
                          {cnt > 0 && <span className="text-[10px] opacity-75 tabular-nums">{cnt}</span>}
                          {node.children.length > 0 && <span className="text-[9px] opacity-60">▾</span>}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => { setNewCategoryParent(''); setCatManagerOpen(true); }}
                      className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border border-dashed shrink-0 cursor-pointer transition hover:opacity-85"
                      style={{ borderColor: 'var(--desk-border-strong)', color: 'var(--desk-accent-strong)' }}
                      title="新增、删除或自定义多级书籍分类"
                    >
                      <SlidersHorizontal className="w-3 h-3" />
                      <span>管理分类</span>
                    </button>
                  </div>

                  {/* Level 2 Sub-Categories Strip */}
                  {l1Node && (l1Node.children.length > 0 || canQuickAddChild) && (
                    <div className="flex items-center gap-1.5 overflow-x-auto desk-scrollbar pl-2 text-[11px]">
                      <span className="shrink-0 opacity-60" style={{ color: 'var(--desk-muted)' }}>↳ {l1Node.name} 子分类:</span>
                      {l1Node.children.map((sub) => {
                        const active = activeL2Path === sub.path;
                        const isDrop = dropCatPath === sub.path;
                        const cnt = books.filter((b) => isInBookCatOrDescendant(b.category, sub.path)).length;
                        return (
                          <button
                            key={sub.path}
                            type="button"
                            onDragOver={(e) => { if (dragBookId) { e.preventDefault(); setDropCatPath(sub.path); } }}
                            onDragLeave={() => setDropCatPath('')}
                            onDrop={(e) => { e.preventDefault(); handleDropBookOnCat(sub.path); }}
                            onClick={() => setCategoryFilter(categoryFilter === sub.path ? l1Node.path : sub.path)}
                            className="px-2 py-0.5 rounded-lg border shrink-0 cursor-pointer transition inline-flex items-center gap-1"
                            style={{
                              borderColor: isDrop || active ? 'var(--desk-accent)' : 'var(--desk-border)',
                              backgroundColor: isDrop ? 'var(--desk-accent)' : active ? 'var(--desk-accent-soft)' : 'var(--desk-card-soft)',
                              color: isDrop ? 'var(--desk-accent-fg)' : active ? 'var(--desk-accent-strong)' : 'var(--desk-text)',
                              fontWeight: isDrop || active ? 600 : 400,
                            }}
                          >
                            <span>{sub.name}</span>
                            {cnt > 0 && <span className="text-[10px] opacity-70 tabular-nums">{cnt}</span>}
                            {sub.children.length > 0 && <span className="text-[9px] opacity-60">▾</span>}
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => { setNewCategoryParent(l1Node.path); setCatManagerOpen(true); }}
                        className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-lg border border-dashed shrink-0 cursor-pointer"
                        style={{ borderColor: 'var(--desk-border-strong)', color: 'var(--desk-accent-strong)' }}
                        title={`在「${l1Node.name}」下新建二级子分类`}
                      >
                        <Plus className="w-3 h-3" /> 新建子分类
                      </button>
                    </div>
                  )}

                  {/* Level 3 Sub-Categories Strip */}
                  {l2Node && (
                    <div className="flex items-center gap-1.5 overflow-x-auto desk-scrollbar pl-6 text-[11px]">
                      <span className="shrink-0 opacity-60" style={{ color: 'var(--desk-muted)' }}>↳ {l2Node.name} 细分类:</span>
                      {l2Node.children.map((sub3) => {
                        const active = categoryFilter === sub3.path;
                        const isDrop = dropCatPath === sub3.path;
                        const cnt = books.filter((b) => isInBookCatOrDescendant(b.category, sub3.path)).length;
                        return (
                          <button
                            key={sub3.path}
                            type="button"
                            onDragOver={(e) => { if (dragBookId) { e.preventDefault(); setDropCatPath(sub3.path); } }}
                            onDragLeave={() => setDropCatPath('')}
                            onDrop={(e) => { e.preventDefault(); handleDropBookOnCat(sub3.path); }}
                            onClick={() => setCategoryFilter(active ? l2Node.path : sub3.path)}
                            className="px-2 py-0.5 rounded-lg border shrink-0 cursor-pointer transition inline-flex items-center gap-1"
                            style={{
                              borderColor: isDrop || active ? 'var(--desk-accent)' : 'var(--desk-border)',
                              backgroundColor: isDrop ? 'var(--desk-accent)' : active ? 'var(--desk-accent-soft)' : 'var(--desk-card-soft)',
                              color: isDrop ? 'var(--desk-accent-fg)' : active ? 'var(--desk-accent-strong)' : 'var(--desk-text)',
                              fontWeight: isDrop || active ? 600 : 400,
                            }}
                          >
                            <span>{sub3.name}</span>
                            {cnt > 0 && <span className="text-[10px] opacity-70 tabular-nums">{cnt}</span>}
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => { setNewCategoryParent(l2Node.path); setCatManagerOpen(true); }}
                        className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-lg border border-dashed shrink-0 cursor-pointer"
                        style={{ borderColor: 'var(--desk-border-strong)', color: 'var(--desk-accent-strong)' }}
                        title={`在「${l2Node.name}」下新建三级细分类`}
                      >
                        <Plus className="w-3 h-3" /> 新建细分类
                      </button>
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
        )}
      </div>

      {/* #16 Recent Reading Quick-Resume Strip */}
      {viewMode === 'shelf' && recentReadingBooks.length > 0 && (
        <div className="desk-card rounded-2xl px-4 py-2.5 flex flex-wrap items-center gap-2.5 text-xs">
          <span className="text-[11px] font-bold shrink-0 inline-flex items-center gap-1" style={{ color: 'var(--desk-accent-strong)' }}>
            <BookOpen className="w-3.5 h-3.5" /> 继续上次阅读
          </span>
          {recentReadingBooks.map((rb) => (
            <button
              key={rb.id}
              type="button"
              onClick={() => (rb.file_id ? openBuiltInReader(rb) : openBookDetail(rb))}
              className="inline-flex items-center gap-2 px-3 py-1 rounded-xl border cursor-pointer hover:opacity-90 transition max-w-[280px]"
              style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
            >
              <span className="font-semibold truncate">《{rb.title}》</span>
              <span className="text-[10px] px-1.5 py-0.5 rounded-md tabular-nums shrink-0 font-semibold" style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}>
                {rb.progress || 0}%
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Batch Action Bar */}
      {viewMode === 'shelf' && batchMode && (
        <div
          className="desk-card rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs border-2"
          style={{ borderColor: 'var(--desk-accent)', backgroundColor: 'var(--desk-accent-soft)' }}
        >
          <div className="flex items-center gap-2.5">
            <span className="font-semibold" style={{ color: 'var(--desk-accent-strong)' }}>
              已选中 {selectedIds.size} 本书籍
            </span>
            <button
              type="button"
              onClick={() => {
                if (selectedIds.size === filteredBooks.length) setSelectedIds(new Set());
                else setSelectedIds(new Set(filteredBooks.map((b) => b.id)));
              }}
              className="px-2.5 py-1 rounded-lg border cursor-pointer"
              style={{ borderColor: 'var(--desk-border-strong)', backgroundColor: 'var(--desk-card)' }}
            >
              {selectedIds.size === filteredBooks.length && filteredBooks.length > 0 ? '取消全选' : '全选当前列表'}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Batch Move to Shelf Group */}
            <div className="flex items-center gap-1">
              <input
                type="text"
                value={batchGroupInput}
                onChange={(e) => setBatchGroupInput(e.target.value)}
                placeholder="输入书单名..."
                className="w-28 px-2 py-1 rounded-lg border outline-none"
                style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)', color: 'var(--desk-text)' }}
              />
              <button
                type="button"
                disabled={!selectedIds.size || batchBusy}
                onClick={() => handleBatchUpdate({ shelf_group: batchGroupInput.trim() }, `移入书单「${batchGroupInput.trim() || '默认'}」`)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border cursor-pointer disabled:opacity-45"
                style={{ borderColor: 'var(--desk-border-strong)', backgroundColor: 'var(--desk-card)' }}
              >
                <FolderInput className="w-3.5 h-3.5" /> 移入书单
              </button>
            </div>

            {/* Batch Change Category */}
            <div className="flex items-center gap-1">
              <select
                value={batchCategoryVal}
                onChange={(e) => setBatchCategoryVal(e.target.value)}
                className="px-2 py-1 rounded-lg border outline-none cursor-pointer"
                style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)', color: 'var(--desk-text)' }}
              >
                <option value="">批量改分类...</option>
                {allCategories.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              {batchCategoryVal && (
                <button
                  type="button"
                  disabled={!selectedIds.size || batchBusy}
                  onClick={() => handleBatchUpdate({ category: batchCategoryVal }, `分类改为「${batchCategoryVal}」`)}
                  className="px-2.5 py-1 rounded-lg font-semibold cursor-pointer disabled:opacity-45"
                  style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
                >
                  应用
                </button>
              )}
            </div>

            {/* Batch Delete */}
            <button
              type="button"
              disabled={!selectedIds.size || batchBusy}
              onClick={handleBatchDelete}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border cursor-pointer disabled:opacity-45"
              style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-danger-bg)', color: 'var(--desk-danger-text)' }}
            >
              <Trash2 className="w-3.5 h-3.5" /> 批量移出
            </button>
          </div>
        </div>
      )}

      {/* Main Content: Cross-Book Notes Plaza OR Grid/List Bookshelf */}
      {viewMode === 'plaza' ? (
        <div className="desk-card rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b" style={{ borderColor: 'var(--desk-border)' }}>
            <div className="flex items-center gap-2 text-xs flex-wrap">
              <span className="font-semibold text-sm">📝 全书库书摘与笔记广场（{filteredPlazaNotes.length} 条）</span>
              <div className="flex items-center gap-1 ml-1">
                {[
                  { id: 'all', label: '全部', bar: null },
                  { id: 'green', label: '绿', bar: '#5e8b49' },
                  { id: 'amber', label: '黄', bar: '#d4942a' },
                  { id: 'blue', label: '蓝', bar: '#4a85b5' },
                  { id: 'pink', label: '粉', bar: '#c96f84' },
                ].map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setPlazaColor(c.id)}
                    className="px-2 py-0.5 rounded-lg border cursor-pointer text-xs"
                    style={{
                      borderColor: plazaColor === c.id ? 'var(--desk-accent)' : 'var(--desk-border)',
                      backgroundColor: plazaColor === c.id ? 'var(--desk-accent-soft)' : 'var(--desk-card-soft)',
                      color: c.bar || 'var(--desk-text)',
                      fontWeight: plazaColor === c.id ? 600 : 400,
                    }}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            </div>
            <div
              className="flex items-center gap-2 px-3 py-1 rounded-xl border w-full sm:w-64 text-xs"
              style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
            >
              <Search className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--desk-muted)' }} />
              <input
                type="text"
                value={plazaQuery}
                onChange={(e) => setPlazaQuery(e.target.value)}
                placeholder="跨书搜索书摘、笔记或 #标签..."
                className="flex-1 bg-transparent outline-none min-w-0"
                style={{ color: 'var(--desk-text)' }}
              />
            </div>
          </div>

          {plazaLoading ? (
            <div className="py-16 text-center text-xs" style={{ color: 'var(--desk-muted)' }}>正在汇总全书库笔记...</div>
          ) : filteredPlazaNotes.length === 0 ? (
            <div className="py-16 text-center text-xs space-y-1" style={{ color: 'var(--desk-muted)' }}>
              <div>暂无符合条件的书摘或笔记</div>
              <div>在任意电子书阅读器中划词记笔记，都会自动汇聚到这里</div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {filteredPlazaNotes.map((item) => {
                const barMap = { green: '#5e8b49', amber: '#d4942a', blue: '#4a85b5', pink: '#c96f84' };
                const bar = barMap[item.color] || barMap.green;
                const matchedBook = books.find((b) => b.id === item.book_id);
                return (
                  <div
                    key={item.id}
                    className="rounded-xl p-3.5 border space-y-2 text-xs flex flex-col justify-between"
                    style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', borderLeft: `3.5px solid ${bar}` }}
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold truncate" style={{ color: 'var(--desk-accent-strong)' }}>
                          📖 《{item.book_title}》
                        </span>
                        <span className="text-[11px] shrink-0" style={{ color: 'var(--desk-muted)' }}>
                          {item.page_num > 0 ? `第 ${item.page_num} 页` : (item.heading_title || `${item.progress}%`)} · {(item.created_at || '').slice(0, 10)}
                        </span>
                      </div>
                      {item.quote && (
                        <div className="px-2.5 py-1.5 rounded-lg leading-relaxed" style={{ backgroundColor: 'var(--desk-card)' }}>
                          “{item.quote}”
                        </div>
                      )}
                      {item.note && (
                        <div
                          className="md-preview text-xs"
                          dangerouslySetInnerHTML={{ __html: renderMarkdownWithLatex(item.note).html }}
                        />
                      )}
                      {item.tags && (
                        <div className="flex flex-wrap gap-1">
                          {item.tags.split(/[\s,，]+/).filter(Boolean).map((tg, i) => (
                            <span
                              key={`${tg}-${i}`}
                              className="px-1.5 py-0.5 rounded text-[10px]"
                              style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}
                            >
                              {tg.startsWith('#') ? tg : `#${tg}`}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-2 border-t" style={{ borderColor: 'var(--desk-border)' }}>
                      <button
                        type="button"
                        onClick={() => setPlazaPoster({
                          quote: item.quote || item.note,
                          note: item.quote ? item.note : '',
                          bookTitle: item.book_title,
                          author: item.book_author,
                          themeId: 'matcha',
                        })}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border cursor-pointer hover:opacity-80"
                        style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)', color: 'var(--desk-muted)' }}
                      >
                        <ImageIcon className="w-3 h-3" /> 海报
                      </button>
                      <a
                        href={api.getAnkiExportUrl(item.book_id)}
                        download
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border hover:opacity-80"
                        style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)', color: 'var(--desk-muted)' }}
                      >
                        <Download className="w-3 h-3" /> Anki
                      </a>
                      {matchedBook && matchedBook.file_id && (
                        <button
                          type="button"
                          onClick={() => openBuiltInReader(matchedBook, {
                            ratio: item.scroll_ratio || 0,
                            page: item.page_num || 0,
                            chapter: item.chapter_index || 0,
                          })}
                          className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg font-medium cursor-pointer"
                          style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
                        >
                          <BookOpen className="w-3 h-3" /> 打开原书定位
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : displayMode === 'list' ? (
        /* High-Density Compact List View */
        <div className="desk-card rounded-2xl overflow-hidden">
          {filteredBooks.length === 0 ? (
            <div className="py-16 text-center text-xs space-y-2" style={{ color: 'var(--desk-muted)' }}>
              <div>当前筛选条件下暂无书籍</div>
              <div>可切换分类或直接将本地电子书拖入此处上架</div>
            </div>
          ) : (
            <div className="divide-y" style={{ borderColor: 'var(--desk-border)' }}>
              {filteredBooks.map((book) => {
                const checked = selectedIds.has(book.id);
                return (
                  <div
                    key={book.id}
                    draggable={!batchMode}
                    onDragStart={() => setDragBookId(book.id)}
                    onDragEnd={() => { setDragBookId(null); setDropCatPath(''); }}
                    onClick={() => (batchMode ? toggleSelectBook(book.id) : openBookDetail(book))}
                    onContextMenu={(e) => openBookCtxMenu(e, book)}
                    className="px-4 py-3 flex items-center gap-3.5 cursor-pointer transition hover:opacity-95"
                    style={{
                      backgroundColor: checked ? 'var(--desk-accent-soft)' : 'transparent',
                      borderColor: 'var(--desk-border)',
                    }}
                  >
                    {batchMode && (
                      <div className="shrink-0" style={{ color: checked ? 'var(--desk-accent-strong)' : 'var(--desk-muted)' }}>
                        {checked ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4" />}
                      </div>
                    )}

                    <div className="w-10 shrink-0">
                      <BookCover book={book} mini />
                    </div>

                    <div className="flex-1 min-w-0 space-y-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {book.is_pinned === 1 && <span className="text-xs">📌</span>}
                        <span className="text-sm font-semibold truncate">{book.title}</span>
                        <span className="px-1.5 py-0.5 rounded-md text-[10px]" style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}>
                          {book.category || '书籍'}
                        </span>
                        {book.shelf_group && (
                          <span className="px-1.5 py-0.5 rounded-md text-[10px]" style={{ backgroundColor: 'var(--desk-card-soft)', color: 'var(--desk-muted)', border: '1px solid var(--desk-border)' }}>
                            📂 {book.shelf_group}
                          </span>
                        )}
                      </div>
                      <div className="text-xs flex items-center gap-2" style={{ color: 'var(--desk-muted)' }}>
                        <span className="truncate">{book.author || '未填作者'}</span>
                        <span>·</span>
                        <span>累计 {book.minutes || 0} 分钟</span>
                        {book.rating > 0 && (
                          <>
                            <span>·</span>
                            <span style={{ color: '#d49b35' }}>★ {book.rating}</span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="hidden sm:flex items-center gap-2 w-32 shrink-0">
                      <div className="flex-1 h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--desk-border)' }}>
                        <div className="h-full rounded-full" style={{ width: `${book.progress || 0}%`, backgroundColor: 'var(--desk-accent)' }} />
                      </div>
                      <span className="text-xs tabular-nums w-9 text-right font-medium" style={{ color: 'var(--desk-accent-strong)' }}>
                        {book.progress || 0}%
                      </span>
                    </div>

                    {!batchMode && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            book.file_id ? openBuiltInReader(book) : openBookDetail(book);
                          }}
                          className="px-3 py-1 rounded-xl text-xs font-semibold cursor-pointer"
                          style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
                        >
                          {book.file_id ? (book.progress > 0 ? '继续阅读' : '开始阅读') : '详情'}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* Upgraded Physical Editorial Bookshelf Grid */
        <div className="desk-card rounded-2xl p-5 sm:p-6">
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-x-6 gap-y-9">
            {filteredBooks.map((book) => {
              const checked = selectedIds.has(book.id);
              return (
                <div
                  key={book.id}
                  draggable={!batchMode}
                  onDragStart={() => setDragBookId(book.id)}
                  onDragEnd={() => { setDragBookId(null); setDropCatPath(''); }}
                  onContextMenu={(e) => openBookCtxMenu(e, book)}
                  className="group flex flex-col gap-2.5 min-w-0"
                >
                  {/* Book Cover + Batch Checkbox + Frosted Quick Action Overlay */}
                  <div
                    className="relative cursor-pointer"
                    onClick={() => (batchMode ? toggleSelectBook(book.id) : openBookDetail(book))}
                  >
                    <div
                      className={`transform transition-all duration-300 ${
                        checked ? 'scale-[0.96] ring-3 rounded-r-xl rounded-l-[4px]' : 'group-hover:-translate-y-2'
                      }`}
                      style={checked ? { '--tw-ring-color': 'var(--desk-accent)' } : undefined}
                    >
                      <BookCover book={book} />
                    </div>

                    {batchMode && (
                      <div
                        className="absolute top-2 right-2 z-30 w-6 h-6 rounded-lg shadow-md flex items-center justify-center"
                        style={{
                          backgroundColor: checked ? 'var(--desk-accent)' : 'rgba(255,255,255,0.9)',
                          color: checked ? '#ffffff' : '#4a5548',
                        }}
                      >
                        {checked ? <Check className="w-4 h-4" /> : <Square className="w-3.5 h-3.5" />}
                      </div>
                    )}

                    {!batchMode && (
                      <div className="absolute inset-x-2 bottom-2.5 z-20 opacity-0 group-hover:opacity-100 transition-all duration-200 flex items-center justify-center gap-1.5">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            book.file_id ? openBuiltInReader(book) : openBookDetail(book);
                          }}
                          className="px-2.5 py-1 rounded-xl text-xs font-semibold shadow-lg cursor-pointer backdrop-blur-md"
                          style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
                        >
                          {book.file_id
                            ? (book.last_scroll_ratio > 0.01 ? `继续阅读 ${book.progress || 0}%` : '开始阅读')
                            : '详情/笔记'}
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onUpdateBook(book.id, { is_pinned: book.is_pinned === 1 ? 0 : 1 });
                          }}
                          className="p-1.5 rounded-xl text-xs shadow-lg cursor-pointer backdrop-blur-md"
                          style={{ backgroundColor: 'rgba(255,255,255,0.92)', color: book.is_pinned === 1 ? '#466e34' : '#3a4238' }}
                          title={book.is_pinned === 1 ? '取消置顶' : '置顶到书架最前'}
                        >
                          <Pin className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Tactile Bookshelf Ledge */}
                  <div
                    className="h-2 -mt-1.5 rounded-full opacity-65"
                    style={{ background: 'linear-gradient(180deg, var(--desk-border-strong) 0%, transparent 100%)' }}
                  />

                  {/* Clean Metadata Below Cover */}
                  <div className="px-0.5 space-y-1 min-w-0">
                    <div className="flex items-center justify-between gap-1">
                      <button
                        type="button"
                        onClick={() => (batchMode ? toggleSelectBook(book.id) : openBookDetail(book))}
                        className="text-xs font-semibold truncate text-left hover:underline cursor-pointer"
                        title={book.title}
                      >
                        {book.title}
                      </button>
                      {book.rating > 0 && (
                        <span className="text-[11px] shrink-0" style={{ color: '#d49b35' }}>★{book.rating}</span>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[11px]" style={{ color: 'var(--desk-muted)' }}>
                      <span className="truncate">{book.shelf_group ? `📂 ${book.shelf_group}` : (book.author || '未填作者')}</span>
                      <span className="tabular-nums shrink-0 font-medium">
                        {book.status === 'finished' ? '已读完' : `${book.progress || 0}%`}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}

            {/* Classic "+ Put New Book" Drop Slot on Shelf */}
            <button
              type="button"
              onClick={() => setAddOpen(true)}
              className="group flex flex-col gap-2.5 cursor-pointer text-left"
            >
              <div
                className="aspect-[3/4] w-full rounded-r-xl rounded-l-[4px] border-2 border-dashed flex flex-col items-center justify-center gap-2.5 p-4 transition-all duration-300 group-hover:-translate-y-1.5"
                style={{ borderColor: 'var(--desk-border-strong)', backgroundColor: 'var(--desk-card-soft)', color: 'var(--desk-muted)' }}
              >
                <div
                  className="w-11 h-11 rounded-2xl flex items-center justify-center transition-transform group-hover:scale-105"
                  style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}
                >
                  <Plus className="w-5 h-5" />
                </div>
                <div className="text-xs font-semibold" style={{ color: 'var(--desk-text)' }}>放入新书</div>
                <div className="text-[11px] text-center leading-relaxed opacity-85">点击添加或直接拖入电子书文件</div>
              </div>
            </button>
          </div>
        </div>
      )}

      {/* #15 Right-Click Context Menu for Book Cards */}
      {ctxMenu && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="fixed z-[95] w-48 desk-card rounded-2xl p-1.5 shadow-2xl border text-xs space-y-0.5 view-enter"
          style={{ left: `${ctxMenu.x}px`, top: `${ctxMenu.y}px`, borderColor: 'var(--desk-border-strong)' }}
        >
          <div className="px-2 py-1 text-[10px] font-bold truncate border-b mb-1" style={{ borderColor: 'var(--desk-border)', color: 'var(--desk-muted)' }}>
            📚 {ctxMenu.book.title}
          </div>
          <button
            type="button"
            onClick={() => {
              const b = ctxMenu.book;
              setCtxMenu(null);
              b.file_id ? openBuiltInReader(b) : openBookDetail(b);
            }}
            className="w-full text-left px-2.5 py-1.5 rounded-xl hover:bg-black/5 cursor-pointer flex items-center gap-2 font-medium"
          >
            <BookOpen className="w-3.5 h-3.5" style={{ color: 'var(--desk-accent-strong)' }} />
            <span>{ctxMenu.book.file_id ? '开始 / 继续阅读' : '查看详情与笔记'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const b = ctxMenu.book;
              setCtxMenu(null);
              onUpdateBook(b.id, { is_pinned: b.is_pinned === 1 ? 0 : 1 });
            }}
            className="w-full text-left px-2.5 py-1.5 rounded-xl hover:bg-black/5 cursor-pointer flex items-center gap-2"
          >
            <Pin className="w-3.5 h-3.5" />
            <span>{ctxMenu.book.is_pinned === 1 ? '取消置顶' : '置顶到书架最前'}</span>
          </button>
          <div className="px-2 py-1 space-y-1">
            <div className="text-[10px]" style={{ color: 'var(--desk-muted)' }}>快速改分类</div>
            <select
              value={ctxMenu.book.category || ''}
              onChange={async (e) => {
                const cat = e.target.value;
                const b = ctxMenu.book;
                setCtxMenu(null);
                await onUpdateBook(b.id, { category: cat });
                onNotify?.(`已将《${b.title}》移至「${cat}」`);
              }}
              className="w-full px-2 py-1 rounded-lg border text-[11px] outline-none cursor-pointer"
              style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
            >
              {allCategories.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <button
            type="button"
            onClick={() => {
              const b = ctxMenu.book;
              setCtxMenu(null);
              openBookDetail(b);
            }}
            className="w-full text-left px-2.5 py-1.5 rounded-xl hover:bg-black/5 cursor-pointer flex items-center gap-2"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>编辑书籍详情</span>
          </button>
          <div className="border-t my-1" style={{ borderColor: 'var(--desk-border)' }} />
          <button
            type="button"
            onClick={() => {
              const b = ctxMenu.book;
              setCtxMenu(null);
              onDeleteBook?.(b.id);
            }}
            className="w-full text-left px-2.5 py-1.5 rounded-xl hover:bg-red-500/10 cursor-pointer flex items-center gap-2 font-medium"
            style={{ color: 'var(--desk-danger-text)' }}
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>移出书架</span>
          </button>
        </div>
      )}

      {/* Custom Category Manager Modal (Supports up to 3 levels) */}
      {catManagerOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-[2px]"
          onClick={(e) => e.target === e.currentTarget && setCatManagerOpen(false)}
        >
          <div className="w-full max-w-md desk-card rounded-2xl overflow-hidden shadow-2xl text-xs">
            <div className="px-4 py-3 border-b flex items-center justify-between" style={{ backgroundColor: 'var(--desk-sidebar)', borderColor: 'var(--desk-border)' }}>
              <span className="text-sm font-semibold flex items-center gap-1.5">
                <Tag className="w-4 h-4" /> 自定义书库分类（最多嵌套 3 层）
              </span>
              <button type="button" onClick={() => setCatManagerOpen(false)} className="w-7 h-7 rounded-xl border flex items-center justify-center cursor-pointer" style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)' }}>
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3.5">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const seg = newCategoryInput.trim().replace(/\s*\/\s*/g, '-').slice(0, 24);
                  if (!seg) return;
                  if (newCategoryParent && getBookCatDepth(newCategoryParent) >= MAX_BOOK_CAT_DEPTH) {
                    onNotify?.(`最多支持嵌套 ${MAX_BOOK_CAT_DEPTH} 层分类`);
                    return;
                  }
                  const fullPath = newCategoryParent ? `${newCategoryParent}${BOOK_CAT_SEP}${seg}` : seg;
                  if (!customCategories.includes(fullPath)) {
                    await persistCategories([...customCategories, fullPath]);
                    onNotify?.(`已添加分类「${fullPath}」`);
                  }
                  setNewCategoryInput('');
                }}
                className="space-y-2"
              >
                <select
                  value={newCategoryParent}
                  onChange={(e) => setNewCategoryParent(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-xl border outline-none"
                  style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                  title="选择上级分类"
                >
                  <option value="">作为一级主分类</option>
                  {flatCustomBookCatNodes
                    .filter((n) => n.depth < MAX_BOOK_CAT_DEPTH)
                    .map((n) => (
                      <option key={n.path} value={n.path}>
                        ↳ 归属：{n.path}
                      </option>
                    ))}
                </select>
                <div className="flex items-center gap-2">
                  <input
                    autoFocus
                    type="text"
                    value={newCategoryInput}
                    onChange={(e) => setNewCategoryInput(e.target.value)}
                    placeholder={newCategoryParent ? `在「${getBookCatShortName(newCategoryParent)}」下新建子分类...` : '输入新分类名称（如 机器学习 / 悬疑推理）'}
                    className="flex-1 px-3 py-1.5 rounded-xl border outline-none"
                    style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                  />
                  <button
                    type="submit"
                    className="px-3.5 py-1.5 rounded-xl font-semibold cursor-pointer shrink-0"
                    style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
                  >
                    添加
                  </button>
                </div>
              </form>

              <div className="space-y-1.5">
                <div style={{ color: 'var(--desk-muted)' }}>当前分类树（点 + 新建子分类，点 × 移除）：</div>
                <div className="max-h-60 overflow-y-auto desk-scrollbar space-y-1 pr-0.5">
                  {flatCustomBookCatNodes.map((node) => {
                    const cnt = books.filter((b) => isInBookCatOrDescendant(b.category, node.path)).length;
                    const indentPx = node.depth === 1 ? 10 : node.depth === 2 ? 26 : 42;
                    return (
                      <div
                        key={node.path}
                        className="w-full flex items-center justify-between gap-2 pr-2 py-1.5 rounded-xl border transition"
                        style={{
                          paddingLeft: `${indentPx}px`,
                          backgroundColor: newCategoryParent === node.path ? 'var(--desk-accent-soft)' : 'var(--desk-card-soft)',
                          borderColor: newCategoryParent === node.path ? 'var(--desk-accent)' : 'var(--desk-border)',
                        }}
                      >
                        <span className="truncate flex items-center gap-1.5 min-w-0">
                          {node.depth > 1 && <span className="opacity-45 font-mono text-[10px]">└</span>}
                          <span className="truncate font-medium">{node.name}</span>
                          <span className="text-[10px] opacity-60 tabular-nums shrink-0">({cnt})</span>
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          {node.depth < MAX_BOOK_CAT_DEPTH && (
                            <button
                              type="button"
                              onClick={() => setNewCategoryParent(node.path)}
                              className="p-0.5 rounded hover:bg-black/10 cursor-pointer"
                              style={{ color: 'var(--desk-accent-strong)' }}
                              title={`在「${node.name}」下新建第 ${node.depth + 1} 层子分类`}
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {customCategories.length > 1 && (
                            <button
                              type="button"
                              onClick={async () => {
                                if (!(await confirmDelete(`书籍分类「${node.path}」`, '该分类及下级子分类将被移除，书籍本身保留。'))) return;
                                const next = customCategories.filter((c) => !isInBookCatOrDescendant(c, node.path));
                                await persistCategories(next.length ? next : ['随笔杂谈']);
                                if (categoryFilter !== '全部' && isInBookCatOrDescendant(categoryFilter, node.path)) {
                                  setCategoryFilter('全部');
                                }
                                if (newCategoryParent && isInBookCatOrDescendant(newCategoryParent, node.path)) {
                                  setNewCategoryParent('');
                                }
                              }}
                              className="p-0.5 rounded cursor-pointer opacity-60 hover:opacity-100 hover:text-red-500"
                              title="删除此分类及下级子分类（书籍保留）"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="px-4 py-3 border-t flex items-center justify-between" style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card-soft)' }}>
              <button
                type="button"
                onClick={async () => {
                  await persistCategories([...DEFAULT_BOOK_CATEGORIES]);
                  setNewCategoryParent('');
                  setCategoryFilter('全部');
                  onNotify?.('已恢复默认书籍分类');
                }}
                className="px-3 py-1 rounded-xl border cursor-pointer"
                style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)' }}
              >
                恢复默认
              </button>
              <button
                type="button"
                onClick={() => setCatManagerOpen(false)}
                className="px-4 py-1 rounded-xl font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
              >
                完成
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Book Modal */}
      {addOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-[2px]"
          onClick={(e) => e.target === e.currentTarget && setAddOpen(false)}
        >
          <form onSubmit={handleCreateSubmit} className="w-full max-w-xl desk-card rounded-2xl overflow-hidden shadow-2xl">
            <div className="px-4 py-3 border-b flex items-center justify-between" style={{ backgroundColor: 'var(--desk-sidebar)', borderColor: 'var(--desk-border)' }}>
              <span className="text-sm font-semibold">📚 添加新书到书架</span>
              <button type="button" onClick={() => setAddOpen(false)} className="w-8 h-8 rounded-xl border flex items-center justify-center cursor-pointer" style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)' }}>
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 grid grid-cols-1 sm:grid-cols-12 gap-4 text-xs">
              <div className="sm:col-span-4 flex flex-col items-center justify-center gap-2">
                <div className="w-36">
                  <BookCover book={{ ...newBook, title: newBook.title || '新书封面预览' }} compact />
                </div>
                <div className="flex flex-wrap justify-center gap-1.5 pt-1">
                  {Object.entries(COVER_THEMES).map(([key, themeObj]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setNewBook({ ...newBook, cover_color: key })}
                      className="w-5 h-5 rounded-full cursor-pointer border-2"
                      style={{
                        background: themeObj.bg,
                        borderColor: newBook.cover_color === key ? 'var(--desk-accent-strong)' : 'transparent',
                      }}
                      title={themeObj.label}
                    />
                  ))}
                </div>
              </div>

              <div className="sm:col-span-8 space-y-2.5">
                <input
                  type="text"
                  required
                  value={newBook.title}
                  onChange={(e) => setNewBook({ ...newBook, title: e.target.value })}
                  placeholder="书名（必填），例如：诡秘之主 / 机器学习"
                  className="w-full px-3 py-2 rounded-xl border outline-none"
                  style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={newBook.author}
                    onChange={(e) => setNewBook({ ...newBook, author: e.target.value })}
                    placeholder="作者"
                    className="px-3 py-1.5 rounded-xl border outline-none"
                    style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                  />
                  <select
                    value={newBook.category}
                    onChange={(e) => setNewBook({ ...newBook, category: e.target.value })}
                    className="px-2.5 py-1.5 rounded-xl border outline-none cursor-pointer"
                    style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                  >
                    {allCategories.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={newBook.shelf_group}
                    onChange={(e) => setNewBook({ ...newBook, shelf_group: e.target.value })}
                    placeholder="书单分组（可选，如 睡前爽文）"
                    className="px-3 py-1.5 rounded-xl border outline-none"
                    style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                  />
                  <select
                    value={newBook.file_id}
                    onChange={(e) => setNewBook({ ...newBook, file_id: e.target.value })}
                    className="px-2.5 py-1.5 rounded-xl border outline-none cursor-pointer"
                    style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                  >
                    <option value="">关联本地文件（可选）</option>
                    {files.map((f) => (
                      <option key={f.id} value={f.id}>{f.original_name}</option>
                    ))}
                  </select>
                </div>

                <textarea
                  rows={2}
                  value={newBook.notes}
                  onChange={(e) => setNewBook({ ...newBook, notes: e.target.value })}
                  placeholder="一句话简介、阅读理由或初始摘录（可选）..."
                  className="w-full px-3 py-2 rounded-xl border outline-none resize-none"
                  style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                />

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newBook.is_current}
                    onChange={(e) => setNewBook({ ...newBook, is_current: e.target.checked })}
                    style={{ accentColor: 'var(--desk-accent)' }}
                  />
                  <span>同步设为首页「当前阅读」封面</span>
                </label>
              </div>
            </div>

            <div className="px-4 py-3 border-t flex justify-end gap-2" style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card-soft)' }}>
              <button type="button" onClick={() => setAddOpen(false)} className="px-3 py-1.5 rounded-xl border text-xs cursor-pointer" style={{ borderColor: 'var(--desk-border)' }}>
                取消
              </button>
              <button type="submit" className="px-4 py-1.5 rounded-xl text-xs font-semibold cursor-pointer" style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}>
                放入书架
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Book Detail & Notes Modal */}
      {selectedBook && editForm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-[2px]"
          onClick={(e) => e.target === e.currentTarget && setSelectedBook(null)}
        >
          <div className="w-full max-w-3xl max-h-[88vh] desk-card rounded-2xl overflow-hidden flex flex-col shadow-2xl">
            <div className="px-4 py-3 border-b flex items-center justify-between shrink-0" style={{ backgroundColor: 'var(--desk-sidebar)', borderColor: 'var(--desk-border)' }}>
              <span className="text-sm font-semibold truncate">《{editForm.title || selectedBook.title}》 · 书籍详情与书摘</span>
              <button type="button" onClick={() => setSelectedBook(null)} className="w-8 h-8 rounded-xl border flex items-center justify-center cursor-pointer" style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)' }}>
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto desk-scrollbar grid grid-cols-1 md:grid-cols-12 gap-5 text-xs">
              <div className="md:col-span-4 flex flex-col items-center gap-3">
                <div className="w-40">
                  <BookCover book={{ ...selectedBook, ...editForm, is_current: editForm.is_current ? 1 : 0, is_pinned: editForm.is_pinned ? 1 : 0 }} />
                </div>

                <div className="flex flex-wrap justify-center gap-1.5">
                  {Object.entries(COVER_THEMES).map(([key, themeObj]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setEditForm({ ...editForm, cover_color: key })}
                      className="w-5 h-5 rounded-full cursor-pointer border-2"
                      style={{
                        background: themeObj.bg,
                        borderColor: editForm.cover_color === key ? 'var(--desk-accent-strong)' : 'transparent',
                      }}
                      title={themeObj.label}
                    />
                  ))}
                </div>

                <input
                  ref={coverInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (!f || !selectedBook) return;
                    setUploadingCover(true);
                    try {
                      const res = await api.uploadBookCover(selectedBook.id, f);
                      setEditForm((prev) => (prev ? { ...prev, cover_image: res.coverImage } : prev));
                      onRefreshAll?.();
                      onNotify?.('已更新自定义封面图');
                    } catch (err) {
                      onNotify?.(err.message);
                    } finally {
                      setUploadingCover(false);
                    }
                  }}
                />
                <div className="w-full flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={uploadingCover}
                    onClick={() => coverInputRef.current?.click()}
                    className="flex-1 py-1.5 rounded-xl border text-xs font-medium cursor-pointer hover:opacity-85 disabled:opacity-50"
                    style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                  >
                    {uploadingCover ? '上传中...' : '🖼️ 上传封面图'}
                  </button>
                  {editForm.cover_image && (
                    <button
                      type="button"
                      onClick={async () => {
                        await api.resetBookCover(selectedBook.id);
                        setEditForm((prev) => (prev ? { ...prev, cover_image: '' } : prev));
                        onRefreshAll?.();
                      }}
                      className="px-2.5 py-1.5 rounded-xl border text-xs cursor-pointer"
                      style={{ borderColor: 'var(--desk-border)', color: 'var(--desk-muted)' }}
                    >
                      重置
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setReportBook({ ...selectedBook, ...editForm })}
                  className="w-full py-1.5 rounded-xl border text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-accent-strong)' }}
                >
                  <Trophy className="w-3.5 h-3.5" />
                  <span>生成本书阅读战报</span>
                </button>

                {selectedBook.file_id && (
                  <button
                    type="button"
                    onClick={() => openBuiltInReader(selectedBook)}
                    className="w-full py-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
                  >
                    <BookOpen className="w-4 h-4" />
                    <span>打开内置阅读器</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setEditForm({
                    ...editForm,
                    progress: Math.min(100, Number(editForm.progress) + 5),
                    minutes: Number(editForm.minutes) + 25,
                    status: Number(editForm.progress) + 5 >= 100 ? 'finished' : 'reading',
                  })}
                  className="w-full py-1.5 rounded-xl border text-xs font-medium cursor-pointer"
                  style={{ backgroundColor: 'var(--desk-accent-soft)', borderColor: 'var(--desk-border-strong)', color: 'var(--desk-accent-strong)' }}
                >
                  +5% 进度打卡（+25分钟）
                </button>
              </div>

              <div className="md:col-span-8 space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1">
                    <span style={{ color: 'var(--desk-muted)' }}>书名</span>
                    <input
                      type="text"
                      value={editForm.title}
                      onChange={(e) => setEditForm({ ...editForm, title: e.target.value })}
                      className="w-full px-3 py-1.5 rounded-xl border outline-none"
                      style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                    />
                  </label>
                  <label className="space-y-1">
                    <span style={{ color: 'var(--desk-muted)' }}>作者</span>
                    <input
                      type="text"
                      value={editForm.author}
                      onChange={(e) => setEditForm({ ...editForm, author: e.target.value })}
                      className="w-full px-3 py-1.5 rounded-xl border outline-none"
                      style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                    />
                  </label>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <label className="space-y-1">
                    <span style={{ color: 'var(--desk-muted)' }}>分类</span>
                    <select
                      value={editForm.category}
                      onChange={(e) => setEditForm({ ...editForm, category: e.target.value })}
                      className="w-full px-2 py-1.5 rounded-xl border outline-none cursor-pointer"
                      style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                    >
                      {allCategories.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span style={{ color: 'var(--desk-muted)' }}>阅读状态</span>
                    <select
                      value={editForm.status}
                      onChange={(e) => setEditForm({ ...editForm, status: e.target.value })}
                      className="w-full px-2 py-1.5 rounded-xl border outline-none cursor-pointer"
                      style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                    >
                      <option value="reading">正在阅读</option>
                      <option value="want">想读清单</option>
                      <option value="finished">已读完</option>
                    </select>
                  </label>
                  <div className="space-y-1">
                    <span style={{ color: 'var(--desk-muted)' }}>个人评分</span>
                    <div className="flex items-center gap-1 pt-1">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setEditForm({ ...editForm, rating: editForm.rating === n ? 0 : n })}
                          className="cursor-pointer"
                          style={{ color: n <= editForm.rating ? '#d49b35' : 'var(--desk-border-strong)' }}
                        >
                          <Star className="w-4 h-4 fill-current" />
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between">
                    <span style={{ color: 'var(--desk-muted)' }}>阅读进度</span>
                    <span className="font-semibold tabular-nums" style={{ color: 'var(--desk-accent-strong)' }}>{editForm.progress}%</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={editForm.progress}
                    onChange={(e) => setEditForm({ ...editForm, progress: Number(e.target.value) })}
                    className="w-full cursor-pointer"
                    style={{ accentColor: 'var(--desk-accent)' }}
                  />
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <label className="space-y-1">
                    <span style={{ color: 'var(--desk-muted)' }}>累计分钟</span>
                    <input
                      type="number"
                      min="0"
                      value={editForm.minutes}
                      onChange={(e) => setEditForm({ ...editForm, minutes: e.target.value })}
                      className="w-full px-2.5 py-1.5 rounded-xl border outline-none"
                      style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                    />
                  </label>
                  <label className="space-y-1">
                    <span style={{ color: 'var(--desk-muted)' }}>摘录条数</span>
                    <input
                      type="number"
                      min="0"
                      value={editForm.excerpts}
                      onChange={(e) => setEditForm({ ...editForm, excerpts: e.target.value })}
                      className="w-full px-2.5 py-1.5 rounded-xl border outline-none"
                      style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                    />
                  </label>
                  <label className="space-y-1">
                    <span style={{ color: 'var(--desk-muted)' }}>关联本地电子书</span>
                    <select
                      value={editForm.file_id}
                      onChange={(e) => setEditForm({ ...editForm, file_id: e.target.value })}
                      className="w-full px-2 py-1.5 rounded-xl border outline-none cursor-pointer"
                      style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                    >
                      <option value="">未绑定文件</option>
                      {files.map((f) => (
                        <option key={f.id} value={f.id}>{f.original_name}</option>
                      ))}
                    </select>
                  </label>
                </div>

                <label className="block space-y-1">
                  <span style={{ color: 'var(--desk-muted)' }}>书摘与读后感笔记</span>
                  <textarea
                    rows={3}
                    value={editForm.notes}
                    onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })}
                    placeholder="记下打动你的句子、章节结构或读后思考..."
                    className="w-full p-3 rounded-xl border outline-none resize-none leading-relaxed"
                    style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                  />
                </label>

                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1">
                    <span style={{ color: 'var(--desk-muted)' }}>自定义书单分组</span>
                    <input
                      type="text"
                      value={editForm.shelf_group}
                      onChange={(e) => setEditForm({ ...editForm, shelf_group: e.target.value })}
                      placeholder="如 睡前爽文 / 科研必读"
                      className="w-full px-3 py-1.5 rounded-xl border outline-none"
                      style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                    />
                  </label>
                  <div className="flex flex-col justify-end gap-1.5 pb-1">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editForm.is_pinned}
                        onChange={(e) => setEditForm({ ...editForm, is_pinned: e.target.checked })}
                        style={{ accentColor: 'var(--desk-accent)' }}
                      />
                      <span>📌 置顶到书架最前</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editForm.is_current}
                        onChange={(e) => setEditForm({ ...editForm, is_current: e.target.checked })}
                        style={{ accentColor: 'var(--desk-accent)' }}
                      />
                      <span>设为首页「当前阅读」</span>
                    </label>
                  </div>
                </div>
              </div>
            </div>

            <div className="px-4 py-3 border-t flex items-center justify-between shrink-0" style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card-soft)' }}>
              <button
                type="button"
                onClick={async () => {
                  await onDeleteBook(selectedBook.id);
                  setSelectedBook(null);
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border text-xs cursor-pointer"
                style={{ borderColor: 'var(--desk-border)', color: 'var(--desk-danger-text)' }}
              >
                <Trash2 className="w-3.5 h-3.5" /> 移出书架
              </button>

              <div className="flex items-center gap-2">
                <button type="button" onClick={() => setSelectedBook(null)} className="px-3 py-1.5 rounded-xl border text-xs cursor-pointer" style={{ borderColor: 'var(--desk-border)' }}>
                  取消
                </button>
                <button
                  type="button"
                  onClick={handleSaveEdit}
                  disabled={savingEdit}
                  className="inline-flex items-center gap-1 px-4 py-1.5 rounded-xl text-xs font-semibold cursor-pointer"
                  style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{savingEdit ? '保存中...' : '保存书籍信息'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* OPDS Personal Library Subscription Modal */}
      {opdsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-[2px]"
          onClick={(e) => e.target === e.currentTarget && setOpdsOpen(false)}
        >
          <div className="w-full max-w-2xl max-h-[85vh] desk-card rounded-2xl overflow-hidden flex flex-col shadow-2xl text-xs">
            <div className="px-4 py-3 border-b flex items-center justify-between shrink-0" style={{ backgroundColor: 'var(--desk-sidebar)', borderColor: 'var(--desk-border)' }}>
              <span className="text-sm font-semibold flex items-center gap-1.5">
                <Rss className="w-4 h-4" /> OPDS 个人书库订阅导入
              </span>
              <button type="button" onClick={() => setOpdsOpen(false)} className="w-8 h-8 rounded-xl border flex items-center justify-center cursor-pointer" style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)' }}>
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 border-b space-y-2 shrink-0" style={{ borderColor: 'var(--desk-border)' }}>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={opdsUrl}
                  onChange={(e) => setOpdsUrl(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleFetchOpds(opdsUrl)}
                  placeholder="输入 OPDS 订阅地址（支持 Calibre-Web / Komga / Standard Ebooks）"
                  className="flex-1 px-3 py-1.5 rounded-xl border outline-none"
                  style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                />
                <button
                  type="button"
                  disabled={opdsLoading}
                  onClick={() => handleFetchOpds(opdsUrl)}
                  className="px-4 py-1.5 rounded-xl font-semibold cursor-pointer disabled:opacity-50"
                  style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
                >
                  {opdsLoading ? '拉取中...' : '连接书库'}
                </button>
              </div>
              {opdsError && <div className="text-amber-600">{opdsError}</div>}
            </div>

            <div className="flex-1 overflow-y-auto desk-scrollbar p-4 space-y-2.5">
              {!opdsFeed ? (
                <div className="py-12 text-center space-y-1.5" style={{ color: 'var(--desk-muted)' }}>
                  <div>填入你的 Calibre-Web、NAS Komga 或公开 OPDS 书库地址</div>
                  <div>点击「连接书库」即可在线浏览并一键下载 EPUB / PDF 到本地书架</div>
                </div>
              ) : opdsFeed.entries.length === 0 ? (
                <div className="py-12 text-center" style={{ color: 'var(--desk-muted)' }}>该 OPDS 目录暂无条目</div>
              ) : (
                opdsFeed.entries.map((entry, idx) => (
                  <div
                    key={`${entry.title}-${idx}`}
                    className="p-3 rounded-xl border flex items-center justify-between gap-3"
                    style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="font-semibold truncate">{entry.title}</div>
                      {entry.author && <div style={{ color: 'var(--desk-muted)' }}>{entry.author}</div>}
                      {entry.summary && <div className="line-clamp-2 opacity-75">{entry.summary}</div>}
                    </div>
                    <div className="shrink-0 flex items-center gap-1.5">
                      {entry.navUrl && !entry.downloadUrl && (
                        <button
                          type="button"
                          onClick={() => handleFetchOpds(entry.navUrl)}
                          className="px-2.5 py-1 rounded-lg border cursor-pointer"
                          style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)' }}
                        >
                          进入目录
                        </button>
                      )}
                      {entry.downloadUrl && (
                        <button
                          type="button"
                          disabled={opdsImportingIdx !== -1}
                          onClick={() => handleImportOpdsEntry(entry, idx)}
                          className="px-3 py-1 rounded-lg font-semibold cursor-pointer disabled:opacity-50"
                          style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
                        >
                          {opdsImportingIdx === idx ? '下载中...' : '导入书架'}
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Quote Poster Modal from Notes Plaza */}
      {plazaPoster && (() => {
        const posterUrl = renderQuotePosterDataUrl(plazaPoster);
        return (
          <div className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4" onClick={() => setPlazaPoster(null)}>
            <div className="w-full max-w-md desk-card rounded-2xl overflow-hidden shadow-2xl text-xs" onClick={(e) => e.stopPropagation()}>
              <div className="px-4 py-3 border-b flex items-center justify-between" style={{ borderColor: 'var(--desk-border)' }}>
                <span className="font-semibold text-sm">🖼️ 金句书摘海报</span>
                <button type="button" onClick={() => setPlazaPoster(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
              </div>
              <div className="p-4 flex flex-col items-center gap-3">
                <img src={posterUrl} alt="书摘海报" className="w-full max-w-xs rounded-xl shadow border" style={{ borderColor: 'var(--desk-border)' }} />
                <div className="flex gap-1.5">
                  {POSTER_THEMES.map((pt) => (
                    <button
                      key={pt.id}
                      type="button"
                      onClick={() => setPlazaPoster((p) => ({ ...p, themeId: pt.id }))}
                      className="px-2.5 py-1 rounded-lg border cursor-pointer"
                      style={plazaPoster.themeId === pt.id ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' } : { borderColor: 'var(--desk-border)' }}
                    >
                      {pt.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="px-4 py-3 border-t flex justify-end gap-2" style={{ borderColor: 'var(--desk-border)' }}>
                <a
                  href={posterUrl}
                  download={`书摘_${plazaPoster.bookTitle}.png`}
                  className="inline-flex items-center gap-1 px-4 py-1.5 rounded-xl font-semibold"
                  style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
                >
                  <Download className="w-3.5 h-3.5" /> 下载 PNG
                </a>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Reading Report Modal from Book Detail */}
      {reportBook && (() => {
        const repUrl = renderReadingReportDataUrl({
          book: reportBook,
          notesCount: reportBook.excerpts || 0,
          bookmarksCount: 0,
          themeId: reportTheme,
        });
        return (
          <div className="fixed inset-0 z-[60] bg-black/65 flex items-center justify-center p-4" onClick={() => setReportBook(null)}>
            <div className="w-full max-w-lg desk-card rounded-2xl overflow-hidden shadow-2xl text-xs" onClick={(e) => e.stopPropagation()}>
              <div className="px-4 py-3 border-b flex items-center justify-between" style={{ borderColor: 'var(--desk-border)' }}>
                <span className="font-semibold text-sm">🏆 《{reportBook.title}》阅读战报</span>
                <button type="button" onClick={() => setReportBook(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
              </div>
              <div className="p-4 flex flex-col items-center gap-3">
                <img src={repUrl} alt="阅读战报" className="w-full rounded-xl shadow border" style={{ borderColor: 'var(--desk-border)' }} />
                <div className="flex gap-1.5">
                  {POSTER_THEMES.map((pt) => (
                    <button
                      key={pt.id}
                      type="button"
                      onClick={() => setReportTheme(pt.id)}
                      className="px-2.5 py-1 rounded-lg border cursor-pointer"
                      style={reportTheme === pt.id ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' } : { borderColor: 'var(--desk-border)' }}
                    >
                      {pt.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="px-4 py-3 border-t flex justify-end gap-2" style={{ borderColor: 'var(--desk-border)' }}>
                <a
                  href={repUrl}
                  download={`阅读战报_${reportBook.title}.png`}
                  className="inline-flex items-center gap-1 px-4 py-1.5 rounded-xl font-semibold"
                  style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
                >
                  <Download className="w-3.5 h-3.5" /> 保存战报 PNG
                </a>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Upgraded Dedicated Reader Modal */}
      {readerBook && (
        <BookReaderModal
          book={readerBook}
          allBooks={books}
          initialJump={readerJump}
          aiConfigured={aiConfigured}
          aiModel={aiModel}
          onClose={() => { setReaderBook(null); setReaderJump(null); }}
          onBookMutated={() => onRefreshAll?.()}
          onNotify={onNotify}
          onOpenAiSettings={onOpenAiSettings}
        />
      )}
    </section>
  );
}
