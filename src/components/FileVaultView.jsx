import React, { useEffect, useMemo, useRef, useState } from 'react';
import hljs from 'highlight.js/lib/core';
import javascript from 'highlight.js/lib/languages/javascript';
import typescript from 'highlight.js/lib/languages/typescript';
import python from 'highlight.js/lib/languages/python';
import cLang from 'highlight.js/lib/languages/c';
import cpp from 'highlight.js/lib/languages/cpp';
import java from 'highlight.js/lib/languages/java';
import json from 'highlight.js/lib/languages/json';
import css from 'highlight.js/lib/languages/css';
import xml from 'highlight.js/lib/languages/xml';
import bash from 'highlight.js/lib/languages/bash';
import sql from 'highlight.js/lib/languages/sql';
import yaml from 'highlight.js/lib/languages/yaml';
import go from 'highlight.js/lib/languages/go';
import rust from 'highlight.js/lib/languages/rust';
import markdown from 'highlight.js/lib/languages/markdown';

hljs.registerLanguage('js', javascript);
hljs.registerLanguage('jsx', javascript);
hljs.registerLanguage('javascript', javascript);
hljs.registerLanguage('ts', typescript);
hljs.registerLanguage('tsx', typescript);
hljs.registerLanguage('typescript', typescript);
hljs.registerLanguage('py', python);
hljs.registerLanguage('python', python);
hljs.registerLanguage('c', cLang);
hljs.registerLanguage('h', cLang);
hljs.registerLanguage('cpp', cpp);
hljs.registerLanguage('hpp', cpp);
hljs.registerLanguage('java', java);
hljs.registerLanguage('json', json);
hljs.registerLanguage('css', css);
hljs.registerLanguage('scss', css);
hljs.registerLanguage('html', xml);
hljs.registerLanguage('xml', xml);
hljs.registerLanguage('sh', bash);
hljs.registerLanguage('bash', bash);
hljs.registerLanguage('sql', sql);
hljs.registerLanguage('yml', yaml);
hljs.registerLanguage('yaml', yaml);
hljs.registerLanguage('go', go);
hljs.registerLanguage('rs', rust);
hljs.registerLanguage('md', markdown);
import {
  BookOpen,
  Check,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Copy,
  CopyCheck,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  File as FileIcon,
  FileArchive,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Film,
  Folder,
  FolderOpen,
  FolderPlus,
  HardDrive,
  Image as ImageIcon,
  LayoutGrid,
  Link2,
  List,
  Maximize2,
  MessageSquare,
  Music,
  Plus,
  RotateCcw,
  RotateCw,
  Save,
  Search,
  Send,
  Sparkles,
  Star,
  Tag,
  Trash2,
  Upload,
  Wand2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { api } from '../api.js';
import { MODULES, formatBytes } from '../constants.js';
import { looksLikeMarkdownOrLatex, renderMarkdownWithLatex } from '../utils/renderMarkdown.js';

const CODE_EXTS = new Set([
  'js', 'jsx', 'ts', 'tsx', 'py', 'java', 'c', 'cpp', 'h', 'hpp', 'cs', 'go', 'rs',
  'rb', 'php', 'sql', 'json', 'yaml', 'yml', 'toml', 'xml', 'html', 'css', 'scss',
  'sh', 'bash', 'ps1', 'bat', 'r', 'm', 'vue', 'svelte', 'ini', 'env',
]);
const AUDIO_EXTS = new Set(['mp3', 'wav', 'ogg', 'm4a', 'flac', 'aac']);
const VIDEO_EXTS = new Set(['mp4', 'webm', 'mkv', 'mov', 'm4v']);
const OFFICE_EXTS = new Set(['docx', 'xlsx', 'csv', 'tsv']);

function getExt(name = '') {
  const m = String(name).toLowerCase().match(/\.([a-z0-9]+)$/);
  return m ? m[1] : '';
}

function getFileKind(f) {
  const ext = getExt(f?.original_name);
  if (f?.category === 'image' || ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg'].includes(ext)) return 'image';
  if (f?.category === 'pdf' || ext === 'pdf') return 'pdf';
  if (OFFICE_EXTS.has(ext)) return 'office';
  if (AUDIO_EXTS.has(ext) || String(f?.mime_type || '').startsWith('audio/')) return 'audio';
  if (VIDEO_EXTS.has(ext) || String(f?.mime_type || '').startsWith('video/')) return 'video';
  if (CODE_EXTS.has(ext)) return 'code';
  if (f?.category === 'ebook' || ext === 'epub') return 'ebook';
  if (f?.category === 'text' || ['md', 'txt', 'tex'].includes(ext)) return 'text';
  return 'document';
}

function parseTags(raw) {
  try {
    const arr = typeof raw === 'string' ? JSON.parse(raw || '[]') : raw;
    return Array.isArray(arr) ? arr.filter(Boolean) : [];
  } catch {
    return [];
  }
}

function highlightMatch(text = '', query = '') {
  const q = query.trim();
  if (!q || !text) return text;
  const idx = text.toLowerCase().indexOf(q.toLowerCase());
  if (idx < 0) return text;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="px-0.5 rounded" style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}>
        {text.slice(idx, idx + q.length)}
      </mark>
      {text.slice(idx + q.length)}
    </>
  );
}

export default function FileVaultView({
  files = [],
  trashedFiles = [],
  fileFolders = [],
  savedFileGroups = '',
  onSaveFileGroups,
  dataDir,
  uploading,
  summarizingId,
  previewFile,
  onSetPreviewFile,
  onUploadFiles,
  onUpdateFile,
  onDeleteFile,
  onSummarizeFile,
  onAttachToTask,
  onRefreshAll,
  onNotify,
  aiConfigured = false,
  aiModel = '',
  onOpenAiSettings,
  onJumpKnowledgeNote,
  // Merged Knowledge Base props
  initialVaultMode = 'files', // 'files' | 'notes'
  initialNoteJump = null,
  onClearInitialNoteJump,
  notes = [],
  selectedNoteFolder = '全部',
  onSelectNoteFolder,
  onCreateNote,
  onUpdateNote,
  onDeleteNote,
  onOpenBookBacklink,
  onOpenCourseBacklink,
}) {
  // Unified Workspace Mode: 'files' (文件资料) | 'notes' (知识笔记)
  const [vaultMode, setVaultMode] = useState(initialVaultMode || 'files');

  // Knowledge Base Studio states
  const [noteSearch, setNoteSearch] = useState('');
  const [activeNoteId, setActiveNoteId] = useState(notes[0]?.id || null);
  const [noteTitleDraft, setNoteTitleDraft] = useState('');
  const [noteFolderDraft, setNoteFolderDraft] = useState('科研笔记');
  const [noteContentDraft, setNoteContentDraft] = useState('');
  const [noteEditMode, setNoteEditMode] = useState('split'); // 'edit' | 'split' | 'preview'
  const [noteSaving, setNoteSaving] = useState(false);
  const [slashOpen, setSlashOpen] = useState(false);
  const [slashIdx, setSlashIdx] = useState(0);
  const [zipPreview, setZipPreview] = useState(null);
  const [zipLoading, setZipLoading] = useState(false);
  const [visibleLimit, setVisibleLimit] = useState(60);
  const noteTextareaRef = useRef(null);

  const SLASH_COMMANDS = [
    { label: 'H2 二级标题', snippet: '## ' },
    { label: '表格模板', snippet: '| 列1 | 列2 | 列3 |\n| --- | --- | --- |\n| 内容 | 内容 | 内容 |\n' },
    { label: '待办清单', snippet: '- [ ] 待办事项 1\n- [ ] 待办事项 2\n' },
    { label: 'Callout 提示框', snippet: '> **提示**：在这里写下重点总结或注意事项\n' },
    { label: '折叠详情块', snippet: '<details>\n<summary>点击展开详情</summary>\n\n在这里填写折叠内容...\n</details>\n' },
    { label: '代码块', snippet: '```python\n# 在这里写代码\n```\n' },
    { label: 'LaTeX 公式块', snippet: '$$\nE = mc^2\n$$\n' },
    { label: 'Mermaid 流程图', snippet: '```mermaid\nflowchart LR\n  A[开始] --> B[处理] --> C[完成]\n```\n' },
  ];

  // #22 Send file to Bookshelf or Online Courses
  const handleSendToBookshelf = async (f) => {
    if (!f) return;
    try {
      const title = f.original_name.replace(/\.[^.]+$/, '');
      await api.createBook({ title, author: '本地资料导入', file_id: f.id, status: 'reading' });
      onRefreshAll?.();
      onNotify?.(`📚 已将《${title}》加入我的书库`);
    } catch (err) {
      onNotify?.(err.message || '发送到书库失败');
    }
  };

  const handleSendToCourse = async (f) => {
    if (!f) return;
    try {
      const title = f.original_name.replace(/\.[^.]+$/, '');
      await api.createCourse({ title, platform: '本地视频', source_type: 'local', file_id: f.id, status: 'learning' });
      onRefreshAll?.();
      onNotify?.(`🎬 已将《${title}》加入在线课程`);
    } catch (err) {
      onNotify?.(err.message || '发送到课程失败');
    }
  };

  const applySlashCommand = (cmd) => {
    const el = noteTextareaRef.current;
    setSlashOpen(false);
    if (!el) return;
    const pos = el.selectionStart || 0;
    const before = noteContentDraft.slice(0, pos);
    const after = noteContentDraft.slice(pos);
    // Replace the trailing '/' that triggered the menu
    const replacedBefore = before.endsWith('/') ? before.slice(0, -1) : before;
    const next = `${replacedBefore}${cmd.snippet}${after}`;
    setNoteContentDraft(next);
    requestAnimationFrame(() => {
      el.focus();
      const nextPos = replacedBefore.length + cmd.snippet.length;
      el.setSelectionRange(nextPos, nextPos);
    });
  };

  useEffect(() => {
    if (initialVaultMode && initialVaultMode !== vaultMode) {
      setVaultMode(initialVaultMode);
    }
  }, [initialVaultMode]);

  useEffect(() => {
    if (initialNoteJump) {
      setVaultMode('notes');
      if (initialNoteJump.folder) onSelectNoteFolder?.(initialNoteJump.folder);
      if (initialNoteJump.id) setActiveNoteId(initialNoteJump.id);
      onClearInitialNoteJump?.();
    }
  }, [initialNoteJump]);

  const noteFolders = useMemo(() => {
    const counts = new Map();
    for (const n of notes) {
      const f = n.folder || '未分类';
      counts.set(f, (counts.get(f) || 0) + 1);
    }
    return [['全部', notes.length], ...Array.from(counts.entries())];
  }, [notes]);

  const filteredNotes = useMemo(() => {
    const q = noteSearch.trim().toLowerCase();
    return notes.filter((n) => {
      if (selectedNoteFolder && selectedNoteFolder !== '全部' && (n.folder || '未分类') !== selectedNoteFolder) return false;
      if (q) {
        const hay = `${n.title || ''} ${n.folder || ''} ${n.content || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [notes, selectedNoteFolder, noteSearch]);

  const activeNote = useMemo(() => {
    return notes.find((n) => n.id === activeNoteId) || filteredNotes[0] || null;
  }, [notes, activeNoteId, filteredNotes]);

  useEffect(() => {
    if (activeNote) {
      setActiveNoteId(activeNote.id);
      setNoteTitleDraft(activeNote.title || '');
      setNoteFolderDraft(activeNote.folder || '未分类');
      setNoteContentDraft(activeNote.content || '');
    } else {
      setNoteTitleDraft('');
      setNoteContentDraft('');
    }
  }, [activeNote?.id]);

  const noteIsDirty = Boolean(
    activeNote && (
      noteTitleDraft !== (activeNote.title || '') ||
      noteFolderDraft !== (activeNote.folder || '未分类') ||
      noteContentDraft !== (activeNote.content || '')
    ),
  );

  const renderedNoteHtml = useMemo(
    () => (vaultMode === 'notes' ? renderMarkdownWithLatex(noteContentDraft || '').html : ''),
    [vaultMode, noteContentDraft],
  );

  const noteWordCount = useMemo(() => {
    const txt = (noteContentDraft || '').replace(/\s+/g, '');
    return txt.length;
  }, [noteContentDraft]);

  const handleCreateKbNote = async () => {
    const defaultFolder = selectedNoteFolder && selectedNoteFolder !== '全部' ? selectedNoteFolder : '科研笔记';
    const created = await onCreateNote?.({
      folder: defaultFolder,
      title: `新笔记 ${new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}`,
      content: '## 核心要点\n\n- 在这里写下你的思考、摘录或公式（支持 `$E=mc^2$`）...\n',
    });
    if (created) {
      setActiveNoteId(created.id);
      setVaultMode('notes');
    }
  };

  const handleSaveKbNote = async () => {
    if (!activeNote || noteSaving) return;
    setNoteSaving(true);
    try {
      await onUpdateNote?.(activeNote.id, {
        title: noteTitleDraft.trim() || '未命名笔记',
        folder: noteFolderDraft.trim() || '未分类',
        content: noteContentDraft,
      });
    } finally {
      setNoteSaving(false);
    }
  };

  const insertNoteSnippet = (before, after = '') => {
    const el = noteTextareaRef.current;
    if (!el) {
      setNoteContentDraft((c) => `${c}${before}${after}`);
      return;
    }
    const start = el.selectionStart || 0;
    const end = el.selectionEnd || 0;
    const sel = noteContentDraft.slice(start, end);
    const next = `${noteContentDraft.slice(0, start)}${before}${sel}${after}${noteContentDraft.slice(end)}`;
    setNoteContentDraft(next);
    requestAnimationFrame(() => {
      el.focus();
      const pos = start + before.length + sel.length;
      el.setSelectionRange(pos, pos);
    });
  };
  // User-customizable file groups (replaces fixed 学习/科研 modules)
  const customGroups = useMemo(() => {
    try {
      const parsed = JSON.parse(savedFileGroups || '[]');
      if (Array.isArray(parsed) && parsed.length) return parsed.map(String).filter(Boolean);
    } catch { /* ignore */ }
    return ['常用资料', '文档归档', '图片素材'];
  }, [savedFileGroups]);

  // Navigation & Filters (#1, #2, #3, #4, #5, #6, #15)
  const [navMode, setNavMode] = useState('all'); // 'all' | 'starred' | 'trash' | 'folder'
  const [activeFolderId, setActiveFolderId] = useState(0);
  const [activeTag, setActiveTag] = useState('');
  const [catFilter, setCatFilter] = useState('all');
  const [moduleFilter, setModuleFilter] = useState('all');
  const [sortBy, setSortBy] = useState('newest'); // 'newest' | 'size' | 'name' | 'opened'
  const [viewLayout, setViewLayout] = useState('grid'); // 'grid' | 'list'
  const [searchQuery, setSearchQuery] = useState('');
  const [uploadModule, setUploadModule] = useState('未分组');
  const [newGroupOpen, setNewGroupOpen] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [draggingUpload, setDraggingUpload] = useState(false);

  // Full-Size Dedicated Preview Modal
  const [fullPreviewFile, setFullPreviewFile] = useState(null);
  const [fullOfficePreview, setFullOfficePreview] = useState(null);
  const [fullOfficeLoading, setFullOfficeLoading] = useState(false);
  const [fullOfficeSheetIdx, setFullOfficeSheetIdx] = useState(0);
  const [fullRawTextMode, setFullRawTextMode] = useState(false);

  // #22 Clipboard Ctrl+V Paste Upload (screenshots & files)
  useEffect(() => {
    if (vaultMode !== 'files') return undefined;
    const onPaste = (e) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      const items = e.clipboardData?.files;
      if (items && items.length > 0) {
        e.preventDefault();
        onUploadFiles?.(items, uploadModule, navMode === 'folder' ? activeFolderId : 0);
        onNotify?.(`📋 已从剪贴板粘贴上传 ${items.length} 个文件`);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [vaultMode, uploadModule, navMode, activeFolderId]);

  // #22 Load ZIP archive preview when fullPreviewFile is .zip
  useEffect(() => {
    if (!fullPreviewFile || getExt(fullPreviewFile.original_name) !== 'zip') {
      setZipPreview(null);
      return;
    }
    setZipLoading(true);
    setZipPreview(null);
    api.getFileZipPreview(fullPreviewFile.id)
      .then((res) => setZipPreview(res.preview))
      .catch((err) => setZipPreview({ error: err.message || 'ZIP 解析失败' }))
      .finally(() => setZipLoading(false));
  }, [fullPreviewFile?.id]);

  // Drag file to folder (#1)
  const [dragFileId, setDragFileId] = useState(null);
  const [dropFolderId, setDropFolderId] = useState(null);

  // Folder creation & rename (#1)
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [newFolderIcon, setNewFolderIcon] = useState('📁');

  // Batch Mode (#14)
  const [batchMode, setBatchMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);
  const [batchTagInput, setBatchTagInput] = useState('');

  // Inspector & Preview (#7, #8, #9, #10, #13)
  const [renameDraft, setRenameDraft] = useState('');
  const [notesDraft, setNotesDraft] = useState('');
  const [tagInput, setTagInput] = useState('');
  const [officePreview, setOfficePreview] = useState(null);
  const [officeLoading, setOfficeLoading] = useState(false);
  const [officeSheetIdx, setOfficeSheetIdx] = useState(0);
  const [codeCopied, setCodeCopied] = useState(false);
  const [mediaRate, setMediaRate] = useState(1);
  const mediaRef = useRef(null);
  const inputRef = useRef(null);

  // Image Lightbox (#8)
  const [lightboxFile, setLightboxFile] = useState(null);
  const [lbZoom, setLbZoom] = useState(1);
  const [lbRotate, setLbRotate] = useState(0);

  // Modals: Duplicates (#16) & Storage Analytics (#17)
  const [dupModal, setDupModal] = useState(null);
  const [dupLoading, setDupLoading] = useState(false);
  const [analyticsModal, setAnalyticsModal] = useState(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);

  // AI Suite (#20 Chat with File, #21 Auto-Tag/Classify, #23 Extract to KB Note)
  const [inspectorTab, setInspectorTab] = useState('info'); // 'info' | 'chat'
  const [fileChatMessages, setFileChatMessages] = useState([]);
  const [fileChatLoading, setFileChatLoading] = useState(false);
  const [fileChatSending, setFileChatSending] = useState(false);
  const [fileChatInput, setFileChatInput] = useState('');
  const [classifyingId, setClassifyingId] = useState(null);
  const [extractingNoteId, setExtractingNoteId] = useState(null);
  const chatEndRef = useRef(null);

  const selectedFile = useMemo(() => {
    if (!previewFile) return null;
    const pool = navMode === 'trash' ? trashedFiles : files;
    return pool.find((f) => f.id === previewFile.id) || previewFile;
  }, [previewFile, files, trashedFiles, navMode]);

  // Sync inspector drafts & load Office preview when selectedFile changes
  useEffect(() => {
    if (!selectedFile) {
      setOfficePreview(null);
      return;
    }
    setRenameDraft(selectedFile.original_name || '');
    setNotesDraft(selectedFile.notes || '');
    setTagInput('');
    setOfficeSheetIdx(0);
    setMediaRate(1);
    const kind = getFileKind(selectedFile);
    if (kind === 'office') {
      setOfficeLoading(true);
      setOfficePreview(null);
      api.getFileOfficePreview(selectedFile.id)
        .then((res) => setOfficePreview(res.preview))
        .catch((err) => setOfficePreview({ error: err.message || '预览解析失败' }))
        .finally(() => setOfficeLoading(false));
    } else {
      setOfficePreview(null);
    }

    // Load file AI chat history (#20)
    setFileChatLoading(true);
    api.getFileAiChat(selectedFile.id)
      .then((res) => setFileChatMessages(res.messages || []))
      .catch(() => setFileChatMessages([]))
      .finally(() => setFileChatLoading(false));
  }, [selectedFile?.id]);

  useEffect(() => {
    if (inspectorTab === 'chat') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [fileChatMessages.length, inspectorTab]);

  // #20 Chat with File
  const handleSendFileChat = async (customText) => {
    if (!selectedFile || fileChatSending) return;
    const msg = String(customText ?? fileChatInput).trim();
    if (!msg) return;
    setFileChatInput('');
    setFileChatSending(true);
    const optimistic = { id: `tmp-${Date.now()}`, role: 'user', content: msg };
    setFileChatMessages((prev) => [...prev, optimistic]);
    try {
      const res = await api.sendFileAiChat(selectedFile.id, msg);
      setFileChatMessages((prev) => [
        ...prev.filter((m) => m.id !== optimistic.id),
        res.userMessage,
        res.assistantMessage,
      ]);
    } catch (err) {
      setFileChatMessages((prev) => prev.filter((m) => m.id !== optimistic.id));
      onNotify?.(err.message || '提问失败');
    } finally {
      setFileChatSending(false);
    }
  };

  const handleClearFileChat = async () => {
    if (!selectedFile) return;
    await api.clearFileAiChat(selectedFile.id);
    setFileChatMessages([]);
    onNotify?.('已清空该文件的 AI 对话记录');
  };

  // #21 AI Auto-Tag & Classify
  const handleAiClassifyFile = async (f) => {
    if (!f || classifyingId) return;
    setClassifyingId(f.id);
    try {
      const res = await api.classifyFileWithAi(f.id, true);
      if (res.file) {
        onSetPreviewFile(res.file);
        setNotesDraft(res.file.notes || '');
      }
      onRefreshAll?.();
      const tagStr = (res.suggestion?.tags || []).map((t) => `#${t}`).join(' ');
      onNotify?.(`🏷️ ${res.mode === 'ai' ? 'AI' : '本地智能'}归类完成：分组「${res.suggestion?.group || '未分组'}」 ${tagStr}`);
    } catch (err) {
      onNotify?.(err.message || '智能归类失败');
    } finally {
      setClassifyingId(null);
    }
  };

  // #23 AI Extract File to Knowledge Base Note
  const handleExtractToKbNote = async (f) => {
    if (!f || extractingNoteId) return;
    setExtractingNoteId(f.id);
    try {
      const res = await api.extractFileToKbNote(f.id);
      onRefreshAll?.();
      onNotify?.(`📝 已${res.mode === 'ai' ? '由 AI 深度' : '本地结构化'}提炼为知识库笔记《${res.note?.title || f.original_name}》`);
      if (res.note) {
        onSelectNoteFolder?.(res.note.folder || '资料提炼');
        setActiveNoteId(res.note.id);
        setVaultMode('notes');
        onJumpKnowledgeNote?.(res.note);
      }
    } catch (err) {
      onNotify?.(err.message || '提炼知识库笔记失败');
    } finally {
      setExtractingNoteId(null);
    }
  };

  // All tags across active files (#2)
  const allTags = useMemo(() => {
    const counts = new Map();
    for (const f of files) {
      for (const tg of parseTags(f.tags_json)) {
        counts.set(tg, (counts.get(tg) || 0) + 1);
      }
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [files]);

  // Filtered & sorted list (#1, #2, #3, #4, #6, #15)
  const displayedFiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const base = navMode === 'trash' ? trashedFiles : files;
    return base
      .filter((f) => {
        if (navMode === 'starred' && !f.is_starred) return false;
        if (navMode === 'folder' && Number(f.folder_id || 0) !== activeFolderId) return false;
        if (activeTag && !parseTags(f.tags_json).includes(activeTag)) return false;
        if (moduleFilter !== 'all' && f.module !== moduleFilter) return false;
        if (catFilter !== 'all') {
          const k = getFileKind(f);
          if (catFilter === 'media' && k !== 'audio' && k !== 'video') return false;
          if (catFilter === 'code' && k !== 'code' && k !== 'text') return false;
          if (catFilter !== 'media' && catFilter !== 'code' && k !== catFilter) return false;
        }
        if (q) {
          const hay = [
            f.original_name,
            f.extracted_text,
            f.ai_summary,
            f.notes,
            f.tags_json,
          ].join(' ').toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'size') return Number(b.size_bytes || 0) - Number(a.size_bytes || 0);
        if (sortBy === 'name') return String(a.original_name || '').localeCompare(String(b.original_name || ''));
        if (sortBy === 'opened') return String(b.last_opened_at || '').localeCompare(String(a.last_opened_at || ''));
        if (a.is_starred !== b.is_starred && navMode !== 'trash') return (b.is_starred || 0) - (a.is_starred || 0);
        return b.id - a.id;
      });
  }, [files, trashedFiles, navMode, activeFolderId, activeTag, moduleFilter, catFilter, searchQuery, sortBy]);

  const imageList = useMemo(() => displayedFiles.filter((f) => getFileKind(f) === 'image'), [displayedFiles]);

  const handleSelectFile = (f) => {
    onSetPreviewFile(f);
    if (navMode !== 'trash') {
      api.updateFile(f.id, { last_opened_at: new Date().toISOString() }).catch(() => {});
    }
  };

  const handleDropUpload = (e) => {
    e.preventDefault();
    setDraggingUpload(false);
    if (e.dataTransfer?.files?.length) {
      onUploadFiles(e.dataTransfer.files, uploadModule, navMode === 'folder' ? activeFolderId : 0);
    }
  };

  const handleCreateFolder = async (e) => {
    e.preventDefault();
    const cleaned = newFolderName.trim();
    if (!cleaned) return;
    await api.createFileFolder({ name: cleaned, icon: newFolderIcon });
    setNewFolderName('');
    setNewFolderOpen(false);
    onRefreshAll?.();
    onNotify?.(`📁 已创建文件夹「${cleaned}」`);
  };

  const handleDropFileOnFolder = async (fid) => {
    if (!dragFileId) return;
    const id = dragFileId;
    setDragFileId(null);
    setDropFolderId(null);
    await onUpdateFile(id, { folder_id: fid });
    onNotify?.('📁 已移动文件到目标文件夹');
  };

  const handleSaveInspector = async () => {
    if (!selectedFile) return;
    const updated = await onUpdateFile(selectedFile.id, {
      original_name: renameDraft.trim() || selectedFile.original_name,
      notes: notesDraft,
    });
    if (updated) onSetPreviewFile(updated);
    onNotify?.('✅ 文件信息已保存');
  };

  const handleAddTag = async (e) => {
    e.preventDefault();
    const tg = tagInput.trim().replace(/^#/, '');
    if (!tg || !selectedFile) return;
    const cur = parseTags(selectedFile.tags_json);
    if (!cur.includes(tg)) {
      const next = [...cur, tg];
      const updated = await onUpdateFile(selectedFile.id, { tags: next });
      if (updated) onSetPreviewFile(updated);
    }
    setTagInput('');
  };

  const handleRemoveTag = async (tg) => {
    if (!selectedFile) return;
    const next = parseTags(selectedFile.tags_json).filter((x) => x !== tg);
    const updated = await onUpdateFile(selectedFile.id, { tags: next });
    if (updated) onSetPreviewFile(updated);
  };

  // Batch actions (#14)
  const toggleSelectId = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const runBatch = async (action, extra = {}) => {
    if (!selectedIds.length) return;
    await api.batchFileAction({ ids: selectedIds, action, ...extra });
    setSelectedIds([]);
    onRefreshAll?.();
    onNotify?.('✅ 批量操作已完成');
  };

  // Scan duplicates (#16)
  const openDuplicatesScanner = async () => {
    setDupLoading(true);
    setDupModal({ groups: [], wastedBytes: 0 });
    try {
      const res = await api.getFileDuplicates();
      setDupModal(res);
    } catch (err) {
      onNotify?.(err.message || '去重扫描失败');
    } finally {
      setDupLoading(false);
    }
  };

  // Storage analytics (#17)
  const openStorageAnalytics = async () => {
    setAnalyticsLoading(true);
    setAnalyticsModal({ totalBytes: 0, byCategory: [], topLargest: [] });
    try {
      const res = await api.getFileStorageAnalytics();
      setAnalyticsModal(res);
    } catch (err) {
      onNotify?.(err.message || '存储分析失败');
    } finally {
      setAnalyticsLoading(false);
    }
  };

  // Highlighted code HTML (#9)
  const codeHighlightedHtml = useMemo(() => {
    if (!selectedFile || getFileKind(selectedFile) !== 'code') return '';
    const src = selectedFile.extracted_text || '';
    if (!src) return '';
    try {
      const ext = getExt(selectedFile.original_name);
      if (hljs.getLanguage(ext)) return hljs.highlight(src, { language: ext }).value;
      return hljs.highlightAuto(src).value;
    } catch {
      return '';
    }
  }, [selectedFile]);

  const markdownHtml = useMemo(() => {
    if (!selectedFile || getFileKind(selectedFile) !== 'text') return '';
    if (!looksLikeMarkdownOrLatex(selectedFile.original_name, selectedFile.extracted_text)) return '';
    return renderMarkdownWithLatex(selectedFile.extracted_text || '').html;
  }, [selectedFile]);

  const renderIcon = (f) => {
    const k = getFileKind(f);
    if (k === 'pdf') return <FileText className="w-4 h-4 text-rose-500" />;
    if (k === 'office') return <FileSpreadsheet className="w-4 h-4 text-emerald-600" />;
    if (k === 'image') return <ImageIcon className="w-4 h-4 text-sky-500" />;
    if (k === 'code') return <FileCode2 className="w-4 h-4 text-violet-500" />;
    if (k === 'audio') return <Music className="w-4 h-4 text-amber-500" />;
    if (k === 'video') return <Film className="w-4 h-4 text-indigo-500" />;
    return <FileIcon className="w-4 h-4" style={{ color: 'var(--desk-accent-strong)' }} />;
  };

  // Load Office preview for Full Preview Modal + Esc key close
  useEffect(() => {
    if (!fullPreviewFile) {
      setFullOfficePreview(null);
      return undefined;
    }
    setFullOfficeSheetIdx(0);
    setFullRawTextMode(false);
    const kind = getFileKind(fullPreviewFile);
    if (kind === 'office') {
      setFullOfficeLoading(true);
      setFullOfficePreview(null);
      api.getFileOfficePreview(fullPreviewFile.id)
        .then((res) => setFullOfficePreview(res.preview))
        .catch((err) => setFullOfficePreview({ error: err.message || '办公文档解析失败' }))
        .finally(() => setFullOfficeLoading(false));
    } else {
      setFullOfficePreview(null);
    }
    const onKey = (e) => { if (e.key === 'Escape') setFullPreviewFile(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [fullPreviewFile?.id]);

  const openFullPreview = (f) => {
    if (!f) return;
    handleSelectFile(f);
    setLbZoom(1);
    setLbRotate(0);
    setFullPreviewFile(f);
  };

  const handleAddCustomGroup = async (e) => {
    e.preventDefault();
    const g = newGroupName.trim().slice(0, 20);
    if (!g) return;
    if (!customGroups.includes(g)) {
      await onSaveFileGroups?.([...customGroups, g]);
    }
    setUploadModule(g);
    setNewGroupName('');
    setNewGroupOpen(false);
    onNotify?.(`📂 已新建自定义分组「${g}」`);
  };

  const handleDeleteCustomGroup = async (g) => {
    const next = customGroups.filter((x) => x !== g);
    await onSaveFileGroups?.(next);
    if (moduleFilter === g) setModuleFilter('all');
    if (uploadModule === g) setUploadModule('未分组');
    onNotify?.(`已移除分组「${g}」（文件本身保留）`);
  };

  const moduleOptions = useMemo(() => {
    const set = new Set(['未分组', ...customGroups]);
    for (const f of files) {
      if (f.module && !set.has(f.module)) set.add(f.module);
    }
    return Array.from(set);
  }, [customGroups, files]);

  return (
    <section className="flex-1 min-h-0 flex gap-3 overflow-hidden">
      {/* Unified Left Pane: Workspace Switcher + File Vault Tree OR Knowledge Notes Tree */}
      <aside className={`${vaultMode === 'notes' ? 'w-64' : 'w-56'} shrink-0 desk-card rounded-2xl p-3 flex flex-col gap-3 overflow-hidden text-xs transition-all duration-200`}>
        {/* Premium Segmented Workspace Switcher */}
        <div
          className="grid grid-cols-2 gap-1 p-1 rounded-xl border shrink-0"
          style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
        >
          <button
            type="button"
            onClick={() => setVaultMode('files')}
            className="py-1.5 px-2 rounded-lg font-semibold cursor-pointer transition-all flex items-center justify-center gap-1.5"
            style={
              vaultMode === 'files'
                ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)', boxShadow: '0 2px 8px -2px rgba(0,0,0,0.18)' }
                : { color: 'var(--desk-muted)' }
            }
          >
            <FolderOpen className="w-3.5 h-3.5" />
            <span>资料</span>
            <span className="text-[10px] opacity-80 tabular-nums">{files.length}</span>
          </button>
          <button
            type="button"
            onClick={() => setVaultMode('notes')}
            className="py-1.5 px-2 rounded-lg font-semibold cursor-pointer transition-all flex items-center justify-center gap-1.5"
            style={
              vaultMode === 'notes'
                ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)', boxShadow: '0 2px 8px -2px rgba(0,0,0,0.18)' }
                : { color: 'var(--desk-muted)' }
            }
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>知识库</span>
            <span className="text-[10px] opacity-80 tabular-nums">{notes.length}</span>
          </button>
        </div>

        {vaultMode === 'notes' ? (
          /* Knowledge Base Left Navigation */
          <div className="flex-1 min-h-0 flex flex-col gap-2.5 overflow-hidden">
            <button
              type="button"
              onClick={handleCreateKbNote}
              className="w-full py-2 px-3 rounded-xl font-semibold cursor-pointer flex items-center justify-center gap-1.5 shrink-0 transition hover:opacity-90 shadow-sm"
              style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
            >
              <Plus className="w-3.5 h-3.5" /> 新建知识笔记
            </button>

            <div
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border shrink-0"
              style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
            >
              <Search className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--desk-muted)' }} />
              <input
                value={noteSearch}
                onChange={(e) => setNoteSearch(e.target.value)}
                placeholder="检索标题或笔记正文..."
                className="flex-1 min-w-0 bg-transparent outline-none text-[11px]"
              />
              {noteSearch && (
                <button type="button" onClick={() => setNoteSearch('')} className="cursor-pointer opacity-60 hover:opacity-100">
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            {/* Folder Filter Chips */}
            <div className="flex flex-wrap gap-1 shrink-0 max-h-20 overflow-y-auto desk-scrollbar">
              {noteFolders.map(([fname, cnt]) => {
                const active = (selectedNoteFolder || '全部') === fname;
                return (
                  <button
                    key={fname}
                    type="button"
                    onClick={() => onSelectNoteFolder?.(fname)}
                    className="px-2 py-0.5 rounded-lg text-[10px] border cursor-pointer transition"
                    style={
                      active
                        ? { backgroundColor: 'var(--desk-accent-soft)', borderColor: 'var(--desk-accent)', color: 'var(--desk-accent-strong)', fontWeight: 600 }
                        : { backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-muted)' }
                    }
                  >
                    {fname} <span className="opacity-70">{cnt}</span>
                  </button>
                );
              })}
            </div>

            {/* Note Cards List */}
            <div className="flex-1 min-h-0 overflow-y-auto desk-scrollbar space-y-1.5 pr-0.5 border-t pt-2" style={{ borderColor: 'var(--desk-border)' }}>
              {filteredNotes.length === 0 ? (
                <div className="py-10 text-center text-[11px] space-y-1" style={{ color: 'var(--desk-muted)' }}>
                  <div className="text-xl opacity-60">📝</div>
                  <div>暂无匹配的知识笔记</div>
                </div>
              ) : (
                filteredNotes.map((n) => {
                  const selected = activeNote?.id === n.id;
                  const snippet = String(n.content || '').replace(/[#>*`$\-\[\]]/g, '').replace(/\s+/g, ' ').trim().slice(0, 48);
                  return (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => setActiveNoteId(n.id)}
                      className="w-full text-left p-2.5 rounded-xl border transition-all cursor-pointer space-y-1 relative overflow-hidden"
                      style={{
                        backgroundColor: selected ? 'var(--desk-accent-soft)' : 'var(--desk-card-soft)',
                        borderColor: selected ? 'var(--desk-accent)' : 'var(--desk-border)',
                      }}
                    >
                      {selected && (
                        <span className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full" style={{ backgroundColor: 'var(--desk-accent)' }} />
                      )}
                      <div className="font-semibold text-xs truncate pl-1" style={{ color: selected ? 'var(--desk-accent-strong)' : 'var(--desk-text)' }}>
                        {n.title}
                      </div>
                      {snippet && (
                        <div className="text-[10px] truncate pl-1 opacity-75" style={{ color: 'var(--desk-muted)' }}>
                          {snippet}
                        </div>
                      )}
                      <div className="flex items-center justify-between text-[10px] pl-1 pt-0.5" style={{ color: 'var(--desk-muted)' }}>
                        <span className="px-1.5 py-0.2 rounded bg-black/5">{n.folder || '未分类'}</span>
                        <span className="tabular-nums">{String(n.updated_at || '').slice(0, 10)}</span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        ) : (
        <>
        <div className="space-y-1 shrink-0">
          <button
            type="button"
            onClick={() => { setNavMode('all'); setActiveFolderId(0); setActiveTag(''); setFullPreviewFile(null); }}
            onDragOver={(e) => { e.preventDefault(); setDropFolderId(0); }}
            onDragLeave={() => setDropFolderId(null)}
            onDrop={(e) => { e.preventDefault(); handleDropFileOnFolder(0); }}
            className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl cursor-pointer transition"
            style={navMode === 'all' && !activeTag ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)', fontWeight: 600 } : { color: 'var(--desk-text)' }}
          >
            <span className="flex items-center gap-2"><FolderOpen className="w-3.5 h-3.5" /> 全部资料</span>
            <span className="text-[11px] tabular-nums opacity-80">{files.length}</span>
          </button>
          <button
            type="button"
            onClick={() => { setNavMode('starred'); setActiveTag(''); setFullPreviewFile(null); }}
            className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl cursor-pointer transition"
            style={navMode === 'starred' ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)', fontWeight: 600 } : { color: 'var(--desk-text)' }}
          >
            <span className="flex items-center gap-2"><Star className="w-3.5 h-3.5" /> 星标收藏</span>
            <span className="text-[11px] tabular-nums opacity-80">{files.filter((f) => f.is_starred).length}</span>
          </button>
          <button
            type="button"
            onClick={() => { setNavMode('trash'); setActiveTag(''); setSelectedIds([]); setFullPreviewFile(null); }}
            className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl cursor-pointer transition"
            style={navMode === 'trash' ? { backgroundColor: 'var(--desk-danger-bg)', color: 'var(--desk-danger-text)', fontWeight: 600 } : { color: 'var(--desk-muted)' }}
          >
            <span className="flex items-center gap-2"><Trash2 className="w-3.5 h-3.5" /> 回收站</span>
            <span className="text-[11px] tabular-nums">{trashedFiles.length}</span>
          </button>
        </div>

        {/* Custom Groups (#Custom) */}
        <div className="pt-2 border-t space-y-1.5 shrink-0" style={{ borderColor: 'var(--desk-border)' }}>
          <div className="flex items-center justify-between px-1">
            <span className="font-semibold text-[11px]" style={{ color: 'var(--desk-muted)' }}>自定义分组</span>
            <button
              type="button"
              onClick={() => setNewGroupOpen((v) => !v)}
              className="p-0.5 rounded-lg hover:opacity-80 cursor-pointer"
              style={{ color: 'var(--desk-accent-strong)' }}
              title="新建自定义分组"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
          {newGroupOpen && (
            <form onSubmit={handleAddCustomGroup} className="flex items-center gap-1 px-1">
              <input
                autoFocus
                value={newGroupName}
                onChange={(e) => setNewGroupName(e.target.value)}
                placeholder="输入分组名..."
                className="flex-1 min-w-0 px-2 py-1 rounded-lg border bg-transparent text-[11px] outline-none"
                style={{ borderColor: 'var(--desk-border)' }}
              />
              <button type="submit" className="px-1.5 py-1 rounded-lg text-[10px] font-semibold cursor-pointer" style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}>加</button>
            </form>
          )}
          <div className="flex flex-wrap gap-1 px-1 max-h-20 overflow-y-auto desk-scrollbar">
            <button
              type="button"
              onClick={() => setModuleFilter('all')}
              className="px-2 py-0.5 rounded-lg text-[10px] border cursor-pointer"
              style={moduleFilter === 'all' ? { backgroundColor: 'var(--desk-accent)', borderColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)', fontWeight: 600 } : { backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-muted)' }}
            >
              全部分组
            </button>
            {customGroups.map((g) => (
              <div
                key={g}
                className="group inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] border"
                style={moduleFilter === g ? { backgroundColor: 'var(--desk-accent-soft)', borderColor: 'var(--desk-accent)', color: 'var(--desk-accent-strong)', fontWeight: 600 } : { backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
              >
                <button type="button" onClick={() => setModuleFilter(moduleFilter === g ? 'all' : g)} className="cursor-pointer">
                  {g}
                </button>
                <button type="button" onClick={() => handleDeleteCustomGroup(g)} className="opacity-0 group-hover:opacity-100 hover:text-red-500 cursor-pointer" title="移除分组">
                  <X className="w-2.5 h-2.5" />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Custom Folders Tree (#1) */}
        <div className="flex-1 min-h-0 flex flex-col gap-1.5 overflow-hidden border-t pt-2.5" style={{ borderColor: 'var(--desk-border)' }}>
          <div className="flex items-center justify-between px-1 shrink-0">
            <span className="font-semibold text-[11px]" style={{ color: 'var(--desk-muted)' }}>自定义文件夹</span>
            <button
              type="button"
              onClick={() => setNewFolderOpen((v) => !v)}
              className="p-1 rounded-lg hover:opacity-80 cursor-pointer"
              style={{ color: 'var(--desk-accent-strong)' }}
              title="新建文件夹"
            >
              <FolderPlus className="w-3.5 h-3.5" />
            </button>
          </div>

          {newFolderOpen && (
            <form onSubmit={handleCreateFolder} className="flex items-center gap-1 px-1 shrink-0">
              <select value={newFolderIcon} onChange={(e) => setNewFolderIcon(e.target.value)} className="px-1 py-1 rounded-lg border bg-transparent text-[11px]" style={{ borderColor: 'var(--desk-border)' }}>
                {['📁', '📄', '🎓', '💼', '🏆', '📸', '📦'].map((ic) => <option key={ic} value={ic}>{ic}</option>)}
              </select>
              <input
                autoFocus
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                placeholder="文件夹名..."
                className="flex-1 min-w-0 px-2 py-1 rounded-lg border bg-transparent text-[11px] outline-none"
                style={{ borderColor: 'var(--desk-border)' }}
              />
              <button type="submit" className="px-1.5 py-1 rounded-lg text-[10px] font-semibold cursor-pointer" style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}>加</button>
            </form>
          )}

          <div className="flex-1 min-h-0 overflow-y-auto desk-scrollbar space-y-1">
            {fileFolders.length === 0 ? (
              <div className="text-[11px] px-2 py-2" style={{ color: 'var(--desk-muted)' }}>暂无文件夹，点右上角新建</div>
            ) : (
              fileFolders.map((fl) => {
                const active = navMode === 'folder' && activeFolderId === fl.id;
                const isDrop = dropFolderId === fl.id;
                const cnt = files.filter((f) => Number(f.folder_id || 0) === fl.id).length;
                return (
                  <div
                    key={fl.id}
                    onDragOver={(e) => { e.preventDefault(); setDropFolderId(fl.id); }}
                    onDragLeave={() => setDropFolderId(null)}
                    onDrop={(e) => { e.preventDefault(); handleDropFileOnFolder(fl.id); }}
                    className="group flex items-center justify-between px-2 py-1.5 rounded-xl transition"
                    style={
                      isDrop
                        ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }
                        : active
                          ? { backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)', fontWeight: 600 }
                          : undefined
                    }
                  >
                    <button
                      type="button"
                      onClick={() => { setNavMode('folder'); setActiveFolderId(fl.id); setActiveTag(''); setFullPreviewFile(null); }}
                      className="flex-1 min-w-0 flex items-center gap-1.5 text-left cursor-pointer"
                    >
                      <span>{fl.icon}</span>
                      <span className="truncate">{fl.name}</span>
                    </button>
                    <span className="text-[10px] tabular-nums opacity-70 mr-1">{cnt}</span>
                    <button
                      type="button"
                      onClick={async () => {
                        await api.deleteFileFolder(fl.id);
                        if (activeFolderId === fl.id) { setNavMode('all'); setActiveFolderId(0); }
                        onRefreshAll?.();
                      }}
                      className="opacity-0 group-hover:opacity-100 hover:text-red-500 cursor-pointer"
                      title="删除文件夹（文件保留）"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                );
              })
            )}

            {/* Multi-Tags Cloud (#2) */}
            {allTags.length > 0 && (
              <div className="pt-2.5 mt-2 border-t space-y-1.5" style={{ borderColor: 'var(--desk-border)' }}>
                <div className="text-[11px] font-semibold px-1 flex items-center gap-1" style={{ color: 'var(--desk-muted)' }}>
                  <Tag className="w-3 h-3" /> 标签筛选
                </div>
                <div className="flex flex-wrap gap-1 px-1">
                  {allTags.map(([tg, cnt]) => {
                    const active = activeTag === tg;
                    return (
                      <button
                        key={tg}
                        type="button"
                        onClick={() => { setActiveTag(active ? '' : tg); if (navMode === 'trash') setNavMode('all'); }}
                        className="px-2 py-0.5 rounded-lg text-[10px] border cursor-pointer"
                        style={
                          active
                            ? { backgroundColor: 'var(--desk-accent)', borderColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)', fontWeight: 600 }
                            : { backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }
                        }
                      >
                        #{tg} <span className="opacity-70">{cnt}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Storage Maintenance Tools (#16, #17) */}
        <div className="pt-2 border-t space-y-1.5 shrink-0" style={{ borderColor: 'var(--desk-border)' }}>
          <button
            type="button"
            onClick={openDuplicatesScanner}
            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-xl border cursor-pointer hover:opacity-85 text-[11px]"
            style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
          >
            <CopyCheck className="w-3.5 h-3.5" style={{ color: 'var(--desk-accent-strong)' }} />
            <span>重复文件扫描去重</span>
          </button>
          <button
            type="button"
            onClick={openStorageAnalytics}
            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-xl border cursor-pointer hover:opacity-85 text-[11px]"
            style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
          >
            <HardDrive className="w-3.5 h-3.5" style={{ color: 'var(--desk-accent-strong)' }} />
            <span>存储空间可视化分析</span>
          </button>
        </div>
        </>
        )}
      </aside>

      {vaultMode === 'notes' ? (
        /* Full-Width Knowledge Base Markdown + LaTeX Studio */
        <div className="flex-1 min-w-0 desk-card rounded-2xl flex flex-col overflow-hidden">
          {!activeNote ? (
            <div className="flex-1 flex flex-col items-center justify-center gap-3 p-8 text-xs" style={{ color: 'var(--desk-muted)' }}>
              <div className="w-14 h-14 rounded-2xl flex items-center justify-center text-2xl" style={{ backgroundColor: 'var(--desk-accent-soft)' }}>📘</div>
              <div className="text-sm font-semibold" style={{ color: 'var(--desk-text)' }}>个人知识库 · Markdown & LaTeX 工作室</div>
              <div>选择左侧笔记开始阅读编辑，或点击左上角「新建知识笔记」</div>
              <button
                type="button"
                onClick={handleCreateKbNote}
                className="mt-1 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
              >
                <Plus className="w-4 h-4" /> 新建第一篇笔记
              </button>
            </div>
          ) : (
            <>
              {/* Studio Header */}
              <div className="px-4 py-3 border-b flex flex-wrap items-center justify-between gap-2.5 shrink-0" style={{ borderColor: 'var(--desk-border)' }}>
                <div className="flex items-center gap-2 flex-1 min-w-[220px]">
                  <input
                    type="text"
                    value={noteFolderDraft}
                    onChange={(e) => setNoteFolderDraft(e.target.value)}
                    className="w-24 px-2.5 py-1 rounded-xl border text-[11px] font-medium outline-none text-center"
                    style={{ backgroundColor: 'var(--desk-accent-soft)', borderColor: 'var(--desk-accent)', color: 'var(--desk-accent-strong)' }}
                    placeholder="目录"
                    title="笔记所属目录"
                  />
                  <input
                    type="text"
                    value={noteTitleDraft}
                    onChange={(e) => setNoteTitleDraft(e.target.value)}
                    className="flex-1 px-2 py-1 rounded-xl bg-transparent text-base font-bold outline-none min-w-0"
                    style={{ color: 'var(--desk-text)' }}
                    placeholder="输入笔记标题..."
                  />
                </div>

                <div className="flex items-center gap-2 shrink-0 text-xs">
                  <span className="hidden xl:inline text-[11px] tabular-nums px-2 py-0.5 rounded-lg" style={{ color: 'var(--desk-muted)', backgroundColor: 'var(--desk-card-soft)' }}>
                    {noteWordCount} 字 · 约 {Math.max(1, Math.ceil(noteWordCount / 350))} 分钟阅读
                  </span>
                  <div className="inline-flex rounded-xl border p-0.5 text-[11px]" style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card-soft)' }}>
                    {[
                      { id: 'edit', label: '写作' },
                      { id: 'split', label: '双栏' },
                      { id: 'preview', label: '阅读' },
                    ].map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setNoteEditMode(m.id)}
                        className="px-2.5 py-1 rounded-lg cursor-pointer transition"
                        style={
                          noteEditMode === m.id
                            ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)', fontWeight: 600 }
                            : { color: 'var(--desk-muted)' }
                        }
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={handleSaveKbNote}
                    disabled={noteSaving}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-semibold cursor-pointer relative"
                    style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
                    title="Ctrl+S 快速保存至本地 .md"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{noteSaving ? '保存中...' : '保存 .md'}</span>
                    {noteIsDirty && <span className="w-1.5 h-1.5 rounded-full bg-amber-300" title="有未保存修改" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteNote?.(activeNote.id)}
                    className="p-1.5 rounded-xl border cursor-pointer hover:opacity-80"
                    style={{ borderColor: 'var(--desk-border)', color: 'var(--desk-danger-text)', backgroundColor: 'var(--desk-danger-bg)' }}
                    title="删除此笔记"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Quick Markdown Toolbar (shown in edit/split mode) */}
              {noteEditMode !== 'preview' && (
                <div className="px-4 py-1.5 border-b flex items-center justify-between gap-2 shrink-0 text-[11px]" style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card-soft)' }}>
                  <div className="flex items-center gap-1 flex-wrap">
                    {[
                      { label: 'H2 标题', fn: () => insertNoteSnippet('\n## ', '') },
                      { label: '加粗', fn: () => insertNoteSnippet('**', '**') },
                      { label: '引用', fn: () => insertNoteSnippet('\n> ', '') },
                      { label: '待办', fn: () => insertNoteSnippet('\n- [ ] ', '') },
                      { label: '代码块', fn: () => insertNoteSnippet('\n```\n', '\n```\n') },
                      { label: 'LaTeX 公式', fn: () => insertNoteSnippet('\n$$\n', '\n$$\n') },
                    ].map((tool) => (
                      <button
                        key={tool.label}
                        type="button"
                        onClick={tool.fn}
                        className="px-2 py-0.5 rounded-lg border cursor-pointer hover:opacity-85 transition"
                        style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                      >
                        {tool.label}
                      </button>
                    ))}
                  </div>
                  <span className="text-[10px] hidden sm:inline" style={{ color: 'var(--desk-muted)' }}>输入 / 呼出斜杠命令 · Ctrl+S 保存</span>
                </div>
              )}

              {/* Editor & Live Preview Canvas (#21 Slash Command Menu) */}
              <div className={`flex-1 min-h-0 grid overflow-hidden relative ${noteEditMode === 'split' ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'}`}>
                {(noteEditMode === 'edit' || noteEditMode === 'split') && (
                  <div className="relative h-full min-h-0 flex flex-col">
                    <textarea
                      ref={noteTextareaRef}
                      value={noteContentDraft}
                      onChange={(e) => {
                        const val = e.target.value;
                        setNoteContentDraft(val);
                        const pos = e.target.selectionStart || 0;
                        const chBefore = val[pos - 1];
                        const chPrev = pos >= 2 ? val[pos - 2] : '\n';
                        if (chBefore === '/' && (chPrev === '\n' || chPrev === ' ' || pos === 1)) {
                          setSlashOpen(true);
                          setSlashIdx(0);
                        } else if (slashOpen) {
                          setSlashOpen(false);
                        }
                      }}
                      onKeyDown={(e) => {
                        if (slashOpen) {
                          if (e.key === 'ArrowDown') { e.preventDefault(); setSlashIdx((i) => (i + 1) % SLASH_COMMANDS.length); return; }
                          if (e.key === 'ArrowUp') { e.preventDefault(); setSlashIdx((i) => (i - 1 + SLASH_COMMANDS.length) % SLASH_COMMANDS.length); return; }
                          if (e.key === 'Enter') { e.preventDefault(); applySlashCommand(SLASH_COMMANDS[slashIdx]); return; }
                          if (e.key === 'Escape') { e.preventDefault(); setSlashOpen(false); return; }
                        }
                        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
                          e.preventDefault();
                          handleSaveKbNote();
                        }
                      }}
                      placeholder="使用 Markdown 自由书写... 输入 / 快速插入表格/公式/流程图，按 Ctrl+S 即时保存 .md"
                      className="w-full h-full p-5 text-[13px] font-mono leading-7 outline-none resize-none overflow-y-auto desk-scrollbar border-b md:border-b-0 md:border-r"
                      style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                    />
                    {slashOpen && (
                      <div
                        className="absolute left-5 bottom-4 z-30 w-64 desk-card rounded-2xl p-1.5 shadow-2xl border text-xs space-y-0.5 view-enter"
                        style={{ borderColor: 'var(--desk-border-strong)' }}
                      >
                        <div className="px-2 py-1 text-[10px] font-bold flex items-center justify-between" style={{ color: 'var(--desk-muted)' }}>
                          <span>/ 斜杠快捷插入</span>
                          <span>↑↓ Enter</span>
                        </div>
                        {SLASH_COMMANDS.map((cmd, idx) => (
                          <button
                            key={cmd.label}
                            type="button"
                            onMouseDown={(e) => { e.preventDefault(); applySlashCommand(cmd); }}
                            onMouseEnter={() => setSlashIdx(idx)}
                            className="w-full text-left px-2.5 py-1.5 rounded-xl cursor-pointer transition font-medium"
                            style={
                              idx === slashIdx
                                ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }
                                : { color: 'var(--desk-text)' }
                            }
                          >
                            {cmd.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
                {(noteEditMode === 'preview' || noteEditMode === 'split') && (
                  <div
                    className={`h-full overflow-y-auto desk-scrollbar md-preview ${noteEditMode === 'preview' ? 'px-10 py-6 max-w-4xl mx-auto w-full' : 'p-5'}`}
                    style={{ backgroundColor: 'var(--desk-card-soft)', color: 'var(--desk-text)' }}
                    onClick={(e) => {
                      const bookLink = e.target.closest?.('a[href^="mossdesk://book/"]');
                      if (bookLink) {
                        e.preventDefault();
                        try {
                          const href = bookLink.getAttribute('href') || '';
                          const m = href.match(/^mossdesk:\/\/book\/(\d+)(?:\?(.*))?$/);
                          if (m) {
                            const params = new URLSearchParams(m[2] || '');
                            onOpenBookBacklink?.({
                              bookId: Number(m[1]),
                              ratio: Number(params.get('ratio') || 0),
                              page: Number(params.get('page') || 0),
                              chapter: Number(params.get('chapter') || 0),
                            });
                          }
                        } catch { /* ignore */ }
                        return;
                      }
                      const courseLink = e.target.closest?.('a[href^="mossdesk://course/"]');
                      if (courseLink) {
                        e.preventDefault();
                        try {
                          const href = courseLink.getAttribute('href') || '';
                          const m = href.match(/^mossdesk:\/\/course\/(\d+)(?:\?(.*))?$/);
                          if (m) {
                            const params = new URLSearchParams(m[2] || '');
                            onOpenCourseBacklink?.({
                              courseId: Number(m[1]),
                              ep: Number(params.get('ep') || 1),
                              sec: Number(params.get('sec') || 0),
                            });
                          }
                        } catch { /* ignore */ }
                      }
                    }}
                    dangerouslySetInnerHTML={{ __html: renderedNoteHtml }}
                  />
                )}
              </div>

              {/* Studio Footer Status Bar */}
              <div className="px-4 py-1.5 border-t flex items-center justify-between text-[10px] shrink-0" style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card-soft)', color: 'var(--desk-muted)' }}>
                <span className="truncate">同步落盘：<code className="font-mono">{activeNote.rel_path || 'data/notes/...'}</code></span>
                <span className="shrink-0">更新于 {String(activeNote.updated_at || '').replace('T', ' ').slice(0, 16)}</span>
              </div>
            </>
          )}
        </div>
      ) : (
      <>
      {/* Center Pane: Toolbar, Filters, Batch Bar, File Grid/List */}
      <div
        onDragOver={(e) => { if (e.dataTransfer?.types?.includes('Files')) { e.preventDefault(); setDraggingUpload(true); } }}
        onDragLeave={() => setDraggingUpload(false)}
        onDrop={handleDropUpload}
        className="flex-1 min-w-0 desk-card rounded-2xl p-3 flex flex-col gap-2.5 overflow-hidden relative"
        style={draggingUpload ? { borderColor: 'var(--desk-accent)', boxShadow: '0 0 0 2px var(--desk-accent-soft)' } : undefined}
      >
        <input
          ref={inputRef}
          type="file"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.length) onUploadFiles(e.target.files, uploadModule, navMode === 'folder' ? activeFolderId : 0);
            e.target.value = '';
          }}
        />

        {/* Center Pane Content: Inline Full-Pane Preview OR File List */}
        {fullPreviewFile ? (
          <div className="flex-1 min-h-0 flex flex-col gap-2.5 overflow-hidden">
            {/* Inline Preview Header */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b shrink-0 text-xs" style={{ borderColor: 'var(--desk-border)' }}>
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={() => setFullPreviewFile(null)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl font-semibold cursor-pointer shrink-0"
                  style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
                >
                  <ChevronLeft className="w-3.5 h-3.5" /> 返回列表
                </button>
                {renderIcon(fullPreviewFile)}
                <span className="font-bold text-sm truncate">{fullPreviewFile.original_name}</span>
                <span className="px-2 py-0.5 rounded-full text-[11px] border shrink-0 hidden sm:inline" style={{ borderColor: 'var(--desk-border)', color: 'var(--desk-muted)' }}>
                  {fullPreviewFile.module || '未分组'} · {formatBytes(fullPreviewFile.size_bytes)}
                </span>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {getFileKind(fullPreviewFile) === 'image' && (
                  <>
                    <button type="button" onClick={() => setLbZoom((z) => Math.min(4, z + 0.25))} className="p-1.5 rounded-xl border cursor-pointer" style={{ borderColor: 'var(--desk-border)' }} title="放大"><ZoomIn className="w-3.5 h-3.5" /></button>
                    <button type="button" onClick={() => setLbZoom((z) => Math.max(0.4, z - 0.25))} className="p-1.5 rounded-xl border cursor-pointer" style={{ borderColor: 'var(--desk-border)' }} title="缩小"><ZoomOut className="w-3.5 h-3.5" /></button>
                    <button type="button" onClick={() => setLbRotate((r) => (r + 90) % 360)} className="p-1.5 rounded-xl border cursor-pointer" style={{ borderColor: 'var(--desk-border)' }} title="旋转90°"><RotateCw className="w-3.5 h-3.5" /></button>
                  </>
                )}
                {getFileKind(fullPreviewFile) === 'text' && (
                  <button
                    type="button"
                    onClick={() => setFullRawTextMode((v) => !v)}
                    className="px-2.5 py-1 rounded-xl border cursor-pointer"
                    style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card-soft)' }}
                  >
                    {fullRawTextMode ? '渲染视图' : '纯文本'}
                  </button>
                )}
                {window.mossDesktop?.isDesktop && (
                  <button
                    type="button"
                    onClick={() => window.mossDesktop.openRelFile(fullPreviewFile.rel_path)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border cursor-pointer"
                    style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card-soft)' }}
                  >
                    <ExternalLink className="w-3 h-3" /> 默认软件打开
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setInspectorTab('chat')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border cursor-pointer font-semibold"
                  style={{ borderColor: 'var(--desk-accent)', backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}
                  title="针对当前文件向 AI 提问"
                >
                  <MessageSquare className="w-3 h-3" /> 问 AI
                </button>
                <button
                  type="button"
                  disabled={extractingNoteId === fullPreviewFile.id}
                  onClick={() => handleExtractToKbNote(fullPreviewFile)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border cursor-pointer disabled:opacity-50"
                  style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card-soft)' }}
                  title="提炼为知识库 Markdown 笔记"
                >
                  <BookOpen className="w-3 h-3" /> {extractingNoteId === fullPreviewFile.id ? '提炼中...' : '提炼笔记'}
                </button>
                <a
                  href={`/api/files/${fullPreviewFile.id}/content?download=1`}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border"
                  style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card-soft)' }}
                >
                  <Download className="w-3 h-3" /> 下载
                </a>
              </div>
            </div>

            {/* Inline Preview Body (Stays right inside the center box!) */}
            <div className="flex-1 min-h-0 rounded-xl border overflow-hidden flex flex-col" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
              {(() => {
                const kind = getFileKind(fullPreviewFile);
                const contentUrl = `/api/files/${fullPreviewFile.id}/content`;
                if (kind === 'image') {
                  return (
                    <div
                      className="flex-1 flex items-center justify-center relative overflow-hidden bg-black/5 p-3"
                      onWheel={(e) => setLbZoom((z) => Math.max(0.4, Math.min(4, z + (e.deltaY < 0 ? 0.15 : -0.15))))}
                    >
                      {imageList.length > 1 && (
                        <button
                          type="button"
                          onClick={() => {
                            const idx = imageList.findIndex((x) => x.id === fullPreviewFile.id);
                            openFullPreview(imageList[(idx - 1 + imageList.length) % imageList.length]);
                          }}
                          className="absolute left-3 p-2 rounded-full bg-black/45 text-white hover:bg-black/65 cursor-pointer z-10"
                        >
                          <ChevronLeft className="w-4 h-4" />
                        </button>
                      )}
                      <img
                        src={contentUrl}
                        alt={fullPreviewFile.original_name}
                        style={{ transform: `scale(${lbZoom}) rotate(${lbRotate}deg)`, transition: 'transform 0.15s ease' }}
                        className="max-h-full max-w-full object-contain select-none"
                      />
                      {imageList.length > 1 && (
                        <button
                          type="button"
                          onClick={() => {
                            const idx = imageList.findIndex((x) => x.id === fullPreviewFile.id);
                            openFullPreview(imageList[(idx + 1) % imageList.length]);
                          }}
                          className="absolute right-3 p-2 rounded-full bg-black/45 text-white hover:bg-black/65 cursor-pointer z-10"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  );
                }
                if (kind === 'pdf') {
                  return <iframe src={contentUrl} title={fullPreviewFile.original_name} className="w-full h-full border-0" />;
                }
                if (kind === 'video') {
                  return (
                    <div className="flex-1 flex flex-col items-center justify-center p-4 bg-black/90">
                      <video src={contentUrl} controls className="max-h-full max-w-full rounded-xl" />
                    </div>
                  );
                }
                if (kind === 'audio') {
                  return (
                    <div className="flex-1 flex flex-col items-center justify-center p-6 gap-4">
                      <Music className="w-14 h-14 opacity-60" style={{ color: 'var(--desk-accent-strong)' }} />
                      <div className="text-sm font-bold">{fullPreviewFile.original_name}</div>
                      <audio src={contentUrl} controls className="w-full max-w-lg" />
                    </div>
                  );
                }
                if (kind === 'office') {
                  if (fullOfficeLoading) return <div className="flex-1 flex items-center justify-center text-xs" style={{ color: 'var(--desk-muted)' }}>正在离线解析办公文档...</div>;
                  if (fullOfficePreview?.error) return <div className="p-5 text-xs text-red-500">{fullOfficePreview.error}</div>;
                  if (fullOfficePreview?.kind === 'docx') {
                    return (
                      <div className="flex-1 overflow-y-auto desk-scrollbar p-5">
                        <div className="max-w-3xl mx-auto desk-card rounded-2xl p-6 space-y-2.5 text-sm leading-relaxed">
                          {fullOfficePreview.paragraphs.map((p, idx) => (
                            <p key={idx} className={p.isHeading ? 'font-bold text-base pt-2' : ''}>{p.text}</p>
                          ))}
                        </div>
                      </div>
                    );
                  }
                  if (fullOfficePreview?.kind === 'spreadsheet') {
                    const sheet = fullOfficePreview.sheets[fullOfficeSheetIdx] || fullOfficePreview.sheets[0];
                    return (
                      <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
                        {fullOfficePreview.sheets.length > 1 && (
                          <div className="flex gap-1.5 px-3 py-2 border-b overflow-x-auto shrink-0" style={{ borderColor: 'var(--desk-border)' }}>
                            {fullOfficePreview.sheets.map((sh, i) => (
                              <button
                                key={sh.name}
                                type="button"
                                onClick={() => setFullOfficeSheetIdx(i)}
                                className="px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer shrink-0"
                                style={fullOfficeSheetIdx === i ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' } : { backgroundColor: 'var(--desk-card)' }}
                              >
                                {sh.name}
                              </button>
                            ))}
                          </div>
                        )}
                        <div className="flex-1 overflow-auto desk-scrollbar p-2.5">
                          <table className="w-full text-xs border-collapse" style={{ backgroundColor: 'var(--desk-card)' }}>
                            <tbody>
                              {(sheet?.rows || []).map((row, ri) => (
                                <tr key={ri} style={{ backgroundColor: ri === 0 ? 'var(--desk-accent-soft)' : 'transparent' }}>
                                  {row.map((cell, ci) => (
                                    <td key={ci} className={`px-2.5 py-1.5 border whitespace-nowrap ${ri === 0 ? 'font-bold' : ''}`} style={{ borderColor: 'var(--desk-border)' }}>
                                      {cell}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    );
                  }
                }
                if (kind === 'code') {
                  let html = '';
                  const src = fullPreviewFile.extracted_text || '';
                  try {
                    const ext = getExt(fullPreviewFile.original_name);
                    html = hljs.getLanguage(ext) ? hljs.highlight(src, { language: ext }).value : hljs.highlightAuto(src).value;
                  } catch { html = ''; }
                  return (
                    <div className="flex-1 overflow-auto desk-scrollbar p-4">
                      <pre className="desk-card rounded-2xl p-4 text-xs font-mono leading-relaxed m-0 overflow-x-auto">
                        <code dangerouslySetInnerHTML={{ __html: html || src.replace(/</g, '&lt;') }} />
                      </pre>
                    </div>
                  );
                }
                if (kind === 'text' && !fullRawTextMode && looksLikeMarkdownOrLatex(fullPreviewFile.original_name, fullPreviewFile.extracted_text)) {
                  const rendered = renderMarkdownWithLatex(fullPreviewFile.extracted_text || '').html;
                  return (
                    <div className="flex-1 overflow-y-auto desk-scrollbar p-5">
                      <div className="max-w-3xl mx-auto desk-card rounded-2xl p-6 prose prose-sm max-w-none" dangerouslySetInnerHTML={{ __html: rendered }} />
                    </div>
                  );
                }
                if (getExt(fullPreviewFile.original_name) === 'zip') {
                  if (zipLoading) return <div className="flex-1 flex items-center justify-center text-xs" style={{ color: 'var(--desk-muted)' }}>正在解析 ZIP 压缩包目录...</div>;
                  if (zipPreview?.error) return <div className="flex-1 flex items-center justify-center text-xs text-red-500">{zipPreview.error}</div>;
                  if (zipPreview?.entries) {
                    return (
                      <div className="flex-1 overflow-y-auto desk-scrollbar p-4 space-y-2 text-xs">
                        <div className="flex items-center justify-between px-3 py-2 rounded-xl border" style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)' }}>
                          <span className="font-semibold">📦 共 {zipPreview.totalFiles} 个文件 · {zipPreview.totalDirs} 个目录</span>
                          <span className="tabular-nums" style={{ color: 'var(--desk-muted)' }}>解压后约 {formatBytes(zipPreview.totalUncompressed)}</span>
                        </div>
                        <div className="desk-card rounded-xl divide-y overflow-hidden" style={{ borderColor: 'var(--desk-border)' }}>
                          {zipPreview.entries.map((en) => (
                            <div key={en.name} className="px-3 py-1.5 flex items-center justify-between gap-2 text-[11px]" style={{ borderColor: 'var(--desk-border)' }}>
                              <span className="truncate font-mono">{en.isDir ? '📁 ' : '📄 '}{en.name}</span>
                              {!en.isDir && <span className="tabular-nums shrink-0" style={{ color: 'var(--desk-muted)' }}>{formatBytes(en.size)}</span>}
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  }
                }
                if (fullPreviewFile.extracted_text) {
                  return (
                    <div className="flex-1 overflow-y-auto desk-scrollbar p-5">
                      <pre className="max-w-3xl mx-auto desk-card rounded-2xl p-5 text-xs font-mono whitespace-pre-wrap leading-relaxed">{fullPreviewFile.extracted_text}</pre>
                    </div>
                  );
                }
                return (
                  <div className="flex-1 flex flex-col items-center justify-center gap-2 text-xs" style={{ color: 'var(--desk-muted)' }}>
                    <div>此格式暂不支持内置渲染，可点击右上角「默认软件打开」或「下载」。</div>
                  </div>
                );
              })()}
            </div>
          </div>
        ) : (
        <>
        {/* Row 1: Search, Upload, View Switcher, Sort */}
        <div className="flex flex-wrap items-center justify-between gap-2 shrink-0 text-xs">
          <div className="relative flex-1 min-w-[180px] max-w-sm">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2" style={{ color: 'var(--desk-muted)' }} />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="全文检索文件名、正文、摘要或标签..."
              className="w-full pl-8 pr-3 py-1.5 rounded-xl border text-xs outline-none"
              style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <select
              value={moduleFilter}
              onChange={(e) => setModuleFilter(e.target.value)}
              className="px-2 py-1.5 rounded-xl border text-[11px] bg-transparent outline-none cursor-pointer"
              style={{ borderColor: 'var(--desk-border)' }}
            >
              <option value="all">全部分组</option>
              {moduleOptions.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="px-2 py-1.5 rounded-xl border text-[11px] bg-transparent outline-none cursor-pointer"
              style={{ borderColor: 'var(--desk-border)' }}
            >
              <option value="newest">最新上传</option>
              <option value="opened">最近打开</option>
              <option value="size">文件大小</option>
              <option value="name">名称排序</option>
            </select>

            <div className="inline-flex p-0.5 rounded-xl border" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
              <button type="button" onClick={() => setViewLayout('grid')} className="p-1 rounded-lg cursor-pointer" style={viewLayout === 'grid' ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' } : { color: 'var(--desk-muted)' }} title="网格缩略图视图">
                <LayoutGrid className="w-3.5 h-3.5" />
              </button>
              <button type="button" onClick={() => setViewLayout('list')} className="p-1 rounded-lg cursor-pointer" style={viewLayout === 'list' ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' } : { color: 'var(--desk-muted)' }} title="高密度列表视图">
                <List className="w-3.5 h-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => { setBatchMode((v) => !v); setSelectedIds([]); }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-[11px] font-medium cursor-pointer"
              style={batchMode ? { backgroundColor: 'var(--desk-accent-soft)', borderColor: 'var(--desk-accent)', color: 'var(--desk-accent-strong)' } : { borderColor: 'var(--desk-border)', color: 'var(--desk-muted)' }}
            >
              <CheckSquare className="w-3 h-3" /> {batchMode ? '退出批量' : '批量'}
            </button>

            {navMode === 'trash' ? (
              <button
                type="button"
                disabled={!trashedFiles.length}
                onClick={async () => { await api.emptyFileTrash(); onRefreshAll?.(); onNotify?.('🗑️ 回收站已清空'); }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-[11px] font-semibold cursor-pointer disabled:opacity-40"
                style={{ backgroundColor: 'var(--desk-danger-bg)', color: 'var(--desk-danger-text)' }}
              >
                <Trash2 className="w-3.5 h-3.5" /> 清空回收站
              </button>
            ) : (
              <div className="inline-flex items-center gap-1">
                <select
                  value={uploadModule}
                  onChange={(e) => setUploadModule(e.target.value)}
                  className="px-2 py-1.5 rounded-xl border text-[11px] bg-transparent outline-none cursor-pointer"
                  style={{ borderColor: 'var(--desk-border)' }}
                  title="新上传文件自定义分组"
                >
                  {moduleOptions.map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => inputRef.current?.click()}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                  style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
                >
                  <Upload className="w-3.5 h-3.5" /> {uploading ? '上传中...' : '上传文件'}
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Row 2: Category Tabs */}
        <div className="flex items-center justify-between gap-2 shrink-0 flex-wrap">
          <div className="flex items-center gap-1 flex-wrap text-[11px]">
            {[
              { id: 'all', label: '全部格式' },
              { id: 'pdf', label: 'PDF' },
              { id: 'office', label: 'Word / Excel / CSV' },
              { id: 'image', label: '图片画廊' },
              { id: 'media', label: '音视频' },
              { id: 'code', label: '代码 / 文本' },
              { id: 'ebook', label: '电子书' },
            ].map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setCatFilter(c.id)}
                className="px-2.5 py-1 rounded-xl font-medium cursor-pointer transition"
                style={catFilter === c.id ? { backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)', fontWeight: 600 } : { color: 'var(--desk-muted)' }}
              >
                {c.label}
              </button>
            ))}
          </div>
          <span className="text-[11px]" style={{ color: 'var(--desk-muted)' }}>
            共 {displayedFiles.length} 项 · 支持直接拖文件到此窗口上传
          </span>
        </div>

        {/* Row 3: Batch Action Bar (#14) */}
        {batchMode && (
          <div className="px-2.5 py-1.5 rounded-xl border flex flex-wrap items-center gap-1.5 shrink-0 text-[11px]" style={{ backgroundColor: 'var(--desk-accent-soft)', borderColor: 'var(--desk-accent)' }}>
            <button
              type="button"
              onClick={() => setSelectedIds(selectedIds.length === displayedFiles.length ? [] : displayedFiles.map((f) => f.id))}
              className="px-2 py-0.5 rounded-lg font-semibold cursor-pointer"
              style={{ backgroundColor: 'var(--desk-card)' }}
            >
              {selectedIds.length === displayedFiles.length ? '取消全选' : '全选'}
            </button>
            <span className="font-semibold" style={{ color: 'var(--desk-accent-strong)' }}>已选 {selectedIds.length}</span>
            <div className="flex flex-wrap items-center gap-1 ml-auto">
              {navMode === 'trash' ? (
                <>
                  <button type="button" disabled={!selectedIds.length} onClick={() => runBatch('restore')} className="px-2 py-0.5 rounded-lg font-semibold cursor-pointer disabled:opacity-40" style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}>批量还原</button>
                  <button type="button" disabled={!selectedIds.length} onClick={() => runBatch('permanent_delete')} className="px-2 py-0.5 rounded-lg cursor-pointer disabled:opacity-40" style={{ backgroundColor: 'var(--desk-danger-bg)', color: 'var(--desk-danger-text)' }}>彻底删除</button>
                </>
              ) : (
                <>
                  <select
                    defaultValue=""
                    disabled={!selectedIds.length}
                    onChange={(e) => { if (e.target.value !== '') { runBatch('move_folder', { folder_id: Number(e.target.value) }); e.target.value = ''; } }}
                    className="px-2 py-0.5 rounded-lg border cursor-pointer disabled:opacity-40"
                    style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)' }}
                  >
                    <option value="">移入文件夹...</option>
                    <option value="0">移出文件夹</option>
                    {fileFolders.map((fl) => <option key={fl.id} value={fl.id}>{fl.icon} {fl.name}</option>)}
                  </select>
                  <div className="inline-flex items-center gap-1">
                    <input
                      value={batchTagInput}
                      onChange={(e) => setBatchTagInput(e.target.value)}
                      placeholder="批量打标签"
                      className="w-20 px-1.5 py-0.5 rounded-lg border text-[11px]"
                      style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)' }}
                    />
                    <button
                      type="button"
                      disabled={!selectedIds.length || !batchTagInput.trim()}
                      onClick={() => { runBatch('add_tag', { tag: batchTagInput.trim() }); setBatchTagInput(''); }}
                      className="px-2 py-0.5 rounded-lg border cursor-pointer disabled:opacity-40"
                      style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)' }}
                    >
                      打标
                    </button>
                  </div>
                  <button
                    type="button"
                    disabled={!selectedIds.length}
                    onClick={() => api.downloadBatchFilesZip(selectedIds).catch((err) => onNotify?.(err.message))}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg font-semibold cursor-pointer disabled:opacity-40"
                    style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
                  >
                    <FileArchive className="w-3 h-3" /> 打包 ZIP
                  </button>
                  <button type="button" disabled={!selectedIds.length} onClick={() => runBatch('trash')} className="px-2 py-0.5 rounded-lg cursor-pointer disabled:opacity-40" style={{ backgroundColor: 'var(--desk-danger-bg)', color: 'var(--desk-danger-text)' }}>
                    移入回收站
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        {/* File Grid / List (#5, #8) */}
        <div className="flex-1 min-h-0 overflow-y-auto desk-scrollbar pr-1">
          {displayedFiles.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center text-xs gap-2 py-12" style={{ color: 'var(--desk-muted)' }}>
              <Upload className="w-8 h-8 opacity-40" />
              <div>{navMode === 'trash' ? '回收站空空如也' : '当前条件下暂无文件，可拖入任意 PDF / Office / 图片 / 代码 / 音视频'}</div>
            </div>
          ) : viewLayout === 'grid' ? (
            <div className="space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5">
              {displayedFiles.slice(0, visibleLimit).map((f) => {
                const kind = getFileKind(f);
                const isSelected = selectedFile?.id === f.id;
                const isChecked = selectedIds.includes(f.id);
                const tags = parseTags(f.tags_json);
                return (
                  <div
                    key={f.id}
                    draggable={navMode !== 'trash'}
                    onDragStart={() => setDragFileId(f.id)}
                    onDragEnd={() => { setDragFileId(null); setDropFolderId(null); }}
                    onClick={() => (batchMode ? toggleSelectId(f.id) : handleSelectFile(f))}
                    onDoubleClick={() => { if (!batchMode) openFullPreview(f); }}
                    className="group rounded-2xl border overflow-hidden flex flex-col cursor-pointer transition"
                    style={{
                      backgroundColor: isSelected || isChecked ? 'var(--desk-accent-soft)' : 'var(--desk-card-soft)',
                      borderColor: isSelected || isChecked ? 'var(--desk-accent)' : 'var(--desk-border)',
                    }}
                  >
                    {/* Thumbnail header for Images (#8) */}
                    {kind === 'image' && (
                      <div className="h-28 w-full overflow-hidden bg-black/5 relative">
                        <img
                          src={`/api/files/${f.id}/content`}
                          alt={f.original_name}
                          loading="lazy"
                          decoding="async"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                        />
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); setLightboxFile(f); setLbZoom(1); setLbRotate(0); }}
                          className="absolute top-1.5 right-1.5 p-1 rounded-lg bg-black/50 text-white opacity-0 group-hover:opacity-100 cursor-pointer"
                          title="灯箱放大查看"
                        >
                          <Maximize2 className="w-3 h-3" />
                        </button>
                      </div>
                    )}
                    <div className="p-3 flex-1 flex flex-col justify-between gap-2 text-xs">
                      <div className="flex items-start gap-2">
                        {batchMode ? (
                          <input type="checkbox" checked={isChecked} onChange={() => {}} className="mt-0.5 w-3.5 h-3.5 shrink-0" style={{ accentColor: 'var(--desk-accent)' }} />
                        ) : (
                          <div className="mt-0.5 shrink-0">{renderIcon(f)}</div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="font-semibold truncate" title={f.original_name}>
                            {highlightMatch(f.original_name, searchQuery)}
                          </div>
                          <div className="text-[10px] mt-0.5 flex items-center gap-1.5" style={{ color: 'var(--desk-muted)' }}>
                            <span>{f.module}</span>
                            <span>·</span>
                            <span className="tabular-nums">{formatBytes(f.size_bytes)}</span>
                          </div>
                        </div>
                        {navMode !== 'trash' && (
                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              onClick={(e) => { e.stopPropagation(); openFullPreview(f); }}
                              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-lg text-[10px] font-semibold cursor-pointer hover:opacity-85"
                              style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}
                              title="大屏预览此文件"
                            >
                              <Eye className="w-3 h-3" /> 预览
                            </button>
                            <button
                              type="button"
                              onClick={(e) => { e.stopPropagation(); onUpdateFile(f.id, { is_starred: f.is_starred ? 0 : 1 }); }}
                              className="p-0.5 cursor-pointer"
                              style={{ color: f.is_starred ? '#f59e0b' : 'var(--desk-muted)' }}
                              title={f.is_starred ? '取消星标' : '星标置顶'}
                            >
                              <Star className={`w-3.5 h-3.5 ${f.is_starred ? 'fill-current' : ''}`} />
                            </button>
                          </div>
                        )}
                      </div>

                      {tags.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {tags.slice(0, 3).map((tg) => (
                            <span key={tg} className="px-1.5 py-0.5 rounded text-[10px] border" style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)' }}>
                              #{tg}
                            </span>
                          ))}
                        </div>
                      )}

                      {navMode === 'trash' && (
                        <div className="flex items-center gap-1.5 pt-1">
                          <button
                            type="button"
                            onClick={async (e) => { e.stopPropagation(); await api.restoreFile(f.id); onRefreshAll?.(); onNotify?.('♻️ 已还原文件'); }}
                            className="flex-1 py-1 rounded-lg font-semibold cursor-pointer text-[11px]"
                            style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
                          >
                            一键还原
                          </button>
                          <button
                            type="button"
                            onClick={async (e) => { e.stopPropagation(); await api.deleteFile(f.id, true); onRefreshAll?.(); onNotify?.('已彻底删除'); }}
                            className="px-2 py-1 rounded-lg cursor-pointer text-[11px]"
                            style={{ backgroundColor: 'var(--desk-danger-bg)', color: 'var(--desk-danger-text)' }}
                          >
                            彻底删除
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            {displayedFiles.length > visibleLimit && (
              <div className="text-center pt-1">
                <button
                  type="button"
                  onClick={() => setVisibleLimit((n) => n + 60)}
                  className="px-4 py-1.5 rounded-xl border text-xs font-medium cursor-pointer hover:opacity-85"
                  style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
                >
                  加载更多（已显示 {visibleLimit} / {displayedFiles.length}）
                </button>
              </div>
            )}
            </div>
          ) : (
            /* High-Density List View (#5, #11 Windowed) */
            <div className="space-y-1">
              {displayedFiles.slice(0, visibleLimit).map((f) => {
                const isSelected = selectedFile?.id === f.id;
                const isChecked = selectedIds.includes(f.id);
                const tags = parseTags(f.tags_json);
                return (
                  <div
                    key={f.id}
                    draggable={navMode !== 'trash'}
                    onDragStart={() => setDragFileId(f.id)}
                    onDragEnd={() => { setDragFileId(null); setDropFolderId(null); }}
                    onClick={() => (batchMode ? toggleSelectId(f.id) : handleSelectFile(f))}
                    className="flex items-center gap-2.5 px-3 py-2 rounded-xl border text-xs cursor-pointer transition"
                    style={{
                      backgroundColor: isSelected || isChecked ? 'var(--desk-accent-soft)' : 'var(--desk-card-soft)',
                      borderColor: isSelected || isChecked ? 'var(--desk-accent)' : 'var(--desk-border)',
                    }}
                  >
                    {batchMode ? (
                      <input type="checkbox" checked={isChecked} onChange={() => {}} className="w-3.5 h-3.5 shrink-0" style={{ accentColor: 'var(--desk-accent)' }} />
                    ) : (
                      renderIcon(f)
                    )}
                    <span className="font-medium truncate flex-1 min-w-0">{highlightMatch(f.original_name, searchQuery)}</span>
                    {tags.slice(0, 2).map((tg) => (
                      <span key={tg} className="hidden sm:inline px-1.5 py-0.5 rounded text-[10px] border" style={{ borderColor: 'var(--desk-border)' }}>#{tg}</span>
                    ))}
                    <span className="text-[11px] shrink-0" style={{ color: 'var(--desk-muted)' }}>{f.module}</span>
                    <span className="text-[11px] tabular-nums w-16 text-right shrink-0" style={{ color: 'var(--desk-muted)' }}>{formatBytes(f.size_bytes)}</span>
                    <span className="text-[10px] tabular-nums hidden md:inline w-20 text-right shrink-0" style={{ color: 'var(--desk-muted)' }}>{String(f.created_at || '').slice(0, 10)}</span>
                    {navMode === 'trash' ? (
                      <button
                        type="button"
                        onClick={async (e) => { e.stopPropagation(); await api.restoreFile(f.id); onRefreshAll?.(); }}
                        className="px-2 py-0.5 rounded-lg text-[10px] font-semibold cursor-pointer"
                        style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
                      >
                        还原
                      </button>
                    ) : (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); openFullPreview(f); }}
                          className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-lg text-[10px] font-semibold cursor-pointer hover:opacity-85"
                          style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}
                          title="大屏预览"
                        >
                          <Eye className="w-3 h-3" /> 预览
                        </button>
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); onUpdateFile(f.id, { is_starred: f.is_starred ? 0 : 1 }); }}
                          className="p-0.5 cursor-pointer"
                          style={{ color: f.is_starred ? '#f59e0b' : 'var(--desk-muted)' }}
                        >
                          <Star className={`w-3.5 h-3.5 ${f.is_starred ? 'fill-current' : ''}`} />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
        </>
        )}
      </div>

      {/* Right Pane: Instant Preview & Inspector (#5, #7, #8, #9, #10, #12, #13) */}
      {selectedFile && (
        <aside className="w-[340px] xl:w-[410px] shrink-0 desk-card rounded-2xl p-3.5 flex flex-col gap-3 overflow-hidden text-xs">
          <div className="flex items-center justify-between gap-2 shrink-0">
            <div className="font-bold truncate flex items-center gap-1.5">
              {renderIcon(selectedFile)}
              <span className="truncate">{selectedFile.original_name}</span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => openFullPreview(selectedFile)}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}
                title="在中间主框内预览"
              >
                <Eye className="w-3 h-3" /> 主区预览
              </button>
              <button type="button" onClick={() => onSetPreviewFile(null)} className="p-1 rounded-lg cursor-pointer hover:opacity-75">
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Right Pane Mode Switcher: Properties vs AI Chat (#20) */}
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl border shrink-0 text-[11px]" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
            <button
              type="button"
              onClick={() => setInspectorTab('info')}
              className="py-1 rounded-lg font-semibold cursor-pointer transition flex items-center justify-center gap-1"
              style={inspectorTab === 'info' ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' } : { color: 'var(--desk-muted)' }}
            >
              <FileText className="w-3 h-3" /> 属性与预览
            </button>
            <button
              type="button"
              onClick={() => setInspectorTab('chat')}
              className="py-1 rounded-lg font-semibold cursor-pointer transition flex items-center justify-center gap-1"
              style={inspectorTab === 'chat' ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' } : { color: 'var(--desk-muted)' }}
            >
              <MessageSquare className="w-3 h-3" /> AI 问答
              {fileChatMessages.length > 0 && (
                <span className="px-1.5 rounded-full text-[9px] bg-black/15">{fileChatMessages.length}</span>
              )}
            </button>
          </div>

          {inspectorTab === 'chat' ? (
            /* #20 Chat with File AI Panel */
            <div className="flex-1 min-h-0 flex flex-col gap-2 overflow-hidden">
              <div className="flex items-center justify-between px-2.5 py-1.5 rounded-xl border text-[10px] shrink-0" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
                <span style={{ color: 'var(--desk-muted)' }}>
                  {aiConfigured ? `✨ AI 已就绪 (${aiModel || '大模型'})` : '🔍 本地智能检索模式'}
                </span>
                <div className="flex items-center gap-2">
                  {!aiConfigured && onOpenAiSettings && (
                    <button type="button" onClick={onOpenAiSettings} className="underline cursor-pointer" style={{ color: 'var(--desk-accent-strong)' }}>
                      配置 AI
                    </button>
                  )}
                  {fileChatMessages.length > 0 && (
                    <button type="button" onClick={handleClearFileChat} className="hover:text-red-500 cursor-pointer" style={{ color: 'var(--desk-muted)' }}>
                      清空
                    </button>
                  )}
                </div>
              </div>

              {/* Quick Prompt Chips */}
              <div className="flex flex-wrap gap-1 shrink-0">
                {[
                  '提炼核心要点',
                  '列出关键术语或公式',
                  '有哪些可执行建议？',
                  '基于本文出 3 道自测题',
                ].map((q) => (
                  <button
                    key={q}
                    type="button"
                    disabled={fileChatSending}
                    onClick={() => handleSendFileChat(q)}
                    className="px-2 py-0.5 rounded-lg border text-[10px] cursor-pointer hover:opacity-85 disabled:opacity-50"
                    style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                  >
                    {q}
                  </button>
                ))}
              </div>

              {/* Chat Thread */}
              <div className="flex-1 min-h-0 overflow-y-auto desk-scrollbar space-y-2.5 pr-1">
                {fileChatLoading ? (
                  <div className="py-10 text-center text-[11px]" style={{ color: 'var(--desk-muted)' }}>加载历史对话...</div>
                ) : fileChatMessages.length === 0 ? (
                  <div className="py-10 px-3 text-center space-y-2">
                    <div className="text-2xl">🤖</div>
                    <div className="font-semibold text-xs">直接向《{selectedFile.original_name}》提问</div>
                    <div className="text-[11px] leading-relaxed" style={{ color: 'var(--desk-muted)' }}>
                      支持针对 PDF / Word / Excel / Markdown / 代码正文多轮追问；建议点击上方「主区预览」边看边问。
                    </div>
                  </div>
                ) : (
                  fileChatMessages.map((m) => (
                    <div
                      key={m.id}
                      className={`p-2.5 rounded-xl text-[11px] leading-relaxed ${m.role === 'user' ? 'ml-6' : 'mr-2 border'}`}
                      style={
                        m.role === 'user'
                          ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }
                          : { backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }
                      }
                    >
                      {m.role === 'user' ? (
                        <div className="whitespace-pre-wrap">{m.content}</div>
                      ) : (
                        <div
                          className="prose prose-xs max-w-none"
                          dangerouslySetInnerHTML={{ __html: renderMarkdownWithLatex(m.content || '').html }}
                        />
                      )}
                    </div>
                  ))
                )}
                {fileChatSending && (
                  <div className="p-2.5 rounded-xl border text-[11px] mr-4 animate-pulse" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-muted)' }}>
                    正在阅读文档并组织回答...
                  </div>
                )}
                <div ref={chatEndRef} />
              </div>

              {/* Chat Input */}
              <form
                onSubmit={(e) => { e.preventDefault(); handleSendFileChat(); }}
                className="flex items-center gap-1.5 pt-2 border-t shrink-0"
                style={{ borderColor: 'var(--desk-border)' }}
              >
                <input
                  value={fileChatInput}
                  onChange={(e) => setFileChatInput(e.target.value)}
                  placeholder="输入关于该文件的问题，回车发送..."
                  className="flex-1 min-w-0 px-2.5 py-1.5 rounded-xl border text-xs outline-none"
                  style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
                />
                <button
                  type="submit"
                  disabled={fileChatSending || !fileChatInput.trim()}
                  className="p-2 rounded-xl cursor-pointer disabled:opacity-45 shrink-0"
                  style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
                  title="发送"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </form>
            </div>
          ) : (
          <>

          {/* Native Preview Area */}
          <div className="rounded-xl border overflow-hidden shrink-0 max-h-[42%] flex flex-col" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
            {(() => {
              const kind = getFileKind(selectedFile);
              const contentUrl = `/api/files/${selectedFile.id}/content`;
              if (kind === 'image') {
                return (
                  <div className="relative bg-black/5 flex items-center justify-center max-h-56 overflow-hidden">
                    <img src={contentUrl} alt={selectedFile.original_name} className="max-h-56 object-contain" />
                    <button
                      type="button"
                      onClick={() => { setLightboxFile(selectedFile); setLbZoom(1); setLbRotate(0); }}
                      className="absolute bottom-2 right-2 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-black/65 text-white text-[11px] cursor-pointer"
                    >
                      <Maximize2 className="w-3 h-3" /> 灯箱放大
                    </button>
                  </div>
                );
              }
              if (kind === 'pdf') {
                return <iframe src={contentUrl} title={selectedFile.original_name} className="w-full h-56 border-0" />;
              }
              if (kind === 'audio' || kind === 'video') {
                return (
                  <div className="p-2.5 space-y-2">
                    {kind === 'video' ? (
                      <video ref={mediaRef} src={contentUrl} controls className="w-full max-h-44 rounded-lg bg-black" />
                    ) : (
                      <audio ref={mediaRef} src={contentUrl} controls className="w-full" />
                    )}
                    <div className="flex items-center justify-between text-[11px]">
                      <span style={{ color: 'var(--desk-muted)' }}>播放倍速</span>
                      <div className="flex gap-1">
                        {[0.75, 1, 1.25, 1.5, 2].map((r) => (
                          <button
                            key={r}
                            type="button"
                            onClick={() => { setMediaRate(r); if (mediaRef.current) mediaRef.current.playbackRate = r; }}
                            className="px-1.5 py-0.5 rounded border cursor-pointer"
                            style={mediaRate === r ? { backgroundColor: 'var(--desk-accent)', borderColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' } : { borderColor: 'var(--desk-border)' }}
                          >
                            {r}x
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              }
              if (kind === 'office') {
                if (officeLoading) return <div className="p-6 text-center text-xs" style={{ color: 'var(--desk-muted)' }}>正在离线解析办公文档...</div>;
                if (officePreview?.error) return <div className="p-4 text-xs text-red-500">{officePreview.error}</div>;
                if (officePreview?.kind === 'docx') {
                  return (
                    <div className="p-3 overflow-y-auto desk-scrollbar max-h-56 space-y-1.5 text-xs leading-relaxed">
                      {officePreview.paragraphs.map((p, idx) => (
                        <p key={idx} className={p.isHeading ? 'font-bold text-sm pt-1' : ''}>{p.text}</p>
                      ))}
                    </div>
                  );
                }
                if (officePreview?.kind === 'spreadsheet') {
                  const sheet = officePreview.sheets[officeSheetIdx] || officePreview.sheets[0];
                  return (
                    <div className="flex flex-col max-h-56 overflow-hidden">
                      {officePreview.sheets.length > 1 && (
                        <div className="flex gap-1 p-1.5 border-b overflow-x-auto shrink-0" style={{ borderColor: 'var(--desk-border)' }}>
                          {officePreview.sheets.map((sh, i) => (
                            <button
                              key={sh.name}
                              type="button"
                              onClick={() => setOfficeSheetIdx(i)}
                              className="px-2 py-0.5 rounded text-[10px] cursor-pointer shrink-0"
                              style={officeSheetIdx === i ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' } : { backgroundColor: 'var(--desk-card)' }}
                            >
                              {sh.name}
                            </button>
                          ))}
                        </div>
                      )}
                      <div className="overflow-auto desk-scrollbar flex-1">
                        <table className="w-full text-[11px] border-collapse">
                          <tbody>
                            {(sheet?.rows || []).slice(0, 80).map((row, ri) => (
                              <tr key={ri} style={{ backgroundColor: ri === 0 ? 'var(--desk-accent-soft)' : 'transparent' }}>
                                {row.map((cell, ci) => (
                                  <td key={ci} className={`px-2 py-1 border whitespace-nowrap ${ri === 0 ? 'font-bold' : ''}`} style={{ borderColor: 'var(--desk-border)' }}>
                                    {cell}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  );
                }
              }
              if (kind === 'code') {
                return (
                  <div className="flex flex-col max-h-56 overflow-hidden">
                    <div className="flex items-center justify-between px-2.5 py-1 border-b text-[10px]" style={{ borderColor: 'var(--desk-border)' }}>
                      <span className="font-mono uppercase" style={{ color: 'var(--desk-muted)' }}>{getExt(selectedFile.original_name)} 代码高亮</span>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(selectedFile.extracted_text || '');
                          setCodeCopied(true);
                          setTimeout(() => setCodeCopied(false), 1500);
                        }}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded cursor-pointer"
                        style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}
                      >
                        {codeCopied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />} {codeCopied ? '已复制' : '复制代码'}
                      </button>
                    </div>
                    <pre className="p-2.5 overflow-auto desk-scrollbar text-[11px] font-mono leading-relaxed m-0">
                      <code dangerouslySetInnerHTML={{ __html: codeHighlightedHtml || (selectedFile.extracted_text || '').replace(/</g, '&lt;') }} />
                    </pre>
                  </div>
                );
              }
              if (kind === 'text' && markdownHtml) {
                return <div className="p-3 overflow-y-auto desk-scrollbar max-h-56 prose prose-xs max-w-none" dangerouslySetInnerHTML={{ __html: markdownHtml }} />;
              }
              if (selectedFile.extracted_text) {
                return <pre className="p-3 overflow-y-auto desk-scrollbar max-h-48 text-[11px] whitespace-pre-wrap font-mono">{selectedFile.extracted_text.slice(0, 4000)}</pre>;
              }
              return <div className="p-4 text-center text-[11px]" style={{ color: 'var(--desk-muted)' }}>支持点击下方用系统默认软件打开原文件</div>;
            })()}
          </div>

          {/* Inspector Details (#12, #13) */}
          <div className="flex-1 min-h-0 overflow-y-auto desk-scrollbar space-y-2.5 pr-0.5">
            <div className="space-y-1">
              <label className="text-[10px]" style={{ color: 'var(--desk-muted)' }}>文件名称（支持就地重命名）</label>
              <input
                value={renameDraft}
                onChange={(e) => setRenameDraft(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-xl border text-xs outline-none"
                style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="text-[10px]" style={{ color: 'var(--desk-muted)' }}>自定义分组</label>
                <select
                  value={selectedFile.module || '未分组'}
                  onChange={async (e) => { const u = await onUpdateFile(selectedFile.id, { module: e.target.value }); if (u) onSetPreviewFile(u); }}
                  className="w-full px-2 py-1.5 rounded-xl border text-xs outline-none"
                  style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
                >
                  {moduleOptions.map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[10px]" style={{ color: 'var(--desk-muted)' }}>归属文件夹</label>
                <select
                  value={Number(selectedFile.folder_id || 0)}
                  onChange={async (e) => { const u = await onUpdateFile(selectedFile.id, { folder_id: Number(e.target.value) }); if (u) onSetPreviewFile(u); }}
                  className="w-full px-2 py-1.5 rounded-xl border text-xs outline-none"
                  style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
                >
                  <option value={0}>未分类</option>
                  {fileFolders.map((fl) => <option key={fl.id} value={fl.id}>{fl.icon} {fl.name}</option>)}
                </select>
              </div>
            </div>

            {/* Tags Editor (#2 & #21 AI Auto-Tag/Classify) */}
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-[10px]" style={{ color: 'var(--desk-muted)' }}>文件标签</label>
                <button
                  type="button"
                  disabled={classifyingId === selectedFile.id}
                  onClick={() => handleAiClassifyFile(selectedFile)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-semibold cursor-pointer hover:opacity-85 disabled:opacity-50"
                  style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}
                  title="自动识别文档内容，打标签、分配分组与文件夹并补全备注"
                >
                  <Wand2 className="w-3 h-3" /> {classifyingId === selectedFile.id ? '归类中...' : 'AI 自动打标归类'}
                </button>
              </div>
              <div className="flex flex-wrap gap-1">
                {parseTags(selectedFile.tags_json).map((tg) => (
                  <span key={tg} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[10px]" style={{ backgroundColor: 'var(--desk-accent-soft)', borderColor: 'var(--desk-accent)', color: 'var(--desk-accent-strong)' }}>
                    #{tg}
                    <button type="button" onClick={() => handleRemoveTag(tg)} className="cursor-pointer hover:text-red-500"><X className="w-2.5 h-2.5" /></button>
                  </span>
                ))}
              </div>
              <form onSubmit={handleAddTag} className="flex gap-1">
                <input
                  value={tagInput}
                  onChange={(e) => setTagInput(e.target.value)}
                  placeholder="输入标签回车（如：必读 / 顶会）"
                  className="flex-1 px-2.5 py-1 rounded-xl border text-[11px] bg-transparent outline-none"
                  style={{ borderColor: 'var(--desk-border)' }}
                />
                <button type="submit" className="px-2.5 py-1 rounded-xl text-[11px] font-semibold cursor-pointer" style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}>+ 标签</button>
              </form>
            </div>

            {/* Remarks (#13) */}
            <div className="space-y-1">
              <label className="text-[10px]" style={{ color: 'var(--desk-muted)' }}>文件备注</label>
              <textarea
                rows={2}
                value={notesDraft}
                onChange={(e) => setNotesDraft(e.target.value)}
                placeholder="记录文件来源、核心结论或用途..."
                className="w-full px-2.5 py-1.5 rounded-xl border text-xs outline-none resize-none"
                style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
              />
            </div>

            {selectedFile.ai_summary && (
              <div className="p-2.5 rounded-xl border text-[11px] leading-relaxed" style={{ backgroundColor: 'var(--desk-accent-soft)', borderColor: 'var(--desk-accent)' }}>
                <div className="font-semibold mb-0.5" style={{ color: 'var(--desk-accent-strong)' }}>✨ AI 摘要</div>
                <div>{selectedFile.ai_summary}</div>
              </div>
            )}
          </div>

          {/* Footer Action Buttons (#12, #13) */}
          <div className="pt-2 border-t flex flex-wrap items-center gap-1.5 shrink-0 text-[11px]" style={{ borderColor: 'var(--desk-border)' }}>
            <button type="button" onClick={handleSaveInspector} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl font-semibold cursor-pointer" style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}>
              <Save className="w-3 h-3" /> 保存信息
            </button>
            {window.mossDesktop?.isDesktop && (
              <>
                <button
                  type="button"
                  onClick={() => window.mossDesktop.revealInFolder(selectedFile.rel_path)}
                  className="inline-flex items-center gap-1 px-2 py-1.5 rounded-xl border cursor-pointer hover:opacity-80"
                  style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card-soft)' }}
                  title="在 Windows 资源管理器中定位此文件"
                >
                  <Folder className="w-3 h-3" /> 定位
                </button>
                <button
                  type="button"
                  onClick={() => window.mossDesktop.openRelFile(selectedFile.rel_path)}
                  className="inline-flex items-center gap-1 px-2 py-1.5 rounded-xl border cursor-pointer hover:opacity-80"
                  style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card-soft)' }}
                  title="使用系统默认软件打开"
                >
                  <ExternalLink className="w-3 h-3" /> 打开
                </button>
              </>
            )}
            <button
              type="button"
              disabled={summarizingId === selectedFile.id}
              onClick={() => onSummarizeFile?.(selectedFile)}
              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-xl border cursor-pointer hover:opacity-80 disabled:opacity-50"
              style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card-soft)' }}
            >
              <Sparkles className="w-3 h-3" /> {summarizingId === selectedFile.id ? '生成中' : 'AI摘要'}
            </button>
            <button
              type="button"
              disabled={extractingNoteId === selectedFile.id}
              onClick={() => handleExtractToKbNote(selectedFile)}
              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-xl border cursor-pointer hover:opacity-80 disabled:opacity-50"
              style={{ borderColor: 'var(--desk-accent)', backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}
              title="将文件核心内容一键提炼为知识库 Markdown 笔记"
            >
              <BookOpen className="w-3 h-3" /> {extractingNoteId === selectedFile.id ? '提炼中' : '提炼入知识库'}
            </button>
            <button
              type="button"
              onClick={() => onAttachToTask?.(selectedFile)}
              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-xl border cursor-pointer hover:opacity-80"
              style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card-soft)' }}
            >
              <Link2 className="w-3 h-3" /> 关联任务
            </button>
            {['pdf', 'ebook', 'text'].includes(getFileKind(selectedFile)) && (
              <button
                type="button"
                onClick={() => handleSendToBookshelf(selectedFile)}
                className="inline-flex items-center gap-1 px-2 py-1.5 rounded-xl border cursor-pointer hover:opacity-80"
                style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card-soft)' }}
                title="一键将此文件加入我的书库阅读"
              >
                📚 发往书库
              </button>
            )}
            {getFileKind(selectedFile) === 'video' && (
              <button
                type="button"
                onClick={() => handleSendToCourse(selectedFile)}
                className="inline-flex items-center gap-1 px-2 py-1.5 rounded-xl border cursor-pointer hover:opacity-80"
                style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card-soft)' }}
                title="一键将此本地视频加入在线课程"
              >
                🎬 发往课程
              </button>
            )}
            <a
              href={`/api/files/${selectedFile.id}/content?download=1`}
              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-xl border hover:opacity-80"
              style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card-soft)' }}
            >
              <Download className="w-3 h-3" /> 下载
            </a>
            <button
              type="button"
              onClick={() => { onDeleteFile(selectedFile.id); onSetPreviewFile(null); }}
              className="ml-auto p-1.5 rounded-xl cursor-pointer"
              style={{ backgroundColor: 'var(--desk-danger-bg)', color: 'var(--desk-danger-text)' }}
              title="移入回收站"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
          </>
          )}
        </aside>
      )}
      </>
      )}

      {/* Image Lightbox Modal (#8) */}
      {lightboxFile && (
        <div
          className="fixed inset-0 z-50 bg-black/85 flex flex-col items-center justify-between p-4 text-white"
          onClick={() => setLightboxFile(null)}
          onWheel={(e) => setLbZoom((z) => Math.max(0.4, Math.min(4, z + (e.deltaY < 0 ? 0.15 : -0.15))))}
        >
          <div className="w-full flex items-center justify-between text-xs" onClick={(e) => e.stopPropagation()}>
            <span className="font-semibold truncate">{lightboxFile.original_name} ({Math.round(lbZoom * 100)}%)</span>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setLbZoom((z) => Math.min(4, z + 0.25))} className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 cursor-pointer"><ZoomIn className="w-4 h-4" /></button>
              <button type="button" onClick={() => setLbZoom((z) => Math.max(0.4, z - 0.25))} className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 cursor-pointer"><ZoomOut className="w-4 h-4" /></button>
              <button type="button" onClick={() => setLbRotate((r) => (r + 90) % 360)} className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 cursor-pointer"><RotateCw className="w-4 h-4" /></button>
              <button type="button" onClick={() => setLightboxFile(null)} className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
          </div>
          <div className="flex-1 flex items-center justify-center w-full overflow-hidden relative" onClick={(e) => e.stopPropagation()}>
            {imageList.length > 1 && (
              <button
                type="button"
                onClick={() => {
                  const idx = imageList.findIndex((x) => x.id === lightboxFile.id);
                  setLightboxFile(imageList[(idx - 1 + imageList.length) % imageList.length]);
                  setLbZoom(1); setLbRotate(0);
                }}
                className="absolute left-3 p-2 rounded-full bg-white/15 hover:bg-white/30 cursor-pointer"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            )}
            <img
              src={`/api/files/${lightboxFile.id}/content`}
              alt={lightboxFile.original_name}
              style={{ transform: `scale(${lbZoom}) rotate(${lbRotate}deg)`, transition: 'transform 0.15s ease' }}
              className="max-h-[82vh] max-w-[85vw] object-contain select-none"
            />
            {imageList.length > 1 && (
              <button
                type="button"
                onClick={() => {
                  const idx = imageList.findIndex((x) => x.id === lightboxFile.id);
                  setLightboxFile(imageList[(idx + 1) % imageList.length]);
                  setLbZoom(1); setLbRotate(0);
                }}
                className="absolute right-3 p-2 rounded-full bg-white/15 hover:bg-white/30 cursor-pointer"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            )}
          </div>
          <div className="text-[11px] opacity-70">滚轮缩放 · 点击右上角旋转 · 左右箭头切换图片</div>
        </div>
      )}

      {/* Duplicate File Scanner Modal (#16) */}
      {dupModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4" onClick={() => setDupModal(null)}>
          <div className="w-full max-w-lg desk-card rounded-2xl p-5 space-y-3 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <div className="text-sm font-bold">🔍 SHA-256 重复文件扫描去重</div>
              <button type="button" onClick={() => setDupModal(null)} className="p-1 rounded-lg cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            {dupLoading ? (
              <div className="py-8 text-center text-xs" style={{ color: 'var(--desk-muted)' }}>正在计算文件哈希并比对...</div>
            ) : dupModal.groups.length === 0 ? (
              <div className="py-8 text-center text-xs" style={{ color: 'var(--desk-accent-strong)' }}>✨ 太棒了！全库未发现内容重复的文件。</div>
            ) : (
              <div className="space-y-3 text-xs">
                <div className="flex items-center justify-between p-2.5 rounded-xl" style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}>
                  <span>发现 {dupModal.groups.length} 组重复文件，可释放 <strong>{formatBytes(dupModal.wastedBytes)}</strong></span>
                  <button
                    type="button"
                    onClick={async () => {
                      const extraIds = dupModal.groups.flatMap((g) => g.files.slice(1).map((f) => f.id));
                      await api.batchFileAction({ ids: extraIds, action: 'trash' });
                      setDupModal(null);
                      onRefreshAll?.();
                      onNotify?.(`🧹 已将 ${extraIds.length} 个重复副本移入回收站`);
                    }}
                    className="px-2.5 py-1 rounded-lg font-semibold cursor-pointer"
                    style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
                  >
                    一键保留最新，其余入回收站
                  </button>
                </div>
                <div className="max-h-72 overflow-y-auto desk-scrollbar space-y-2">
                  {dupModal.groups.map((g) => (
                    <div key={g.hash} className="p-2.5 rounded-xl border space-y-1" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
                      <div className="text-[10px] font-mono" style={{ color: 'var(--desk-muted)' }}>每份 {formatBytes(g.sizeBytes)} · 共 {g.files.length} 份完全相同</div>
                      {g.files.map((f, i) => (
                        <div key={f.id} className="flex items-center justify-between text-[11px]">
                          <span className="truncate">{i === 0 ? '⭐ ' : '• '}{f.original_name}</span>
                          <span className="text-[10px]" style={{ color: 'var(--desk-muted)' }}>{i === 0 ? '最新(保留)' : String(f.created_at || '').slice(0, 10)}</span>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Storage Space Analytics Modal (#17) */}
      {analyticsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4" onClick={() => setAnalyticsModal(null)}>
          <div className="w-full max-w-xl desk-card rounded-2xl p-5 space-y-4 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <div className="text-sm font-bold">📊 本地资料库存储空间分析</div>
              <button type="button" onClick={() => setAnalyticsModal(null)} className="p-1 rounded-lg cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            {analyticsLoading ? (
              <div className="py-8 text-center text-xs" style={{ color: 'var(--desk-muted)' }}>正在统计磁盘空间占用...</div>
            ) : (
              <div className="space-y-4 text-xs">
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="p-3 rounded-xl border" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
                    <div className="text-[11px]" style={{ color: 'var(--desk-muted)' }}>活跃资料总占用</div>
                    <div className="text-lg font-bold tabular-nums">{formatBytes(analyticsModal.totalBytes)}</div>
                    <div className="text-[10px]" style={{ color: 'var(--desk-accent-strong)' }}>共 {analyticsModal.totalCount || 0} 个文件</div>
                  </div>
                  <div className="p-3 rounded-xl border" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
                    <div className="text-[11px]" style={{ color: 'var(--desk-muted)' }}>回收站占用</div>
                    <div className="text-lg font-bold tabular-nums">{formatBytes(analyticsModal.trashBytes)}</div>
                    <div className="text-[10px]" style={{ color: 'var(--desk-muted)' }}>共 {analyticsModal.trashCount || 0} 个待清理文件</div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="font-semibold">各类型占用分布</div>
                  {(analyticsModal.byCategory || []).map((c) => {
                    const pct = analyticsModal.totalBytes > 0 ? Math.max(4, Math.round((c.bytes / analyticsModal.totalBytes) * 100)) : 0;
                    return (
                      <div key={c.category} className="space-y-0.5 text-[11px]">
                        <div className="flex justify-between">
                          <span className="uppercase font-medium">{c.category} ({c.count}个)</span>
                          <span className="tabular-nums" style={{ color: 'var(--desk-muted)' }}>{formatBytes(c.bytes)}</span>
                        </div>
                        <div className="h-2 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--desk-card-soft)' }}>
                          <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: 'var(--desk-accent)' }} />
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="space-y-1.5">
                  <div className="font-semibold">Top 10 最大文件</div>
                  <div className="max-h-44 overflow-y-auto desk-scrollbar space-y-1">
                    {(analyticsModal.topLargest || []).map((f) => (
                      <div key={f.id} className="flex items-center justify-between px-2.5 py-1.5 rounded-lg border text-[11px]" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
                        <span className="truncate flex-1 mr-2">{f.original_name}</span>
                        <span className="tabular-nums font-semibold shrink-0">{formatBytes(f.size_bytes)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
