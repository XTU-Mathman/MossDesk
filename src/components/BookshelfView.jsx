import React, { useMemo, useRef, useState } from 'react';
import {
  Plus,
  Upload,
  Search,
  BookOpen,
  Star,
  Check,
  Trash2,
  X,
  Save,
} from 'lucide-react';
import BookReaderModal from './BookReaderModal.jsx';

const BOOK_CATEGORIES = ['全部', '小说文学', '专业技术', '科研专著', '社科人文', '人物传记', '随笔杂谈'];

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
    spine: 'rgba(65, 96, 51, 0.22)',
    text: '#23331e',
    sub: '#486040',
    sealBg: 'rgba(255,255,255,0.58)',
  },
  indigo: {
    label: '靛蓝夜空',
    bg: 'linear-gradient(155deg, #2b3f63 0%, #1a2740 100%)',
    spine: 'rgba(0, 0, 0, 0.28)',
    text: '#f4efe6',
    sub: '#b9c6db',
    sealBg: 'rgba(255,255,255,0.14)',
  },
  amber: {
    label: '暖茶米纸',
    bg: 'linear-gradient(155deg, #f3e7d1 0%, #dfc69c 100%)',
    spine: 'rgba(122, 86, 40, 0.2)',
    text: '#3c2a16',
    sub: '#6f5332',
    sealBg: 'rgba(255,255,255,0.58)',
  },
  terracotta: {
    label: '陶土夕阳',
    bg: 'linear-gradient(155deg, #c17665 0%, #945142 100%)',
    spine: 'rgba(0, 0, 0, 0.22)',
    text: '#fdf6f0',
    sub: '#f1d2c8',
    sealBg: 'rgba(255,255,255,0.18)',
  },
  forest: {
    label: '暮夜松墨',
    bg: 'linear-gradient(155deg, #325340 0%, #1e3729 100%)',
    spine: 'rgba(0, 0, 0, 0.28)',
    text: '#eef5ee',
    sub: '#b6ceb9',
    sealBg: 'rgba(255,255,255,0.15)',
  },
  plum: {
    label: '烟紫诗集',
    bg: 'linear-gradient(155deg, #695075 0%, #463352 100%)',
    spine: 'rgba(0, 0, 0, 0.26)',
    text: '#f7f2fa',
    sub: '#d3c3dc',
    sealBg: 'rgba(255,255,255,0.16)',
  },
  slate: {
    label: '岩灰极简',
    bg: 'linear-gradient(155deg, #54646e 0%, #38444c 100%)',
    spine: 'rgba(0, 0, 0, 0.26)',
    text: '#f2f5f7',
    sub: '#c2ced6',
    sealBg: 'rgba(255,255,255,0.15)',
  },
};

function BookCover({ book, compact = false }) {
  const palette = COVER_THEMES[book.cover_color] || COVER_THEMES.matcha;
  const statusLabel =
    book.status === 'finished'
      ? '已读完'
      : book.status === 'want'
        ? '想读'
        : `${book.progress || 0}%`;

  return (
    <div
      className={`relative aspect-[3/4] w-full rounded-r-xl rounded-l-[4px] overflow-hidden select-none flex flex-col justify-between transition-all duration-200 ${
        compact ? 'p-3' : 'p-4'
      }`}
      style={{
        background: palette.bg,
        color: palette.text,
        boxShadow:
          'inset 10px 0 14px -8px rgba(0,0,0,0.22), 4px 10px 22px -6px rgba(30, 38, 28, 0.26), 1px 0 0 0 rgba(255,255,255,0.35)',
      }}
    >
      {/* Realistic Left Spine Crease */}
      <div
        className="absolute inset-y-0 left-0 w-3 pointer-events-none"
        style={{
          background: `linear-gradient(90deg, ${palette.spine} 0%, rgba(255,255,255,0.25) 55%, rgba(0,0,0,0.08) 100%)`,
        }}
      />

      {/* Subtle Decorative Framing Lines */}
      <div
        className="absolute inset-2.5 left-4 rounded-md border pointer-events-none opacity-25"
        style={{ borderColor: palette.text }}
      />

      {/* Top Ribbon: Status & Current Star */}
      <div className="relative z-10 flex items-center justify-between gap-1 pl-2">
        <span
          className="px-1.5 py-0.5 rounded text-xs font-medium leading-none truncate max-w-[80px]"
          style={{ backgroundColor: palette.sealBg, color: palette.text }}
        >
          {book.category || '书籍'}
        </span>
        <span
          className="px-1.5 py-0.5 rounded text-xs font-semibold leading-none shrink-0 tabular-nums"
          style={{ backgroundColor: palette.sealBg, color: palette.text }}
        >
          {statusLabel}
        </span>
      </div>

      {/* Center Editorial Title & Author */}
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

      {/* Bottom File Pill + Progress Bar */}
      <div className="relative z-10 pl-2 space-y-1.5">
        <div className="flex items-center justify-between text-xs opacity-85" style={{ color: palette.sub }}>
          <span className="truncate">{book.file_id ? '📎 已关联原书' : '手记书目'}</span>
          {book.is_current === 1 && <span className="font-semibold shrink-0">★ 在读</span>}
        </div>
        <div className="w-full h-1 rounded-full overflow-hidden bg-black/15">
          <div
            className="h-full rounded-full transition-all"
            style={{ width: `${book.progress || 0}%`, backgroundColor: palette.text, opacity: 0.78 }}
          />
        </div>
      </div>
    </div>
  );
}

export default function BookshelfView({
  books,
  files,
  initialStatusFilter = 'all',
  onCreateBook,
  onUpdateBook,
  onDeleteBook,
  onImportBookFile,
  onRefreshAll,
  onNotify,
}) {
  const [statusFilter, setStatusFilter] = useState(initialStatusFilter);
  const [categoryFilter, setCategoryFilter] = useState('全部');
  const [query, setQuery] = useState('');
  const [importing, setImporting] = useState(false);

  // Add Book Modal state
  const [addOpen, setAddOpen] = useState(false);
  const [newBook, setNewBook] = useState({
    title: '',
    author: '',
    category: '小说文学',
    status: 'reading',
    progress: 0,
    cover_color: 'matcha',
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

  const importInputRef = useRef(null);

  const stats = useMemo(() => {
    const readingCount = books.filter((b) => b.status === 'reading').length;
    const finishedCount = books.filter((b) => b.status === 'finished').length;
    const totalMinutes = books.reduce((sum, b) => sum + (Number(b.minutes) || 0), 0);
    return { total: books.length, readingCount, finishedCount, hours: (totalMinutes / 60).toFixed(1) };
  }, [books]);

  const filteredBooks = useMemo(() => {
    const kw = query.trim().toLowerCase();
    return books.filter((b) => {
      if (statusFilter !== 'all' && b.status !== statusFilter) return false;
      if (categoryFilter !== '全部' && b.category !== categoryFilter) return false;
      if (kw && !b.title.toLowerCase().includes(kw) && !(b.author || '').toLowerCase().includes(kw)) return false;
      return true;
    });
  }, [books, statusFilter, categoryFilter, query]);

  const openBookDetail = (book) => {
    setSelectedBook(book);
    setEditForm({
      title: book.title || '',
      author: book.author || '',
      category: book.category || '小说文学',
      status: book.status || 'reading',
      progress: book.progress || 0,
      minutes: book.minutes || 0,
      excerpts: book.excerpts || 0,
      cover_color: book.cover_color || 'matcha',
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
      category: '小说文学',
      status: 'reading',
      progress: 0,
      cover_color: 'matcha',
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

  const openBuiltInReader = (book) => {
    if (!book.file_id) {
      openBookDetail(book);
      return;
    }
    setSelectedBook(null);
    setReaderBook(book);
  };

  return (
    <section className="space-y-4 pb-6">
      {/* Top Bookshelf Header Card */}
      <div className="desk-card rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold flex items-center gap-2">
              <span>📚</span>
              <span>我的书库</span>
              <span
                className="px-2 py-0.5 rounded-full text-xs font-medium"
                style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}
              >
                共 {stats.total} 本
              </span>
            </h2>
            <p className="text-xs mt-1" style={{ color: 'var(--desk-muted)' }}>
              正在阅读 {stats.readingCount} 本 · 已读完 {stats.finishedCount} 本 · 累计阅读 {stats.hours} 小时 · 支持直接导入本地 TXT / MD / PDF 电子书沉浸阅读
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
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
              style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border-strong)', color: 'var(--desk-text)' }}
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{importing ? '导入中...' : '导入本地电子书'}</span>
            </button>

            <button
              type="button"
              onClick={() => setAddOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold cursor-pointer transition hover:opacity-90"
              style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>添加书籍</span>
            </button>
          </div>
        </div>

        {/* Filter & Search Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t" style={{ borderColor: 'var(--desk-border)' }}>
          <div className="flex flex-wrap items-center gap-1.5">
            {STATUS_TABS.map((t) => {
              const active = statusFilter === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setStatusFilter(t.id)}
                  className="px-3 py-1 rounded-xl text-xs font-medium cursor-pointer transition"
                  style={{
                    backgroundColor: active ? 'var(--desk-accent-soft)' : 'var(--desk-card-soft)',
                    color: active ? 'var(--desk-accent-strong)' : 'var(--desk-muted)',
                  }}
                >
                  {t.label}
                </button>
              );
            })}

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="ml-1 px-2.5 py-1 rounded-xl border text-xs outline-none cursor-pointer"
              style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
            >
              {BOOK_CATEGORIES.map((c) => (
                <option key={c} value={c}>{c === '全部' ? '全部分类' : c}</option>
              ))}
            </select>
          </div>

          <div
            className="flex items-center gap-2 px-3 py-1 rounded-xl border w-full sm:w-56 text-xs"
            style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
          >
            <Search className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--desk-muted)' }} />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索书名或作者..."
              className="flex-1 bg-transparent outline-none min-w-0"
              style={{ color: 'var(--desk-text)' }}
            />
          </div>
        </div>
      </div>

      {/* Physical Novel-App Bookshelf Grid */}
      <div className="desk-card rounded-2xl p-5 sm:p-6">
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-x-6 gap-y-8">
          {filteredBooks.map((book) => (
            <div key={book.id} className="group flex flex-col gap-2.5 min-w-0">
              {/* Book Cover + Hover Quick Overlay */}
              <div className="relative cursor-pointer" onClick={() => openBookDetail(book)}>
                <div className="transform transition-transform duration-200 group-hover:-translate-y-1.5">
                  <BookCover book={book} />
                </div>

                {/* Hover Quick Action Bar */}
                <div className="absolute inset-x-2 bottom-2.5 z-20 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-1.5">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      book.file_id ? openBuiltInReader(book) : openBookDetail(book);
                    }}
                    className="px-2.5 py-1 rounded-lg text-xs font-semibold shadow-md cursor-pointer"
                    style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
                  >
                    {book.file_id
                      ? (book.last_scroll_ratio > 0.01 ? `继续阅读 ${book.progress || 0}%` : '开始阅读')
                      : '详情/笔记'}
                  </button>
                  {book.is_current !== 1 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onUpdateBook(book.id, { is_current: 1, status: book.status === 'want' ? 'reading' : book.status });
                      }}
                      className="px-2 py-1 rounded-lg text-xs font-medium shadow-md cursor-pointer"
                      style={{ backgroundColor: 'var(--desk-card)', color: 'var(--desk-text)' }}
                      title="同步展示到主页「当前阅读」卡片"
                    >
                      设为主页在读
                    </button>
                  )}
                </div>
              </div>

              {/* Subtle Bookshelf Ledge Under Book */}
              <div
                className="h-1.5 -mt-1 rounded-full opacity-55"
                style={{ background: 'linear-gradient(180deg, var(--desk-border-strong) 0%, transparent 100%)' }}
              />

              {/* Meta Below Cover */}
              <div className="px-0.5 space-y-0.5 min-w-0">
                <div className="flex items-center justify-between gap-1">
                  <button
                    type="button"
                    onClick={() => openBookDetail(book)}
                    className="text-xs font-semibold truncate text-left hover:underline cursor-pointer"
                    title={book.title}
                  >
                    {book.title}
                  </button>
                  {book.rating > 0 && (
                    <span className="text-xs shrink-0" style={{ color: '#d49b35' }}>★{book.rating}</span>
                  )}
                </div>
                <div className="flex items-center justify-between gap-2 text-xs" style={{ color: 'var(--desk-muted)' }}>
                  <span className="truncate">{book.author || '未填作者'}</span>
                  <span className="tabular-nums shrink-0">
                    {book.status === 'finished' ? '已读完' : `已读 ${book.progress || 0}%`}
                  </span>
                </div>
              </div>
            </div>
          ))}

          {/* Classic Novel-App "+ Add New Book" Slot on the Shelf */}
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="group flex flex-col gap-2.5 cursor-pointer text-left"
          >
            <div
              className="aspect-[3/4] w-full rounded-r-xl rounded-l-[4px] border-2 border-dashed flex flex-col items-center justify-center gap-2 p-4 transition group-hover:-translate-y-1"
              style={{ borderColor: 'var(--desk-border-strong)', backgroundColor: 'var(--desk-card-soft)', color: 'var(--desk-muted)' }}
            >
              <div
                className="w-10 h-10 rounded-full flex items-center justify-center"
                style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}
              >
                <Plus className="w-5 h-5" />
              </div>
              <div className="text-xs font-semibold" style={{ color: 'var(--desk-text)' }}>放入新书</div>
              <div className="text-xs text-center leading-relaxed">手动添加或绑定本地电子书</div>
            </div>
          </button>
        </div>
      </div>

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
                    {BOOK_CATEGORIES.filter((c) => c !== '全部').map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={newBook.status}
                    onChange={(e) => setNewBook({ ...newBook, status: e.target.value })}
                    className="px-2.5 py-1.5 rounded-xl border outline-none cursor-pointer"
                    style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                  >
                    <option value="reading">正在阅读</option>
                    <option value="want">想读清单</option>
                    <option value="finished">已读完</option>
                  </select>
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
              {/* Left Cover & Quick Actions */}
              <div className="md:col-span-4 flex flex-col items-center gap-3">
                <div className="w-40">
                  <BookCover book={{ ...selectedBook, ...editForm, is_current: editForm.is_current ? 1 : 0 }} />
                </div>

                {/* Swatches */}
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

                {/* Quick Reader Button */}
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

              {/* Right Editable Fields */}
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
                      {BOOK_CATEGORIES.filter((c) => c !== '全部').map((c) => (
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
                    rows={4}
                    value={editForm.notes}
                    onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })}
                    placeholder="记下打动你的句子、章节结构或读后思考..."
                    className="w-full p-3 rounded-xl border outline-none resize-none leading-relaxed"
                    style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                  />
                </label>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editForm.is_current}
                    onChange={(e) => setEditForm({ ...editForm, is_current: e.target.checked })}
                    style={{ accentColor: 'var(--desk-accent)' }}
                  />
                  <span>设为首页「当前阅读」展示书籍</span>
                </label>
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

      {/* Upgraded Dedicated Reader Modal */}
      {readerBook && (
        <BookReaderModal
          book={readerBook}
          onClose={() => setReaderBook(null)}
          onBookMutated={() => onRefreshAll?.()}
          onNotify={onNotify}
        />
      )}
    </section>
  );
}
