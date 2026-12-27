import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Plus,
  Upload,
  Link2,
  Search,
  Pin,
  Trash2,
  X,
  Tag,
  SlidersHorizontal,
  CalendarClock,
  Clock,
  Film,
  FolderOpen,
  Tv,
  Globe,
  NotebookPen,
  LayoutGrid,
  List as ListIcon,
  Pencil,
  Sparkles,
} from 'lucide-react';
import { api } from '../api.js';
import CoursePlayerModal from './CoursePlayerModal.jsx';
import { confirmDelete } from '../utils/confirmDialog.js';

const DEFAULT_COURSE_CATEGORIES = ['计算机与AI', '数学物理', '科研方法', '语言学习', '通识技能'];
const CAT_SEP = ' / ';
const MAX_CAT_DEPTH = 3;

function getCatDepth(path = '') {
  return String(path || '').split(CAT_SEP).filter(Boolean).length;
}

function getCatShortName(path = '') {
  const parts = String(path || '').split(CAT_SEP).filter(Boolean);
  return parts[parts.length - 1] || String(path || '');
}

function isInCatOrDescendant(courseCat = '', filterCat = '') {
  if (!filterCat || filterCat === '全部') return true;
  const cc = String(courseCat || '');
  return cc === filterCat || cc.startsWith(`${filterCat}${CAT_SEP}`);
}

function buildCatTree(paths = []) {
  const roots = [];
  const map = new Map();
  const ensure = (raw) => {
    const parts = String(raw || '').split(CAT_SEP).filter(Boolean).slice(0, MAX_CAT_DEPTH);
    if (!parts.length) return null;
    const norm = parts.join(CAT_SEP);
    if (map.has(norm)) return map.get(norm);
    const node = { path: norm, name: parts[parts.length - 1], depth: parts.length, children: [] };
    map.set(norm, node);
    if (parts.length === 1) {
      roots.push(node);
    } else {
      const parent = ensure(parts.slice(0, -1).join(CAT_SEP));
      if (parent && !parent.children.some((c) => c.path === norm)) {
        parent.children.push(node);
      }
    }
    return node;
  };
  for (const p of paths) ensure(p);
  return roots;
}

function flattenCatTree(nodes = [], out = []) {
  for (const n of nodes) {
    out.push(n);
    if (n.children?.length) flattenCatTree(n.children, out);
  }
  return out;
}

const COURSE_GRADIENTS = {
  matcha: 'linear-gradient(135deg, #4b7339 0%, #2d4c25 100%)',
  indigo: 'linear-gradient(135deg, #324a73 0%, #1b2842 100%)',
  amber: 'linear-gradient(135deg, #9c7442 0%, #634623 100%)',
  plum: 'linear-gradient(135deg, #6b4e7a 0%, #3f2b4b 100%)',
  slate: 'linear-gradient(135deg, #475b66 0%, #27343b 100%)',
};

function parseSavedCategories(raw = '') {
  if (!raw) return [...DEFAULT_COURSE_CATEGORIES];
  try {
    const arr = JSON.parse(raw);
    if (Array.isArray(arr) && arr.length > 0) {
      return Array.from(new Set(arr.map((s) => String(s || '').trim()).filter(Boolean)));
    }
  } catch { /* ignore */ }
  return [...DEFAULT_COURSE_CATEGORIES];
}

function extractVideoThumbnail(file) {
  return new Promise((resolve) => {
    try {
      const url = URL.createObjectURL(file);
      const video = document.createElement('video');
      video.preload = 'metadata';
      video.muted = true;
      video.playsInline = true;
      let done = false;
      let timer = null;
      const finish = (dataUrl = '') => {
        if (done) return;
        done = true;
        if (timer) clearTimeout(timer);
        URL.revokeObjectURL(url);
        video.removeAttribute('src');
        resolve(dataUrl);
      };
      timer = setTimeout(() => finish(''), 3500);
      video.onloadeddata = () => {
        try {
          const target = video.duration && Number.isFinite(video.duration)
            ? Math.min(1.5, Math.max(0.1, video.duration * 0.1))
            : 0.2;
          video.currentTime = target;
        } catch {
          finish('');
        }
      };
      video.onseeked = () => {
        try {
          if (!video.videoWidth || !video.videoHeight) return finish('');
          const w = Math.min(480, video.videoWidth);
          const h = Math.round((video.videoHeight / video.videoWidth) * w);
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(video, 0, 0, w, h);
          finish(canvas.toDataURL('image/jpeg', 0.78));
        } catch {
          finish('');
        }
      };
      video.onerror = () => finish('');
      video.src = url;
    } catch {
      resolve('');
    }
  });
}

function PlatformBadge({ sourceType, platform }) {
  const icon = sourceType === 'local' ? <Film className="w-3 h-3" /> : sourceType === 'bilibili' ? <Tv className="w-3 h-3" /> : <Globe className="w-3 h-3" />;
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-black/55 backdrop-blur-[4px] text-white text-[10px] font-medium">
      {icon}
      <span>{platform || (sourceType === 'local' ? '本地视频' : '在线课程')}</span>
    </span>
  );
}

export default function CoursesView({
  courses = [],
  savedCategories = '',
  onSaveCategories,
  aiConfigured,
  aiModel,
  externalCourseJump = null,
  onClearExternalJump,
  onRefreshAll,
  onNotify,
  onOpenAiSettings,
}) {
  const [customCategories, setCustomCategories] = useState(() => parseSavedCategories(savedCategories));
  const [catManagerOpen, setCatManagerOpen] = useState(false);
  const [newCatInput, setNewCatInput] = useState('');
  const [newCatParent, setNewCatParent] = useState('');
  const [ctxMenu, setCtxMenu] = useState(null); // { course, x, y }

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

  const openCourseCtxMenu = (e, course) => {
    e.preventDefault();
    e.stopPropagation();
    const x = Math.min(e.clientX, window.innerWidth - 210);
    const y = Math.min(e.clientY, window.innerHeight - 280);
    setCtxMenu({ course, x: Math.max(8, x), y: Math.max(8, y) });
  };

  useEffect(() => {
    setCustomCategories(parseSavedCategories(savedCategories));
  }, [savedCategories]);

  const catTree = useMemo(() => {
    const set = new Set(customCategories);
    for (const c of courses) {
      if (c.category && c.category.trim()) set.add(c.category.trim());
    }
    return buildCatTree(Array.from(set));
  }, [customCategories, courses]);

  const flatCatNodes = useMemo(() => flattenCatTree(catTree), [catTree]);

  const allCategories = useMemo(() => flatCatNodes.map((n) => n.path), [flatCatNodes]);

  const customCatTree = useMemo(() => buildCatTree(customCategories), [customCategories]);
  const flatCustomCatNodes = useMemo(() => flattenCatTree(customCatTree), [customCatTree]);

  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'learning' | 'want' | 'finished'
  const [categoryFilter, setCategoryFilter] = useState(() => {
    try { return sessionStorage.getItem('mossdesk_courses_cat') || '全部'; } catch { return '全部'; }
  });
  const [dragCourseId, setDragCourseId] = useState(null);
  const [dropCatPath, setDropCatPath] = useState('');

  useEffect(() => {
    try { sessionStorage.setItem('mossdesk_courses_cat', categoryFilter); } catch { /* ignore */ }
  }, [categoryFilter]);

  const handleDropCourseOnCat = async (catPath) => {
    if (!dragCourseId || !catPath) return;
    const cid = dragCourseId;
    setDragCourseId(null);
    setDropCatPath('');
    await api.updateCourse(cid, { category: catPath });
    await onRefreshAll?.();
    onNotify?.(`📂 已将课程移至「${catPath}」`);
  };

  const recentCourses = useMemo(() => {
    return [...courses]
      .filter((c) => c.status === 'learning' || (c.last_watched_at || c.progress > 0))
      .sort((a, b) => String(b.last_watched_at || b.updated_at || '').localeCompare(String(a.last_watched_at || a.updated_at || '')))
      .slice(0, 2);
  }, [courses]);
  const [displayMode, setDisplayMode] = useState('grid'); // 'grid' | 'list'
  const [query, setQuery] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadProgressText, setUploadProgressText] = useState('');
  const [editingCourse, setEditingCourse] = useState(null);
  const [planCourse, setPlanCourse] = useState(null);
  const [planDays, setPlanDays] = useState(14);
  const [planModule, setPlanModule] = useState('research');
  const [creatingPlan, setCreatingPlan] = useState(false);
  const [importingFolder, setImportingFolder] = useState(false);
  const [playingJump, setPlayingJump] = useState(null);
  const [dragActive, setDragActive] = useState(false);
  const dragDepthRef = useRef(0);

  // Add Online Course URL Modal (Bilibili / YouTube / MOOC / Direct Video)
  const [urlModalOpen, setUrlModalOpen] = useState(false);
  const [urlInput, setUrlInput] = useState('');
  const [parsingUrl, setParsingUrl] = useState(false);
  const [urlForm, setUrlForm] = useState({
    title: '',
    instructor: '',
    platform: '哔哩哔哩',
    category: '计算机与AI',
    source_type: 'bilibili',
    source_url: '',
    bvid: '',
    cover_image: '',
    cover_color: 'matcha',
    current_episode: 1,
    total_episodes: 1,
    pages: [],
    notes: '',
  });

  // Active Course Player Modal
  const [playingCourse, setPlayingCourse] = useState(null);

  // Open course directly when triggered by Knowledge Base mossdesk://course/... backlink (#17)
  useEffect(() => {
    if (!externalCourseJump?.courseId) return;
    const found = courses.find((c) => c.id === externalCourseJump.courseId);
    if (found) {
      setPlayingCourse(found);
      setPlayingJump({ ep: externalCourseJump.ep || 1, sec: externalCourseJump.sec || 0 });
    }
    onClearExternalJump?.();
  }, [externalCourseJump, courses, onClearExternalJump]);

  // Feature 21: Zero-copy local folder import (no duplicate disk usage!)
  const handleZeroCopyFolderImport = async () => {
    let folderPath = '';
    if (window.mossDesktop?.pickCourseFolder) {
      folderPath = await window.mossDesktop.pickCourseFolder();
    } else {
      folderPath = window.prompt('请输入本地课程视频文件夹绝对路径（零拷贝外链，不占用双倍硬盘空间）：', '') || '';
    }
    if (!folderPath || !folderPath.trim()) return;
    setImportingFolder(true);
    try {
      const res = await api.importCourseFolder({
        folder_path: folderPath.trim(),
        category: categoryFilter !== '全部' ? categoryFilter : (allCategories[0] || '计算机与AI'),
      });
      await onRefreshAll?.();
      onNotify?.(`零拷贝导入成功：《${res.course.title}》（共 ${res.count} 个本地视频，0MB 额外空间占用）`);
    } catch (err) {
      onNotify?.(err.message || '文件夹导入失败');
    } finally {
      setImportingFolder(false);
    }
  };

  const videoInputRef = useRef(null);

  const stats = useMemo(() => {
    const learning = courses.filter((c) => c.status === 'learning').length;
    const want = courses.filter((c) => c.status === 'want').length;
    const finished = courses.filter((c) => c.status === 'finished').length;
    const mins = courses.reduce((s, c) => s + (Number(c.total_minutes) || 0), 0);
    return { total: courses.length, learning, want, finished, hours: (mins / 60).toFixed(1) };
  }, [courses]);

  const filteredCourses = useMemo(() => {
    const kw = query.trim().toLowerCase();
    return courses.filter((c) => {
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (categoryFilter !== '全部' && !isInCatOrDescendant(c.category, categoryFilter)) return false;
      if (kw && !c.title.toLowerCase().includes(kw) && !(c.instructor || '').toLowerCase().includes(kw) && !(c.platform || '').toLowerCase().includes(kw)) {
        return false;
      }
      return true;
    });
  }, [courses, statusFilter, categoryFilter, query]);

  const persistCategories = async (nextList) => {
    const clean = Array.from(new Set(nextList.map((s) => s.trim()).filter(Boolean)));
    setCustomCategories(clean);
    await onSaveCategories?.(clean);
  };

  // Upload one or more local video files -> creates a local course (multi-file creates a multi-episode course!)
  const handleUploadLocalVideos = async (fileList) => {
    const videos = Array.from(fileList || []).filter((f) =>
      /\.(mp4|webm|mkv|mov|m4v|ogv|avi)$/i.test(f.name || '') || (f.type || '').startsWith('video/'),
    );
    if (!videos.length) {
      onNotify?.('请选择 MP4、WebM、MKV、MOV 等视频文件');
      return;
    }
    setUploading(true);
    setUploadProgressText(`准备上传 ${videos.length} 个视频...`);
    try {
      const colorKeys = Object.keys(COURSE_GRADIENTS);
      const firstFile = videos[0];
      const coverDataUrl = await extractVideoThumbnail(firstFile);
      const firstUp = await api.uploadFile(firstFile, {
        moduleName: '课程',
        category: 'video',
        onProgress: (pct) => setUploadProgressText(`上传中 (1/${videos.length}) ${pct}%`),
      });
      const courseTitle = videos.length > 1
        ? `${firstFile.name.replace(/\.[^.]+$/, '')} 等 ${videos.length} 节课程`
        : firstFile.name.replace(/\.[^.]+$/, '');

      const created = await api.createCourse({
        title: courseTitle,
        instructor: '本地视频',
        platform: '本地视频',
        category: categoryFilter !== '全部' ? categoryFilter : (allCategories[0] || '计算机与AI'),
        source_type: 'local',
        file_id: firstUp.file.id,
        cover_color: colorKeys[courses.length % colorKeys.length],
        cover_image: coverDataUrl,
        total_episodes: videos.length,
        notes: `已导入本地视频课程（共 ${videos.length} 节）`,
      });

      // Add remaining videos as episodes into the same course
      for (let i = 1; i < videos.length; i++) {
        const up = await api.uploadFile(videos[i], {
          moduleName: '课程',
          category: 'video',
          onProgress: (pct) => setUploadProgressText(`上传中 (${i + 1}/${videos.length}) ${pct}%`),
        });
        await api.addCourseEpisode(created.course.id, {
          title: videos[i].name.replace(/\.[^.]+$/, ''),
          source_type: 'local',
          file_id: up.file.id,
        });
      }

      await onRefreshAll?.();
      onNotify?.(`已上传本地课程《${courseTitle}》`);
    } catch (err) {
      onNotify?.(err.message || '本地视频上传失败');
    } finally {
      setUploading(false);
      setUploadProgressText('');
    }
  };

  // Smart URL Parse (Bilibili BV / b23.tv / YouTube / MOOC / Direct video)
  const handleParseUrl = async () => {
    if (!urlInput.trim() || parsingUrl) return;
    setParsingUrl(true);
    try {
      const parsed = await api.parseCourseUrl(urlInput.trim());
      setUrlForm((prev) => ({
        ...prev,
        title: parsed.title || prev.title,
        instructor: parsed.instructor || '',
        platform: parsed.platform || '在线网课',
        source_type: parsed.source_type || 'web',
        source_url: parsed.source_url || urlInput.trim(),
        bvid: parsed.bvid || '',
        cover_image: parsed.cover_image || '',
        current_episode: parsed.current_episode || 1,
        total_episodes: parsed.total_episodes || 1,
        pages: parsed.pages || [],
      }));
      onNotify?.(
        parsed.source_type === 'bilibili'
          ? `已识别 B站课程${parsed.pages?.length > 1 ? `（含 ${parsed.pages.length} 个分P）` : ''}`
          : `已识别为 ${parsed.platform}`,
      );
    } catch (err) {
      onNotify?.(err.message);
    } finally {
      setParsingUrl(false);
    }
  };

  const handleCreateUrlCourse = async (e) => {
    e.preventDefault();
    if (!urlForm.title.trim()) return;
    try {
      await api.createCourse({
        ...urlForm,
        source_url: urlForm.source_url || urlInput.trim(),
      });
      await onRefreshAll?.();
      setUrlModalOpen(false);
      setUrlInput('');
      setUrlForm({
        title: '',
        instructor: '',
        platform: '哔哩哔哩',
        category: allCategories[0] || '计算机与AI',
        source_type: 'bilibili',
        source_url: '',
        bvid: '',
        cover_image: '',
        cover_color: 'matcha',
        current_episode: 1,
        total_episodes: 1,
        pages: [],
        notes: '',
      });
      onNotify?.(`已接入在线课程《${urlForm.title}》`);
    } catch (err) {
      onNotify?.(err.message);
    }
  };

  const handleDeleteCourse = async (course, e) => {
    e?.stopPropagation();
    await api.deleteCourse(course.id);
    await onRefreshAll?.();
    onNotify?.(`已移除课程《${course.title}》`);
  };

  return (
    <section
      className="space-y-4 pb-8 relative"
      onDragEnter={(e) => {
        if (!e.dataTransfer?.types?.includes('Files')) return;
        e.preventDefault();
        dragDepthRef.current += 1;
        setDragActive(true);
      }}
      onDragOver={(e) => {
        if (!e.dataTransfer?.types?.includes('Files')) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
      }}
      onDragLeave={(e) => {
        if (!e.dataTransfer?.types?.includes('Files')) return;
        e.preventDefault();
        dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
        if (dragDepthRef.current === 0) setDragActive(false);
      }}
      onDrop={async (e) => {
        e.preventDefault();
        dragDepthRef.current = 0;
        setDragActive(false);
        await handleUploadLocalVideos(e.dataTransfer?.files);
      }}
    >
      {/* Drag & Drop Local Video Overlay */}
      {dragActive && (
        <div
          className="fixed inset-4 z-50 rounded-3xl border-2 border-dashed flex flex-col items-center justify-center gap-3 backdrop-blur-md pointer-events-none"
          style={{ borderColor: 'var(--desk-accent)', backgroundColor: 'rgba(94, 139, 73, 0.14)', color: 'var(--desk-text)' }}
        >
          <div className="w-16 h-16 rounded-2xl flex items-center justify-center shadow-lg" style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}>
            <Upload className="w-8 h-8" />
          </div>
          <div className="text-lg font-bold">松手即可上传本地课程视频</div>
          <div className="text-xs opacity-80">支持一次拖入多个 MP4 / WebM / MKV / MOV 自动组成多节课程合集</div>
        </div>
      )}

      {/* Hero Header Card */}
      <div
        className="desk-card rounded-2xl p-4 sm:p-5 space-y-4 relative overflow-hidden"
        style={{ backgroundImage: 'radial-gradient(circle at top right, var(--desk-accent-soft) 0%, transparent 48%)' }}
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h2 className="text-lg font-bold tracking-tight flex items-center gap-2">
                <span>🎓</span>
                <span>在线课程</span>
              </h2>
              <div className="flex items-center gap-1.5 text-xs">
                <span className="px-2.5 py-0.5 rounded-full font-medium tabular-nums" style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}>
                  共 {stats.total} 门
                </span>
                <span className="px-2.5 py-0.5 rounded-full tabular-nums" style={{ backgroundColor: 'var(--desk-card-soft)', color: 'var(--desk-muted)', border: '1px solid var(--desk-border)' }}>
                  在学 {stats.learning}
                </span>
                <span className="px-2.5 py-0.5 rounded-full tabular-nums" style={{ backgroundColor: 'var(--desk-card-soft)', color: 'var(--desk-muted)', border: '1px solid var(--desk-border)' }}>
                  已学完 {stats.finished}
                </span>
                <span className="hidden sm:inline-flex px-2.5 py-0.5 rounded-full tabular-nums" style={{ backgroundColor: 'var(--desk-card-soft)', color: 'var(--desk-muted)', border: '1px solid var(--desk-border)' }}>
                  累计 {stats.hours}h
                </span>
              </div>
            </div>
            <p className="text-xs" style={{ color: 'var(--desk-muted)' }}>
              支持直接拖入本地视频（MP4/WebM/MKV），或粘贴 B站 / YouTube / MOOC 网址在线看课 · 内置时间戳笔记与截帧 AI 助教
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={videoInputRef}
              type="file"
              accept="video/*,.mp4,.webm,.mkv,.mov"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) handleUploadLocalVideos(e.target.files);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => videoInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium cursor-pointer transition hover:opacity-85 disabled:opacity-50"
              style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border-strong)', color: 'var(--desk-text)' }}
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{uploading ? (uploadProgressText || '上传视频中...') : '上传本地视频'}</span>
            </button>

            <button
              type="button"
              disabled={importingFolder}
              onClick={handleZeroCopyFolderImport}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium cursor-pointer transition hover:opacity-85 disabled:opacity-50"
              style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border-strong)', color: 'var(--desk-accent-strong)' }}
              title="直接扫描电脑里的课程文件夹并外链播放，不复制几十 GB 大文件，零额外硬盘占用"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              <span>{importingFolder ? '扫描中...' : '零拷贝导入文件夹'}</span>
            </button>

            <button
              type="button"
              onClick={() => setUrlModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold cursor-pointer shadow-sm transition hover:opacity-90"
              style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>接入网址 / B站课程</span>
            </button>
          </div>
        </div>

        {/* Filters Row */}
        <div className="space-y-2.5 pt-3 border-t" style={{ borderColor: 'var(--desk-border)' }}>
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              {[
                { id: 'all', label: '全部课程', cnt: stats.total },
                { id: 'learning', label: '正在学习', cnt: stats.learning },
                { id: 'want', label: '待学清单', cnt: stats.want },
                { id: 'finished', label: '已学完', cnt: stats.finished },
              ].map((t) => {
                const active = statusFilter === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setStatusFilter(t.id)}
                    className="px-3 py-1 rounded-xl font-medium cursor-pointer transition inline-flex items-center gap-1.5"
                    style={{
                      backgroundColor: active ? 'var(--desk-accent)' : 'var(--desk-card-soft)',
                      color: active ? 'var(--desk-accent-fg)' : 'var(--desk-muted)',
                    }}
                  >
                    <span>{t.label}</span>
                    <span className="text-[10px] opacity-80 tabular-nums">{t.cnt}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2">
              <div className="inline-flex rounded-xl border p-0.5" style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card-soft)' }}>
                <button
                  type="button"
                  onClick={() => setDisplayMode('grid')}
                  className="p-1 rounded-lg cursor-pointer"
                  style={displayMode === 'grid' ? { backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' } : { color: 'var(--desk-muted)' }}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setDisplayMode('list')}
                  className="p-1 rounded-lg cursor-pointer"
                  style={displayMode === 'list' ? { backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' } : { color: 'var(--desk-muted)' }}
                >
                  <ListIcon className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="flex items-center gap-2 px-3 py-1 rounded-xl border w-full sm:w-52 text-xs" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
                <Search className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--desk-muted)' }} />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="搜索课程名或讲师/UP主..."
                  className="flex-1 bg-transparent outline-none min-w-0"
                  style={{ color: 'var(--desk-text)' }}
                />
              </div>
            </div>
          </div>

          {/* Hierarchical Category Navigation (Up to 3 levels) */}
          {(() => {
            const activeParts = categoryFilter === '全部' ? [] : categoryFilter.split(CAT_SEP).filter(Boolean);
            const activeL1 = activeParts[0] || '';
            const activeL2Path = activeParts.length >= 2 ? `${activeParts[0]}${CAT_SEP}${activeParts[1]}` : '';
            const l1Node = catTree.find((n) => n.path === activeL1) || null;
            const l2Node = l1Node?.children?.find((n) => n.path === activeL2Path) || null;
            const canQuickAddChild = categoryFilter !== '全部' && getCatDepth(categoryFilter) < MAX_CAT_DEPTH;

            return (
              <div className="space-y-1.5 text-xs">
                <div className="flex items-center gap-1.5 overflow-x-auto desk-scrollbar pb-0.5">
                  <span className="inline-flex items-center gap-1 text-[11px] shrink-0 mr-0.5" style={{ color: 'var(--desk-muted)' }}>
                    <Tag className="w-3 h-3" /> 方向:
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
                    全部 ({courses.length})
                  </button>
                  {catTree.map((node) => {
                    const active = activeL1 === node.path;
                    const isDrop = dropCatPath === node.path;
                    const cnt = courses.filter((c) => isInCatOrDescendant(c.category, node.path)).length;
                    return (
                      <button
                        key={node.path}
                        type="button"
                        onDragOver={(e) => { if (dragCourseId) { e.preventDefault(); setDropCatPath(node.path); } }}
                        onDragLeave={() => setDropCatPath('')}
                        onDrop={(e) => { e.preventDefault(); handleDropCourseOnCat(node.path); }}
                        onClick={() => setCategoryFilter(categoryFilter === node.path ? '全部' : node.path)}
                        className="px-2.5 py-0.5 rounded-full border shrink-0 cursor-pointer transition inline-flex items-center gap-1"
                        style={{
                          borderColor: isDrop || active ? 'var(--desk-accent)' : 'var(--desk-border)',
                          backgroundColor: isDrop ? 'var(--desk-accent)' : active ? 'var(--desk-accent-soft)' : 'transparent',
                          color: isDrop ? 'var(--desk-accent-fg)' : active ? 'var(--desk-accent-strong)' : 'var(--desk-muted)',
                          fontWeight: isDrop || active ? 600 : 400,
                        }}
                        title="点击筛选，或直接拖入课程改分类"
                      >
                        <span>{node.name}</span>
                        {cnt > 0 && <span className="text-[10px] opacity-75 tabular-nums">{cnt}</span>}
                        {node.children.length > 0 && <span className="text-[9px] opacity-60">▾</span>}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => { setNewCatParent(''); setCatManagerOpen(true); }}
                    className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border border-dashed shrink-0 cursor-pointer"
                    style={{ borderColor: 'var(--desk-border-strong)', color: 'var(--desk-accent-strong)' }}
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
                      const cnt = courses.filter((c) => isInCatOrDescendant(c.category, sub.path)).length;
                      return (
                        <button
                          key={sub.path}
                          type="button"
                          onDragOver={(e) => { if (dragCourseId) { e.preventDefault(); setDropCatPath(sub.path); } }}
                          onDragLeave={() => setDropCatPath('')}
                          onDrop={(e) => { e.preventDefault(); handleDropCourseOnCat(sub.path); }}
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
                      onClick={() => { setNewCatParent(l1Node.path); setCatManagerOpen(true); }}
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
                      const cnt = courses.filter((c) => isInCatOrDescendant(c.category, sub3.path)).length;
                      return (
                        <button
                          key={sub3.path}
                          type="button"
                          onDragOver={(e) => { if (dragCourseId) { e.preventDefault(); setDropCatPath(sub3.path); } }}
                          onDragLeave={() => setDropCatPath('')}
                          onDrop={(e) => { e.preventDefault(); handleDropCourseOnCat(sub3.path); }}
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
                      onClick={() => { setNewCatParent(l2Node.path); setCatManagerOpen(true); }}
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
      </div>

      {/* #16 Recent Watching Quick-Resume Strip */}
      {recentCourses.length > 0 && (
        <div className="desk-card rounded-2xl px-4 py-2.5 flex flex-wrap items-center gap-2.5 text-xs">
          <span className="text-[11px] font-bold shrink-0 inline-flex items-center gap-1" style={{ color: 'var(--desk-accent-strong)' }}>
            <Play className="w-3.5 h-3.5 fill-current" /> 继续上次学习
          </span>
          {recentCourses.map((rc) => (
            <button
              key={rc.id}
              type="button"
              onClick={() => setPlayingCourse(rc)}
              className="inline-flex items-center gap-2 px-3 py-1 rounded-xl border cursor-pointer hover:opacity-90 transition max-w-[280px]"
              style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
            >
              <span className="font-semibold truncate">{rc.title}</span>
              <span className="text-[10px] px-1.5 py-0.5 rounded-md tabular-nums shrink-0 font-semibold" style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}>
                P{rc.current_episode || 1} · {rc.progress || 0}%
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Course Grid / List */}
      <div className="desk-card rounded-2xl p-5">
        {filteredCourses.length === 0 ? (
          <div className="py-16 text-center space-y-3 text-xs" style={{ color: 'var(--desk-muted)' }}>
            <div className="text-3xl">🎬</div>
            <div className="text-sm font-semibold" style={{ color: 'var(--desk-text)' }}>
              {categoryFilter !== '全部' ? `「${categoryFilter}」下还没有课程` : '还没有添加在线课程'}
            </div>
            <div>点击下方按钮直接导入到{categoryFilter !== '全部' ? `「${categoryFilter}」` : '课程库'}，或拖入本地 MP4 视频</div>
            <div className="flex items-center justify-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  if (categoryFilter !== '全部') setUrlForm((f) => ({ ...f, category: categoryFilter }));
                  setUrlModalOpen(true);
                }}
                className="px-4 py-1.5 rounded-xl font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
              >
                粘贴 B站 / 网课网址
              </button>
              <button
                type="button"
                onClick={() => videoInputRef.current?.click()}
                className="px-4 py-1.5 rounded-xl border font-medium cursor-pointer"
                style={{ borderColor: 'var(--desk-border-strong)', backgroundColor: 'var(--desk-card-soft)', color: 'var(--desk-text)' }}
              >
                上传本地视频
              </button>
            </div>
          </div>
        ) : displayMode === 'list' ? (
          <div className="divide-y" style={{ borderColor: 'var(--desk-border)' }}>
            {filteredCourses.map((course) => (
              <div
                key={course.id}
                draggable
                onDragStart={() => setDragCourseId(course.id)}
                onDragEnd={() => { setDragCourseId(null); setDropCatPath(''); }}
                onClick={() => setPlayingCourse(course)}
                onContextMenu={(e) => openCourseCtxMenu(e, course)}
                className="py-3 flex items-center gap-4 cursor-pointer hover:opacity-95"
                style={{ borderColor: 'var(--desk-border)' }}
              >
                <div
                  className="w-28 aspect-video rounded-xl overflow-hidden shrink-0 relative flex items-center justify-center"
                  style={{ background: COURSE_GRADIENTS[course.cover_color] || COURSE_GRADIENTS.matcha }}
                >
                  {course.cover_image && (
                    <img src={course.cover_image} alt={course.title} referrerPolicy="no-referrer" className="absolute inset-0 w-full h-full object-cover" />
                  )}
                  <div className="relative z-10 w-7 h-7 rounded-full bg-black/55 text-white flex items-center justify-center">
                    <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                  </div>
                </div>
                <div className="flex-1 min-w-0 space-y-1">
                  <div className="flex items-center gap-1.5">
                    {course.is_pinned === 1 && <span>📌</span>}
                    <span className="text-sm font-semibold truncate">{course.title}</span>
                    <span className="px-1.5 py-0.5 rounded text-[10px]" style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}>
                      {course.platform}
                    </span>
                  </div>
                  <div className="text-xs flex items-center gap-2" style={{ color: 'var(--desk-muted)' }}>
                    <span>{course.instructor || '未填讲师'}</span>
                    <span>·</span>
                    <span>{course.category}</span>
                    <span>·</span>
                    <span>共 {course.episode_count || course.total_episodes || 1} 节</span>
                    <span>·</span>
                    <span>笔记 {course.note_count || 0} 条</span>
                  </div>
                </div>
                <div className="hidden sm:flex items-center gap-2 w-28 shrink-0">
                  <div className="flex-1 h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--desk-border)' }}>
                    <div className="h-full rounded-full" style={{ width: `${course.progress || 0}%`, backgroundColor: 'var(--desk-accent)' }} />
                  </div>
                  <span className="text-xs tabular-nums font-medium">{course.progress || 0}%</span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setPlanCourse(course);
                    }}
                    className="p-1.5 rounded-lg opacity-60 hover:opacity-100 cursor-pointer"
                    title="倒排结课计划（生成主页每日任务）"
                  >
                    <CalendarClock className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setEditingCourse({ ...course });
                    }}
                    className="p-1.5 rounded-lg opacity-60 hover:opacity-100 cursor-pointer"
                    title="编辑课程信息"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => handleDeleteCourse(course, e)}
                    className="p-1.5 rounded-lg opacity-60 hover:opacity-100 cursor-pointer"
                    style={{ color: 'var(--desk-danger-text)' }}
                    title="移除课程"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
            {filteredCourses.map((course) => (
              <div
                key={course.id}
                draggable
                onDragStart={() => setDragCourseId(course.id)}
                onDragEnd={() => { setDragCourseId(null); setDropCatPath(''); }}
                onClick={() => setPlayingCourse(course)}
                onContextMenu={(e) => openCourseCtxMenu(e, course)}
                className="group rounded-2xl border overflow-hidden cursor-pointer transition-all duration-200 hover:-translate-y-1 flex flex-col"
                style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
              >
                {/* 16:9 Widescreen Cover */}
                <div
                  className="relative aspect-video w-full overflow-hidden flex flex-col justify-between p-2.5"
                  style={{ background: COURSE_GRADIENTS[course.cover_color] || COURSE_GRADIENTS.matcha }}
                >
                  {course.cover_image && (
                    <img
                      src={course.cover_image}
                      alt={course.title}
                      referrerPolicy="no-referrer"
                      className="absolute inset-0 w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/15 to-black/25 pointer-events-none" />

                  <div className="relative z-10 flex items-center justify-between gap-1">
                    <PlatformBadge sourceType={course.source_type} platform={course.platform} />
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setPlanCourse(course);
                        }}
                        className="p-1 rounded-lg bg-black/45 text-white hover:bg-black/65 cursor-pointer"
                        title="倒排结课计划（自动生成每日任务同步主页）"
                      >
                        <CalendarClock className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditingCourse({ ...course });
                        }}
                        className="p-1 rounded-lg bg-black/45 text-white hover:bg-black/65 cursor-pointer"
                        title="编辑课程信息"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={async (e) => {
                          e.stopPropagation();
                          await api.updateCourse(course.id, { is_pinned: course.is_pinned === 1 ? 0 : 1 });
                          onRefreshAll?.();
                        }}
                        className="p-1 rounded-lg bg-black/45 text-white hover:bg-black/65 cursor-pointer"
                        title={course.is_pinned === 1 ? '取消置顶' : '置顶课程'}
                      >
                        <Pin className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => handleDeleteCourse(course, e)}
                        className="p-1 rounded-lg bg-black/45 text-white hover:bg-red-600/80 cursor-pointer"
                        title="移除课程"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>

                  {/* Center Play Button on Hover */}
                  <div className="relative z-10 my-auto flex justify-center">
                    <div className="w-11 h-11 rounded-full bg-white/90 text-[#2c3629] shadow-xl flex items-center justify-center transition-transform group-hover:scale-110">
                      <Play className="w-5 h-5 fill-current ml-0.5" />
                    </div>
                  </div>

                  <div className="relative z-10 flex items-center justify-between text-[11px] text-white/90">
                    <span>共 {course.episode_count || course.total_episodes || 1} 节</span>
                    <span className="tabular-nums font-semibold">{course.progress || 0}%</span>
                  </div>
                </div>

                {/* Progress Thin Bar */}
                <div className="h-1 w-full" style={{ backgroundColor: 'var(--desk-border)' }}>
                  <div className="h-full transition-all" style={{ width: `${course.progress || 0}%`, backgroundColor: 'var(--desk-accent)' }} />
                </div>

                {/* Card Meta */}
                <div className="p-3.5 space-y-2 flex-1 flex flex-col justify-between text-xs">
                  <div className="space-y-1">
                    <div className="font-semibold text-sm line-clamp-2 leading-snug" title={course.title}>
                      {course.is_pinned === 1 ? '📌 ' : ''}{course.title}
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[11px]" style={{ color: 'var(--desk-muted)' }}>
                      <span className="truncate">{course.instructor || '在线讲师'}</span>
                      <span className="px-1.5 py-0.5 rounded shrink-0" style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}>
                        {course.category}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t text-[11px]" style={{ borderColor: 'var(--desk-border)', color: 'var(--desk-muted)' }}>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" /> {course.total_minutes || 0} 分钟
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <NotebookPen className="w-3 h-3" /> {course.note_count || 0} 条笔记
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Add Online Course URL Modal (Bilibili / YouTube / MOOC / Direct Video) */}
      {urlModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-[2px]"
          onClick={(e) => e.target === e.currentTarget && setUrlModalOpen(false)}
        >
          <form onSubmit={handleCreateUrlCourse} className="w-full max-w-xl desk-card rounded-2xl overflow-hidden shadow-2xl text-xs">
            <div className="px-4 py-3 border-b flex items-center justify-between" style={{ backgroundColor: 'var(--desk-sidebar)', borderColor: 'var(--desk-border)' }}>
              <span className="text-sm font-semibold flex items-center gap-1.5">
                <Link2 className="w-4 h-4" /> 接入在线课程网址（支持 B站 / YouTube / 网课 / 视频直链）
              </span>
              <button type="button" onClick={() => setUrlModalOpen(false)} className="w-7 h-7 rounded-xl border flex items-center justify-center cursor-pointer" style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)' }}>
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3">
              {/* URL Input + Auto-Detect Button */}
              <div className="space-y-1">
                <label style={{ color: 'var(--desk-muted)' }}>粘贴视频或课程网址（可直接粘贴 B站分享口令或 BV 号）</label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    placeholder="例如：https://www.bilibili.com/video/BV1xx411c7mD 或 BV号"
                    className="flex-1 px-3 py-2 rounded-xl border outline-none"
                    style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                  />
                  <button
                    type="button"
                    disabled={parsingUrl || !urlInput.trim()}
                    onClick={handleParseUrl}
                    className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl font-semibold cursor-pointer shrink-0 disabled:opacity-45"
                    style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{parsingUrl ? '识别中...' : '智能识别'}</span>
                  </button>
                </div>
              </div>

              {urlForm.cover_image && (
                <div className="flex items-center gap-3 p-2.5 rounded-xl border" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
                  <img src={urlForm.cover_image} alt="封面预览" referrerPolicy="no-referrer" className="w-24 aspect-video object-cover rounded-lg" />
                  <div className="min-w-0 space-y-0.5">
                    <div className="font-semibold truncate">{urlForm.title}</div>
                    <div style={{ color: 'var(--desk-muted)' }}>
                      {urlForm.platform} {urlForm.instructor ? `· UP主/讲师：${urlForm.instructor}` : ''} {urlForm.pages?.length > 1 ? `· 自动识别 ${urlForm.pages.length} 个分P` : ''}
                    </div>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="space-y-1">
                  <span style={{ color: 'var(--desk-muted)' }}>课程标题（必填）</span>
                  <input
                    type="text"
                    required
                    value={urlForm.title}
                    onChange={(e) => setUrlForm({ ...urlForm, title: e.target.value })}
                    placeholder="例如：吴恩达机器学习 / MIT 线性代数"
                    className="w-full px-3 py-1.5 rounded-xl border outline-none"
                    style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                  />
                </label>
                <label className="space-y-1">
                  <span style={{ color: 'var(--desk-muted)' }}>讲师 / UP主</span>
                  <input
                    type="text"
                    value={urlForm.instructor}
                    onChange={(e) => setUrlForm({ ...urlForm, instructor: e.target.value })}
                    placeholder="例如：3Blue1Brown / 宋浩老师"
                    className="w-full px-3 py-1.5 rounded-xl border outline-none"
                    style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <label className="space-y-1">
                  <span style={{ color: 'var(--desk-muted)' }}>课程方向分类</span>
                  <select
                    value={urlForm.category}
                    onChange={(e) => setUrlForm({ ...urlForm, category: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-xl border outline-none cursor-pointer"
                    style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                  >
                    {allCategories.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </label>
                <label className="space-y-1">
                  <span style={{ color: 'var(--desk-muted)' }}>平台标签</span>
                  <input
                    type="text"
                    value={urlForm.platform}
                    onChange={(e) => setUrlForm({ ...urlForm, platform: e.target.value })}
                    className="w-full px-3 py-1.5 rounded-xl border outline-none"
                    style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                  />
                </label>
              </div>

              <textarea
                rows={2}
                value={urlForm.notes}
                onChange={(e) => setUrlForm({ ...urlForm, notes: e.target.value })}
                placeholder="学习目标或课程简介（可选）..."
                className="w-full px-3 py-2 rounded-xl border outline-none resize-none"
                style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
              />
            </div>

            <div className="px-4 py-3 border-t flex justify-end gap-2" style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card-soft)' }}>
              <button type="button" onClick={() => setUrlModalOpen(false)} className="px-3 py-1.5 rounded-xl border cursor-pointer" style={{ borderColor: 'var(--desk-border)' }}>
                取消
              </button>
              <button type="submit" className="px-4 py-1.5 rounded-xl font-semibold cursor-pointer" style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}>
                加入课程库
              </button>
            </div>
          </form>
        </div>
      )}

      {/* #15 Right-Click Context Menu for Course Cards */}
      {ctxMenu && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="fixed z-[95] w-48 desk-card rounded-2xl p-1.5 shadow-2xl border text-xs space-y-0.5 view-enter"
          style={{ left: `${ctxMenu.x}px`, top: `${ctxMenu.y}px`, borderColor: 'var(--desk-border-strong)' }}
        >
          <div className="px-2 py-1 text-[10px] font-bold truncate border-b mb-1" style={{ borderColor: 'var(--desk-border)', color: 'var(--desk-muted)' }}>
            🎬 {ctxMenu.course.title}
          </div>
          <button
            type="button"
            onClick={() => {
              const c = ctxMenu.course;
              setCtxMenu(null);
              setPlayingCourse(c);
            }}
            className="w-full text-left px-2.5 py-1.5 rounded-xl hover:bg-black/5 cursor-pointer flex items-center gap-2 font-medium"
          >
            <Play className="w-3.5 h-3.5" style={{ color: 'var(--desk-accent-strong)' }} />
            <span>打开播放课程</span>
          </button>
          <button
            type="button"
            onClick={async () => {
              const c = ctxMenu.course;
              setCtxMenu(null);
              await api.updateCourse(c.id, { is_pinned: c.is_pinned === 1 ? 0 : 1 });
              await onRefreshAll?.();
            }}
            className="w-full text-left px-2.5 py-1.5 rounded-xl hover:bg-black/5 cursor-pointer flex items-center gap-2"
          >
            <Pin className="w-3.5 h-3.5" />
            <span>{ctxMenu.course.is_pinned === 1 ? '取消置顶' : '置顶课程'}</span>
          </button>
          <div className="px-2 py-1 space-y-1">
            <div className="text-[10px]" style={{ color: 'var(--desk-muted)' }}>快速改分类</div>
            <select
              value={ctxMenu.course.category || ''}
              onChange={async (e) => {
                const cat = e.target.value;
                const c = ctxMenu.course;
                setCtxMenu(null);
                await api.updateCourse(c.id, { category: cat });
                await onRefreshAll?.();
                onNotify?.(`已将《${c.title}》移至「${cat}」`);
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
              const c = ctxMenu.course;
              setCtxMenu(null);
              setPlanCourse(c);
            }}
            className="w-full text-left px-2.5 py-1.5 rounded-xl hover:bg-black/5 cursor-pointer flex items-center gap-2"
          >
            <CalendarClock className="w-3.5 h-3.5" />
            <span>倒排结课计划</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const c = ctxMenu.course;
              setCtxMenu(null);
              setEditingCourse({ ...c });
            }}
            className="w-full text-left px-2.5 py-1.5 rounded-xl hover:bg-black/5 cursor-pointer flex items-center gap-2"
          >
            <Pencil className="w-3.5 h-3.5" />
            <span>编辑课程信息</span>
          </button>
          <div className="border-t my-1" style={{ borderColor: 'var(--desk-border)' }} />
          <button
            type="button"
            onClick={(e) => {
              const c = ctxMenu.course;
              setCtxMenu(null);
              handleDeleteCourse(c, e);
            }}
            className="w-full text-left px-2.5 py-1.5 rounded-xl hover:bg-red-500/10 cursor-pointer flex items-center gap-2 font-medium"
            style={{ color: 'var(--desk-danger-text)' }}
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>移除课程</span>
          </button>
        </div>
      )}

      {/* Custom Course Category Manager Modal (Supports up to 3 levels) */}
      {catManagerOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-[2px]"
          onClick={(e) => e.target === e.currentTarget && setCatManagerOpen(false)}
        >
          <div className="w-full max-w-md desk-card rounded-2xl overflow-hidden shadow-2xl text-xs">
            <div className="px-4 py-3 border-b flex items-center justify-between" style={{ backgroundColor: 'var(--desk-sidebar)', borderColor: 'var(--desk-border)' }}>
              <span className="text-sm font-semibold">🏷️ 课程方向分类管理（最多嵌套 3 层）</span>
              <button type="button" onClick={() => setCatManagerOpen(false)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-4 space-y-3">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const seg = newCatInput.trim().replace(/\s*\/\s*/g, '-').slice(0, 24);
                  if (!seg) return;
                  if (newCatParent && getCatDepth(newCatParent) >= MAX_CAT_DEPTH) {
                    onNotify?.(`最多支持嵌套 ${MAX_CAT_DEPTH} 层分类`);
                    return;
                  }
                  const fullPath = newCatParent ? `${newCatParent}${CAT_SEP}${seg}` : seg;
                  if (!customCategories.includes(fullPath)) {
                    await persistCategories([...customCategories, fullPath]);
                  }
                  setNewCatInput('');
                }}
                className="space-y-2"
              >
                <div className="flex items-center gap-2">
                  <select
                    value={newCatParent}
                    onChange={(e) => setNewCatParent(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-xl border outline-none"
                    style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                    title="选择上级分类"
                  >
                    <option value="">作为一级主分类</option>
                    {flatCustomCatNodes
                      .filter((n) => n.depth < MAX_CAT_DEPTH)
                      .map((n) => (
                        <option key={n.path} value={n.path}>
                          ↳ 归属：{n.path}
                        </option>
                      ))}
                  </select>
                </div>
                <div className="flex gap-2">
                  <input
                    autoFocus
                    type="text"
                    value={newCatInput}
                    onChange={(e) => setNewCatInput(e.target.value)}
                    placeholder={newCatParent ? `在「${getCatShortName(newCatParent)}」下新建子分类...` : '输入新分类（如 考研数学 / 深度学习）'}
                    className="flex-1 px-3 py-1.5 rounded-xl border outline-none"
                    style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                  />
                  <button type="submit" className="px-3.5 py-1.5 rounded-xl font-semibold cursor-pointer" style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}>
                    添加
                  </button>
                </div>
              </form>

              <div className="max-h-64 overflow-y-auto desk-scrollbar space-y-1 pr-0.5">
                {flatCustomCatNodes.map((node) => {
                  const cnt = courses.filter((c) => isInCatOrDescendant(c.category, node.path)).length;
                  const indentPx = node.depth === 1 ? 10 : node.depth === 2 ? 26 : 42;
                  return (
                    <div
                      key={node.path}
                      className="group w-full flex items-center justify-between gap-2 pr-2 py-1.5 rounded-xl border transition"
                      style={{
                        paddingLeft: `${indentPx}px`,
                        backgroundColor: newCatParent === node.path ? 'var(--desk-accent-soft)' : 'var(--desk-card-soft)',
                        borderColor: newCatParent === node.path ? 'var(--desk-accent)' : 'var(--desk-border)',
                      }}
                    >
                      <span className="truncate flex items-center gap-1.5 min-w-0">
                        {node.depth > 1 && <span className="opacity-45 font-mono text-[10px]">└</span>}
                        <span className="truncate font-medium">{node.name}</span>
                        <span className="text-[10px] opacity-60 tabular-nums shrink-0">({cnt})</span>
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        {node.depth < MAX_CAT_DEPTH && (
                          <button
                            type="button"
                            onClick={() => setNewCatParent(node.path)}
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
                              if (!(await confirmDelete(`课程分类「${node.path}」`, '该分类及下级子分类将被移除，课程本身保留。'))) return;
                              const next = customCategories.filter((c) => !isInCatOrDescendant(c, node.path));
                              await persistCategories(next.length ? next : ['通识技能']);
                              if (categoryFilter !== '全部' && isInCatOrDescendant(categoryFilter, node.path)) {
                                setCategoryFilter('全部');
                              }
                              if (newCatParent && isInCatOrDescendant(newCatParent, node.path)) {
                                setNewCatParent('');
                              }
                            }}
                            className="p-0.5 rounded opacity-60 hover:opacity-100 hover:text-red-500 cursor-pointer"
                            title="删除分类及下级子分类（课程保留）"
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
            <div className="px-4 py-2.5 border-t flex justify-end" style={{ borderColor: 'var(--desk-border)' }}>
              <button type="button" onClick={() => setCatManagerOpen(false)} className="px-4 py-1 rounded-xl font-semibold cursor-pointer" style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}>
                完成
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Course Metadata Modal */}
      {editingCourse && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-[2px]"
          onClick={(e) => e.target === e.currentTarget && setEditingCourse(null)}
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!editingCourse.title?.trim()) return;
              await api.updateCourse(editingCourse.id, {
                title: editingCourse.title.trim(),
                instructor: editingCourse.instructor || '',
                category: editingCourse.category || allCategories[0] || '计算机与AI',
                status: editingCourse.status || 'learning',
                notes: editingCourse.notes || '',
              });
              setEditingCourse(null);
              await onRefreshAll?.();
              onNotify?.('课程信息已更新');
            }}
            className="w-full max-w-md desk-card rounded-2xl overflow-hidden shadow-2xl text-xs"
          >
            <div className="px-4 py-3 border-b flex items-center justify-between" style={{ backgroundColor: 'var(--desk-sidebar)', borderColor: 'var(--desk-border)' }}>
              <span className="text-sm font-semibold">编辑课程信息</span>
              <button type="button" onClick={() => setEditingCourse(null)} className="cursor-pointer opacity-70 hover:opacity-100">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3">
              <div className="space-y-1">
                <label className="font-medium">课程名称</label>
                <input
                  type="text"
                  required
                  value={editingCourse.title || ''}
                  onChange={(e) => setEditingCourse((c) => ({ ...c, title: e.target.value }))}
                  className="w-full px-3 py-1.5 rounded-xl border outline-none"
                  style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-medium">讲师 / UP主</label>
                  <input
                    type="text"
                    value={editingCourse.instructor || ''}
                    onChange={(e) => setEditingCourse((c) => ({ ...c, instructor: e.target.value }))}
                    className="w-full px-3 py-1.5 rounded-xl border outline-none"
                    style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-medium">课程分类</label>
                  <select
                    value={editingCourse.category || allCategories[0]}
                    onChange={(e) => setEditingCourse((c) => ({ ...c, category: e.target.value }))}
                    className="w-full px-3 py-1.5 rounded-xl border outline-none"
                    style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                  >
                    {allCategories.map((cat) => <option key={cat} value={cat}>{cat}</option>)}
                  </select>
                </div>
              </div>
              <div className="space-y-1">
                <label className="font-medium">学习状态</label>
                <select
                  value={editingCourse.status || 'learning'}
                  onChange={(e) => setEditingCourse((c) => ({ ...c, status: e.target.value }))}
                  className="w-full px-3 py-1.5 rounded-xl border outline-none"
                  style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                >
                  <option value="want">计划学习</option>
                  <option value="learning">正在学习</option>
                  <option value="finished">已学完</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="font-medium">课程简介 / 备注</label>
                <textarea
                  rows={2}
                  value={editingCourse.notes || ''}
                  onChange={(e) => setEditingCourse((c) => ({ ...c, notes: e.target.value }))}
                  className="w-full px-3 py-1.5 rounded-xl border outline-none resize-none"
                  style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                />
              </div>
            </div>
            <div className="px-4 py-2.5 border-t flex justify-end gap-2" style={{ borderColor: 'var(--desk-border)' }}>
              <button type="button" onClick={() => setEditingCourse(null)} className="px-3.5 py-1.5 rounded-xl border cursor-pointer" style={{ borderColor: 'var(--desk-border)' }}>
                取消
              </button>
              <button type="submit" className="px-4 py-1.5 rounded-xl font-semibold cursor-pointer" style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}>
                保存更改
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Feature 26: Countdown Study Plan -> Daily Tasks Generator Modal */}
      {planCourse && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-[2px]"
          onClick={(e) => e.target === e.currentTarget && setPlanCourse(null)}
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setCreatingPlan(true);
              try {
                const res = await api.createCourseStudyPlan(planCourse.id, {
                  target_days: planDays,
                  module_key: planModule,
                });
                setPlanCourse(null);
                await onRefreshAll?.();
                onNotify?.(`已生成 ${res.count} 天结课计划任务（每天约 ${res.perDay} 节），已同步至工作台主页与日历`);
              } catch (err) {
                onNotify?.(err.message);
              } finally {
                setCreatingPlan(false);
              }
            }}
            className="w-full max-w-md desk-card rounded-2xl overflow-hidden shadow-2xl text-xs"
          >
            <div className="px-4 py-3 border-b flex items-center justify-between" style={{ backgroundColor: 'var(--desk-sidebar)', borderColor: 'var(--desk-border)' }}>
              <span className="text-sm font-semibold flex items-center gap-1.5">
                <CalendarClock className="w-4 h-4" /> 倒排结课计划 · 同步主页任务
              </span>
              <button type="button" onClick={() => setPlanCourse(null)} className="cursor-pointer opacity-70 hover:opacity-100">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3">
              <div className="p-2.5 rounded-xl border" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
                <div className="font-semibold">🎓 {planCourse.title}</div>
                <div className="mt-0.5 opacity-75">
                  共 {planCourse.episode_count || planCourse.total_episodes || 1} 节 · 当前进度 {planCourse.progress || 0}%
                </div>
              </div>
              <div className="space-y-1">
                <label className="font-medium">计划在几天内学完（从今天起倒排）</label>
                <div className="flex items-center gap-2">
                  {[7, 14, 21, 30].map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setPlanDays(d)}
                      className="px-2.5 py-1 rounded-lg border cursor-pointer"
                      style={
                        planDays === d
                          ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)', borderColor: 'var(--desk-accent)' }
                          : { backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }
                      }
                    >
                      {d} 天
                    </button>
                  ))}
                  <input
                    type="number"
                    min="1"
                    max="60"
                    value={planDays}
                    onChange={(e) => setPlanDays(Math.max(1, Math.min(60, Number(e.target.value) || 7)))}
                    className="w-16 px-2 py-1 rounded-lg border outline-none text-right tabular-nums"
                    style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
                  />
                </div>
              </div>
              <div className="space-y-1">
                <label className="font-medium">归属工作台方向</label>
                <select
                  value={planModule}
                  onChange={(e) => setPlanModule(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-xl border outline-none"
                  style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                >
                  <option value="research">学习</option>
                  <option value="reading">语言</option>
                  <option value="fitness">工作</option>
                  <option value="finance">其他事项</option>
                  <option value="temp">临时任务</option>
                </select>
              </div>
            </div>
            <div className="px-4 py-2.5 border-t flex justify-end gap-2" style={{ borderColor: 'var(--desk-border)' }}>
              <button type="button" onClick={() => setPlanCourse(null)} className="px-3.5 py-1.5 rounded-xl border cursor-pointer" style={{ borderColor: 'var(--desk-border)' }}>
                取消
              </button>
              <button type="submit" disabled={creatingPlan} className="px-4 py-1.5 rounded-xl font-semibold cursor-pointer disabled:opacity-50" style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}>
                {creatingPlan ? '生成中...' : '一键生成每日学习任务'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Dedicated Course Classroom Player Modal */}
      {playingCourse && (
        <CoursePlayerModal
          course={playingCourse}
          initialJump={playingJump}
          aiConfigured={aiConfigured}
          aiModel={aiModel}
          onClose={() => { setPlayingCourse(null); setPlayingJump(null); }}
          onCourseMutated={() => onRefreshAll?.()}
          onNotify={onNotify}
          onOpenAiSettings={onOpenAiSettings}
        />
      )}
    </section>
  );
}
