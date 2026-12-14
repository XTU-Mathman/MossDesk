import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import mermaid from 'mermaid';
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  BrainCircuit,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Edit3,
  EyeOff,
  FileOutput,
  Headphones,
  Image as ImageIcon,
  Keyboard,
  Languages,
  List,
  Maximize2,
  Minimize2,
  NotebookPen,
  Plus,
  Search,
  Send,
  Settings,
  Sparkles,
  Trash2,
  Trophy,
  Type,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { api } from '../api.js';
import { looksLikeMarkdownOrLatex, renderMarkdownWithLatex, renderSingleFormula } from '../utils/renderMarkdown.js';
import { AMBIENT_PRESETS, ambientAudio } from '../utils/ambientAudio.js';
import { POSTER_THEMES, renderQuotePosterDataUrl, renderReadingReportDataUrl } from '../utils/quotePoster.js';
import PdfReaderView from './PdfReaderView.jsx';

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
  { id: 'green', label: '抹茶绿', bar: '#5e8b49', bg: 'rgba(94, 139, 73, 0.14)' },
  { id: 'amber', label: '琥珀黄', bar: '#d4942a', bg: 'rgba(212, 148, 42, 0.16)' },
  { id: 'blue', label: '天空蓝', bar: '#4a85b5', bg: 'rgba(74, 133, 181, 0.15)' },
  { id: 'pink', label: '樱花粉', bar: '#c96f84', bg: 'rgba(201, 111, 132, 0.15)' },
];

const PREFS_KEY = 'mossdesk_reader_prefs_v3';
const TABS_KEY = 'mossdesk_reader_tabs_v1';
const HOTKEYS_KEY = 'mossdesk_reader_hotkeys_v1';

const DEFAULT_HOTKEYS = {
  nextPage: 'ArrowRight',
  prevPage: 'ArrowLeft',
  addBookmark: 'Ctrl+D',
  toggleSearch: 'Ctrl+F',
  toggleAi: 'Alt+A',
  toggleFullscreen: 'Alt+F',
  bossKey: 'Alt+B',
};

const HOTKEY_LABELS = [
  { id: 'nextPage', label: '下一页 / 向下翻页' },
  { id: 'prevPage', label: '上一页 / 向上翻页' },
  { id: 'addBookmark', label: '快速添加书签' },
  { id: 'toggleSearch', label: '打开书内搜索' },
  { id: 'toggleAi', label: '呼出 / 收起 AI 伴读' },
  { id: 'toggleFullscreen', label: '切换专注全屏' },
  { id: 'bossKey', label: '一键老板键（瞬间回到工作台）' },
];

function formatKeyEvent(e) {
  const parts = [];
  if (e.ctrlKey || e.metaKey) parts.push('Ctrl');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey && e.key.length > 1) parts.push('Shift');
  const key = e.key.length === 1 ? e.key.toUpperCase() : e.key;
  if (!['Control', 'Alt', 'Shift', 'Meta'].includes(key)) parts.push(key);
  return parts.join('+');
}

function loadPrefs() {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function loadHotkeys() {
  try {
    const raw = localStorage.getItem(HOTKEYS_KEY);
    return raw ? { ...DEFAULT_HOTKEYS, ...JSON.parse(raw) } : { ...DEFAULT_HOTKEYS };
  } catch {
    return { ...DEFAULT_HOTKEYS };
  }
}

export default function BookReaderModal({
  book: initialBook,
  allBooks = [],
  initialJump = null,
  aiConfigured: initialAiConfigured,
  aiModel: initialAiModel,
  onClose,
  onBookMutated,
  onNotify,
  onOpenAiSettings,
}) {
  // Feature #30: Multi-book tab group state
  const [openTabIds, setOpenTabIds] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(TABS_KEY) || '[]');
      const ids = Array.isArray(saved) ? saved.filter((id) => allBooks.some((b) => b.id === id && b.file_id)) : [];
      if (!ids.includes(initialBook.id)) ids.push(initialBook.id);
      return ids;
    } catch {
      return [initialBook.id];
    }
  });
  const [activeBookId, setActiveBookId] = useState(initialBook.id);
  const [addTabOpen, setAddTabOpen] = useState(false);

  const book = useMemo(() => {
    if (activeBookId === initialBook.id) return initialBook;
    return allBooks.find((b) => b.id === activeBookId) || initialBook;
  }, [activeBookId, allBooks, initialBook]);

  useEffect(() => {
    setActiveBookId(initialBook.id);
    setOpenTabIds((prev) => (prev.includes(initialBook.id) ? prev : [...prev, initialBook.id]));
  }, [initialBook.id]);

  useEffect(() => {
    try {
      localStorage.setItem(TABS_KEY, JSON.stringify(openTabIds));
    } catch {
      // ignore
    }
  }, [openTabIds]);

  const fileName = book.file_name || '';
  const isPdf = Boolean(book.file_category === 'pdf' || /\.pdf$/i.test(fileName));
  const isEpub = Boolean(/\.epub$/i.test(fileName));
  const isTxt = Boolean(/\.txt$/i.test(fileName));

  // Reader Typography & Layout Preferences (#28 local fonts + fine spacing + indent + paper grain)
  const initialPrefs = useMemo(() => loadPrefs(), []);
  const [readerTheme, setReaderTheme] = useState(initialPrefs.theme || 'paper');
  const [fontSize, setFontSize] = useState(initialPrefs.fontSize || 16);
  const [lineHeight, setLineHeight] = useState(initialPrefs.lineHeight || 1.85);
  const [fontFamily, setFontFamily] = useState(initialPrefs.fontFamily || 'sans'); // 'sans' | 'serif' | 'kai' | 'mono' | 'custom'
  const [customFont, setCustomFont] = useState(initialPrefs.customFont || '');
  const [paraSpacing, setParaSpacing] = useState(initialPrefs.paraSpacing ?? 0.7);
  const [letterSpacing, setLetterSpacing] = useState(initialPrefs.letterSpacing ?? 0);
  const [firstLineIndent, setFirstLineIndent] = useState(Boolean(initialPrefs.firstLineIndent));
  const [paperGrain, setPaperGrain] = useState(Boolean(initialPrefs.paperGrain));
  const [pageWidth, setPageWidth] = useState(initialPrefs.pageWidth || 'standard'); // 'narrow' | 'standard' | 'wide'
  const [layoutMode, setLayoutMode] = useState(initialPrefs.layoutMode || 'scroll'); // 'scroll' | 'paged-1' | 'paged-2'
  const [renderMode, setRenderMode] = useState('markdown'); // 'markdown' | 'plain'
  const [fullscreen, setFullscreen] = useState(false);

  // Feature #30: Customizable Hotkeys
  const [hotkeys, setHotkeys] = useState(() => loadHotkeys());
  const [hotkeysModalOpen, setHotkeysModalOpen] = useState(false);
  const [recordingAction, setRecordingAction] = useState('');

  // Entertainment Sections 4-6: Immersive Auto-Hide, Ambient Soundscape, Quote Poster & Reading Report
  const [immersiveMode, setImmersiveMode] = useState(false);
  const [barsRevealed, setBarsRevealed] = useState(false);
  const [ambientOpen, setAmbientOpen] = useState(false);
  const [ambientPreset, setAmbientPreset] = useState('off');
  const [ambientVolume, setAmbientVolume] = useState(0.28);
  const [pageTurnSfx, setPageTurnSfx] = useState(false);
  const [posterModal, setPosterModal] = useState(null); // { quote, note, themeId }
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [reportTheme, setReportTheme] = useState('matcha');

  useEffect(() => {
    return () => {
      ambientAudio.stop();
    };
  }, []);

  // Panels & Popovers
  const [tocOpen, setTocOpen] = useState(false);
  const [pdfLeftOpen, setPdfLeftOpen] = useState(true);
  const [rightDrawerOpen, setRightDrawerOpen] = useState(false);
  const [rightTab, setRightTab] = useState('ai'); // 'ai' | 'notes' | 'bookmarks'
  const [aaOpen, setAaOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  // Book Content & SQLite Reader State
  const [bookMeta, setBookMeta] = useState(book);
  const [rawText, setRawText] = useState('');
  const [epubHtml, setEpubHtml] = useState('');
  const [contentLoading, setContentLoading] = useState(!isPdf);
  const [bookmarks, setBookmarks] = useState([]);
  const [notes, setNotes] = useState([]);
  const [aiMessages, setAiMessages] = useState([]);
  const [aiConfigured, setAiConfigured] = useState(Boolean(initialAiConfigured));
  const [aiModel, setAiModel] = useState(initialAiModel || '');

  // Structured Chapters (for EPUB & Long TXT)
  const [chapters, setChapters] = useState([]);
  const [chapterIndex, setChapterIndex] = useState(book.last_chapter_index || 0);
  const [txtEncoding, setTxtEncoding] = useState('');
  const [totalBookChars, setTotalBookChars] = useState(0);

  // PDF Page State
  const [pdfPage, setPdfPage] = useState(Math.max(1, book.last_page || 1));
  const [pdfNumPages, setPdfNumPages] = useState(0);

  // Horizontal Pagination State (for paged-1 / paged-2)
  const [pagedCur, setPagedCur] = useState(1);
  const [pagedTotal, setPagedTotal] = useState(1);

  // AI Reading Companion Input State (includes Multimodal Image Snipping!)
  const [aiQuote, setAiQuote] = useState('');
  const [aiImageData, setAiImageData] = useState('');
  const [aiInput, setAiInput] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiLastMeta, setAiLastMeta] = useState(null);
  const [aiErrorNeedsConfig, setAiErrorNeedsConfig] = useState(false);

  // Reading Position, Active Chapter & Timer
  const [scrollRatio, setScrollRatio] = useState(book.last_scroll_ratio || (book.progress || 0) / 100);
  const [progressPct, setProgressPct] = useState(book.progress || 0);
  const [activeHeading, setActiveHeading] = useState({ id: '', title: '' });
  const [sessionMinutes, setSessionMinutes] = useState(0);
  const [readerBanner, setReaderBanner] = useState('');

  // Selection Floating Popover & Highlight Bubble & Footnote Tooltip & Image Lightbox
  const [selectionBar, setSelectionBar] = useState(null); // { text, x, y, pageNum?, rects? }
  const [highlightBubble, setHighlightBubble] = useState(null); // { note, x, y }
  const [footnoteTip, setFootnoteTip] = useState(null); // { num, text, x, y }
  const [lightbox, setLightbox] = useState(null); // { src, alt, zoom }

  // Feature #11 Formula Magnifier, #12 Xref Hover, #14 Academic Dict & Bilingual, #19 Study Card / Mind Map
  const [formulaModal, setFormulaModal] = useState(null); // { src, display }
  const [xrefTip, setXrefTip] = useState(null); // { label, preview, latex, x, y }
  const [dictPopover, setDictPopover] = useState(null); // { text, loading, translation, phonetic, note, error, needsConfig, x, y }
  const [bilingualOpen, setBilingualOpen] = useState(false);
  const [bilingualLoading, setBilingualLoading] = useState(false);
  const [bilingualCache, setBilingualCache] = useState({}); // key -> pairs[]
  const [bilingualError, setBilingualError] = useState('');
  const [studyModalOpen, setStudyModalOpen] = useState(false);
  const [studyMode, setStudyMode] = useState('mindmap'); // 'summary' | 'mindmap' | 'relations'
  const [studyLoading, setStudyLoading] = useState(false);
  const [studyResult, setStudyResult] = useState(null); // { mode, title, markdown, model }
  const [studyError, setStudyError] = useState('');
  const studyBodyRef = useRef(null);

  // Note & Bookmark Composer + Feature #21 (Tags, Filters, Inline Edit)
  const [draftQuote, setDraftQuote] = useState('');
  const [draftNote, setDraftNote] = useState('');
  const [draftColor, setDraftColor] = useState('green');
  const [draftTags, setDraftTags] = useState('');
  const [draftAnchor, setDraftAnchor] = useState(null); // { pageNum, rects }
  const [noteColorFilter, setNoteColorFilter] = useState('all');
  const [noteSearchQuery, setNoteSearchQuery] = useState('');
  const [editingNoteId, setEditingNoteId] = useState(null);
  const [editNoteForm, setEditNoteForm] = useState({ note: '', color: 'green', tags: '' });
  const [bookmarkLabel, setBookmarkLabel] = useState('');
  const [exportingKb, setExportingKb] = useState(false);

  // In-Book Search State
  const [searchQuery, setSearchQuery] = useState('');
  const [matchCount, setMatchCount] = useState(0);
  const [activeMatchIdx, setActiveMatchIdx] = useState(0);

  const scrollContainerRef = useRef(null);
  const contentArticleRef = useRef(null);
  const pdfRef = useRef(null);
  const noteInputRef = useRef(null);
  const aiInputRef = useRef(null);
  const aiEndRef = useRef(null);
  const searchInputRef = useRef(null);
  const restoredOnceRef = useRef(false);
  const saveTimerRef = useRef(null);
  const pendingMinutesRef = useRef(0);
  const latestPosRef = useRef({
    ratio: book.last_scroll_ratio || 0,
    scrollTop: book.last_scroll_top || 0,
    progress: book.progress || 0,
    headingId: book.last_heading_id || '',
    pageNum: Math.max(1, book.last_page || 1),
    chapterIndex: book.last_chapter_index || 0,
  });

  const isPaged = !isPdf && (layoutMode === 'paged-1' || layoutMode === 'paged-2');
  const isChaptered = (isEpub || isTxt) && chapters.length > 0;
  const palette = READER_THEMES.find((t) => t.id === readerTheme) || READER_THEMES[0];

  const showBanner = useCallback((msg) => {
    setReaderBanner(msg);
    clearTimeout(window.__readerBannerTimer);
    window.__readerBannerTimer = setTimeout(() => setReaderBanner(''), 2800);
  }, []);

  // Save typography & layout preferences
  useEffect(() => {
    try {
      localStorage.setItem(
        PREFS_KEY,
        JSON.stringify({
          theme: readerTheme,
          fontSize,
          lineHeight,
          fontFamily,
          customFont,
          paraSpacing,
          letterSpacing,
          firstLineIndent,
          paperGrain,
          pageWidth,
          layoutMode,
        }),
      );
    } catch {
      // ignore storage errors
    }
  }, [readerTheme, fontSize, lineHeight, fontFamily, customFont, paraSpacing, letterSpacing, firstLineIndent, paperGrain, pageWidth, layoutMode]);

  useEffect(() => {
    try {
      localStorage.setItem(HOTKEYS_KEY, JSON.stringify(hotkeys));
    } catch {
      // ignore
    }
  }, [hotkeys]);

  useEffect(() => {
    if (initialAiConfigured !== undefined) setAiConfigured(Boolean(initialAiConfigured));
    if (initialAiModel !== undefined) setAiModel(initialAiModel || '');
    if (initialAiConfigured) setAiErrorNeedsConfig(false);
  }, [initialAiConfigured, initialAiModel]);

  useEffect(() => {
    if (rightDrawerOpen && rightTab === 'ai') {
      aiEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [aiMessages, rightDrawerOpen, rightTab]);

  // Load a specific chapter for EPUB or TXT books
  const loadChapter = useCallback(async (idx, totalChaptersList) => {
    setContentLoading(true);
    setHighlightBubble(null);
    setSelectionBar(null);
    try {
      const ch = await api.getBookChapter(book.id, idx);
      setChapterIndex(ch.index);
      if (ch.format === 'epub') {
        setEpubHtml(ch.html || '');
        setRawText(ch.text || '');
      } else {
        setEpubHtml('');
        setRawText(ch.text || '');
      }
      setActiveHeading({ id: `ch-${ch.index}`, title: ch.title || `第 ${ch.index + 1} 章` });

      const chLen = totalChaptersList?.length || chapters.length || 1;
      const overallRatio = chLen > 1 ? ch.index / (chLen - 1) : 0;
      const overallPct = Math.round(overallRatio * 100);
      latestPosRef.current = {
        ...latestPosRef.current,
        chapterIndex: ch.index,
        ratio: overallRatio,
        progress: overallPct,
      };
      setScrollRatio(overallRatio);
      setProgressPct(overallPct);
      if (scrollContainerRef.current) {
        scrollContainerRef.current.scrollTop = 0;
        scrollContainerRef.current.scrollLeft = 0;
      }
      setPagedCur(1);
    } catch (err) {
      setRawText(`章节加载失败：${err.message}`);
    } finally {
      setContentLoading(false);
    }
  }, [book.id, chapters.length]);

  // Load reader metadata + file content / structure
  useEffect(() => {
    let alive = true;
    restoredOnceRef.current = false;

    api.getBookReaderData(book.id)
      .then((res) => {
        if (!alive) return;
        setBookMeta(res.book);
        setBookmarks(res.bookmarks || []);
        setNotes(res.notes || []);
        setAiMessages(res.aiMessages || []);
        setAiConfigured(Boolean(res.aiConfigured));
        setAiModel(res.aiModel || '');
        const initRatio = initialJump?.ratio !== undefined
          ? Number(initialJump.ratio)
          : (res.book.last_scroll_ratio || (res.book.progress || 0) / 100);
        const initPage = initialJump?.page > 0 ? Number(initialJump.page) : Math.max(1, res.book.last_page || 1);
        const initChapter = initialJump?.chapter !== undefined ? Number(initialJump.chapter) : (res.book.last_chapter_index || 0);
        setScrollRatio(initRatio);
        setProgressPct(Math.round(initRatio * 100));
        setPdfPage(initPage);
        setChapterIndex(initChapter);
        latestPosRef.current = {
          ratio: initRatio,
          scrollTop: res.book.last_scroll_top || 0,
          progress: Math.round(initRatio * 100),
          headingId: res.book.last_heading_id || '',
          pageNum: initPage,
          chapterIndex: initChapter,
        };

        // Load structured chapters for EPUB or TXT
        if ((isEpub || isTxt) && res.book.file_id) {
          setContentLoading(true);
          api.getBookStructure(book.id)
            .then(async (struct) => {
              if (!alive) return;
              const list = struct.chapters || [];
              setChapters(list);
              setTotalBookChars(struct.totalChars || 0);
              if (struct.encoding) setTxtEncoding(struct.encoding);
              if (list.length > 1) setTocOpen(true);

              const startIdx = Math.max(0, Math.min(list.length - 1, res.book.last_chapter_index || 0));
              if (isTxt) setRenderMode('plain');
              const ch = await api.getBookChapter(book.id, startIdx);
              if (!alive) return;
              setChapterIndex(ch.index);
              if (ch.format === 'epub') {
                setEpubHtml(ch.html || '');
                setRawText(ch.text || '');
              } else {
                setEpubHtml('');
                setRawText(ch.text || '');
              }
              setActiveHeading({ id: `ch-${ch.index}`, title: ch.title || '' });
              if (startIdx > 0) {
                showBanner(`已定位到上次退出章节：${ch.title || `第 ${startIdx + 1} 章`}`);
              }
              setContentLoading(false);
            })
            .catch((err) => {
              if (alive) {
                setRawText(`解析电子书失败：${err.message}`);
                setContentLoading(false);
              }
            });
        }
      })
      .catch(() => {});

    // Standard Markdown / code / non-TXT text files
    if (!isPdf && !isEpub && !isTxt && book.file_id) {
      setContentLoading(true);
      fetch(`/api/files/${book.file_id}/content`)
        .then((r) => r.text())
        .then((txt) => {
          if (!alive) return;
          setRawText(txt);
          setTotalBookChars(txt.replace(/\s+/g, '').length);
          const isRich = looksLikeMarkdownOrLatex(fileName, txt);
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
  }, [book.id, book.file_id, fileName, isPdf, isEpub, isTxt, showBanner]);

  // Markdown + LaTeX + Syntax Highlighting + Mermaid + Footnotes rendering
  const rendered = useMemo(() => {
    if (isPdf || isEpub || renderMode !== 'markdown' || !rawText) {
      return { html: '', toc: [] };
    }
    return renderMarkdownWithLatex(rawText);
  }, [isPdf, isEpub, renderMode, rawText]);

  // Text metrics
  const textStats = useMemo(() => {
    const cleanLen = totalBookChars || rawText.replace(/\s+/g, '').length;
    const totalEstMin = Math.max(1, Math.ceil(cleanLen / 400));
    const remainMin = Math.max(0, Math.ceil(totalEstMin * (1 - progressPct / 100)));
    return { chars: cleanLen, remainMin };
  }, [totalBookChars, rawText, progressPct]);

  // Render Mermaid diagrams whenever Markdown HTML updates
  useEffect(() => {
    if (isPdf || isEpub || renderMode !== 'markdown' || !contentArticleRef.current) return;
    const nodes = contentArticleRef.current.querySelectorAll('.mermaid');
    if (!nodes.length) return;
    try {
      mermaid.initialize({
        startOnLoad: false,
        securityLevel: 'loose',
        theme: readerTheme === 'night' ? 'dark' : 'neutral',
      });
      // Reset data-processed so theme switch re-renders cleanly
      nodes.forEach((n) => {
        const src = n.getAttribute('data-mermaid-src');
        if (src) {
          n.removeAttribute('data-processed');
          n.textContent = src;
        }
      });
      mermaid.run({ nodes: Array.from(nodes) }).catch(() => {});
    } catch {
      // ignore mermaid parse errors
    }
  }, [rendered.html, readerTheme, isPdf, isEpub, renderMode]);

  // Feature #8: Persistent inline colored highlights for saved notes in MD / TXT / EPUB
  useEffect(() => {
    const container = contentArticleRef.current;
    if (!container || isPdf || contentLoading) return;

    // Clear previous persistent highlight marks cleanly
    container.querySelectorAll('mark.reader-note-hl').forEach((mark) => {
      const parent = mark.parentNode;
      if (!parent) return;
      while (mark.firstChild) parent.insertBefore(mark.firstChild, mark);
      parent.removeChild(mark);
      parent.normalize();
    });

    const relevantNotes = notes.filter((n) => {
      if (!n.quote || n.quote.trim().length < 2) return false;
      if (isChaptered && n.chapter_index !== chapterIndex) return false;
      return true;
    });
    if (!relevantNotes.length) return;

    for (const item of relevantNotes) {
      const targetQuote = item.quote.trim().replace(/\s+/g, ' ');
      const needle = targetQuote.slice(0, 64);
      if (needle.length < 2) continue;

      const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, {
        acceptNode: (node) => {
          const p = node.parentElement;
          if (!p || p.closest('.katex, pre, code, mark.reader-note-hl, .mermaid-block-wrap, script, style')) {
            return NodeFilter.FILTER_REJECT;
          }
          return node.nodeValue && node.nodeValue.trim().length > 0
            ? NodeFilter.FILTER_ACCEPT
            : NodeFilter.FILTER_SKIP;
        },
      });

      const candidates = [];
      while (walker.nextNode()) candidates.push(walker.currentNode);

      // Try exact match first, then first 22 chars if quote spans inline formatting
      const tryNeedles = needle.length > 22 ? [needle, needle.slice(0, 22)] : [needle];
      let matched = false;
      for (const nd of tryNeedles) {
        for (const textNode of candidates) {
          const val = textNode.nodeValue || '';
          const idx = val.indexOf(nd);
          if (idx === -1) continue;
          const before = val.slice(0, idx);
          const hit = val.slice(idx, idx + nd.length);
          const after = val.slice(idx + nd.length);
          const frag = document.createDocumentFragment();
          if (before) frag.appendChild(document.createTextNode(before));
          const mark = document.createElement('mark');
          mark.className = 'reader-note-hl';
          mark.setAttribute('data-note-id', String(item.id));
          mark.setAttribute('data-hl-color', item.color || 'green');
          mark.textContent = hit;
          frag.appendChild(mark);
          if (after) frag.appendChild(document.createTextNode(after));
          textNode.parentNode?.replaceChild(frag, textNode);
          matched = true;
          break;
        }
        if (matched) break;
      }
    }
  }, [notes, rendered.html, epubHtml, rawText, renderMode, isPdf, isChaptered, chapterIndex, contentLoading]);

  // Compute total horizontal pages when in paged-1 / paged-2 mode
  const recalcPagedMetrics = useCallback(() => {
    if (!isPaged || !scrollContainerRef.current) return;
    const el = scrollContainerRef.current;
    const pageW = Math.max(1, el.clientWidth);
    const total = Math.max(1, Math.round(el.scrollWidth / pageW));
    const cur = Math.max(1, Math.min(total, Math.round(el.scrollLeft / pageW) + 1));
    setPagedTotal(total);
    setPagedCur(cur);
  }, [isPaged]);

  useEffect(() => {
    if (!isPaged) return;
    const t = setTimeout(recalcPagedMetrics, 120);
    window.addEventListener('resize', recalcPagedMetrics);
    return () => {
      clearTimeout(t);
      window.removeEventListener('resize', recalcPagedMetrics);
    };
  }, [isPaged, rendered.html, epubHtml, rawText, fontSize, lineHeight, layoutMode, pageWidth, tocOpen, rightDrawerOpen, recalcPagedMetrics]);

  // Restore last exit reading position for standard MD/text files
  useEffect(() => {
    if (isPdf || isChaptered || contentLoading || restoredOnceRef.current) return;
    const el = scrollContainerRef.current;
    if (!el) return;

    const timer = setTimeout(() => {
      const targetRatio = bookMeta.last_scroll_ratio || 0;
      if (isPaged) {
        const maxX = el.scrollWidth - el.clientWidth;
        if (targetRatio > 0.005 && maxX > 40) {
          el.scrollLeft = Math.round(targetRatio * maxX);
          recalcPagedMetrics();
          showBanner(`已自动定位到上次退出位置 · ${Math.round(targetRatio * 100)}%`);
        }
      } else {
        const maxScroll = el.scrollHeight - el.clientHeight;
        if (targetRatio > 0.005 && maxScroll > 40) {
          el.scrollTop = Math.round(targetRatio * maxScroll);
          showBanner(`已自动定位到上次退出位置 · ${Math.round(targetRatio * 100)}%`);
        }
      }
      restoredOnceRef.current = true;
    }, 140);

    return () => clearTimeout(timer);
  }, [isPdf, isChaptered, isPaged, contentLoading, rendered.html, bookMeta.last_scroll_ratio, recalcPagedMetrics, showBanner]);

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
        page_num: pos.pageNum,
        chapter_index: pos.chapterIndex,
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

  const handleExitReader = useCallback(async () => {
    clearTimeout(saveTimerRef.current);
    ambientAudio.stop();
    await flushPosition(true);
    onBookMutated?.();
    onClose();
  }, [flushPosition, onBookMutated, onClose]);

  const scheduleAutoSave = useCallback(() => {
    clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      flushPosition(false);
    }, 1800);
  }, [flushPosition]);

  // PDF position callback
  const handlePdfPositionChange = useCallback(({ pageNum, numPages, ratio, scrollTop }) => {
    setPdfPage(pageNum);
    setPdfNumPages(numPages);
    const pct = numPages > 0 ? Math.round((pageNum / numPages) * 100) : Math.round(ratio * 100);
    setScrollRatio(ratio);
    setProgressPct(pct);
    latestPosRef.current = {
      ...latestPosRef.current,
      pageNum,
      ratio,
      scrollTop,
      progress: pct,
    };
    scheduleAutoSave();
  }, [scheduleAutoSave]);

  // Scroll listener for vertical & horizontal reading modes
  const handleScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    setSelectionBar(null);
    setHighlightBubble(null);

    let localRatio = 0;
    if (isPaged) {
      const pageW = Math.max(1, el.clientWidth);
      const maxX = Math.max(1, el.scrollWidth - pageW);
      localRatio = Math.max(0, Math.min(1, el.scrollLeft / maxX));
      const total = Math.max(1, Math.round(el.scrollWidth / pageW));
      const cur = Math.max(1, Math.min(total, Math.round(el.scrollLeft / pageW) + 1));
      setPagedTotal(total);
      setPagedCur(cur);
    } else {
      const maxScroll = el.scrollHeight - el.clientHeight;
      localRatio = maxScroll <= 10 ? 1 : Math.max(0, Math.min(1, el.scrollTop / maxScroll));
    }

    const overallRatio = isChaptered && chapters.length > 1
      ? Math.max(0, Math.min(1, (chapterIndex + localRatio) / chapters.length))
      : localRatio;
    const pct = Math.round(overallRatio * 100);
    setScrollRatio(overallRatio);
    setProgressPct(pct);

    let curHeading = activeHeading;
    if (!isChaptered && rendered.toc.length > 0 && !isPaged) {
      const topThreshold = el.getBoundingClientRect().top + 110;
      let found = { id: '', title: '' };
      for (const h of rendered.toc) {
        const node = el.querySelector(`#${h.id}`);
        if (node && node.getBoundingClientRect().top <= topThreshold) {
          found = { id: h.id, title: h.text };
        } else {
          break;
        }
      }
      curHeading = found;
      setActiveHeading(curHeading);
    }

    latestPosRef.current = {
      ...latestPosRef.current,
      ratio: overallRatio,
      scrollTop: Math.round(isPaged ? el.scrollLeft : el.scrollTop),
      progress: pct,
      headingId: curHeading.id || '',
      chapterIndex,
    };

    scheduleAutoSave();
  };

  // Smooth jump helpers
  const jumpToRatio = (targetRatio, targetPageNum = 0, targetChapterIdx = null) => {
    const clamped = Math.max(0, Math.min(1, Number(targetRatio) || 0));
    setScrollRatio(clamped);
    setProgressPct(Math.round(clamped * 100));

    if (isPdf) {
      if (targetPageNum > 0) pdfRef.current?.jumpToPage(targetPageNum);
      else pdfRef.current?.jumpToRatio(clamped);
      return;
    }

    if (isChaptered) {
      const chIdx = targetChapterIdx !== null && targetChapterIdx !== undefined
        ? Math.max(0, Math.min(chapters.length - 1, targetChapterIdx))
        : Math.max(0, Math.min(chapters.length - 1, Math.floor(clamped * chapters.length)));
      if (chIdx !== chapterIndex) {
        loadChapter(chIdx, chapters);
      }
      return;
    }

    const el = scrollContainerRef.current;
    if (!el) return;
    if (isPaged) {
      const maxX = Math.max(0, el.scrollWidth - el.clientWidth);
      el.scrollTo({ left: Math.round(clamped * maxX), behavior: 'smooth' });
    } else {
      const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
      el.scrollTo({ top: Math.round(clamped * maxScroll), behavior: 'smooth' });
    }
  };

  const jumpToHeading = (headingId) => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const node = el.querySelector(`#${headingId}`);
    if (node) node.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const turnPage = useCallback((dir) => {
    if (pageTurnSfx) ambientAudio.playPageTurnSound();
    if (isPdf) {
      pdfRef.current?.turnPage(dir);
      return;
    }
    const el = scrollContainerRef.current;
    if (!el) return;
    if (isPaged) {
      const step = el.clientWidth;
      const nextLeft = el.scrollLeft + step * dir;
      if (dir > 0 && nextLeft >= el.scrollWidth - 8 && isChaptered && chapterIndex < chapters.length - 1) {
        loadChapter(chapterIndex + 1, chapters);
        return;
      }
      if (dir < 0 && el.scrollLeft <= 8 && isChaptered && chapterIndex > 0) {
        loadChapter(chapterIndex - 1, chapters);
        return;
      }
      el.scrollTo({ left: Math.max(0, nextLeft), behavior: 'smooth' });
    } else {
      const delta = Math.round(el.clientHeight * 0.85) * dir;
      el.scrollBy({ top: delta, behavior: 'smooth' });
    }
  }, [isPdf, isPaged, isChaptered, chapterIndex, chapters, loadChapter]);

  // Grab short excerpt near viewport top for automatic bookmarks
  const getVisibleExcerpt = () => {
    if (isPdf) return `PDF 第 ${pdfPage} 页`;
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
    return rawText.slice(0, 90).replace(/\s+/g, ' ').trim();
  };

  // Bookmarks CRUD
  const handleAddBookmark = async (customExcerpt = '', customLabel = '') => {
    const pos = latestPosRef.current;
    const excerpt = customExcerpt || getVisibleExcerpt();
    const label = customLabel.trim() || (isPdf ? `第 ${pos.pageNum} 页书签` : (activeHeading.title || `书签 · ${pos.progress}%`));
    try {
      const res = await api.createBookmark(book.id, {
        label,
        heading_title: isPdf ? `第 ${pos.pageNum} 页` : (activeHeading.title || ''),
        excerpt,
        scroll_ratio: pos.ratio,
        progress: pos.progress,
        page_num: isPdf ? pos.pageNum : 0,
        chapter_index: isChaptered ? chapterIndex : 0,
      });
      setBookmarks((prev) => [...prev, res.bookmark].sort((a, b) => a.scroll_ratio - b.scroll_ratio));
      setBookmarkLabel('');
      showBanner(`已添加书签（${isPdf ? `第 ${pos.pageNum} 页` : `${pos.progress}%`}）`);
    } catch (err) {
      showBanner(err.message);
    }
  };

  const handleDeleteBookmark = async (id) => {
    await api.deleteBookmark(id);
    setBookmarks((prev) => prev.filter((b) => b.id !== id));
    showBanner('已删除书签');
  };

  // Notes & Highlights CRUD (#21: tags + inline edit)
  const handleSaveNote = async (e) => {
    e?.preventDefault();
    if (!draftQuote.trim() && !draftNote.trim()) return;
    const pos = latestPosRef.current;
    const pageNumForNote = isPdf ? (draftAnchor?.pageNum || pos.pageNum) : 0;
    const anchorJson = draftAnchor?.rects?.length ? JSON.stringify({ rects: draftAnchor.rects }) : '';
    try {
      const res = await api.createBookNote(book.id, {
        quote: draftQuote.trim(),
        note: draftNote.trim(),
        color: draftColor,
        tags: draftTags.trim(),
        heading_title: isPdf ? `第 ${pageNumForNote} 页` : (activeHeading.title || ''),
        scroll_ratio: pos.ratio,
        progress: pos.progress,
        page_num: pageNumForNote,
        chapter_index: isChaptered ? chapterIndex : 0,
        anchor_json: anchorJson,
      });
      setNotes((prev) => [res.note, ...prev]);
      setDraftQuote('');
      setDraftNote('');
      setDraftTags('');
      setDraftAnchor(null);
      showBanner('已保存划线与读书笔记（已在正文高亮）');
      onBookMutated?.();
    } catch (err) {
      showBanner(err.message);
    }
  };

  const handleSaveEditNote = async (id) => {
    try {
      const res = await api.updateBookNote(id, {
        note: editNoteForm.note,
        color: editNoteForm.color,
        tags: editNoteForm.tags,
      });
      if (res.note) {
        setNotes((prev) => prev.map((n) => (n.id === id ? res.note : n)));
      }
      setEditingNoteId(null);
      showBanner('已更新笔记内容');
      onBookMutated?.();
    } catch (err) {
      showBanner(err.message);
    }
  };

  const filteredNotes = useMemo(() => {
    const q = noteSearchQuery.trim().toLowerCase();
    return notes.filter((n) => {
      if (noteColorFilter !== 'all' && (n.color || 'green') !== noteColorFilter) return false;
      if (q) {
        const hay = `${n.quote || ''} ${n.note || ''} ${n.tags || ''} ${n.heading_title || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [notes, noteColorFilter, noteSearchQuery]);

  const handleDeleteNote = async (id) => {
    await api.deleteBookNote(id);
    setNotes((prev) => prev.filter((n) => n.id !== id));
    setHighlightBubble(null);
    showBanner('已删除笔记与划线');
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

  // Book-Aware AI Chat (supports text quote + PDF snipped image!)
  const handleAskBookAi = async (customPrompt) => {
    const q = (customPrompt ?? aiInput).trim();
    if ((!q && !aiImageData) || aiLoading) return;
    const finalQuestion = q || '请识别并详细解读这张截图中的公式或图表内容。';
    setAiInput('');
    setAiErrorNeedsConfig(false);
    setAiLoading(true);
    const pos = latestPosRef.current;
    const capturedImg = aiImageData;
    const capturedQuote = aiQuote;

    const optimisticUser = {
      id: `tmp-${Date.now()}`,
      role: 'user',
      content: finalQuestion,
      quote: capturedQuote,
      image_data: capturedImg,
      progress: pos.progress,
    };
    setAiMessages((prev) => [...prev, optimisticUser]);

    try {
      const res = await api.chatBookAi(book.id, {
        message: finalQuestion,
        quote: capturedQuote,
        image_data: capturedImg,
        scroll_ratio: pos.ratio,
        progress: pos.progress,
        heading_title: isPdf ? `第 ${pos.pageNum} 页` : (activeHeading.title || ''),
      });
      setAiQuote('');
      setAiImageData('');
      setAiLastMeta(res.contextMeta || null);
      setAiMessages((prev) => [
        ...prev.filter((m) => m.id !== optimisticUser.id),
        res.userMessage,
        res.aiMessage,
      ]);
    } catch (err) {
      if (err.needsConfig) setAiErrorNeedsConfig(true);
      setAiMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          content: err.message || 'AI 请求失败',
          isError: true,
          needsConfig: Boolean(err.needsConfig),
        },
      ]);
    } finally {
      setAiLoading(false);
    }
  };

  const handleClearBookAi = async () => {
    await api.clearBookAiChat(book.id);
    setAiMessages([]);
    setAiLastMeta(null);
    showBanner('已清空本书 AI 伴读对话记录');
  };

  const handleSaveAiReplyAsNote = async (replyText, relatedQuote = '') => {
    const pos = latestPosRef.current;
    try {
      const res = await api.createBookNote(book.id, {
        quote: relatedQuote || (isPdf ? `第 ${pos.pageNum} 页 AI 解答` : (activeHeading.title || `AI 伴读解答（${pos.progress}%）`)),
        note: replyText,
        color: 'blue',
        heading_title: isPdf ? `第 ${pos.pageNum} 页` : (activeHeading.title || ''),
        scroll_ratio: pos.ratio,
        progress: pos.progress,
        page_num: isPdf ? pos.pageNum : 0,
        chapter_index: isChaptered ? chapterIndex : 0,
      });
      setNotes((prev) => [res.note, ...prev]);
      showBanner('已将 AI 解答存入本书笔记');
      onBookMutated?.();
    } catch (err) {
      showBanner(err.message);
    }
  };

  // Text selection floating toolbar inside MD / TXT / EPUB reader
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

  // Event delegation on reader article: Code copy button, Formula Magnifier (#11), Xref Jump (#12), Image Lightbox, Inline Highlight bubble
  const handleArticleClick = (e) => {
    const copyBtn = e.target.closest?.('.md-code-copy');
    if (copyBtn) {
      const codeEl = copyBtn.closest('.md-code-shell')?.querySelector('pre code');
      if (codeEl) {
        navigator.clipboard?.writeText(codeEl.textContent || '').catch(() => {});
        copyBtn.textContent = '已复制 ✓';
        setTimeout(() => { copyBtn.textContent = '复制代码'; }, 1600);
      }
      return;
    }

    const xrefEl = e.target.closest?.('.md-xref');
    if (xrefEl) {
      const targetId = xrefEl.getAttribute('data-xref-target');
      const label = xrefEl.getAttribute('data-xref-label') || '';
      if (targetId && scrollContainerRef.current) {
        const node = scrollContainerRef.current.querySelector(`#${targetId}`);
        if (node) {
          node.scrollIntoView({ behavior: 'smooth', block: 'center' });
          showBanner(`已跳转至 ${label}`);
        }
      }
      return;
    }

    const formulaEl = e.target.closest?.('.katex-clickable');
    if (formulaEl) {
      const latexSrc = formulaEl.getAttribute('data-latex-src') || '';
      const isDisplay = formulaEl.getAttribute('data-latex-display') === '1';
      if (latexSrc) {
        setFormulaModal({ src: latexSrc, display: isDisplay });
        return;
      }
    }

    const imgEl = e.target.closest?.('img');
    if (imgEl && imgEl.src) {
      setLightbox({ src: imgEl.src, alt: imgEl.alt || '书内插图', zoom: 1 });
      return;
    }

    const hlEl = e.target.closest?.('mark.reader-note-hl');
    if (hlEl) {
      const nid = Number(hlEl.getAttribute('data-note-id'));
      const found = notes.find((n) => n.id === nid);
      if (found) {
        const rect = hlEl.getBoundingClientRect();
        setHighlightBubble({
          note: found,
          x: Math.max(160, Math.min(window.innerWidth - 180, rect.left + rect.width / 2)),
          y: Math.max(76, rect.top - 12),
        });
      }
      return;
    }

    setHighlightBubble(null);
  };

  // Footnote & Cross-Reference hover preview delegation (#10 & #12)
  const handleArticleMouseOver = (e) => {
    const fnRef = e.target.closest?.('.md-fn-ref');
    if (fnRef) {
      const rect = fnRef.getBoundingClientRect();
      setFootnoteTip({
        num: fnRef.getAttribute('data-fn-num') || '1',
        text: fnRef.getAttribute('data-fn-text') || '',
        x: Math.max(140, Math.min(window.innerWidth - 160, rect.left + rect.width / 2)),
        y: Math.max(64, rect.top - 10),
      });
      return;
    }

    const xrefEl = e.target.closest?.('.md-xref');
    if (xrefEl) {
      const rect = xrefEl.getBoundingClientRect();
      setXrefTip({
        label: xrefEl.getAttribute('data-xref-label') || '',
        preview: xrefEl.getAttribute('data-xref-preview') || '',
        latex: xrefEl.getAttribute('data-xref-latex') || '',
        x: Math.max(170, Math.min(window.innerWidth - 180, rect.left + rect.width / 2)),
        y: Math.max(72, rect.top - 10),
      });
    }
  };

  const handleArticleMouseOut = (e) => {
    if (e.target.closest?.('.md-fn-ref')) setFootnoteTip(null);
    if (e.target.closest?.('.md-xref')) setXrefTip(null);
  };

  // Feature #14: Academic dictionary lookup on selected text
  const handleLookupDict = async (selObj) => {
    if (!selObj?.text) return;
    setSelectionBar(null);
    setDictPopover({
      text: selObj.text,
      loading: true,
      translation: '',
      phonetic: '',
      note: '',
      error: '',
      needsConfig: false,
      x: Math.max(170, Math.min(window.innerWidth - 190, selObj.x)),
      y: Math.max(76, selObj.y),
    });
    try {
      const res = await api.translateBookText(book.id, {
        mode: 'word',
        text: selObj.text,
        context: rawText ? rawText.slice(0, 500) : '',
      });
      setDictPopover((prev) => (prev ? {
        ...prev,
        loading: false,
        translation: res.translation || '',
        phonetic: res.phonetic || '',
        note: res.note || '',
      } : null));
    } catch (err) {
      setDictPopover((prev) => (prev ? {
        ...prev,
        loading: false,
        error: err.message || '查词失败',
        needsConfig: Boolean(err.needsConfig),
      } : null));
    }
  };

  // Feature #14: Paragraph-level bilingual translation toggle
  const bilingualKey = isChaptered ? `ch-${chapterIndex}` : 'doc-0';
  const loadBilingualParagraphs = async (forceRefresh = false) => {
    if (!forceRefresh && bilingualCache[bilingualKey]?.length) return;
    const paras = rawText
      .split(/\n{2,}/)
      .map((p) => p.replace(/\s+/g, ' ').trim())
      .filter((p) => p.length >= 12)
      .slice(0, 12);
    if (!paras.length) {
      setBilingualError('当前章节没有足够的段落可供双语对照翻译。');
      return;
    }
    setBilingualLoading(true);
    setBilingualError('');
    try {
      const res = await api.translateBookText(book.id, { mode: 'paragraphs', paragraphs: paras });
      setBilingualCache((prev) => ({ ...prev, [bilingualKey]: res.pairs || [] }));
    } catch (err) {
      setBilingualError(err.message || '段落双语翻译失败');
    } finally {
      setBilingualLoading(false);
    }
  };

  // Feature #19: Generate Chapter Summary Card / Mind Map / Entity Relation Graph
  const handleGenerateStudyCard = async (targetMode = studyMode) => {
    setStudyMode(targetMode);
    setStudyModalOpen(true);
    setStudyLoading(true);
    setStudyError('');
    try {
      const pos = latestPosRef.current;
      const res = await api.generateBookStudyCard(book.id, {
        mode: targetMode,
        scroll_ratio: pos.ratio,
        heading_title: isPdf ? `第 ${pos.pageNum} 页` : (activeHeading.title || ''),
      });
      setStudyResult(res);
    } catch (err) {
      setStudyError(err.message || '生成章节图谱失败');
    } finally {
      setStudyLoading(false);
    }
  };

  // Render Mermaid inside StudyCard modal whenever studyResult updates
  useEffect(() => {
    if (!studyModalOpen || !studyResult?.markdown || !studyBodyRef.current) return;
    const nodes = studyBodyRef.current.querySelectorAll('.mermaid');
    if (!nodes.length) return;
    const t = setTimeout(() => {
      try {
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: 'loose',
          theme: readerTheme === 'night' ? 'dark' : 'neutral',
        });
        nodes.forEach((n) => {
          const src = n.getAttribute('data-mermaid-src');
          if (src) {
            n.removeAttribute('data-processed');
            n.textContent = src;
          }
        });
        mermaid.run({ nodes: Array.from(nodes) }).catch(() => {});
      } catch {
        // ignore
      }
    }, 60);
    return () => clearTimeout(t);
  }, [studyModalOpen, studyResult, readerTheme]);

  // In-book live search highlighting (DOM TreeWalker)
  useEffect(() => {
    const container = contentArticleRef.current;
    if (!container || isPdf) return;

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
        if (!p || p.closest('.katex, .mermaid-block-wrap') || p.tagName === 'SCRIPT' || p.tagName === 'STYLE') {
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
    setActiveMatchIdx(0);
    if (marks[0]) {
      marks[0].classList.add('reader-search-active');
      marks[0].scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [searchQuery, searchOpen, rendered.html, epubHtml, renderMode, rawText, isPdf]);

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

  // Keyboard shortcuts inside reader (#30: customizable hotkeys + recorder)
  useEffect(() => {
    const onKey = (e) => {
      if (recordingAction) {
        e.preventDefault();
        e.stopPropagation();
        const combo = formatKeyEvent(e);
        if (combo) {
          setHotkeys((prev) => ({ ...prev, [recordingAction]: combo }));
          setRecordingAction('');
          showBanner(`已更新快捷键为 ${combo}`);
        }
        return;
      }

      const tag = document.activeElement?.tagName;
      const inInput = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

      if (e.key === 'Escape') {
        e.stopPropagation();
        if (posterModal) setPosterModal(null);
        else if (reportModalOpen) setReportModalOpen(false);
        else if (ambientOpen) setAmbientOpen(false);
        else if (hotkeysModalOpen) setHotkeysModalOpen(false);
        else if (formulaModal) setFormulaModal(null);
        else if (studyModalOpen) setStudyModalOpen(false);
        else if (dictPopover) setDictPopover(null);
        else if (lightbox) setLightbox(null);
        else if (highlightBubble) setHighlightBubble(null);
        else if (aaOpen) setAaOpen(false);
        else if (searchOpen) { setSearchOpen(false); setSearchQuery(''); }
        else handleExitReader();
        return;
      }

      const combo = formatKeyEvent(e);
      if (!combo) return;

      if (combo === hotkeys.bossKey) {
        e.preventDefault();
        e.stopPropagation();
        ambientAudio.stop();
        handleExitReader();
        return;
      }

      if (combo === hotkeys.toggleSearch && !isPdf) {
        e.preventDefault();
        e.stopPropagation();
        setSearchOpen(true);
        setTimeout(() => searchInputRef.current?.focus(), 40);
        return;
      }
      if (combo === hotkeys.addBookmark) {
        e.preventDefault();
        e.stopPropagation();
        handleAddBookmark();
        return;
      }
      if (combo === hotkeys.toggleAi) {
        e.preventDefault();
        e.stopPropagation();
        setRightTab('ai');
        setRightDrawerOpen((v) => !v);
        return;
      }
      if (combo === hotkeys.toggleFullscreen) {
        e.preventDefault();
        e.stopPropagation();
        setFullscreen((v) => !v);
        return;
      }
      if (!inInput) {
        if (combo === hotkeys.nextPage || e.key === 'PageDown') {
          e.preventDefault();
          turnPage(1);
        } else if (combo === hotkeys.prevPage || e.key === 'PageUp') {
          e.preventDefault();
          turnPage(-1);
        }
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [recordingAction, hotkeys, posterModal, reportModalOpen, ambientOpen, hotkeysModalOpen, formulaModal, studyModalOpen, dictPopover, lightbox, highlightBubble, aaOpen, searchOpen, isPdf, handleExitReader, turnPage, showBanner]);

  const widthClass = pageWidth === 'narrow' ? 'max-w-2xl' : pageWidth === 'wide' ? 'max-w-5xl' : 'max-w-3xl';
  const fontStack = fontFamily === 'custom' && customFont.trim()
    ? `"${customFont.trim()}", "PingFang SC", "Microsoft YaHei", sans-serif`
    : fontFamily === 'serif'
      ? '"Songti SC", "Noto Serif SC", "SimSun", Georgia, serif'
      : fontFamily === 'kai'
        ? '"Kaiti SC", "STKaiti", "KaiTi", "LXGW WenKai", serif'
        : fontFamily === 'mono'
          ? '"JetBrains Mono", "Cascadia Code", Consolas, monospace'
          : '"PingFang SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';

  // Switch active book tab safely (#30)
  const handleSwitchTab = async (nextId) => {
    if (nextId === activeBookId) return;
    await flushPosition(true);
    setActiveBookId(nextId);
    setAddTabOpen(false);
  };

  const handleCloseTab = async (tabId, e) => {
    e.stopPropagation();
    const remaining = openTabIds.filter((id) => id !== tabId);
    if (remaining.length === 0) {
      handleExitReader();
      return;
    }
    setOpenTabIds(remaining);
    if (tabId === activeBookId) {
      await flushPosition(true);
      setActiveBookId(remaining[remaining.length - 1]);
    }
  };

  const availableBooksForTabs = useMemo(
    () => allBooks.filter((b) => b.file_id && !openTabIds.includes(b.id)),
    [allBooks, openTabIds],
  );

  const hasLeftToc = !isPdf && (isChaptered ? chapters.length > 1 : (renderMode === 'markdown' && rendered.toc.length > 0));

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-[2px] ${fullscreen ? 'p-0' : 'p-2 sm:p-4'}`}
      onClick={(e) => e.target === e.currentTarget && handleExitReader()}
    >
      <div
        className={`relative flex flex-col overflow-hidden shadow-2xl border transition-all ${
          fullscreen ? 'w-screen h-screen rounded-none' : 'w-full max-w-[1360px] h-[94vh] rounded-2xl'
        }`}
        style={{ backgroundColor: palette.bg, borderColor: palette.border, color: palette.text }}
        onMouseMove={(e) => {
          if (!immersiveMode) return;
          const rect = e.currentTarget.getBoundingClientRect();
          const nearTop = e.clientY - rect.top < 54;
          const nearBottom = rect.bottom - e.clientY < 54;
          if (nearTop || nearBottom) {
            if (!barsRevealed) setBarsRevealed(true);
          } else if (barsRevealed && !aaOpen && !ambientOpen) {
            setBarsRevealed(false);
          }
        }}
      >
        {/* Feature #30: Multi-Book Tab Bar */}
        {(!immersiveMode || barsRevealed) && (openTabIds.length > 1 || availableBooksForTabs.length > 0) && (
          <div
            className="px-3 pt-1.5 pb-1 border-b flex items-center gap-1 overflow-x-auto desk-scrollbar text-xs shrink-0 select-none relative z-30"
            style={{ backgroundColor: palette.bg, borderColor: palette.border }}
          >
            {openTabIds.map((tid) => {
              const tabBook = tid === initialBook.id ? initialBook : allBooks.find((b) => b.id === tid);
              if (!tabBook) return null;
              const isAct = tid === activeBookId;
              return (
                <div
                  key={tid}
                  onClick={() => handleSwitchTab(tid)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-t-xl border border-b-0 cursor-pointer max-w-[190px] transition"
                  style={{
                    backgroundColor: isAct ? palette.panelBg : 'transparent',
                    borderColor: isAct ? palette.border : 'transparent',
                    color: isAct ? palette.accent : palette.muted,
                    fontWeight: isAct ? 600 : 400,
                  }}
                >
                  <span className="truncate">📖 {tabBook.title}</span>
                  {openTabIds.length > 1 && (
                    <button
                      type="button"
                      onClick={(e) => handleCloseTab(tid, e)}
                      className="p-0.5 rounded hover:bg-black/10 cursor-pointer shrink-0"
                      title="关闭此书标签"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              );
            })}

            {availableBooksForTabs.length > 0 && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setAddTabOpen((v) => !v)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border cursor-pointer opacity-75 hover:opacity-100"
                  style={{ borderColor: palette.border, backgroundColor: palette.panelBg }}
                  title="多标签页打开另一本书并排对照阅读"
                >
                  <Plus className="w-3 h-3" />
                  <span>打开其他书</span>
                </button>
                {addTabOpen && (
                  <div
                    className="absolute left-0 top-8 w-56 max-h-60 overflow-y-auto desk-scrollbar rounded-xl border shadow-2xl p-1.5 z-50 space-y-0.5"
                    style={{ backgroundColor: palette.panelBg, borderColor: palette.border }}
                  >
                    {availableBooksForTabs.map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => {
                          setOpenTabIds((prev) => (prev.includes(b.id) ? prev : [...prev, b.id]));
                          handleSwitchTab(b.id);
                        }}
                        className="w-full text-left px-2.5 py-1.5 rounded-lg truncate cursor-pointer hover:opacity-80"
                        style={{ backgroundColor: palette.bg, color: palette.text }}
                      >
                        《{b.title}》
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Top Professional Reader Toolbar */}
        {(!immersiveMode || barsRevealed) && (
        <header
          className="px-3.5 py-2 border-b flex flex-wrap items-center justify-between gap-2 shrink-0 select-none relative z-20"
          style={{ backgroundColor: palette.panelBg, borderColor: palette.border }}
        >
          {/* Left: Exit + Book Identity + Format Badge + Session Timer */}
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

            <div className="min-w-0 flex items-center gap-1.5">
              <div className="text-sm font-semibold truncate">《{bookMeta.title}》</div>
              {isEpub && (
                <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold shrink-0" style={{ backgroundColor: palette.codeBg, color: palette.accent }}>
                  EPUB
                </span>
              )}
              {isTxt && txtEncoding && (
                <span className="hidden md:inline px-1.5 py-0.5 rounded text-[10px] font-medium shrink-0" style={{ backgroundColor: palette.codeBg, color: palette.muted }}>
                  TXT · {txtEncoding.toUpperCase()}
                </span>
              )}
            </div>

            <span
              className="hidden lg:inline-flex items-center px-2 py-0.5 rounded-full text-xs tabular-nums shrink-0"
              style={{ backgroundColor: palette.codeBg, color: palette.muted }}
              title="本次连续阅读计时（每分钟自动写入本地数据库）"
            >
              本次 {sessionMinutes} 分钟 · 累计 {(bookMeta.minutes || 0)} 分钟
            </span>
          </div>

          {/* Right: Reader Actions */}
          <div className="flex items-center gap-1.5 shrink-0 text-xs">
            {hasLeftToc && (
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
              onClick={() => handleGenerateStudyCard(studyMode)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border cursor-pointer transition hover:opacity-85"
              style={{ borderColor: palette.border, backgroundColor: palette.bg, color: palette.text }}
              title="一键生成当前章节速览卡片、思维导图或人物/概念关系图"
            >
              <BrainCircuit className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">章节图谱</span>
            </button>

            {!isPdf && (
              <button
                type="button"
                onClick={() => {
                  const next = !bilingualOpen;
                  setBilingualOpen(next);
                  if (next) loadBilingualParagraphs(false);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border cursor-pointer transition"
                style={{
                  borderColor: palette.border,
                  backgroundColor: bilingualOpen ? palette.accent : palette.bg,
                  color: bilingualOpen ? '#ffffff' : palette.text,
                }}
                title="开启/关闭段落级双语对照阅读模式"
              >
                <Languages className="w-3.5 h-3.5" />
                <span className="hidden lg:inline">双语</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                if (rightDrawerOpen && rightTab === 'ai') {
                  setRightDrawerOpen(false);
                } else {
                  setRightTab('ai');
                  setRightDrawerOpen(true);
                  setTimeout(() => aiInputRef.current?.focus(), 60);
                }
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border font-medium cursor-pointer transition"
              style={{
                borderColor: rightDrawerOpen && rightTab === 'ai' ? palette.accent : palette.border,
                backgroundColor: rightDrawerOpen && rightTab === 'ai' ? palette.accent : palette.codeBg,
                color: rightDrawerOpen && rightTab === 'ai' ? '#ffffff' : palette.accent,
              }}
              title="打开 AI 伴读，边读边问本书内容"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>问 AI</span>
            </button>

            <button
              type="button"
              onClick={() => handleGenerateStudyCard(studyMode)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border cursor-pointer transition hover:opacity-85"
              style={{ borderColor: palette.border, backgroundColor: palette.bg, color: palette.text }}
              title="一键生成当前章节速览卡片、思维导图或人物/概念关系图"
            >
              <BrainCircuit className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">章节图谱</span>
            </button>

            {!isPdf && (
              <button
                type="button"
                onClick={() => {
                  const next = !bilingualOpen;
                  setBilingualOpen(next);
                  if (next) loadBilingualParagraphs(false);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border cursor-pointer transition"
                style={{
                  borderColor: palette.border,
                  backgroundColor: bilingualOpen ? palette.accent : palette.bg,
                  color: bilingualOpen ? '#ffffff' : palette.text,
                }}
                title="开启/关闭段落级双语对照阅读模式"
              >
                <Languages className="w-3.5 h-3.5" />
                <span className="hidden lg:inline">双语</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                if (rightDrawerOpen && rightTab !== 'ai') {
                  setRightDrawerOpen(false);
                } else {
                  setRightTab('notes');
                  setRightDrawerOpen(true);
                }
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border cursor-pointer transition"
              style={{
                borderColor: palette.border,
                backgroundColor: rightDrawerOpen && rightTab !== 'ai' ? palette.accent : palette.bg,
                color: rightDrawerOpen && rightTab !== 'ai' ? '#ffffff' : palette.text,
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
                  title="排版、翻页模式、主题与字体设置"
                >
                  <Type className="w-3.5 h-3.5" />
                  <span>Aa</span>
                </button>

                {/* Aa Typography & Pagination Settings Popover */}
                {aaOpen && (
                  <div
                    className="absolute right-0 top-10 w-80 rounded-2xl border shadow-2xl p-4 space-y-3.5 z-40 text-xs"
                    style={{ backgroundColor: palette.panelBg, borderColor: palette.border, color: palette.text }}
                  >
                    <div className="flex items-center justify-between font-semibold">
                      <span>排版、翻页与护眼设置</span>
                      <button type="button" onClick={() => setAaOpen(false)} className="cursor-pointer opacity-70 hover:opacity-100">
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {/* Feature #9: Reading Layout Mode (Scroll / Single-Page / Dual-Column Spread) */}
                    <div className="space-y-1.5">
                      <div style={{ color: palette.muted }}>阅读翻页模式</div>
                      <div className="grid grid-cols-3 gap-1.5">
                        {[
                          { id: 'scroll', label: '上下滚屏' },
                          { id: 'paged-1', label: '单栏翻页' },
                          { id: 'paged-2', label: '双栏对开' },
                        ].map((lm) => (
                          <button
                            key={lm.id}
                            type="button"
                            onClick={() => setLayoutMode(lm.id)}
                            className="py-1.5 rounded-xl border font-medium cursor-pointer"
                            style={{
                              borderColor: layoutMode === lm.id ? palette.accent : palette.border,
                              backgroundColor: layoutMode === lm.id ? palette.accent : palette.bg,
                              color: layoutMode === lm.id ? '#ffffff' : palette.text,
                            }}
                          >
                            {lm.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Render Mode (for non-EPUB text) */}
                    {!isEpub && (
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
                    )}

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

                    {/* Font Family & Custom Local System Font (#28) */}
                    <div className="space-y-1.5">
                      <div style={{ color: palette.muted }}>字体与本机系统字体</div>
                      <div className="grid grid-cols-4 gap-1">
                        {[
                          { v: 'sans', l: '黑体' },
                          { v: 'serif', l: '宋体' },
                          { v: 'kai', l: '楷体' },
                          { v: 'mono', l: '等宽' },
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
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={customFont}
                          onChange={(e) => {
                            setCustomFont(e.target.value);
                            if (e.target.value.trim()) setFontFamily('custom');
                          }}
                          placeholder="输入本机字体名（如 霞鹜文楷 / 思源宋体）"
                          className="flex-1 px-2 py-1 rounded-lg border outline-none text-[11px]"
                          style={{ borderColor: fontFamily === 'custom' ? palette.accent : palette.border, backgroundColor: palette.bg, color: palette.text }}
                        />
                      </div>
                    </div>

                    {/* Line Height */}
                    <div className="space-y-1.5">
                      <div style={{ color: palette.muted }}>行距</div>
                      <div className="grid grid-cols-3 gap-1">
                        {[
                          { v: 1.6, l: '紧凑' },
                          { v: 1.85, l: '适中' },
                          { v: 2.15, l: '宽松' },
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

                    {/* Fine Spacing & Novel Indent & Paper Texture (#28) */}
                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <div className="flex justify-between text-[11px]">
                          <span style={{ color: palette.muted }}>段间距</span>
                          <span className="tabular-nums">{paraSpacing}em</span>
                        </div>
                        <input
                          type="range"
                          min="0.4"
                          max="1.6"
                          step="0.1"
                          value={paraSpacing}
                          onChange={(e) => setParaSpacing(Number(e.target.value))}
                          className="w-full cursor-pointer"
                          style={{ accentColor: palette.accent }}
                        />
                      </div>
                      <div className="space-y-1">
                        <div className="flex justify-between text-[11px]">
                          <span style={{ color: palette.muted }}>字间距</span>
                          <span className="tabular-nums">{letterSpacing}em</span>
                        </div>
                        <input
                          type="range"
                          min="0"
                          max="0.14"
                          step="0.01"
                          value={letterSpacing}
                          onChange={(e) => setLetterSpacing(Number(e.target.value))}
                          className="w-full cursor-pointer"
                          style={{ accentColor: palette.accent }}
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={firstLineIndent}
                          onChange={(e) => setFirstLineIndent(e.target.checked)}
                          style={{ accentColor: palette.accent }}
                        />
                        <span>首行缩进 2 字</span>
                      </label>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={paperGrain}
                          onChange={(e) => setPaperGrain(e.target.checked)}
                          style={{ accentColor: palette.accent }}
                        />
                        <span>纸张微纹理</span>
                      </label>
                    </div>

                    {/* Page Width (when in scroll mode) */}
                    {!isPaged && (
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
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Ambient White Noise & Page-Turn SFX Popover (Section 4) */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setAmbientOpen((v) => !v)}
                className="w-7 h-7 rounded-xl border flex items-center justify-center cursor-pointer transition"
                style={{
                  borderColor: ambientPreset !== 'off' ? palette.accent : palette.border,
                  backgroundColor: ambientPreset !== 'off' ? palette.accent : palette.bg,
                  color: ambientPreset !== 'off' ? '#ffffff' : palette.text,
                }}
                title="阅读氛围白噪音与翻书音效"
              >
                <Headphones className="w-3.5 h-3.5" />
              </button>
              {ambientOpen && (
                <div
                  className="absolute right-0 top-10 w-64 rounded-2xl border shadow-2xl p-3.5 space-y-3 z-40 text-xs"
                  style={{ backgroundColor: palette.panelBg, borderColor: palette.border, color: palette.text }}
                >
                  <div className="flex items-center justify-between font-semibold">
                    <span>🎧 阅读氛围白噪音</span>
                    <button type="button" onClick={() => setAmbientOpen(false)} className="cursor-pointer opacity-70 hover:opacity-100">
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {AMBIENT_PRESETS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          setAmbientPreset(p.id);
                          ambientAudio.setVolume(ambientVolume);
                          ambientAudio.playPreset(p.id);
                          showBanner(p.id === 'off' ? '已关闭氛围音' : `已开启氛围音：${p.label}`);
                        }}
                        className="py-1.5 px-2 rounded-xl border text-left cursor-pointer flex items-center gap-1.5"
                        style={{
                          borderColor: ambientPreset === p.id ? palette.accent : palette.border,
                          backgroundColor: ambientPreset === p.id ? palette.accent : palette.bg,
                          color: ambientPreset === p.id ? '#ffffff' : palette.text,
                        }}
                      >
                        <span>{p.icon}</span>
                        <span>{p.label}</span>
                      </button>
                    ))}
                  </div>
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px]">
                      <span style={{ color: palette.muted }}>音量</span>
                      <span className="tabular-nums">{Math.round(ambientVolume * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max="0.8"
                      step="0.02"
                      value={ambientVolume}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setAmbientVolume(v);
                        ambientAudio.setVolume(v);
                      }}
                      className="w-full cursor-pointer"
                      style={{ accentColor: palette.accent }}
                    />
                  </div>
                  <label className="flex items-center gap-2 cursor-pointer pt-1 border-t" style={{ borderColor: palette.border }}>
                    <input
                      type="checkbox"
                      checked={pageTurnSfx}
                      onChange={(e) => setPageTurnSfx(e.target.checked)}
                      style={{ accentColor: palette.accent }}
                    />
                    <span>开启翻页纸张音效</span>
                  </label>
                </div>
              )}
            </div>

            {/* Reading Achievement / Completion Report Button (Section 6) */}
            <button
              type="button"
              onClick={() => setReportModalOpen(true)}
              className="w-7 h-7 rounded-xl border flex items-center justify-center cursor-pointer"
              style={{ borderColor: palette.border, backgroundColor: palette.bg, color: palette.text }}
              title="查看本书阅读战报与完读成就"
            >
              <Trophy className="w-3.5 h-3.5" />
            </button>

            {/* Immersive Auto-Hide Bars Toggle (Section 4) */}
            <button
              type="button"
              onClick={() => {
                const next = !immersiveMode;
                setImmersiveMode(next);
                setBarsRevealed(false);
                if (next) showBanner('已进入极简沉浸态：鼠标移至顶/底边缘即可浮现工具栏');
              }}
              className="w-7 h-7 rounded-xl border flex items-center justify-center cursor-pointer"
              style={{
                borderColor: immersiveMode ? palette.accent : palette.border,
                backgroundColor: immersiveMode ? palette.accent : palette.bg,
                color: immersiveMode ? '#ffffff' : palette.text,
              }}
              title={immersiveMode ? '退出极简沉浸态' : '极简沉浸阅读（自动隐藏顶底栏）'}
            >
              <EyeOff className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => setHotkeysModalOpen(true)}
              className="w-7 h-7 rounded-xl border flex items-center justify-center cursor-pointer"
              style={{ borderColor: palette.border, backgroundColor: palette.bg, color: palette.text }}
              title="自定义阅读器快捷键（含老板键）"
            >
              <Keyboard className="w-3.5 h-3.5" />
            </button>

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
        )}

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

        {/* Main 3-Pane Body */}
        <div className="flex-1 min-h-0 flex overflow-hidden relative">
          {/* Left TOC / Chapter Sidebar (MD headings OR EPUB/TXT chapters) */}
          {hasLeftToc && tocOpen && (
            <aside
              className="hidden md:flex w-60 shrink-0 border-r flex-col overflow-y-auto desk-scrollbar p-3 space-y-1 text-xs"
              style={{ backgroundColor: palette.panelBg, borderColor: palette.border }}
            >
              <div className="font-semibold pb-1.5 mb-1 border-b" style={{ borderColor: palette.border, color: palette.muted }}>
                {isChaptered ? `章节目录 (${chapters.length})` : `目录大纲 (${rendered.toc.length})`}
              </div>
              {isChaptered
                ? chapters.map((ch) => {
                    const isCur = chapterIndex === ch.index;
                    return (
                      <button
                        key={ch.index}
                        type="button"
                        onClick={() => loadChapter(ch.index, chapters)}
                        className="w-full text-left py-1.5 px-2 rounded-lg truncate cursor-pointer transition"
                        style={{
                          backgroundColor: isCur ? palette.codeBg : 'transparent',
                          color: isCur ? palette.accent : palette.text,
                          fontWeight: isCur ? 600 : 400,
                        }}
                        title={ch.title}
                      >
                        {ch.title}
                      </button>
                    );
                  })
                : rendered.toc.map((item) => {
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
              <PdfReaderView
                ref={pdfRef}
                fileId={bookMeta.file_id}
                initialPage={bookMeta.last_page || 1}
                initialScrollRatio={bookMeta.last_scroll_ratio || 0}
                notes={notes}
                palette={palette}
                leftPanelOpen={pdfLeftOpen}
                onToggleLeftPanel={() => setPdfLeftOpen((v) => !v)}
                onPositionChange={handlePdfPositionChange}
                onTextSelected={(info) => setSelectionBar(info)}
                onSnipCaptured={({ dataUrl, pageNum }) => {
                  setAiImageData(dataUrl);
                  setAiQuote(`PDF 第 ${pageNum} 页框选截图`);
                  setRightTab('ai');
                  setRightDrawerOpen(true);
                  showBanner(`已截取第 ${pageNum} 页区域，可直接提问或点击一键识图`);
                  setTimeout(() => aiInputRef.current?.focus(), 60);
                }}
                onClickHighlight={(hl, x, y) => {
                  setHighlightBubble({
                    note: hl,
                    x: Math.max(160, Math.min(window.innerWidth - 180, x)),
                    y: Math.max(76, y - 12),
                  });
                }}
                onBanner={showBanner}
              />
            ) : (
              <div
                ref={scrollContainerRef}
                onScroll={handleScroll}
                onMouseUp={handleMouseUp}
                className={`${
                  isPaged
                    ? 'w-full h-full overflow-x-hidden overflow-y-hidden px-8 sm:px-14 py-7'
                    : 'w-full h-full overflow-y-auto desk-scrollbar px-6 sm:px-14 py-8'
                } ${firstLineIndent ? 'reader-indent' : ''} ${paperGrain ? 'reader-paper-grain' : ''}`}
                style={{
                  backgroundColor: palette.bg,
                  color: palette.text,
                  '--reader-border': palette.border,
                  '--reader-code-bg': palette.codeBg,
                  '--reader-quote-bg': palette.quoteBg,
                  '--reader-muted': palette.muted,
                  '--reader-accent': palette.accent,
                  '--reader-para-spacing': `${paraSpacing}em`,
                  '--reader-letter-spacing': `${letterSpacing}em`,
                }}
              >
                <div
                  ref={contentArticleRef}
                  onClick={handleArticleClick}
                  onMouseOver={handleArticleMouseOver}
                  onMouseOut={handleArticleMouseOut}
                  className={isPaged ? 'h-full' : `mx-auto ${widthClass}`}
                  style={
                    isPaged
                      ? {
                          height: '100%',
                          columnCount: layoutMode === 'paged-2' ? 2 : 1,
                          columnGap: '48px',
                          columnFill: 'auto',
                          columnRule: layoutMode === 'paged-2' ? `1px solid ${palette.border}` : 'none',
                        }
                      : undefined
                  }
                >
                  {contentLoading ? (
                    <div className="py-16 text-center text-sm opacity-65">正在加载本地电子书并定位上次阅读位置...</div>
                  ) : bilingualOpen ? (
                    <div className="space-y-4">
                      <div
                        className="p-3 rounded-xl border flex flex-wrap items-center justify-between gap-2 text-xs"
                        style={{ backgroundColor: palette.panelBg, borderColor: palette.border }}
                      >
                        <div className="font-semibold" style={{ color: palette.accent }}>
                          🌐 段落级学术双语对照模式（{activeHeading.title || '当前正文'}）
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={bilingualLoading}
                            onClick={() => loadBilingualParagraphs(true)}
                            className="px-2.5 py-1 rounded-lg border cursor-pointer disabled:opacity-45"
                            style={{ borderColor: palette.border, backgroundColor: palette.bg }}
                          >
                            {bilingualLoading ? '翻译中...' : '重新翻译'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setBilingualOpen(false)}
                            className="px-2.5 py-1 rounded-lg cursor-pointer font-medium"
                            style={{ backgroundColor: palette.accent, color: '#ffffff' }}
                          >
                            返回原文
                          </button>
                        </div>
                      </div>

                      {bilingualLoading ? (
                        <div className="py-16 text-center text-sm opacity-75">AI 正在逐段生成学术双语对照，请稍候...</div>
                      ) : bilingualError ? (
                        <div className="p-4 rounded-xl border text-xs space-y-2" style={{ borderColor: 'rgba(212,148,42,0.4)', backgroundColor: 'rgba(212,148,42,0.12)' }}>
                          <div>{bilingualError}</div>
                          <button
                            type="button"
                            onClick={() => onOpenAiSettings?.()}
                            className="px-3 py-1 rounded-lg font-semibold cursor-pointer"
                            style={{ backgroundColor: palette.accent, color: '#ffffff' }}
                          >
                            检查 AI 接口配置
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-3" style={{ fontSize: `${fontSize}px`, lineHeight, fontFamily: fontStack }}>
                          {(bilingualCache[bilingualKey] || []).map((pair, idx) => (
                            <div
                              key={idx}
                              className="grid grid-cols-1 lg:grid-cols-2 gap-3 p-3.5 rounded-xl border"
                              style={{ backgroundColor: palette.panelBg, borderColor: palette.border }}
                            >
                              <div className="leading-relaxed opacity-90">{pair.orig}</div>
                              <div
                                className="leading-relaxed lg:border-l lg:pl-3.5"
                                style={{ borderColor: palette.border, color: palette.text }}
                              >
                                {pair.translated}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : isEpub ? (
                    <article
                      className="md-reader-prose epub-reader-prose"
                      style={{ fontSize: `${fontSize}px`, lineHeight, fontFamily: fontStack }}
                      dangerouslySetInnerHTML={{ __html: epubHtml }}
                    />
                  ) : renderMode === 'markdown' ? (
                    <article
                      className="md-reader-prose"
                      style={{ fontSize: `${fontSize}px`, lineHeight, fontFamily: fontStack }}
                      dangerouslySetInnerHTML={{ __html: rendered.html }}
                    />
                  ) : (
                    <div
                      className="reader-plain-body whitespace-pre-wrap"
                      style={{ fontSize: `${fontSize}px`, lineHeight, fontFamily: fontStack, letterSpacing: `${letterSpacing}em` }}
                    >
                      {rawText}
                    </div>
                  )}

                  {/* Chapter Footer Buttons for EPUB & TXT in scroll mode */}
                  {isChaptered && !isPaged && !contentLoading && (
                    <div className="mt-10 pt-5 border-t flex items-center justify-between gap-3 text-xs" style={{ borderColor: palette.border }}>
                      <button
                        type="button"
                        disabled={chapterIndex <= 0}
                        onClick={() => loadChapter(chapterIndex - 1, chapters)}
                        className="px-4 py-2 rounded-xl border font-medium cursor-pointer disabled:opacity-40"
                        style={{ borderColor: palette.border, backgroundColor: palette.panelBg }}
                      >
                        ← 上一章
                      </button>
                      <span style={{ color: palette.muted }}>
                        第 {chapterIndex + 1} / {chapters.length} 章
                      </span>
                      <button
                        type="button"
                        disabled={chapterIndex >= chapters.length - 1}
                        onClick={() => loadChapter(chapterIndex + 1, chapters)}
                        className="px-4 py-2 rounded-xl font-semibold cursor-pointer disabled:opacity-40"
                        style={{ backgroundColor: palette.accent, color: '#ffffff' }}
                      >
                        下一章 →
                      </button>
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

          {/* Right AI Companion + Notes & Bookmarks Drawer */}
          {rightDrawerOpen && (
            <aside
              className="w-full sm:w-96 lg:w-[420px] shrink-0 border-l flex flex-col overflow-hidden text-xs"
              style={{ backgroundColor: palette.panelBg, borderColor: palette.border }}
            >
              {/* Drawer Tabs */}
              <div className="p-2.5 border-b flex items-center justify-between gap-2 shrink-0" style={{ borderColor: palette.border }}>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setRightTab('ai')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl font-medium cursor-pointer"
                    style={{
                      backgroundColor: rightTab === 'ai' ? palette.accent : palette.bg,
                      color: rightTab === 'ai' ? '#ffffff' : palette.text,
                    }}
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>AI 伴读</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setRightTab('notes')}
                    className="px-2.5 py-1 rounded-xl font-medium cursor-pointer"
                    style={{
                      backgroundColor: rightTab === 'notes' ? palette.accent : palette.bg,
                      color: rightTab === 'notes' ? '#ffffff' : palette.text,
                    }}
                  >
                    笔记 ({notes.length})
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

              {rightTab === 'ai' ? (
                <>
                  {/* Book Context Status Bar */}
                  <div
                    className="px-3 py-2 border-b flex items-center justify-between gap-2 shrink-0"
                    style={{ borderColor: palette.border, backgroundColor: palette.bg }}
                  >
                    <div className="min-w-0">
                      <div className="font-medium truncate" style={{ color: palette.accent }}>
                        {isPdf ? `📄 PDF 全文伴读 · 支持框选识图（第 ${pdfPage} 页）` : '📖 已接入本书正文与当前阅读位置'}
                      </div>
                      <div className="truncate opacity-75">
                        {aiConfigured
                          ? `引擎：${aiModel || '已配置'} · ${aiLastMeta?.ragMode === 'hybrid_bm25_embedding' ? 'BM25+向量混合检索' : 'BM25 检索'}${aiLastMeta?.localRagHits ? ` 命中 ${aiLastMeta.localRagHits} 处` : ''}`
                          : '尚未配置 AI API Key（支持 DeepSeek / Gemini / 通义千问 / Ollama）'}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {aiMessages.length > 0 && (
                        <button
                          type="button"
                          onClick={handleClearBookAi}
                          className="p-1.5 rounded-lg border cursor-pointer opacity-75 hover:opacity-100"
                          style={{ borderColor: palette.border }}
                          title="清空本书 AI 对话历史"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onOpenAiSettings?.()}
                        className="p-1.5 rounded-lg border cursor-pointer opacity-80 hover:opacity-100"
                        style={{ borderColor: palette.border }}
                        title="配置 AI 模型与 API Key"
                      >
                        <Settings className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Unconfigured Warning Strip */}
                  {(!aiConfigured || aiErrorNeedsConfig) && (
                    <div
                      className="mx-3 mt-2.5 p-2.5 rounded-xl border flex items-center justify-between gap-2 shrink-0"
                      style={{ backgroundColor: 'rgba(212, 148, 42, 0.14)', borderColor: 'rgba(212, 148, 42, 0.4)' }}
                    >
                      <span className="leading-snug">请先配置你的 AI API Key（或本机 Ollama）即可边读边问</span>
                      <button
                        type="button"
                        onClick={() => onOpenAiSettings?.()}
                        className="px-2.5 py-1 rounded-lg font-semibold cursor-pointer shrink-0"
                        style={{ backgroundColor: palette.accent, color: '#ffffff' }}
                      >
                        去配置
                      </button>
                    </div>
                  )}

                  {/* AI Conversation Messages */}
                  <div
                    className="flex-1 overflow-y-auto desk-scrollbar p-3 space-y-3"
                    style={{
                      '--reader-border': palette.border,
                      '--reader-code-bg': palette.codeBg,
                      '--reader-quote-bg': palette.quoteBg,
                      '--reader-muted': palette.muted,
                      '--reader-accent': palette.accent,
                    }}
                  >
                    {aiMessages.length === 0 ? (
                      <div className="py-6 px-2 space-y-3 text-center">
                        <div className="opacity-80 leading-relaxed">
                          你可以直接就《{bookMeta.title}》提问，或在正文中**划词选中一段话/公式**点击「✨ 问 AI」{isPdf ? '，或点击顶部「📷 框选识图」直接截取图表与复杂公式！' : '。'}
                        </div>
                        <div className="text-xs opacity-65">
                          AI 会自动读取你当前进度附近的正文，并在整本书中检索跨章节相关内容，数学公式回复也会自动用 KaTeX 渲染。
                        </div>
                      </div>
                    ) : (
                      aiMessages.map((msg) => (
                        <div key={msg.id} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                          {msg.role === 'user' ? (
                            <div
                              className="max-w-[88%] px-3 py-2 rounded-2xl rounded-br-sm space-y-1.5"
                              style={{ backgroundColor: palette.accent, color: '#ffffff' }}
                            >
                              {msg.image_data && (
                                <img
                                  src={msg.image_data}
                                  alt="框选截图"
                                  onClick={() => setLightbox({ src: msg.image_data, alt: 'PDF 框选截图', zoom: 1 })}
                                  className="max-h-36 rounded-lg border border-white/25 cursor-zoom-in bg-white"
                                />
                              )}
                              {msg.quote && (
                                <div className="text-xs px-2 py-1 rounded-lg bg-black/15 line-clamp-2 opacity-90">
                                  「{msg.quote}」
                                </div>
                              )}
                              <div className="whitespace-pre-wrap leading-relaxed">{msg.content}</div>
                            </div>
                          ) : (
                            <div
                              className="max-w-[95%] px-3 py-2.5 rounded-2xl rounded-bl-sm border space-y-2"
                              style={{ backgroundColor: palette.bg, borderColor: palette.border, color: palette.text }}
                            >
                              <div
                                className="md-reader-prose text-xs"
                                dangerouslySetInnerHTML={{
                                  __html: renderMarkdownWithLatex(
                                    (msg.content || '').replace(/\[\[📍\s*([^\]]+)\]\]/g, '`$1`'),
                                  ).html,
                                }}
                              />
                              {/* Feature #17: Clickable Source Citation Anchors */}
                              {(() => {
                                let cites = [];
                                try {
                                  cites = msg.citations_json ? JSON.parse(msg.citations_json) : [];
                                } catch {
                                  cites = [];
                                }
                                if (!Array.isArray(cites) || !cites.length) return null;
                                return (
                                  <div className="flex flex-wrap items-center gap-1 pt-1">
                                    <span className="text-[11px] opacity-60">原文溯源：</span>
                                    {cites.slice(0, 4).map((c, ci) => (
                                      <button
                                        key={`${c.label}-${ci}`}
                                        type="button"
                                        onClick={() => {
                                          jumpToRatio((c.progress || 0) / 100, c.pageNum || 0);
                                          showBanner(`已回跳至原文出处：${c.label}`);
                                        }}
                                        className="px-1.5 py-0.5 rounded-md text-[11px] font-medium cursor-pointer hover:opacity-85 border"
                                        style={{ backgroundColor: palette.codeBg, borderColor: palette.border, color: palette.accent }}
                                        title={c.snippet || '点击跳转回原文对应位置'}
                                      >
                                        📍 {c.label}
                                      </button>
                                    ))}
                                  </div>
                                );
                              })()}
                              <div className="flex items-center justify-between gap-2 pt-1 border-t" style={{ borderColor: palette.border }}>
                                <span className="opacity-60">{msg.model || 'AI 伴读'}</span>
                                <div className="flex items-center gap-1.5">
                                  {msg.needsConfig && (
                                    <button
                                      type="button"
                                      onClick={() => onOpenAiSettings?.()}
                                      className="px-2 py-0.5 rounded-lg font-medium cursor-pointer"
                                      style={{ backgroundColor: palette.accent, color: '#ffffff' }}
                                    >
                                      打开 AI 配置
                                    </button>
                                  )}
                                  {!msg.isError && (
                                    <button
                                      type="button"
                                      onClick={() => handleSaveAiReplyAsNote(msg.content)}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg cursor-pointer hover:opacity-85"
                                      style={{ backgroundColor: palette.codeBg, color: palette.accent }}
                                      title="保存这条 AI 解答为本书读书笔记"
                                    >
                                      <NotebookPen className="w-3 h-3" />
                                      <span>存为笔记</span>
                                    </button>
                                  )}
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      ))
                    )}
                    {aiLoading && (
                      <div className="px-2 py-1 opacity-75">
                        AI 正在翻阅《{bookMeta.title}》并组织解答...
                      </div>
                    )}
                    <div ref={aiEndRef} />
                  </div>

                  {/* Quick Prompt Chips & Input Composer */}
                  <div className="p-2.5 border-t space-y-2 shrink-0" style={{ borderColor: palette.border, backgroundColor: palette.bg }}>
                    {aiImageData && (
                      <div
                        className="p-2 rounded-xl border flex items-center justify-between gap-2"
                        style={{ backgroundColor: palette.codeBg, borderColor: palette.border }}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <img src={aiImageData} alt="已框选截图" className="h-12 w-16 object-contain rounded bg-white border" />
                          <div className="min-w-0">
                            <div className="font-semibold truncate" style={{ color: palette.accent }}>📷 已附带 PDF 框选截图</div>
                            <div className="opacity-70 truncate">发送给支持视觉的模型识图/转 LaTeX</div>
                          </div>
                        </div>
                        <button type="button" onClick={() => setAiImageData('')} className="cursor-pointer opacity-60 shrink-0">
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}

                    {aiQuote && (
                      <div
                        className="px-2.5 py-1.5 rounded-xl flex items-start justify-between gap-2"
                        style={{ backgroundColor: palette.codeBg, borderLeft: `3px solid ${palette.accent}` }}
                      >
                        <span className="line-clamp-2 leading-snug">聚焦原文：“{aiQuote}”</span>
                        <button type="button" onClick={() => setAiQuote('')} className="cursor-pointer opacity-60 shrink-0">
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}

                    <div className="flex flex-wrap gap-1">
                      {(aiImageData
                        ? [
                            { label: '识别公式转 LaTeX', prompt: '请识别这张截图中的所有数学公式，输出标准 LaTeX 代码并解释每个符号的含义。' },
                            { label: '解读图表核心', prompt: '请详细解读这张截图中的图表/架构图结构与核心结论。' },
                          ]
                        : [
                            { label: '解释这段/公式', prompt: aiQuote ? '请详细解释我选中的这段内容和背后的推导逻辑' : '请解释我当前正在看的这一节的核心概念与推导' },
                            { label: '通俗举例', prompt: '请用通俗直觉的例子帮我理解当前这部分内容' },
                            { label: '总结当前章节', prompt: '请帮我总结当前阅读位置这一章节的 3 个核心要点' },
                            { label: '出 2 道自测题', prompt: '请根据我当前正在读的内容，出 2 道检验理解的小问题（先不给答案）' },
                          ]
                      ).map((chip) => (
                        <button
                          key={chip.label}
                          type="button"
                          disabled={aiLoading}
                          onClick={() => handleAskBookAi(chip.prompt)}
                          className="px-2 py-0.5 rounded-full border cursor-pointer hover:opacity-80 disabled:opacity-45"
                          style={{ borderColor: palette.border, backgroundColor: palette.panelBg, color: palette.text }}
                        >
                          {chip.label}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-end gap-1.5">
                      <textarea
                        ref={aiInputRef}
                        rows={2}
                        value={aiInput}
                        onChange={(e) => setAiInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault();
                            handleAskBookAi();
                          }
                        }}
                        placeholder={aiImageData ? '针对框选截图提问（Enter 发送）' : '边读边问，例如：这一步公式怎么推导过来的？（Enter 发送）'}
                        className="flex-1 px-2.5 py-1.5 rounded-xl border outline-none resize-none leading-relaxed"
                        style={{ backgroundColor: palette.panelBg, borderColor: palette.border, color: palette.text }}
                      />
                      <button
                        type="button"
                        disabled={aiLoading || (!aiInput.trim() && !aiImageData)}
                        onClick={() => handleAskBookAi()}
                        className="px-3 py-2 rounded-xl font-semibold cursor-pointer disabled:opacity-40 shrink-0"
                        style={{ backgroundColor: palette.accent, color: '#ffffff' }}
                        title="发送提问"
                      >
                        <Send className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </>
              ) : rightTab === 'notes' ? (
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
                        <button type="button" onClick={() => { setDraftQuote(''); setDraftAnchor(null); }} className="cursor-pointer opacity-60 shrink-0">
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}

                    <textarea
                      ref={noteInputRef}
                      rows={3}
                      value={draftNote}
                      onChange={(e) => setDraftNote(e.target.value)}
                      placeholder="写下你的想法、Markdown 或 $LaTeX$ 公式推导..."
                      className="w-full p-2.5 rounded-xl border outline-none resize-none leading-relaxed"
                      style={{ backgroundColor: palette.bg, borderColor: palette.border, color: palette.text }}
                    />

                    {/* Feature #21: Tags input & quick chips */}
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <input
                        type="text"
                        value={draftTags}
                        onChange={(e) => setDraftTags(e.target.value)}
                        placeholder="标签（如 #公式 #疑问 #金句）"
                        className="flex-1 min-w-[120px] px-2 py-1 rounded-lg border outline-none text-[11px]"
                        style={{ backgroundColor: palette.bg, borderColor: palette.border, color: palette.text }}
                      />
                      {['#公式', '#疑问', '#金句'].map((tg) => (
                        <button
                          key={tg}
                          type="button"
                          onClick={() => setDraftTags((prev) => (prev.includes(tg) ? prev : `${prev} ${tg}`.trim()))}
                          className="px-1.5 py-0.5 rounded-md border text-[10px] cursor-pointer hover:opacity-80"
                          style={{ borderColor: palette.border, backgroundColor: palette.bg, color: palette.muted }}
                        >
                          {tg}
                        </button>
                      ))}
                    </div>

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

                  {/* Feature #21: Color & Tag/Keyword Filter Strip */}
                  {notes.length > 0 && (
                    <div className="px-3 py-2 border-b flex items-center justify-between gap-2 shrink-0" style={{ borderColor: palette.border }}>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setNoteColorFilter('all')}
                          className="px-1.5 py-0.5 rounded-md text-[11px] cursor-pointer"
                          style={{
                            backgroundColor: noteColorFilter === 'all' ? palette.accent : palette.bg,
                            color: noteColorFilter === 'all' ? '#ffffff' : palette.muted,
                          }}
                        >
                          全部
                        </button>
                        {NOTE_COLORS.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => setNoteColorFilter(noteColorFilter === c.id ? 'all' : c.id)}
                            className="w-4 h-4 rounded-full cursor-pointer"
                            style={{
                              backgroundColor: c.bar,
                              outline: noteColorFilter === c.id ? `2px solid ${palette.text}` : 'none',
                              outlineOffset: '1.5px',
                            }}
                            title={`仅看${c.label}`}
                          />
                        ))}
                      </div>
                      <input
                        type="text"
                        value={noteSearchQuery}
                        onChange={(e) => setNoteSearchQuery(e.target.value)}
                        placeholder="按标签或关键词筛选..."
                        className="w-32 px-2 py-0.5 rounded-lg border outline-none text-[11px]"
                        style={{ backgroundColor: palette.bg, borderColor: palette.border, color: palette.text }}
                      />
                    </div>
                  )}

                  {/* Saved Notes List (#21: LaTeX rendering + inline edit) */}
                  <div
                    className="flex-1 overflow-y-auto desk-scrollbar p-3 space-y-2.5"
                    style={{
                      '--reader-border': palette.border,
                      '--reader-code-bg': palette.codeBg,
                      '--reader-quote-bg': palette.quoteBg,
                      '--reader-muted': palette.muted,
                      '--reader-accent': palette.accent,
                    }}
                  >
                    {filteredNotes.length === 0 ? (
                      <div className="py-10 text-center space-y-1 opacity-70">
                        <div>{notes.length === 0 ? '还没有本书的划线或笔记' : '没有符合筛选条件的笔记'}</div>
                        <div>在正文或 PDF 中划词选中任意文字即可高亮记笔记</div>
                      </div>
                    ) : (
                      filteredNotes.map((item) => {
                        const colObj = NOTE_COLORS.find((c) => c.id === item.color) || NOTE_COLORS[0];
                        const isEditing = editingNoteId === item.id;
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
                                onClick={() => jumpToRatio(item.scroll_ratio, item.page_num, item.chapter_index)}
                                className="truncate font-medium hover:underline cursor-pointer"
                                style={{ color: palette.accent }}
                                title="点击回跳到该笔记所在阅读位置"
                              >
                                📍 {item.page_num > 0 ? `第 ${item.page_num} 页` : (item.heading_title || '定位回跳')} · {item.progress}%
                              </button>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => setPosterModal({ quote: item.quote || item.note, note: item.quote ? item.note : '', themeId: readerTheme === 'night' ? 'night' : 'matcha' })}
                                  className="p-0.5 rounded cursor-pointer opacity-60 hover:opacity-100"
                                  title="生成精美金句书摘海报"
                                >
                                  <ImageIcon className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingNoteId(item.id);
                                    setEditNoteForm({ note: item.note || '', color: item.color || 'green', tags: item.tags || '' });
                                  }}
                                  className="p-0.5 rounded cursor-pointer opacity-60 hover:opacity-100"
                                  title="编辑该条笔记"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteNote(item.id)}
                                  className="p-0.5 rounded cursor-pointer opacity-60 hover:opacity-100"
                                  title="删除该条笔记"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>

                            {item.quote && (
                              <div
                                className="px-2 py-1.5 rounded-lg leading-relaxed"
                                style={{ backgroundColor: colObj.bg }}
                              >
                                “{item.quote}”
                              </div>
                            )}

                            {isEditing ? (
                              <div className="space-y-1.5 pt-1">
                                <textarea
                                  rows={3}
                                  value={editNoteForm.note}
                                  onChange={(e) => setEditNoteForm((f) => ({ ...f, note: e.target.value }))}
                                  className="w-full p-2 rounded-lg border outline-none resize-none"
                                  style={{ backgroundColor: palette.panelBg, borderColor: palette.border, color: palette.text }}
                                />
                                <input
                                  type="text"
                                  value={editNoteForm.tags}
                                  onChange={(e) => setEditNoteForm((f) => ({ ...f, tags: e.target.value }))}
                                  placeholder="标签（如 #公式 #疑问）"
                                  className="w-full px-2 py-1 rounded-lg border outline-none text-[11px]"
                                  style={{ backgroundColor: palette.panelBg, borderColor: palette.border, color: palette.text }}
                                />
                                <div className="flex items-center justify-between">
                                  <div className="flex items-center gap-1.5">
                                    {NOTE_COLORS.map((c) => (
                                      <button
                                        key={c.id}
                                        type="button"
                                        onClick={() => setEditNoteForm((f) => ({ ...f, color: c.id }))}
                                        className="w-3.5 h-3.5 rounded-full cursor-pointer"
                                        style={{
                                          backgroundColor: c.bar,
                                          outline: editNoteForm.color === c.id ? `2px solid ${palette.text}` : 'none',
                                        }}
                                      />
                                    ))}
                                  </div>
                                  <div className="flex items-center gap-1.5">
                                    <button type="button" onClick={() => setEditingNoteId(null)} className="px-2 py-0.5 rounded border cursor-pointer" style={{ borderColor: palette.border }}>
                                      取消
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleSaveEditNote(item.id)}
                                      className="px-2.5 py-0.5 rounded font-semibold cursor-pointer"
                                      style={{ backgroundColor: palette.accent, color: '#ffffff' }}
                                    >
                                      保存
                                    </button>
                                  </div>
                                </div>
                              </div>
                            ) : (
                              <>
                                {item.note && (
                                  <div
                                    className="md-reader-prose text-xs"
                                    dangerouslySetInnerHTML={{ __html: renderMarkdownWithLatex(item.note).html }}
                                  />
                                )}
                                {item.tags && (
                                  <div className="flex flex-wrap gap-1 pt-0.5">
                                    {item.tags.split(/[\s,，]+/).filter(Boolean).map((tg, idx) => (
                                      <span
                                        key={`${tg}-${idx}`}
                                        className="px-1.5 py-0.5 rounded text-[10px]"
                                        style={{ backgroundColor: palette.codeBg, color: palette.accent }}
                                      >
                                        {tg.startsWith('#') ? tg : `#${tg}`}
                                      </span>
                                    ))}
                                  </div>
                                )}
                              </>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>

                  {/* Export All Book Notes to Knowledge Base (with backlinks) + Anki CSV (#24) */}
                  <div className="p-2.5 border-t shrink-0 grid grid-cols-2 gap-1.5" style={{ borderColor: palette.border }}>
                    <button
                      type="button"
                      onClick={handleExportToKb}
                      disabled={exportingKb || (notes.length === 0 && bookmarks.length === 0)}
                      className="py-1.5 px-2 rounded-xl border font-medium inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-45"
                      style={{ backgroundColor: palette.bg, borderColor: palette.border, color: palette.accent }}
                      title="导出至知识库并附带回跳原书的双向链接"
                    >
                      <FileOutput className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{exportingKb ? '导出中...' : '导出知识库双链'}</span>
                    </button>
                    <a
                      href={notes.length > 0 ? api.getAnkiExportUrl(book.id) : undefined}
                      download
                      onClick={(e) => {
                        if (notes.length === 0) e.preventDefault();
                        else showBanner('已开始下载 Anki 闪卡 CSV 文件');
                      }}
                      className={`py-1.5 px-2 rounded-xl border font-medium inline-flex items-center justify-center gap-1 ${
                        notes.length === 0 ? 'opacity-45 pointer-events-none' : 'cursor-pointer hover:opacity-85'
                      }`}
                      style={{ backgroundColor: palette.bg, borderColor: palette.border, color: palette.text }}
                      title="导出为标准 Anki UTF-8 CSV 闪卡文件"
                    >
                      <Download className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">导出 Anki 闪卡</span>
                    </a>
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
                      placeholder="书签名称（留空则自动用当前页/章节名）"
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
                              onClick={() => jumpToRatio(bm.scroll_ratio, bm.page_num, bm.chapter_index)}
                              className="flex items-center gap-1.5 font-semibold truncate hover:underline cursor-pointer"
                              style={{ color: palette.accent }}
                            >
                              <BookmarkCheck className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">{bm.label}</span>
                            </button>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <span className="tabular-nums" style={{ color: palette.muted }}>
                                {bm.page_num > 0 ? `P${bm.page_num}` : `${bm.progress}%`}
                              </span>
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

        {/* Floating Selection Highlight Popover (Works for MD, TXT, EPUB, AND PDF!) */}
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
                setAiQuote(selectionBar.text);
                setRightTab('ai');
                setRightDrawerOpen(true);
                setSelectionBar(null);
                setTimeout(() => aiInputRef.current?.focus(), 60);
              }}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg hover:bg-white/15 cursor-pointer font-semibold text-[#a9db92]"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>问 AI</span>
            </button>
            <span className="opacity-30">|</span>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleLookupDict(selectionBar)}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg hover:bg-white/15 cursor-pointer font-medium text-[#9fd3ff]"
            >
              <Languages className="w-3.5 h-3.5" />
              <span>翻译/词典</span>
            </button>
            <span className="opacity-30">|</span>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setDraftQuote(selectionBar.text);
                setDraftAnchor(selectionBar.rects ? { pageNum: selectionBar.pageNum, rects: selectionBar.rects } : null);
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
                setPosterModal({ quote: selectionBar.text, note: '', themeId: readerTheme === 'night' ? 'night' : 'matcha' });
                setSelectionBar(null);
              }}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg hover:bg-white/15 cursor-pointer"
            >
              <ImageIcon className="w-3.5 h-3.5" />
              <span>海报</span>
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

        {/* Feature #8: Inline Highlight Annotation Bubble */}
        {highlightBubble && (
          <div
            className="fixed z-50 -translate-x-1/2 -translate-y-full w-72 rounded-2xl border shadow-2xl p-3 space-y-2 text-xs"
            style={{
              left: `${highlightBubble.x}px`,
              top: `${highlightBubble.y}px`,
              backgroundColor: palette.panelBg,
              borderColor: palette.border,
              color: palette.text,
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold" style={{ color: palette.accent }}>
                📝 划线批注 · {highlightBubble.note.page_num > 0 ? `第 ${highlightBubble.note.page_num} 页` : `${highlightBubble.note.progress}%`}
              </span>
              <button type="button" onClick={() => setHighlightBubble(null)} className="cursor-pointer opacity-70 hover:opacity-100">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            {highlightBubble.note.quote && (
              <div className="px-2 py-1 rounded-lg line-clamp-2 opacity-85" style={{ backgroundColor: palette.codeBg }}>
                “{highlightBubble.note.quote}”
              </div>
            )}
            {highlightBubble.note.note && (
              <div className="leading-relaxed whitespace-pre-wrap">{highlightBubble.note.note}</div>
            )}
            <div className="flex items-center justify-end gap-2 pt-1 border-t" style={{ borderColor: palette.border }}>
              <button
                type="button"
                onClick={() => {
                  setAiQuote(highlightBubble.note.quote || highlightBubble.note.note);
                  setRightTab('ai');
                  setRightDrawerOpen(true);
                  setHighlightBubble(null);
                }}
                className="px-2 py-0.5 rounded-lg cursor-pointer font-medium"
                style={{ backgroundColor: palette.codeBg, color: palette.accent }}
              >
                ✨ 问 AI
              </button>
              <button
                type="button"
                onClick={() => handleDeleteNote(highlightBubble.note.id)}
                className="px-2 py-0.5 rounded-lg cursor-pointer text-red-500 hover:bg-red-500/10"
              >
                删除
              </button>
            </div>
          </div>
        )}

        {/* Feature #10: Footnote Hover Preview Tooltip */}
        {footnoteTip && (
          <div
            className="fixed z-50 -translate-x-1/2 -translate-y-full max-w-xs px-3 py-2 rounded-xl border shadow-xl text-xs pointer-events-none leading-relaxed"
            style={{
              left: `${footnoteTip.x}px`,
              top: `${footnoteTip.y}px`,
              backgroundColor: palette.panelBg,
              borderColor: palette.border,
              color: palette.text,
            }}
          >
            <span className="font-semibold mr-1" style={{ color: palette.accent }}>[{footnoteTip.num}]</span>
            <span>{footnoteTip.text}</span>
          </div>
        )}

        {/* Feature #12: Cross-Reference Hover Preview Popover */}
        {xrefTip && (
          <div
            className="fixed z-50 -translate-x-1/2 -translate-y-full max-w-md px-3.5 py-2.5 rounded-2xl border shadow-2xl text-xs pointer-events-none space-y-1.5"
            style={{
              left: `${xrefTip.x}px`,
              top: `${xrefTip.y}px`,
              backgroundColor: palette.panelBg,
              borderColor: palette.border,
              color: palette.text,
            }}
          >
            <div className="font-semibold flex items-center justify-between gap-2" style={{ color: palette.accent }}>
              <span>🔗 {xrefTip.label}</span>
              <span className="opacity-65 font-normal">点击跳转定位</span>
            </div>
            {xrefTip.latex ? (
              <div
                className="overflow-x-auto py-1"
                dangerouslySetInnerHTML={{ __html: renderSingleFormula(xrefTip.latex, true) }}
              />
            ) : (
              <div className="leading-relaxed opacity-90">{xrefTip.preview}</div>
            )}
          </div>
        )}

        {/* Feature #14: Selection Academic Dictionary Popover */}
        {dictPopover && (
          <div
            className="fixed z-50 -translate-x-1/2 -translate-y-full w-80 rounded-2xl border shadow-2xl p-3.5 space-y-2 text-xs"
            style={{
              left: `${dictPopover.x}px`,
              top: `${dictPopover.y}px`,
              backgroundColor: palette.panelBg,
              borderColor: palette.border,
              color: palette.text,
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold truncate" style={{ color: palette.accent }}>
                🌐 学术词典与语境翻译
              </span>
              <button type="button" onClick={() => setDictPopover(null)} className="cursor-pointer opacity-70 hover:opacity-100">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="px-2 py-1 rounded-lg line-clamp-2 opacity-80" style={{ backgroundColor: palette.codeBg }}>
              {dictPopover.text}
            </div>
            {dictPopover.loading ? (
              <div className="py-2 opacity-75">正在结合本书语境查询释义...</div>
            ) : dictPopover.error ? (
              <div className="space-y-2">
                <div className="text-amber-600">{dictPopover.error}</div>
                {dictPopover.needsConfig && (
                  <button
                    type="button"
                    onClick={() => { setDictPopover(null); onOpenAiSettings?.(); }}
                    className="px-2.5 py-1 rounded-lg font-semibold cursor-pointer"
                    style={{ backgroundColor: palette.accent, color: '#ffffff' }}
                  >
                    去配置 AI
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-1.5">
                {dictPopover.phonetic && (
                  <div className="font-mono text-[11px] opacity-70">{dictPopover.phonetic}</div>
                )}
                <div className="font-medium leading-relaxed">{dictPopover.translation}</div>
                {dictPopover.note && (
                  <div className="leading-relaxed opacity-80 pt-1 border-t" style={{ borderColor: palette.border }}>
                    {dictPopover.note}
                  </div>
                )}
                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(dictPopover.translation).catch(() => {});
                      showBanner('已复制释义');
                    }}
                    className="px-2 py-0.5 rounded-lg border cursor-pointer"
                    style={{ borderColor: palette.border, backgroundColor: palette.bg }}
                  >
                    复制
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      handleSaveAiReplyAsNote(
                        `${dictPopover.translation}${dictPopover.note ? `\n\n语境说明：${dictPopover.note}` : ''}`,
                        dictPopover.text,
                      );
                      setDictPopover(null);
                    }}
                    className="px-2 py-0.5 rounded-lg font-medium cursor-pointer"
                    style={{ backgroundColor: palette.accent, color: '#ffffff' }}
                  >
                    存入笔记
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Feature #11: Formula Magnifier & Copy LaTeX Source Modal */}
        {formulaModal && (
          <div
            className="fixed inset-0 z-[70] bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4"
            onClick={() => setFormulaModal(null)}
          >
            <div
              className="w-full max-w-2xl rounded-2xl border shadow-2xl overflow-hidden text-xs"
              style={{ backgroundColor: palette.panelBg, borderColor: palette.border, color: palette.text }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-4 py-3 border-b flex items-center justify-between" style={{ borderColor: palette.border }}>
                <span className="font-semibold text-sm">∑ 公式放大镜与 LaTeX 源码</span>
                <button type="button" onClick={() => setFormulaModal(null)} className="cursor-pointer opacity-70 hover:opacity-100">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-5 space-y-4">
                <div
                  className="p-6 rounded-xl border overflow-x-auto text-center"
                  style={{ backgroundColor: palette.bg, borderColor: palette.border, fontSize: '1.45em' }}
                  dangerouslySetInnerHTML={{ __html: renderSingleFormula(formulaModal.src, true) }}
                />
                <div className="space-y-1.5">
                  <div className="opacity-70">原始 LaTeX 源码：</div>
                  <pre
                    className="p-3 rounded-xl border overflow-x-auto font-mono text-xs select-all"
                    style={{ backgroundColor: palette.codeBg, borderColor: palette.border }}
                  >
                    {formulaModal.src}
                  </pre>
                </div>
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(formulaModal.src).catch(() => {});
                      showBanner('已复制原始 LaTeX 源码');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border font-medium cursor-pointer"
                    style={{ borderColor: palette.border, backgroundColor: palette.bg }}
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>复制 LaTeX 源码</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const expr = formulaModal.src;
                      setFormulaModal(null);
                      setAiQuote(`$$${expr}$$`);
                      setRightTab('ai');
                      setRightDrawerOpen(true);
                      handleAskBookAi(`请详细拆解这个公式的物理/数学含义与每一步推导逻辑：$$${expr}$$`);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl font-semibold cursor-pointer"
                    style={{ backgroundColor: palette.accent, color: '#ffffff' }}
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>让 AI 逐步推导该公式</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Feature #19: Chapter Summary Card / Mind Map / Entity Relation Graph Modal */}
        {studyModalOpen && (
          <div
            className="fixed inset-0 z-[70] bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4"
            onClick={() => setStudyModalOpen(false)}
          >
            <div
              className="w-full max-w-4xl max-h-[88vh] rounded-2xl border shadow-2xl overflow-hidden flex flex-col text-xs"
              style={{ backgroundColor: palette.panelBg, borderColor: palette.border, color: palette.text }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-4 py-3 border-b flex flex-wrap items-center justify-between gap-2 shrink-0" style={{ borderColor: palette.border }}>
                <div className="flex items-center gap-2">
                  <BrainCircuit className="w-4 h-4" style={{ color: palette.accent }} />
                  <span className="font-semibold text-sm">章节速览卡片 · 思维导图 · 关系图谱</span>
                </div>
                <div className="flex items-center gap-1.5">
                  {[
                    { id: 'summary', label: '章节速览' },
                    { id: 'mindmap', label: '思维导图' },
                    { id: 'relations', label: '概念/人物关系图' },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      disabled={studyLoading}
                      onClick={() => handleGenerateStudyCard(tab.id)}
                      className="px-2.5 py-1 rounded-xl border font-medium cursor-pointer disabled:opacity-50"
                      style={{
                        borderColor: studyMode === tab.id ? palette.accent : palette.border,
                        backgroundColor: studyMode === tab.id ? palette.accent : palette.bg,
                        color: studyMode === tab.id ? '#ffffff' : palette.text,
                      }}
                    >
                      {tab.label}
                    </button>
                  ))}
                  <button type="button" onClick={() => setStudyModalOpen(false)} className="p-1 cursor-pointer opacity-70 hover:opacity-100 ml-1">
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div
                ref={studyBodyRef}
                className="flex-1 overflow-y-auto desk-scrollbar p-5"
                style={{
                  backgroundColor: palette.bg,
                  '--reader-border': palette.border,
                  '--reader-code-bg': palette.codeBg,
                  '--reader-quote-bg': palette.quoteBg,
                  '--reader-muted': palette.muted,
                  '--reader-accent': palette.accent,
                }}
              >
                {studyLoading ? (
                  <div className="py-16 text-center text-sm opacity-75">
                    AI 正在提炼当前章节结构并绘制可视化图谱...
                  </div>
                ) : studyError ? (
                  <div className="p-4 rounded-xl border space-y-2" style={{ borderColor: 'rgba(212,148,42,0.4)', backgroundColor: 'rgba(212,148,42,0.12)' }}>
                    <div>{studyError}</div>
                    <button
                      type="button"
                      onClick={() => { setStudyModalOpen(false); onOpenAiSettings?.(); }}
                      className="px-3 py-1 rounded-lg font-semibold cursor-pointer"
                      style={{ backgroundColor: palette.accent, color: '#ffffff' }}
                    >
                      去配置 AI 接口
                    </button>
                  </div>
                ) : studyResult ? (
                  <div
                    className="md-reader-prose text-sm"
                    dangerouslySetInnerHTML={{ __html: renderMarkdownWithLatex(studyResult.markdown || '').html }}
                  />
                ) : null}
              </div>

              {studyResult && !studyLoading && (
                <div className="px-4 py-2.5 border-t flex items-center justify-between gap-2 shrink-0" style={{ borderColor: palette.border }}>
                  <span className="opacity-65">由 {studyResult.model} 基于当前章节正文实时生成</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleGenerateStudyCard(studyMode)}
                      className="px-3 py-1 rounded-xl border cursor-pointer"
                      style={{ borderColor: palette.border, backgroundColor: palette.bg }}
                    >
                      重新生成
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        handleSaveAiReplyAsNote(studyResult.markdown, studyResult.title);
                        setStudyModalOpen(false);
                      }}
                      className="px-3.5 py-1 rounded-xl font-semibold cursor-pointer"
                      style={{ backgroundColor: palette.accent, color: '#ffffff' }}
                    >
                      存入本书笔记
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Section 6: Quote Excerpt Poster Generator Modal */}
        {posterModal && (() => {
          const dataUrl = renderQuotePosterDataUrl({
            quote: posterModal.quote,
            note: posterModal.note,
            bookTitle: bookMeta.title,
            author: bookMeta.author,
            themeId: posterModal.themeId || 'matcha',
          });
          return (
            <div
              className="fixed inset-0 z-[70] bg-black/70 backdrop-blur-[2px] flex items-center justify-center p-4"
              onClick={() => setPosterModal(null)}
            >
              <div
                className="w-full max-w-lg max-h-[90vh] rounded-2xl border shadow-2xl overflow-hidden flex flex-col text-xs"
                style={{ backgroundColor: palette.panelBg, borderColor: palette.border, color: palette.text }}
                onClick={(e) => e.stopPropagation()}
              >
                <div className="px-4 py-3 border-b flex items-center justify-between shrink-0" style={{ borderColor: palette.border }}>
                  <span className="font-semibold text-sm">🖼️ 金句书摘海报长图</span>
                  <button type="button" onClick={() => setPosterModal(null)} className="cursor-pointer opacity-70 hover:opacity-100">
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="p-4 overflow-y-auto desk-scrollbar flex flex-col items-center gap-3">
                  <img src={dataUrl} alt="金句书摘海报" className="w-full max-w-sm rounded-xl shadow-lg border" style={{ borderColor: palette.border }} />
                  <div className="flex flex-wrap items-center justify-center gap-1.5">
                    {POSTER_THEMES.map((pt) => (
                      <button
                        key={pt.id}
                        type="button"
                        onClick={() => setPosterModal((pm) => ({ ...pm, themeId: pt.id }))}
                        className="px-2.5 py-1 rounded-xl border cursor-pointer font-medium"
                        style={{
                          borderColor: posterModal.themeId === pt.id ? palette.accent : palette.border,
                          backgroundColor: posterModal.themeId === pt.id ? palette.accent : palette.bg,
                          color: posterModal.themeId === pt.id ? '#ffffff' : palette.text,
                        }}
                      >
                        {pt.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="px-4 py-3 border-t flex items-center justify-end gap-2 shrink-0" style={{ borderColor: palette.border }}>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const blob = await (await fetch(dataUrl)).blob();
                        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
                        showBanner('已复制高清书摘海报到剪贴板');
                      } catch {
                        showBanner('当前环境不支持直接复制图片，请点击「下载 PNG」');
                      }
                    }}
                    className="px-3 py-1.5 rounded-xl border cursor-pointer"
                    style={{ borderColor: palette.border, backgroundColor: palette.bg }}
                  >
                    复制图片
                  </button>
                  <a
                    href={dataUrl}
                    download={`书摘_${bookMeta.title}_${Date.now()}.png`}
                    onClick={() => showBanner('已保存高清金句海报 PNG')}
                    className="inline-flex items-center gap-1 px-4 py-1.5 rounded-xl font-semibold cursor-pointer"
                    style={{ backgroundColor: palette.accent, color: '#ffffff' }}
                  >
                    <Download className="w-3.5 h-3.5" /> 下载 PNG 海报
                  </a>
                </div>
              </div>
            </div>
          );
        })()}

        {/* Section 6: Reading Achievement & Completion Report Modal */}
        {reportModalOpen && (() => {
          const reportUrl = renderReadingReportDataUrl({
            book: { ...bookMeta, progress: progressPct },
            notesCount: notes.length,
            bookmarksCount: bookmarks.length,
            themeId: reportTheme,
          });
          return (
            <div
              className="fixed inset-0 z-[70] bg-black/70 backdrop-blur-[2px] flex items-center justify-center p-4"
              onClick={() => setReportModalOpen(false)}
            >
              <div
                className="w-full max-w-lg rounded-2xl border shadow-2xl overflow-hidden flex flex-col text-xs"
                style={{ backgroundColor: palette.panelBg, borderColor: palette.border, color: palette.text }}
                onClick={(e) => e.stopPropagation()}
              >
                <div className="px-4 py-3 border-b flex items-center justify-between" style={{ borderColor: palette.border }}>
                  <span className="font-semibold text-sm">🏆 本书阅读战报与成就</span>
                  <button type="button" onClick={() => setReportModalOpen(false)} className="cursor-pointer opacity-70 hover:opacity-100">
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="p-4 flex flex-col items-center gap-3">
                  <img src={reportUrl} alt="阅读战报" className="w-full rounded-xl shadow-lg border" style={{ borderColor: palette.border }} />
                  <div className="flex flex-wrap items-center justify-center gap-1.5">
                    {POSTER_THEMES.map((pt) => (
                      <button
                        key={pt.id}
                        type="button"
                        onClick={() => setReportTheme(pt.id)}
                        className="px-2.5 py-1 rounded-xl border cursor-pointer font-medium"
                        style={{
                          borderColor: reportTheme === pt.id ? palette.accent : palette.border,
                          backgroundColor: reportTheme === pt.id ? palette.accent : palette.bg,
                          color: reportTheme === pt.id ? '#ffffff' : palette.text,
                        }}
                      >
                        {pt.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="px-4 py-3 border-t flex items-center justify-end gap-2" style={{ borderColor: palette.border }}>
                  <button type="button" onClick={() => setReportModalOpen(false)} className="px-3 py-1.5 rounded-xl border cursor-pointer" style={{ borderColor: palette.border, backgroundColor: palette.bg }}>
                    关闭
                  </button>
                  <a
                    href={reportUrl}
                    download={`阅读战报_${bookMeta.title}.png`}
                    onClick={() => showBanner('已保存本书阅读战报 PNG')}
                    className="inline-flex items-center gap-1 px-4 py-1.5 rounded-xl font-semibold cursor-pointer"
                    style={{ backgroundColor: palette.accent, color: '#ffffff' }}
                  >
                    <Download className="w-3.5 h-3.5" /> 保存战报 PNG
                  </a>
                </div>
              </div>
            </div>
          );
        })()}

        {/* Feature #30: Customizable Hotkeys Modal */}
        {hotkeysModalOpen && (
          <div
            className="fixed inset-0 z-[70] bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4"
            onClick={() => { setHotkeysModalOpen(false); setRecordingAction(''); }}
          >
            <div
              className="w-full max-w-md rounded-2xl border shadow-2xl overflow-hidden text-xs"
              style={{ backgroundColor: palette.panelBg, borderColor: palette.border, color: palette.text }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-4 py-3 border-b flex items-center justify-between" style={{ borderColor: palette.border }}>
                <span className="font-semibold text-sm flex items-center gap-1.5">
                  <Keyboard className="w-4 h-4" /> 自定义阅读器快捷键
                </span>
                <button type="button" onClick={() => { setHotkeysModalOpen(false); setRecordingAction(''); }} className="cursor-pointer opacity-70 hover:opacity-100">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-4 space-y-2.5">
                {HOTKEY_LABELS.map((hk) => {
                  const isRec = recordingAction === hk.id;
                  return (
                    <div
                      key={hk.id}
                      className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl border"
                      style={{ backgroundColor: palette.bg, borderColor: isRec ? palette.accent : palette.border }}
                    >
                      <span>{hk.label}</span>
                      <button
                        type="button"
                        onClick={() => setRecordingAction(isRec ? '' : hk.id)}
                        className="px-2.5 py-1 rounded-lg border font-mono font-semibold cursor-pointer min-w-[96px] text-center"
                        style={{
                          borderColor: isRec ? palette.accent : palette.border,
                          backgroundColor: isRec ? palette.accent : palette.codeBg,
                          color: isRec ? '#ffffff' : palette.text,
                        }}
                      >
                        {isRec ? '请按键...' : (hotkeys[hk.id] || '未设置')}
                      </button>
                    </div>
                  );
                })}
                <div className="flex items-center justify-between pt-2">
                  <button
                    type="button"
                    onClick={() => { setHotkeys({ ...DEFAULT_HOTKEYS }); setRecordingAction(''); showBanner('已恢复默认快捷键'); }}
                    className="px-3 py-1.5 rounded-xl border cursor-pointer"
                    style={{ borderColor: palette.border, backgroundColor: palette.bg }}
                  >
                    恢复默认
                  </button>
                  <button
                    type="button"
                    onClick={() => { setHotkeysModalOpen(false); setRecordingAction(''); }}
                    className="px-4 py-1.5 rounded-xl font-semibold cursor-pointer"
                    style={{ backgroundColor: palette.accent, color: '#ffffff' }}
                  >
                    完成
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Feature #10: Image Lightbox Modal */}
        {lightbox && (
          <div
            className="fixed inset-0 z-[70] bg-black/85 flex flex-col items-center justify-center p-4"
            onClick={() => setLightbox(null)}
          >
            <div
              className="absolute top-4 right-4 flex items-center gap-2 text-white text-xs"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => setLightbox((lb) => ({ ...lb, zoom: Math.max(0.5, Number((lb.zoom - 0.25).toFixed(2))) }))}
                className="p-2 rounded-xl bg-white/15 hover:bg-white/25 cursor-pointer"
                title="缩小"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <span className="tabular-nums w-12 text-center">{Math.round(lightbox.zoom * 100)}%</span>
              <button
                type="button"
                onClick={() => setLightbox((lb) => ({ ...lb, zoom: Math.min(3, Number((lb.zoom + 0.25).toFixed(2))) }))}
                className="p-2 rounded-xl bg-white/15 hover:bg-white/25 cursor-pointer"
                title="放大"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setLightbox(null)}
                className="p-2 rounded-xl bg-white/15 hover:bg-white/25 cursor-pointer"
                title="关闭 (Esc)"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={lightbox.src}
              alt={lightbox.alt}
              onClick={(e) => e.stopPropagation()}
              className="max-h-[86vh] max-w-[92vw] object-contain rounded-lg shadow-2xl transition-transform bg-white"
              style={{ transform: `scale(${lightbox.zoom})` }}
            />
          </div>
        )}

        {/* Bottom Professional Reading Status Bar */}
        {(!immersiveMode || barsRevealed) && (
        <footer
          className="px-4 py-2 border-t flex flex-wrap items-center justify-between gap-3 text-xs shrink-0 select-none"
          style={{ backgroundColor: palette.panelBg, borderColor: palette.border, color: palette.muted }}
        >
          <div className="flex items-center gap-2 min-w-0 max-w-[36%]">
            <span className="truncate font-medium" style={{ color: palette.text }}>
              {isPdf
                ? `PDF 第 ${pdfPage} / ${pdfNumPages || '—'} 页`
                : (activeHeading.title || '正文阅读中')}
            </span>
            {!isPdf && isPaged && (
              <span className="shrink-0 tabular-nums font-medium" style={{ color: palette.accent }}>
                · 第 {pagedCur} / {pagedTotal} 页
              </span>
            )}
            {!isPdf && !isPaged && textStats.chars > 0 && (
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
          </div>
        </footer>
        )}
      </div>
    </div>
  );
}
