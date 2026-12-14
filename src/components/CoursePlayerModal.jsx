import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  Check,
  Clock,
  ExternalLink,
  FileOutput,
  ListVideo,
  Maximize2,
  Minimize2,
  NotebookPen,
  PanelRightClose,
  PanelRightOpen,
  Pause,
  Pencil,
  PictureInPicture2,
  Pin,
  Play,
  Plus,
  RotateCcw,
  RotateCw,
  Send,
  Settings,
  SkipForward,
  Sliders,
  Sparkles,
  Trash2,
  Tv,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { api } from '../api.js';
import { renderMarkdownWithLatex } from '../utils/renderMarkdown.js';
import CourseAiSuitePanel from './CourseAiSuitePanel.jsx';

function formatTimeSec(sec = 0) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

function parseTimeLabelToSec(label = '') {
  const parts = String(label || '').trim().split(':').map((x) => Number(x));
  if (parts.some((n) => Number.isNaN(n) || n < 0)) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

// Minimal non-invasive cleanup for Bilibili (never override player layout so native seekbar/pause/fullscreen stay 100% intact)
const BILIBILI_CLEAN_CSS = `
  .bili-mini-mask,
  .bili-mini-login-wrapper,
  .login-panel-popover,
  [class*="login-modal"] {
    z-index: 100000 !important;
  }
`;

export default function CoursePlayerModal({
  course: initialCourse,
  initialJump = null,
  aiConfigured: initialAiConfigured,
  aiModel: initialAiModel,
  onClose,
  onCourseMutated,
  onNotify,
  onOpenAiSettings,
}) {
  const isDesktop = Boolean(typeof window !== 'undefined' && window.mossDesktop?.isDesktop);

  const [courseMeta, setCourseMeta] = useState(initialCourse);
  const [episodes, setEpisodes] = useState([]);
  const [notes, setNotes] = useState([]);
  const [activeEpIndex, setActiveEpIndex] = useState(Math.max(1, initialCourse.current_episode || 1));
  const [rightTab, setRightTab] = useState('notes'); // 'notes' | 'episodes' | 'ai'
  const [fullscreen, setFullscreen] = useState(false);
  const [hideSidePanel, setHideSidePanel] = useState(false);
  const [danmakuOn, setDanmakuOn] = useState(false);
  const [pureTheater, setPureTheater] = useState(true);
  const [webviewReady, setWebviewReady] = useState(false);
  const [webviewVideoDetected, setWebviewVideoDetected] = useState(false);

  // Playback State (shared by Native Video & Desktop Webview Video)
  const [playbackRate, setPlaybackRate] = useState(1);
  const [isPaused, setIsPaused] = useState(true);
  const [currentSec, setCurrentSec] = useState(initialCourse.last_position_sec || 0);
  const [durationSec, setDurationSec] = useState(0);
  const [sessionMinutes, setSessionMinutes] = useState(0);
  const [banner, setBanner] = useState('');

  // Notes Composer, Filters, Screenshot Note (#14), Auto-Pause (#15) & Inline Edit
  const [noteInput, setNoteInput] = useState('');
  const [noteImageData, setNoteImageData] = useState('');
  const [lightboxImg, setLightboxImg] = useState('');
  const [autoPauseOnType, setAutoPauseOnType] = useState(true);
  const pausedByNoteRef = useRef(false);
  const [noteTag, setNoteTag] = useState('#重点');
  const [manualStamp, setManualStamp] = useState('');
  const [noteScope, setNoteScope] = useState('all'); // 'all' | 'current'
  const [noteTagFilter, setNoteTagFilter] = useState('全部');
  const [editingNoteId, setEditingNoteId] = useState(null);
  const [editNoteContent, setEditNoteContent] = useState('');
  const [editNoteTag, setEditNoteTag] = useState('#重点');
  const [editNoteStamp, setEditNoteStamp] = useState('');

  const [exportingKb, setExportingKb] = useState(false);
  const [addingEp, setAddingEp] = useState(false);

  // Course AI Tutor, Mistakes, Subtitles & Automation State (#5-#13)
  const [aiConfigured, setAiConfigured] = useState(Boolean(initialAiConfigured));
  const [aiModel, setAiModel] = useState(initialAiModel || '');
  const [aiMessages, setAiMessages] = useState([]);
  const [aiInput, setAiInput] = useState('');
  const [aiImageData, setAiImageData] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [mistakes, setMistakes] = useState([]);
  const [subtitles, setSubtitles] = useState([]);
  const [aiExternalTrigger, setAiExternalTrigger] = useState(null);

  // Feature 5: Auto-next & Skip Intro/Outro
  const [skipConfigOpen, setSkipConfigOpen] = useState(false);
  const [skipIntroSec, setSkipIntroSec] = useState(Number(initialCourse.skip_intro_sec) || 0);
  const [skipOutroSec, setSkipOutroSec] = useState(Number(initialCourse.skip_outro_sec) || 0);
  const [autoNext, setAutoNext] = useState(initialCourse.auto_next !== 0);
  const [nextCountdown, setNextCountdown] = useState(null); // null | 3 | 2 | 1

  // Feature 6: PiP / Always-on-top & Video Zoom + Pan
  const [alwaysOnTop, setAlwaysOnTop] = useState(false);
  const [videoZoom, setVideoZoom] = useState(1);
  const [videoPan, setVideoPan] = useState({ x: 0, y: 0 });
  const panDragRef = useRef(null);

  // Feature 10: Timeline Segments quick add
  const [addingSegOpen, setAddingSegOpen] = useState(false);
  const [segLabelInput, setSegLabelInput] = useState('');
  const introSkippedEpRef = useRef(-1);
  const outroTriggeredEpRef = useRef(-1);

  const videoRef = useRef(null);
  const webviewRef = useRef(null);
  const playerBoxRef = useRef(null);
  const insertedCssKeyRef = useRef('');
  const autoWebFullAppliedRef = useRef(false);
  const addEpInputRef = useRef(null);
  const aiEndRef = useRef(null);
  const pendingMinRef = useRef(0);
  const restoredVideoRef = useRef(false);
  const pendingSeekRef = useRef(null); // { epIndex, sec } for cross-episode note jump
  const progressTimerRef = useRef(null);
  const latestRef = useRef({
    sec: initialCourse.last_position_sec || 0,
    dur: 0,
    epIndex: Math.max(1, initialCourse.current_episode || 1),
    epId: 0,
    progress: initialCourse.progress || 0,
  });

  const showBanner = useCallback((msg) => {
    setBanner(msg);
    clearTimeout(window.__courseBannerTimer);
    window.__courseBannerTimer = setTimeout(() => setBanner(''), 2600);
  }, []);

  useEffect(() => {
    if (initialAiConfigured !== undefined) setAiConfigured(Boolean(initialAiConfigured));
    if (initialAiModel !== undefined) setAiModel(initialAiModel || '');
  }, [initialAiConfigured, initialAiModel]);

  // Load course details, episodes & timestamped notes
  useEffect(() => {
    let alive = true;
    api.getCourseDetail(initialCourse.id)
      .then((res) => {
        if (!alive) return;
        setCourseMeta(res.course);
        setEpisodes(res.episodes || []);
        setNotes(res.notes || []);
        setMistakes(res.mistakes || []);
        setSubtitles(res.subtitles || []);
        if (Array.isArray(res.aiMessages)) setAiMessages(res.aiMessages);
        setSkipIntroSec(Number(res.course.skip_intro_sec) || 0);
        setSkipOutroSec(Number(res.course.skip_outro_sec) || 0);
        setAutoNext(res.course.auto_next !== 0);
        setAiConfigured(Boolean(res.aiConfigured));
        setAiModel(res.aiModel || '');
        const startEp = initialJump?.ep ? Math.max(1, Number(initialJump.ep)) : Math.max(1, res.course.current_episode || 1);
        if (initialJump && Number(initialJump.sec) >= 0) {
          pendingSeekRef.current = { epIndex: startEp, sec: Number(initialJump.sec) };
        }
        setActiveEpIndex(startEp);
        latestRef.current.epIndex = startEp;
        latestRef.current.sec = initialJump?.sec !== undefined ? Number(initialJump.sec) : (res.course.last_position_sec || 0);
        latestRef.current.progress = res.course.progress || 0;
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [initialCourse.id, initialJump]);

  const activeEpisode = useMemo(() => {
    return episodes.find((e) => e.ep_index === activeEpIndex) || episodes[0] || null;
  }, [episodes, activeEpIndex]);

  useEffect(() => {
    if (activeEpisode) {
      latestRef.current.epId = activeEpisode.id;
      latestRef.current.epIndex = activeEpisode.ep_index;
      restoredVideoRef.current = false;
    }
  }, [activeEpisode]);

  const effectiveSourceType = activeEpisode?.source_type || courseMeta.source_type || (courseMeta.file_id ? 'local' : 'web');
  const effectiveFileId = activeEpisode?.file_id || courseMeta.file_id;
  const effectiveUrl = activeEpisode?.source_url || courseMeta.source_url || '';
  const isNativeVideo = effectiveSourceType === 'local' || effectiveSourceType === 'local_ext' || effectiveSourceType === 'direct_video';
  const useDesktopWebview = !isNativeVideo && isDesktop;

  const videoSrc = useMemo(() => {
    if (effectiveSourceType === 'local_ext' && activeEpisode?.id) {
      return api.getEpisodeStreamUrl(activeEpisode.id);
    }
    if (effectiveSourceType === 'local' && effectiveFileId) {
      return `/api/files/${effectiveFileId}/content`;
    }
    if (effectiveSourceType === 'direct_video' && effectiveUrl) {
      return effectiveUrl;
    }
    return '';
  }, [effectiveSourceType, effectiveFileId, effectiveUrl, activeEpisode?.id]);

  // Desktop Webview loads full native page (Bilibili full player with speed/1080P/login/subtitles)
  const webviewUrl = useMemo(() => {
    if (effectiveSourceType === 'bilibili') {
      const bvid = courseMeta.bvid || (effectiveUrl.match(/(BV[0-9A-Za-z]{8,14})/i)?.[1] || '');
      if (bvid) {
        return `https://www.bilibili.com/video/${encodeURIComponent(bvid)}/?p=${activeEpIndex}`;
      }
      return effectiveUrl;
    }
    return effectiveUrl;
  }, [effectiveSourceType, courseMeta.bvid, effectiveUrl, activeEpIndex]);

  // Fallback iframe URL (only when running in browser mode without Electron)
  const embedUrl = useMemo(() => {
    if (effectiveSourceType === 'bilibili') {
      const bvid = courseMeta.bvid || (effectiveUrl.match(/(BV[0-9A-Za-z]{8,14})/i)?.[1] || '');
      if (bvid) {
        return `https://player.bilibili.com/player.html?bvid=${encodeURIComponent(bvid)}&page=${activeEpIndex}&high_quality=1&danmaku=${danmakuOn ? 1 : 0}&autoplay=0`;
      }
      return effectiveUrl;
    }
    if (effectiveSourceType === 'youtube') {
      const ytid = courseMeta.bvid || (effectiveUrl.match(/(?:v=|youtu\.be\/|embed\/)([0-9A-Za-z_-]{11})/i)?.[1] || '');
      if (ytid) return `https://www.youtube.com/embed/${encodeURIComponent(ytid)}`;
      return effectiveUrl;
    }
    return effectiveUrl;
  }, [effectiveSourceType, courseMeta.bvid, effectiveUrl, activeEpIndex, danmakuOn]);

  // Flush course watch position + elapsed minutes
  const flushPosition = useCallback(async (forceMinutes = false) => {
    const deltaMin = forceMinutes ? pendingMinRef.current : 0;
    if (forceMinutes) pendingMinRef.current = 0;
    const cur = latestRef.current;
    try {
      const res = await api.saveCoursePosition(courseMeta.id, {
        position_sec: cur.sec,
        duration_sec: cur.dur,
        current_episode: cur.epIndex,
        episode_id: cur.epId || undefined,
        progress: cur.progress,
        delta_minutes: deltaMin,
      });
      if (res.course) setCourseMeta(res.course);
    } catch {
      // ignore transient exit errors
    }
  }, [courseMeta.id]);

  // Session learning timer (1 min tick)
  useEffect(() => {
    const iv = setInterval(() => {
      setSessionMinutes((m) => m + 1);
      pendingMinRef.current += 1;
      flushPosition(true);
    }, 60000);
    return () => clearInterval(iv);
  }, [flushPosition]);

  const handleExit = useCallback(async () => {
    clearTimeout(progressTimerRef.current);
    if (alwaysOnTop && window.mossDesktop?.setAlwaysOnTop) {
      window.mossDesktop.setAlwaysOnTop(false).catch(() => {});
    }
    await flushPosition(true);
    onCourseMutated?.();
    onClose();
  }, [alwaysOnTop, flushPosition, onCourseMutated, onClose]);

  // Parse active episode's timeline segments (Feature 10)
  const activeSegments = useMemo(() => {
    if (!activeEpisode?.segments_json) return [];
    try {
      const arr = JSON.parse(activeEpisode.segments_json);
      return Array.isArray(arr) ? arr : [];
    } catch {
      return [];
    }
  }, [activeEpisode]);

  // Feature 5: Next episode trigger & 3-second countdown
  const hasNextEpisode = useMemo(() => {
    return episodes.some((e) => e.ep_index > activeEpIndex);
  }, [episodes, activeEpIndex]);

  const startAutoNextCountdown = useCallback(async () => {
    if (!autoNext || !hasNextEpisode || outroTriggeredEpRef.current === activeEpIndex) return;
    outroTriggeredEpRef.current = activeEpIndex;
    if (activeEpisode && activeEpisode.done !== 1) {
      try {
        await api.updateCourseEpisode(activeEpisode.id, { done: 1 });
        setEpisodes((prev) => prev.map((x) => (x.id === activeEpisode.id ? { ...x, done: 1 } : x)));
      } catch { /* ignore */ }
    }
    setNextCountdown(3);
  }, [autoNext, hasNextEpisode, activeEpIndex, activeEpisode]);

  useEffect(() => {
    if (nextCountdown === null) return undefined;
    if (nextCountdown <= 0) {
      setNextCountdown(null);
      const nextEp = episodes.find((e) => e.ep_index > activeEpIndex);
      if (nextEp) {
        setActiveEpIndex(nextEp.ep_index);
        showBanner(`已自动连播下一集：P${nextEp.ep_index} ${nextEp.title}`);
      }
      return undefined;
    }
    const t = setTimeout(() => setNextCountdown((c) => (c !== null ? c - 1 : null)), 1000);
    return () => clearTimeout(t);
  }, [nextCountdown, episodes, activeEpIndex, showBanner]);

  // Reset intro/outro guards when switching episode
  useEffect(() => {
    introSkippedEpRef.current = -1;
    outroTriggeredEpRef.current = -1;
    setNextCountdown(null);
  }, [activeEpIndex]);

  // Trigger skip-intro & skip-outro when playback time updates (both local video & webview)
  useEffect(() => {
    if (durationSec <= 0) return;
    if (skipIntroSec > 0 && introSkippedEpRef.current !== activeEpIndex && currentSec > 0.5 && currentSec < skipIntroSec - 1 && !pendingSeekRef.current) {
      introSkippedEpRef.current = activeEpIndex;
      handleSeekVideo(skipIntroSec);
      showBanner(`已自动跳过片头 (${skipIntroSec}s)`);
    }
    if (autoNext && hasNextEpisode && skipOutroSec > 0 && currentSec >= durationSec - skipOutroSec && currentSec < durationSec) {
      startAutoNextCountdown();
    }
  }, [currentSec, durationSec, skipIntroSec, skipOutroSec, autoNext, hasNextEpisode, activeEpIndex, startAutoNextCountdown, showBanner]);

  // Feature 6: Picture-in-Picture & Always-On-Top
  const handleTogglePiP = async () => {
    if (isNativeVideo && videoRef.current && document.pictureInPictureEnabled) {
      try {
        if (document.pictureInPictureElement) {
          await document.exitPictureInPicture();
        } else {
          await videoRef.current.requestPictureInPicture();
          showBanner('已开启系统悬浮画中画小窗');
        }
        return;
      } catch { /* fallback below */ }
    }
    if (useDesktopWebview && webviewRef.current && webviewReady) {
      try {
        const res = await webviewRef.current.executeJavaScript(`(async () => {
          const v = document.querySelector('video') || document.querySelector('bwp-video');
          if (!v || !v.requestPictureInPicture) return 'no-pip';
          if (document.pictureInPictureElement) { await document.exitPictureInPicture(); return 'exited'; }
          await v.requestPictureInPicture();
          return 'entered';
        })()`);
        if (res === 'entered') { showBanner('已开启视频悬浮画中画小窗'); return; }
        if (res === 'exited') { showBanner('已退出画中画'); return; }
      } catch { /* fallback to always-on-top */ }
    }
    if (window.mossDesktop?.setAlwaysOnTop) {
      const next = !alwaysOnTop;
      const actual = await window.mossDesktop.setAlwaysOnTop(next);
      setAlwaysOnTop(actual);
      showBanner(actual ? '已开启窗口置顶模式（边写代码边听课）' : '已取消窗口置顶');
    } else {
      showBanner('当前播放器暂不支持画中画');
    }
  };

  // Raw frame capture helper returning DataURL (used by both "截帧问 AI", "识板书转 LaTeX", "这里没听懂")
  const captureFrameRaw = useCallback(async () => {
    if (isNativeVideo && videoRef.current && videoRef.current.videoWidth) {
      try {
        const v = videoRef.current;
        const canvas = document.createElement('canvas');
        const scale = Math.min(1, 1280 / v.videoWidth);
        canvas.width = Math.round(v.videoWidth * scale);
        canvas.height = Math.round(v.videoHeight * scale);
        canvas.getContext('2d').drawImage(v, 0, 0, canvas.width, canvas.height);
        return canvas.toDataURL('image/png');
      } catch { /* fallback */ }
    }
    if (isDesktop && window.mossDesktop?.captureRect && playerBoxRef.current) {
      try {
        const r = playerBoxRef.current.getBoundingClientRect();
        return await window.mossDesktop.captureRect({ x: r.left, y: r.top, width: r.width, height: r.height });
      } catch { /* ignore */ }
    }
    return '';
  }, [isNativeVideo, isDesktop]);

  const handleSaveSkipSettings = async (nextIntro, nextOutro, nextAuto) => {
    setSkipIntroSec(nextIntro);
    setSkipOutroSec(nextOutro);
    setAutoNext(nextAuto);
    try {
      await api.updateCourse(courseMeta.id, {
        skip_intro_sec: nextIntro,
        skip_outro_sec: nextOutro,
        auto_next: nextAuto ? 1 : 0,
      });
      showBanner('已保存连播与片头片尾跳过设置');
    } catch { /* ignore */ }
  };

  const handleAddManualSegment = async (e) => {
    e?.preventDefault();
    if (!segLabelInput.trim() || !activeEpisode) return;
    const nextSegs = [
      ...activeSegments,
      { time_sec: Math.floor(currentSec), label: segLabelInput.trim().slice(0, 24), summary: '' },
    ].sort((a, b) => a.time_sec - b.time_sec);
    await api.updateCourseEpisode(activeEpisode.id, { segments: nextSegs });
    setEpisodes((prev) => prev.map((x) => (x.id === activeEpisode.id ? { ...x, segments_json: JSON.stringify(nextSegs) } : x)));
    setSegLabelInput('');
    setAddingSegOpen(false);
    showBanner(`已添加知识点分段 [${formatTimeSec(currentSec)}]`);
  };

  const handleDeleteSegment = async (idx) => {
    if (!activeEpisode) return;
    const nextSegs = activeSegments.filter((_, i) => i !== idx);
    await api.updateCourseEpisode(activeEpisode.id, { segments: nextSegs });
    setEpisodes((prev) => prev.map((x) => (x.id === activeEpisode.id ? { ...x, segments_json: JSON.stringify(nextSegs) } : x)));
  };

  // Toggle Bilibili's NATIVE web-fullscreen button so native seekbar, pause, speed & fullscreen stay 100% intact
  const syncBilibiliNativeTheater = useCallback(async (wv, enableTheater) => {
    if (!wv || effectiveSourceType !== 'bilibili') return;
    try {
      if (!insertedCssKeyRef.current) {
        const key = await wv.insertCSS(BILIBILI_CLEAN_CSS);
        insertedCssKeyRef.current = key || '';
      }
      const res = await wv.executeJavaScript(`(() => {
        const container = document.querySelector('.bpx-player-container');
        const webBtn = document.querySelector('.bpx-player-ctrl-web');
        if (!container || !webBtn) return 'not-ready';
        const isWeb = container.getAttribute('data-screen') === 'web';
        if (${enableTheater ? 'true' : 'false'} && !isWeb) {
          webBtn.click();
          return 'entered';
        }
        if (!${enableTheater ? 'true' : 'false'} && isWeb) {
          webBtn.click();
          return 'exited';
        }
        return 'ok';
      })()`);
      if (res && res !== 'not-ready') {
        autoWebFullAppliedRef.current = true;
      }
    } catch {
      // webview might not be ready yet
    }
  }, [effectiveSourceType]);

  // Wire Electron <webview> events & video telemetry polling
  useEffect(() => {
    if (!useDesktopWebview || !webviewUrl) return undefined;
    const wv = webviewRef.current;
    if (!wv) return undefined;

    setWebviewReady(false);
    setWebviewVideoDetected(false);
    insertedCssKeyRef.current = '';
    autoWebFullAppliedRef.current = false;

    const onDomReady = () => {
      setWebviewReady(true);
      syncBilibiliNativeTheater(wv, pureTheater);
    };

    const onFinishLoad = () => {
      setWebviewReady(true);
      syncBilibiliNativeTheater(wv, pureTheater);
    };

    wv.addEventListener('dom-ready', onDomReady);
    wv.addEventListener('did-finish-load', onFinishLoad);

    return () => {
      wv.removeEventListener('dom-ready', onDomReady);
      wv.removeEventListener('did-finish-load', onFinishLoad);
    };
  }, [useDesktopWebview, webviewUrl, syncBilibiliNativeTheater]);

  // Toggle pureTheater via Bilibili native web-fullscreen without reloading the video
  useEffect(() => {
    if (!useDesktopWebview || !webviewReady || !webviewRef.current) return;
    syncBilibiliNativeTheater(webviewRef.current, pureTheater);
  }, [useDesktopWebview, webviewReady, pureTheater, syncBilibiliNativeTheater]);

  // Poll <video> currentTime / duration / playbackRate / paused inside Electron <webview>
  useEffect(() => {
    if (!useDesktopWebview || !webviewReady) return undefined;
    const iv = setInterval(async () => {
      const wv = webviewRef.current;
      if (!wv) return;
      try {
        if (effectiveSourceType === 'bilibili' && pureTheater && !autoWebFullAppliedRef.current) {
          await syncBilibiliNativeTheater(wv, true);
        }
        const state = await wv.executeJavaScript(`(() => {
          const v = document.querySelector('video') || document.querySelector('bwp-video');
          if (!v) return null;
          return {
            cur: Number(v.currentTime) || 0,
            dur: Number(v.duration) || 0,
            rate: Number(v.playbackRate) || 1,
            paused: Boolean(v.paused)
          };
        })()`);
        if (state && typeof state.cur === 'number') {
          setWebviewVideoDetected(true);
          setCurrentSec(state.cur);
          if (state.dur > 0) setDurationSec(state.dur);
          setPlaybackRate(state.rate);
          setIsPaused(state.paused);
          latestRef.current.sec = Math.floor(state.cur);
          if (state.dur > 0) {
            latestRef.current.dur = Math.round(state.dur);
            if (episodes.length <= 1) {
              latestRef.current.progress = Math.min(100, Math.round((state.cur / state.dur) * 100));
            }
          }

          // Execute pending cross-episode seek once the webview video is ready
          const pending = pendingSeekRef.current;
          if (pending && pending.epIndex === activeEpIndex && state.dur > 0) {
            pendingSeekRef.current = null;
            await wv.executeJavaScript(`(() => {
              const v = document.querySelector('video') || document.querySelector('bwp-video');
              if (v) { v.currentTime = ${Number(pending.sec) || 0}; v.play?.().catch?.(() => {}); }
            })()`);
            showBanner(`已跳转至 ${formatTimeSec(pending.sec)}`);
          }
        }
      } catch {
        // ignore transient executeJavaScript errors during navigation
      }
    }, 800);
    return () => clearInterval(iv);
  }, [useDesktopWebview, webviewReady, effectiveSourceType, pureTheater, syncBilibiliNativeTheater, activeEpIndex, episodes.length, showBanner]);

  // Unified Play/Pause, Seek & Fullscreen controls (work for BOTH Local <video> AND Bilibili/Web <webview>)
  const handleTogglePlayPause = async () => {
    if (isNativeVideo && videoRef.current) {
      if (videoRef.current.paused) {
        await videoRef.current.play().catch(() => {});
        setIsPaused(false);
      } else {
        videoRef.current.pause();
        setIsPaused(true);
      }
      return;
    }
    if (useDesktopWebview && webviewRef.current && webviewReady) {
      try {
        const nextPaused = await webviewRef.current.executeJavaScript(`(() => {
          const v = document.querySelector('video') || document.querySelector('bwp-video');
          if (!v) return null;
          if (v.paused) { v.play?.().catch?.(() => {}); return false; }
          v.pause?.();
          return true;
        })()`);
        if (typeof nextPaused === 'boolean') setIsPaused(nextPaused);
      } catch { /* ignore */ }
    }
  };

  const handleSeekVideo = async (targetSec) => {
    const safeSec = Math.max(0, durationSec > 0 ? Math.min(durationSec, targetSec) : targetSec);
    setCurrentSec(safeSec);
    latestRef.current.sec = Math.floor(safeSec);
    if (isNativeVideo && videoRef.current) {
      videoRef.current.currentTime = safeSec;
      return;
    }
    if (useDesktopWebview && webviewRef.current && webviewReady) {
      try {
        await webviewRef.current.executeJavaScript(`(() => {
          const v = document.querySelector('video') || document.querySelector('bwp-video');
          if (v) v.currentTime = ${safeSec};
        })()`);
      } catch { /* ignore */ }
    }
  };

  const handleToggleTheaterFullscreen = async () => {
    if (useDesktopWebview && effectiveSourceType === 'bilibili' && webviewRef.current && webviewReady) {
      // Trigger Bilibili's own fullscreen button OR expand our theater window
      const nextFs = !fullscreen;
      setFullscreen(nextFs);
      setHideSidePanel(nextFs);
      return;
    }
    const nextFs = !fullscreen;
    setFullscreen(nextFs);
    if (nextFs) setHideSidePanel(true);
    else setHideSidePanel(false);
  };

  // Apply playback rate to either Native <video> or Desktop <webview>
  const applyPlaybackRate = async (rate) => {
    setPlaybackRate(rate);
    if (isNativeVideo && videoRef.current) {
      videoRef.current.playbackRate = rate;
      showBanner(`播放倍速已切换为 ${rate}x`);
      return;
    }
    if (useDesktopWebview && webviewRef.current && webviewReady) {
      try {
        const ok = await webviewRef.current.executeJavaScript(`(() => {
          const v = document.querySelector('video') || document.querySelector('bwp-video');
          if (!v) return false;
          v.playbackRate = ${Number(rate)};
          return true;
        })()`);
        if (ok) showBanner(`已将网页视频倍速设为 ${rate}x`);
      } catch {
        showBanner('请等待视频加载完成后再切换倍速');
      }
    }
  };

  // Keyboard shortcuts (Esc exits fullscreen first, then exits classroom)
  useEffect(() => {
    const onKey = (e) => {
      const tag = document.activeElement?.tagName;
      const inInput = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
      if (e.key === 'Escape') {
        e.stopPropagation();
        if (fullscreen) {
          setFullscreen(false);
        } else {
          handleExit();
        }
        return;
      }
      if (!inInput && isNativeVideo && videoRef.current) {
        if (e.key === ' ') {
          e.preventDefault();
          if (videoRef.current.paused) videoRef.current.play().catch(() => {});
          else videoRef.current.pause();
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          videoRef.current.currentTime = Math.min(videoRef.current.duration || 0, videoRef.current.currentTime + 5);
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          videoRef.current.currentTime = Math.max(0, videoRef.current.currentTime - 5);
        }
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [isNativeVideo, fullscreen, handleExit]);

  // Capture current video frame to PNG for Multimodal AI Q&A (works for BOTH local video AND Bilibili/web <webview>!)
  const handleCaptureFrame = async () => {
    if (isNativeVideo) {
      const v = videoRef.current;
      if (!v || !v.videoWidth) {
        showBanner('请先加载本地视频后再截取画面');
        return;
      }
      try {
        const canvas = document.createElement('canvas');
        const scale = Math.min(1, 1280 / v.videoWidth);
        canvas.width = Math.round(v.videoWidth * scale);
        canvas.height = Math.round(v.videoHeight * scale);
        const ctx = canvas.getContext('2d');
        ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/png');
        setAiImageData(dataUrl);
        setRightTab('ai');
        showBanner(`已截取 ${formatTimeSec(v.currentTime)} 视频画面，可直接提问 AI`);
        return;
      } catch {
        // Fallback to Electron desktop capture if direct video is cross-origin
      }
    }

    if (isDesktop && window.mossDesktop?.captureRect && playerBoxRef.current) {
      try {
        const r = playerBoxRef.current.getBoundingClientRect();
        const dataUrl = await window.mossDesktop.captureRect({
          x: r.left,
          y: r.top,
          width: r.width,
          height: r.height,
        });
        if (dataUrl) {
          setAiImageData(dataUrl);
          setRightTab('ai');
          showBanner(`已截取当前课程画面 (${formatTimeSec(currentSec)})，可直接提问 AI`);
          return;
        }
      } catch {
        // ignore
      }
    }

    showBanner('当前模式暂不支持截帧，请在桌面端播放或上传本地视频');
  };

  const hasAutoTimestamp = isNativeVideo || (useDesktopWebview && webviewVideoDetected);

  // Auto-pause helper when user starts typing a note (#15)
  const pauseVideoForNote = async () => {
    if (!autoPauseOnType || isPaused) return;
    pausedByNoteRef.current = true;
    await handleTogglePlayPause();
  };

  const resumeVideoAfterNote = async () => {
    if (!pausedByNoteRef.current) return;
    pausedByNoteRef.current = false;
    if (isPaused) {
      await handleTogglePlayPause();
    }
  };

  // Add Timestamped Note (supports attached video frame screenshot #14 + auto-resume #15)
  const handleAddNote = async (e) => {
    e?.preventDefault();
    if (!noteInput.trim() && !noteImageData) return;
    const sec = hasAutoTimestamp
      ? Math.floor(currentSec)
      : parseTimeLabelToSec(manualStamp);
    const label = manualStamp.trim() || (hasAutoTimestamp ? formatTimeSec(sec) : `P${activeEpIndex}`);
    try {
      const res = await api.createCourseNote(courseMeta.id, {
        episode_id: activeEpisode?.id || 0,
        ep_index: activeEpIndex,
        timestamp_sec: sec,
        timestamp_label: label,
        content: noteInput.trim() || '（课程画面截帧笔记）',
        image_data: noteImageData,
        tag: noteTag,
      });
      setNotes((prev) => [...prev, res.note]);
      setNoteInput('');
      setNoteImageData('');
      setManualStamp('');
      showBanner(`已保存图文时间戳笔记 [${label}]`);
      onCourseMutated?.();
      resumeVideoAfterNote();
    } catch (err) {
      showBanner(err.message);
    }
  };

  const startEditNote = (note) => {
    setEditingNoteId(note.id);
    setEditNoteContent(note.content || '');
    setEditNoteTag(note.tag || '#重点');
    setEditNoteStamp(note.timestamp_label || formatTimeSec(note.timestamp_sec || 0));
  };

  const handleSaveEditNote = async (note) => {
    if (!editNoteContent.trim()) return;
    try {
      const nextSec = parseTimeLabelToSec(editNoteStamp) || note.timestamp_sec || 0;
      const res = await api.updateCourseNote(note.id, {
        content: editNoteContent.trim(),
        tag: editNoteTag,
        timestamp_label: editNoteStamp.trim() || note.timestamp_label,
        timestamp_sec: nextSec,
      });
      setNotes((prev) => prev.map((x) => (x.id === note.id ? res.note : x)));
      setEditingNoteId(null);
      showBanner('课程笔记已更新');
      onCourseMutated?.();
    } catch (err) {
      showBanner(err.message);
    }
  };

  const handleDeleteNote = async (id) => {
    await api.deleteCourseNote(id);
    setNotes((prev) => prev.filter((n) => n.id !== id));
    if (editingNoteId === id) setEditingNoteId(null);
    onCourseMutated?.();
  };

  // Accurate timestamp jump (supports SAME episode AND CROSS episode for BOTH native video AND webview!)
  const handleSeekToNote = async (note) => {
    const targetEp = note.ep_index || activeEpIndex;
    const targetSec = Number(note.timestamp_sec) || parseTimeLabelToSec(note.timestamp_label);

    if (targetEp !== activeEpIndex) {
      pendingSeekRef.current = { epIndex: targetEp, sec: targetSec };
      setActiveEpIndex(targetEp);
      showBanner(`正在切换至 P${targetEp} 并跳转至 ${note.timestamp_label}...`);
      return;
    }

    if (isNativeVideo && videoRef.current && targetSec >= 0) {
      videoRef.current.currentTime = targetSec;
      videoRef.current.play().catch(() => {});
      showBanner(`已跳转至 ${note.timestamp_label}`);
      return;
    }

    if (useDesktopWebview && webviewRef.current && webviewReady && targetSec >= 0) {
      try {
        const ok = await webviewRef.current.executeJavaScript(`(() => {
          const v = document.querySelector('video') || document.querySelector('bwp-video');
          if (!v) return false;
          v.currentTime = ${targetSec};
          v.play?.().catch?.(() => {});
          return true;
        })()`);
        if (ok) showBanner(`已跳转至 ${note.timestamp_label}`);
      } catch {
        // ignore
      }
    }
  };

  const handleExportNotes = async () => {
    setExportingKb(true);
    try {
      const res = await api.exportCourseNotesToKb(courseMeta.id);
      showBanner('已导出至「03 我的知识库 / 课程笔记」');
      onNotify?.(`已导出《${courseMeta.title}》课程笔记：${res.note.rel_path}`);
      onCourseMutated?.();
    } catch (err) {
      showBanner(err.message);
    } finally {
      setExportingKb(false);
    }
  };

  const handleUploadEpisodeFile = async (fileList) => {
    if (!fileList?.length) return;
    setAddingEp(true);
    try {
      for (const f of Array.from(fileList)) {
        const up = await api.uploadFile(f, { moduleName: '课程', category: 'video' });
        const epTitle = f.name.replace(/\.[^.]+$/, '');
        const res = await api.addCourseEpisode(courseMeta.id, {
          title: epTitle,
          source_type: 'local',
          file_id: up.file.id,
        });
        setEpisodes((prev) => [...prev, res.episode]);
      }
      showBanner(`已添加 ${fileList.length} 个本地视频小节`);
      onCourseMutated?.();
    } catch (err) {
      showBanner(err.message);
    } finally {
      setAddingEp(false);
    }
  };

  const handleToggleEpisodeDone = async (ep) => {
    const nextDone = ep.done === 1 ? 0 : 1;
    await api.updateCourseEpisode(ep.id, { done: nextDone });
    setEpisodes((prev) => {
      const next = prev.map((x) => (x.id === ep.id ? { ...x, done: nextDone } : x));
      const doneCnt = next.filter((x) => x.done === 1).length;
      const pct = next.length ? Math.round((doneCnt / next.length) * 100) : courseMeta.progress;
      setCourseMeta((c) => ({ ...c, progress: pct }));
      latestRef.current.progress = pct;
      return next;
    });
    onCourseMutated?.();
  };

  // Filtered Notes
  const filteredNotes = useMemo(() => {
    return notes.filter((n) => {
      if (noteScope === 'current' && (n.ep_index || 1) !== activeEpIndex) return false;
      if (noteTagFilter !== '全部' && (n.tag || '') !== noteTagFilter) return false;
      return true;
    });
  }, [notes, noteScope, activeEpIndex, noteTagFilter]);

  // Course AI Assistant Chat
  const handleAskCourseAi = async (customPrompt) => {
    const q = (customPrompt ?? aiInput).trim();
    if ((!q && !aiImageData) || aiLoading) return;
    const finalQ = q || '请解读这张课程画面中的核心公式或板书内容。';
    setAiInput('');
    const capturedImg = aiImageData;
    const userMsg = { id: `u-${Date.now()}`, role: 'user', content: finalQ, image_data: capturedImg };
    setAiMessages((prev) => [...prev, userMsg]);
    setAiLoading(true);
    try {
      const res = await api.chatCourseAi(courseMeta.id, {
        message: finalQ,
        image_data: capturedImg,
        ep_index: activeEpIndex,
        episode_title: activeEpisode?.title || `P${activeEpIndex}`,
        timestamp_label: hasAutoTimestamp ? formatTimeSec(currentSec) : `P${activeEpIndex}`,
        history: aiMessages.slice(-8),
      });
      setAiImageData('');
      setAiMessages((prev) => [...prev, { id: `a-${Date.now()}`, role: 'assistant', content: res.reply, model: res.model }]);
      setTimeout(() => aiEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
    } catch (err) {
      setAiMessages((prev) => [
        ...prev,
        { id: `e-${Date.now()}`, role: 'assistant', content: err.message, isError: true, needsConfig: Boolean(err.needsConfig) },
      ]);
    } finally {
      setAiLoading(false);
    }
  };

  // Debounced manual progress save (works for mouse, touch, keyboard arrows)
  const handleManualProgressChange = (pct) => {
    setCourseMeta((c) => ({ ...c, progress: pct }));
    latestRef.current.progress = pct;
    clearTimeout(progressTimerRef.current);
    progressTimerRef.current = setTimeout(() => {
      flushPosition(false);
    }, 350);
  };

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-[2px] ${fullscreen ? 'p-0' : 'p-2 sm:p-4'}`}
      onClick={(e) => e.target === e.currentTarget && handleExit()}
    >
      <div
        className={`relative flex flex-col overflow-hidden shadow-2xl border desk-card ${
          fullscreen ? 'w-screen h-screen rounded-none' : 'w-full max-w-[1400px] h-[94vh] rounded-2xl'
        }`}
        style={{ backgroundColor: 'var(--desk-bg)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
      >
        {/* Top Course Classroom Header */}
        <header
          className="px-4 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 shrink-0 select-none"
          style={{ backgroundColor: 'var(--desk-sidebar)', borderColor: 'var(--desk-border)' }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={handleExit}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border text-xs font-medium cursor-pointer hover:opacity-80 shrink-0"
              style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)' }}
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>返回课程</span>
            </button>

            <div className="min-w-0 flex items-center gap-2">
              <span className="text-sm font-bold truncate">🎓 {courseMeta.title}</span>
              <span
                className="px-2 py-0.5 rounded-full text-[11px] font-medium shrink-0"
                style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}
              >
                {courseMeta.platform}
              </span>
              {activeEpisode && (
                <span className="hidden md:inline text-xs truncate max-w-[220px]" style={{ color: 'var(--desk-muted)' }}>
                  · P{activeEpIndex} {activeEpisode.title}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 text-xs shrink-0">
            <span className="hidden lg:inline-flex items-center gap-1 px-2 py-0.5 rounded-full tabular-nums" style={{ backgroundColor: 'var(--desk-card-soft)', color: 'var(--desk-muted)' }}>
              <Clock className="w-3 h-3" /> 本次 {sessionMinutes} 分钟 · 进度 {courseMeta.progress || 0}%
            </span>

            {useDesktopWebview && effectiveSourceType === 'bilibili' && (
              <button
                type="button"
                onClick={() => setPureTheater((v) => !v)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border cursor-pointer"
                style={{
                  borderColor: pureTheater ? 'var(--desk-accent)' : 'var(--desk-border)',
                  backgroundColor: pureTheater ? 'var(--desk-accent-soft)' : 'var(--desk-card)',
                  color: pureTheater ? 'var(--desk-accent-strong)' : 'var(--desk-text)',
                }}
                title="纯净剧场隐藏推荐与评论；切换为「完整原页」可扫码登录 B站账号解锁 1080P/大会员"
              >
                <Tv className="w-3.5 h-3.5" />
                <span>{pureTheater ? '纯净剧场' : '完整原页(可登录)'}</span>
              </button>
            )}

            {useDesktopWebview && (
              <button
                type="button"
                onClick={() => webviewRef.current?.reload?.()}
                className="w-7 h-7 rounded-xl border flex items-center justify-center cursor-pointer hover:opacity-80"
                style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)' }}
                title="刷新课程页面"
              >
                <RotateCw className="w-3.5 h-3.5" />
              </button>
            )}

            {/* Feature 5: Auto-Next & Skip Intro/Outro Settings */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setSkipConfigOpen((v) => !v)}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-xl border cursor-pointer hover:opacity-85"
                style={{
                  borderColor: (skipIntroSec > 0 || skipOutroSec > 0) ? 'var(--desk-accent)' : 'var(--desk-border)',
                  backgroundColor: (skipIntroSec > 0 || skipOutroSec > 0) ? 'var(--desk-accent-soft)' : 'var(--desk-card)',
                  color: (skipIntroSec > 0 || skipOutroSec > 0) ? 'var(--desk-accent-strong)' : 'var(--desk-text)',
                }}
                title="设置自动连播与跳过片头/片尾"
              >
                <SkipForward className="w-3.5 h-3.5" />
                <span className="hidden md:inline">连播/跳片头</span>
              </button>
              {skipConfigOpen && (
                <div
                  className="absolute right-0 mt-1.5 w-64 p-3 rounded-2xl border shadow-2xl z-50 space-y-2.5 text-xs"
                  style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)' }}
                >
                  <div className="font-semibold flex items-center justify-between">
                    <span>连播与片头片尾设置</span>
                    <button type="button" onClick={() => setSkipConfigOpen(false)} className="cursor-pointer opacity-60"><X className="w-3.5 h-3.5" /></button>
                  </div>
                  <label className="flex items-center justify-between cursor-pointer">
                    <span>播完自动勾选并连播下一集</span>
                    <input
                      type="checkbox"
                      checked={autoNext}
                      onChange={(e) => handleSaveSkipSettings(skipIntroSec, skipOutroSec, e.target.checked)}
                    />
                  </label>
                  <div className="flex items-center justify-between gap-2">
                    <span>跳过片头 (秒)</span>
                    <input
                      type="number"
                      min="0"
                      max="600"
                      value={skipIntroSec}
                      onChange={(e) => handleSaveSkipSettings(Number(e.target.value) || 0, skipOutroSec, autoNext)}
                      className="w-20 px-2 py-1 rounded-lg border outline-none text-right tabular-nums"
                      style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span>提前跳片尾 (秒)</span>
                    <input
                      type="number"
                      min="0"
                      max="600"
                      value={skipOutroSec}
                      onChange={(e) => handleSaveSkipSettings(skipIntroSec, Number(e.target.value) || 0, autoNext)}
                      className="w-20 px-2 py-1 rounded-lg border outline-none text-right tabular-nums"
                      style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Feature 6: PiP / Always-on-top */}
            <button
              type="button"
              onClick={handleTogglePiP}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-xl border cursor-pointer hover:opacity-85"
              style={{
                borderColor: alwaysOnTop ? 'var(--desk-accent)' : 'var(--desk-border)',
                backgroundColor: alwaysOnTop ? 'var(--desk-accent-soft)' : 'var(--desk-card)',
                color: alwaysOnTop ? 'var(--desk-accent-strong)' : 'var(--desk-text)',
              }}
              title="开启悬浮画中画小窗 / 窗口置顶"
            >
              <PictureInPicture2 className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">{alwaysOnTop ? '已置顶' : '画中画'}</span>
            </button>

            {!useDesktopWebview && effectiveSourceType === 'bilibili' && (
              <button
                type="button"
                onClick={() => setDanmakuOn((v) => !v)}
                className="px-2.5 py-1 rounded-xl border cursor-pointer"
                style={{
                  borderColor: danmakuOn ? 'var(--desk-accent)' : 'var(--desk-border)',
                  backgroundColor: danmakuOn ? 'var(--desk-accent-soft)' : 'var(--desk-card)',
                  color: danmakuOn ? 'var(--desk-accent-strong)' : 'var(--desk-muted)',
                }}
              >
                弹幕 {danmakuOn ? '开' : '关'}
              </button>
            )}

            {effectiveUrl && (
              <a
                href={effectiveUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border hover:opacity-85"
                style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)', color: 'var(--desk-text)' }}
                title="在系统默认浏览器中打开原课程页面"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">外部浏览器</span>
              </a>
            )}

            <button
              type="button"
              onClick={() => setFullscreen((v) => !v)}
              className="w-7 h-7 rounded-xl border flex items-center justify-center cursor-pointer"
              style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)' }}
              title={fullscreen ? '退出全屏 (Esc)' : '专注全屏'}
            >
              {fullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>
          </div>
        </header>

        {/* Main Split: Left Video Theater | Right Notes/Episodes/AI Panel */}
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden relative">
          {/* Left Video Theater */}
          <div className="flex-1 min-w-0 flex flex-col bg-[#0e120f] relative overflow-hidden">
            <div
              ref={playerBoxRef}
              className="flex-1 min-h-0 flex items-center justify-center relative overflow-hidden"
              onMouseDown={(e) => {
                if (videoZoom <= 1) return;
                panDragRef.current = { x: e.clientX - videoPan.x, y: e.clientY - videoPan.y };
              }}
              onMouseMove={(e) => {
                if (!panDragRef.current || videoZoom <= 1) return;
                setVideoPan({ x: e.clientX - panDragRef.current.x, y: e.clientY - panDragRef.current.y });
              }}
              onMouseUp={() => { panDragRef.current = null; }}
              onMouseLeave={() => { panDragRef.current = null; }}
            >
              <div
                className="w-full h-full flex items-center justify-center transition-transform duration-150"
                style={{
                  transform: videoZoom > 1 ? `translate(${videoPan.x}px, ${videoPan.y}px) scale(${videoZoom})` : 'none',
                  cursor: videoZoom > 1 ? 'grab' : 'default',
                }}
              >
              {isNativeVideo && videoSrc ? (
                <video
                  ref={videoRef}
                  key={videoSrc}
                  src={videoSrc}
                  controls
                  playsInline
                  onEnded={() => startAutoNextCountdown()}
                  className="w-full h-full max-h-full object-contain bg-black"
                  onLoadedMetadata={(e) => {
                    const v = e.currentTarget;
                    v.playbackRate = playbackRate;
                    setDurationSec(v.duration || 0);
                    latestRef.current.dur = Math.round(v.duration || 0);

                    // Priority 1: Cross-episode note jump target
                    const pending = pendingSeekRef.current;
                    if (pending && pending.epIndex === activeEpIndex) {
                      pendingSeekRef.current = null;
                      v.currentTime = Math.min(v.duration || pending.sec, pending.sec);
                      v.play().catch(() => {});
                      showBanner(`已跳转至 P${activeEpIndex} · ${formatTimeSec(pending.sec)}`);
                      restoredVideoRef.current = true;
                      return;
                    }

                    // Priority 2: Resume last watch position
                    const targetSec = activeEpisode?.last_position_sec || courseMeta.last_position_sec || 0;
                    if (!restoredVideoRef.current && targetSec > 3 && targetSec < (v.duration || 0) - 5) {
                      v.currentTime = targetSec;
                      showBanner(`已自动续播到上次退出位置 · ${formatTimeSec(targetSec)}`);
                    }
                    restoredVideoRef.current = true;
                  }}
                  onTimeUpdate={(e) => {
                    const v = e.currentTarget;
                    setCurrentSec(v.currentTime || 0);
                    latestRef.current.sec = Math.floor(v.currentTime || 0);
                    if (v.duration > 0) {
                      const pct = Math.min(100, Math.round((v.currentTime / v.duration) * 100));
                      if (episodes.length <= 1) {
                        latestRef.current.progress = pct;
                      }
                    }
                  }}
                  onPlay={() => setIsPaused(false)}
                  onPause={() => {
                    setIsPaused(true);
                    flushPosition(false);
                  }}
                />
              ) : useDesktopWebview && webviewUrl ? (
                <webview
                  ref={webviewRef}
                  key={webviewUrl}
                  src={webviewUrl}
                  partition="persist:mossdesk-web"
                  useragent="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
                  style={{ width: '100%', height: '100%', backgroundColor: '#000' }}
                />
              ) : embedUrl ? (
                <iframe
                  key={embedUrl}
                  src={embedUrl}
                  title={courseMeta.title}
                  className="w-full h-full border-0 bg-black"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                  allowFullScreen
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div className="text-center text-sm text-white/70 p-8 space-y-2">
                  <div>尚未绑定本地视频文件或在线课程网址</div>
                  <div className="text-xs opacity-70">可在右侧「选集 / 目录」中直接上传本地 MP4 / WebM 课程视频</div>
                </div>
              )}
              </div>

              {/* Feature 5: Auto-Next 3s Countdown Overlay */}
              {nextCountdown !== null && (
                <div className="absolute bottom-5 right-5 z-40 px-4 py-2.5 rounded-2xl bg-black/85 text-white shadow-2xl border border-white/15 flex items-center gap-3 text-xs">
                  <span>⏭ <strong>{nextCountdown}s</strong> 后自动连播下一集</span>
                  <button
                    type="button"
                    onClick={() => setNextCountdown(0)}
                    className="px-2.5 py-1 rounded-lg font-semibold cursor-pointer"
                    style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
                  >
                    立即播放
                  </button>
                  <button
                    type="button"
                    onClick={() => setNextCountdown(null)}
                    className="px-2 py-1 rounded-lg bg-white/15 hover:bg-white/25 cursor-pointer"
                  >
                    取消
                  </button>
                </div>
              )}

              {banner && (
                <div
                  className="absolute top-3 left-1/2 -translate-x-1/2 z-30 px-3.5 py-1.5 rounded-full shadow-lg text-xs font-medium pointer-events-none"
                  style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
                >
                  {banner}
                </div>
              )}
            </div>

            {/* Bottom Theater Controls Bar */}
            <div
              className="px-3.5 py-2 border-t flex flex-col gap-2 text-xs shrink-0"
              style={{ backgroundColor: 'var(--desk-sidebar)', borderColor: 'var(--desk-border)' }}
            >
              {isNativeVideo || useDesktopWebview ? (
                <>
                  {/* Feature 10: Timeline Knowledge Segments Bubble Strip */}
                  <div className="flex items-center gap-1.5 overflow-x-auto desk-scrollbar pb-0.5">
                    <span className="text-[10px] shrink-0 font-medium" style={{ color: 'var(--desk-muted)' }}>知识点分段：</span>
                    {activeSegments.map((seg, idx) => (
                      <span
                        key={idx}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] shrink-0"
                        style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)' }}
                        title={seg.summary || `点击跳转至 ${formatTimeSec(seg.time_sec)}`}
                      >
                        <button
                          type="button"
                          onClick={() => handleSeekVideo(seg.time_sec)}
                          className="cursor-pointer hover:opacity-80 inline-flex items-center gap-1"
                        >
                          <span className="font-mono text-[10px]" style={{ color: 'var(--desk-accent-strong)' }}>{formatTimeSec(seg.time_sec)}</span>
                          <span>{seg.label}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteSegment(idx)}
                          className="opacity-45 hover:opacity-100 cursor-pointer"
                          title="删除分段"
                        >
                          <X className="w-2.5 h-2.5" />
                        </button>
                      </span>
                    ))}
                    {addingSegOpen ? (
                      <form onSubmit={handleAddManualSegment} className="inline-flex items-center gap-1 shrink-0">
                        <input
                          type="text"
                          autoFocus
                          value={segLabelInput}
                          onChange={(e) => setSegLabelInput(e.target.value)}
                          placeholder={`${formatTimeSec(currentSec)} 主题名`}
                          className="w-28 px-2 py-0.5 rounded-full border outline-none text-[11px]"
                          style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-accent)' }}
                        />
                        <button type="submit" className="px-2 py-0.5 rounded-full text-[10px] cursor-pointer" style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}>加</button>
                        <button type="button" onClick={() => setAddingSegOpen(false)} className="opacity-60 cursor-pointer"><X className="w-3 h-3" /></button>
                      </form>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setAddingSegOpen(true)}
                        className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full border border-dashed text-[10px] shrink-0 cursor-pointer"
                        style={{ borderColor: 'var(--desk-border-strong)', color: 'var(--desk-muted)' }}
                        title="在当前时间点手动标记知识点气泡"
                      >
                        <Plus className="w-2.5 h-2.5" /> 标分段
                      </button>
                    )}
                  </div>

                  {/* Direct Progress Seek Bar (works for BOTH local video AND Bilibili/Web <webview>) */}
                  {durationSec > 0 && (
                    <div className="flex items-center gap-2.5">
                      <span className="tabular-nums text-[11px] w-11 text-right shrink-0" style={{ color: 'var(--desk-muted)' }}>
                        {formatTimeSec(currentSec)}
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={Math.max(1, Math.floor(durationSec))}
                        value={Math.min(Math.floor(durationSec), Math.floor(currentSec))}
                        onChange={(e) => handleSeekVideo(Number(e.target.value))}
                        className="flex-1 h-1.5 cursor-pointer"
                        style={{ accentColor: 'var(--desk-accent)' }}
                        title="拖动进度条跳转播放位置"
                      />
                      <span className="tabular-nums text-[11px] w-11 shrink-0" style={{ color: 'var(--desk-muted)' }}>
                        {formatTimeSec(durationSec)}
                      </span>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <button
                        type="button"
                        onClick={handleTogglePlayPause}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl font-medium cursor-pointer"
                        style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
                        title="播放 / 暂停"
                      >
                        {isPaused ? <Play className="w-3.5 h-3.5 fill-current" /> : <Pause className="w-3.5 h-3.5" />}
                        <span>{isPaused ? '播放' : '暂停'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleSeekVideo(currentSec - 5)}
                        className="px-2 py-1 rounded-lg border cursor-pointer hover:opacity-80 inline-flex items-center gap-0.5"
                        style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)' }}
                        title="快退 5 秒"
                      >
                        <RotateCcw className="w-3 h-3" /> 5s
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSeekVideo(currentSec + 5)}
                        className="px-2 py-1 rounded-lg border cursor-pointer hover:opacity-80 inline-flex items-center gap-0.5"
                        style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)' }}
                        title="快进 5 秒"
                      >
                        5s <RotateCw className="w-3 h-3" />
                      </button>

                      <span className="ml-1" style={{ color: 'var(--desk-muted)' }}>倍速：</span>
                      {[0.75, 1, 1.25, 1.5, 1.75, 2].map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => applyPlaybackRate(r)}
                          className="px-2 py-0.5 rounded-lg border cursor-pointer tabular-nums"
                          style={{
                            borderColor: Math.abs(playbackRate - r) < 0.05 ? 'var(--desk-accent)' : 'var(--desk-border)',
                            backgroundColor: Math.abs(playbackRate - r) < 0.05 ? 'var(--desk-accent)' : 'var(--desk-card)',
                            color: Math.abs(playbackRate - r) < 0.05 ? 'var(--desk-accent-fg)' : 'var(--desk-text)',
                          }}
                        >
                          {r}x
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap">
                      {/* Feature 6: Video Zoom for blurry blackboard */}
                      <div className="inline-flex items-center rounded-xl border overflow-hidden" style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)' }}>
                        <button
                          type="button"
                          onClick={() => {
                            const next = Math.max(1, Number((videoZoom - 0.25).toFixed(2)));
                            setVideoZoom(next);
                            if (next === 1) setVideoPan({ x: 0, y: 0 });
                          }}
                          className="px-1.5 py-1 hover:opacity-75 cursor-pointer"
                          title="缩小画面"
                        >
                          <ZoomOut className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => { setVideoZoom(1); setVideoPan({ x: 0, y: 0 }); }}
                          className="px-1 text-[10px] tabular-nums cursor-pointer"
                          title="点击复原画面缩放"
                        >
                          {Math.round(videoZoom * 100)}%
                        </button>
                        <button
                          type="button"
                          onClick={() => setVideoZoom((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))))}
                          className="px-1.5 py-1 hover:opacity-75 cursor-pointer"
                          title="局部放大板书（放大后可鼠标拖动画面）"
                        >
                          <ZoomIn className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {/* Feature 11: One-click "Didn't Understand Here" */}
                      <button
                        type="button"
                        onClick={async () => {
                          const img = await captureFrameRaw();
                          setHideSidePanel(false);
                          setRightTab('ai');
                          setAiExternalTrigger({ id: Date.now(), mode: 'reexplain', imageData: img });
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl font-medium cursor-pointer"
                        style={{ backgroundColor: '#fdecec', color: '#a83838' }}
                        title="打包前 2 分钟字幕 + 当前画面，让 AI 用大白话重讲"
                      >
                        <span>🤯 没听懂</span>
                      </button>

                      {/* Feature 8: One-click Board OCR -> LaTeX */}
                      <button
                        type="button"
                        onClick={async () => {
                          const img = await captureFrameRaw();
                          setHideSidePanel(false);
                          setRightTab('ai');
                          setAiExternalTrigger({ id: Date.now(), mode: 'ocr_latex', imageData: img });
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl font-medium cursor-pointer"
                        style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}
                        title="截帧识别板书/PPT 公式并输出标准 LaTeX 源码"
                      >
                        <span>📐 识板书</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleCaptureFrame}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-xl border cursor-pointer hover:opacity-80"
                        style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)' }}
                        title="截取当前课程画面发给 AI 助教自由提问"
                      >
                        <Camera className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setHideSidePanel((v) => !v)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-xl border cursor-pointer hover:opacity-80"
                        style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)' }}
                        title={hideSidePanel ? '展开右侧笔记与 AI 栏' : '收起右侧栏（大屏看课）'}
                      >
                        {hideSidePanel ? <PanelRightOpen className="w-3.5 h-3.5" /> : <PanelRightClose className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={handleToggleTheaterFullscreen}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-xl border cursor-pointer hover:opacity-80"
                        style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)' }}
                        title={fullscreen ? '退出全屏 (Esc)' : '大屏全屏'}
                      >
                        {fullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>
                </>
              ) : (
                <div className="w-full flex flex-wrap items-center justify-between gap-2">
                  <span style={{ color: 'var(--desk-muted)' }}>
                    {effectiveSourceType === 'bilibili'
                      ? '📺 浏览器预览模式（桌面版将自动启用原版纯净剧场，支持倍速与 1080P 登录态）'
                      : '🌐 在线网课内嵌视图（部分网站若禁止 iframe 嵌入，请使用桌面版或外部浏览器打开）'}
                  </span>
                  <div className="flex items-center gap-2">
                    <span style={{ color: 'var(--desk-muted)' }}>手动进度：</span>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      value={courseMeta.progress || 0}
                      onChange={(e) => handleManualProgressChange(Number(e.target.value))}
                      onPointerUp={() => flushPosition(false)}
                      onTouchEnd={() => flushPosition(false)}
                      onBlur={() => flushPosition(false)}
                      className="w-24 cursor-pointer"
                      style={{ accentColor: 'var(--desk-accent)' }}
                    />
                    <span className="tabular-nums font-semibold" style={{ color: 'var(--desk-accent-strong)' }}>
                      {courseMeta.progress || 0}%
                    </span>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right Study Companion Panel */}
          {!hideSidePanel && (
          <aside
            className="w-full lg:w-[400px] xl:w-[430px] shrink-0 border-t lg:border-t-0 lg:border-l flex flex-col overflow-hidden text-xs"
            style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)' }}
          >
            {/* Panel Tabs */}
            <div className="p-2.5 border-b grid grid-cols-3 gap-1 shrink-0" style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-sidebar)' }}>
              {[
                { id: 'notes', label: `笔记 (${notes.length})`, icon: NotebookPen },
                { id: 'episodes', label: `选集 (${episodes.length || 1})`, icon: ListVideo },
                { id: 'ai', label: 'AI 助教', icon: Sparkles },
              ].map((t) => {
                const Icon = t.icon;
                const active = rightTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setRightTab(t.id)}
                    className="inline-flex items-center justify-center gap-1 py-1.5 rounded-xl font-medium cursor-pointer transition"
                    style={
                      active
                        ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }
                        : { backgroundColor: 'var(--desk-card)', color: 'var(--desk-muted)' }
                    }
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>

            {rightTab === 'notes' ? (
              <>
                {/* Timestamped Note Composer */}
                <form onSubmit={handleAddNote} className="p-3 border-b space-y-2 shrink-0" style={{ borderColor: 'var(--desk-border)' }}>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1">
                      <span
                        className="px-2 py-0.5 rounded-lg font-mono font-semibold tabular-nums"
                        style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}
                      >
                        ⏱ {hasAutoTimestamp ? formatTimeSec(currentSec) : (manualStamp || `P${activeEpIndex}`)}
                      </span>
                      {!hasAutoTimestamp && (
                        <input
                          type="text"
                          value={manualStamp}
                          onChange={(e) => setManualStamp(e.target.value)}
                          placeholder="时间点 如 12:30"
                          className="w-24 px-2 py-0.5 rounded-lg border outline-none text-[11px]"
                          style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                        />
                      )}
                    </div>
                    <div className="flex items-center gap-1">
                      {['#重点', '#公式', '#疑问'].map((tg) => (
                        <button
                          key={tg}
                          type="button"
                          onClick={() => setNoteTag(tg)}
                          className="px-1.5 py-0.5 rounded-md border text-[10px] cursor-pointer"
                          style={{
                            borderColor: noteTag === tg ? 'var(--desk-accent)' : 'var(--desk-border)',
                            backgroundColor: noteTag === tg ? 'var(--desk-accent-soft)' : 'transparent',
                            color: noteTag === tg ? 'var(--desk-accent-strong)' : 'var(--desk-muted)',
                          }}
                        >
                          {tg}
                        </button>
                      ))}
                    </div>
                  </div>
                  {noteImageData && (
                    <div className="p-1.5 rounded-xl border flex items-center justify-between gap-2" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
                      <div className="flex items-center gap-2 min-w-0">
                        <img src={noteImageData} alt="笔记截帧" className="h-10 w-16 object-cover rounded bg-black" />
                        <span className="truncate text-[11px] font-medium" style={{ color: 'var(--desk-accent-strong)' }}>已附带当前画面截帧</span>
                      </div>
                      <button type="button" onClick={() => setNoteImageData('')} className="cursor-pointer opacity-60"><X className="w-3.5 h-3.5" /></button>
                    </div>
                  )}
                  <textarea
                    rows={3}
                    value={noteInput}
                    onFocus={pauseVideoForNote}
                    onChange={(e) => {
                      if (!noteInput && e.target.value) pauseVideoForNote();
                      setNoteInput(e.target.value);
                    }}
                    onKeyDown={(e) => {
                      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') handleAddNote();
                    }}
                    placeholder="边看课边记要点、代码或 $LaTeX$ 公式（Ctrl+Enter 快速保存并续播）..."
                    className="w-full p-2.5 rounded-xl border outline-none resize-none leading-relaxed"
                    style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                  />
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          const img = await captureFrameRaw();
                          if (img) {
                            setNoteImageData(img);
                            showBanner('已截取当前画面插入笔记');
                          } else {
                            showBanner('请先加载视频画面后再截帧');
                          }
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] cursor-pointer hover:opacity-85"
                        style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card-soft)' }}
                        title="把当前视频板书/PPT 画面作为图片插入本条笔记"
                      >
                        <Camera className="w-3 h-3" />
                        <span>截帧插图</span>
                      </button>
                      <label className="inline-flex items-center gap-1 text-[11px] cursor-pointer select-none" style={{ color: 'var(--desk-muted)' }} title="开始打字自动暂停视频，保存笔记后自动继续播放">
                        <input
                          type="checkbox"
                          checked={autoPauseOnType}
                          onChange={(e) => setAutoPauseOnType(e.target.checked)}
                        />
                        <span>打字暂停</span>
                      </label>
                    </div>
                    <button
                      type="submit"
                      disabled={!noteInput.trim() && !noteImageData}
                      className="px-3.5 py-1 rounded-xl font-semibold cursor-pointer disabled:opacity-45"
                      style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
                    >
                      记下时间点笔记
                    </button>
                  </div>
                </form>

                {/* Notes Filter Bar */}
                <div className="px-3 py-1.5 border-b flex items-center justify-between gap-2 shrink-0" style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card-soft)' }}>
                  <div className="flex items-center gap-1">
                    {[
                      { id: 'all', label: '全部小节' },
                      { id: 'current', label: `仅 P${activeEpIndex}` },
                    ].map((sc) => (
                      <button
                        key={sc.id}
                        type="button"
                        onClick={() => setNoteScope(sc.id)}
                        className="px-2 py-0.5 rounded-md text-[11px] cursor-pointer"
                        style={
                          noteScope === sc.id
                            ? { backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)', fontWeight: 600 }
                            : { color: 'var(--desk-muted)' }
                        }
                      >
                        {sc.label}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-1 overflow-x-auto">
                    {['全部', '#重点', '#公式', '#疑问', '#AI助教'].map((tg) => (
                      <button
                        key={tg}
                        type="button"
                        onClick={() => setNoteTagFilter(tg)}
                        className="px-1.5 py-0.5 rounded text-[10px] cursor-pointer shrink-0"
                        style={
                          noteTagFilter === tg
                            ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }
                            : { color: 'var(--desk-muted)' }
                        }
                      >
                        {tg}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Timestamped Notes List */}
                <div className="flex-1 overflow-y-auto desk-scrollbar p-3 space-y-2.5">
                  {filteredNotes.length === 0 ? (
                    <div className="py-12 text-center space-y-1" style={{ color: 'var(--desk-muted)' }}>
                      <div>{notes.length === 0 ? '还没有这门课的笔记' : '当前筛选条件下没有笔记'}</div>
                      <div>点击笔记时间戳可直接回跳到对应集数与秒数</div>
                    </div>
                  ) : (
                    filteredNotes.map((n) => {
                      const isEditing = editingNoteId === n.id;
                      return (
                        <div
                          key={n.id}
                          className="rounded-xl p-2.5 border space-y-1.5"
                          style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
                        >
                          {isEditing ? (
                            <div className="space-y-2">
                              <div className="flex items-center justify-between gap-1.5">
                                <input
                                  type="text"
                                  value={editNoteStamp}
                                  onChange={(e) => setEditNoteStamp(e.target.value)}
                                  className="w-20 px-2 py-0.5 rounded-md border font-mono text-[11px] outline-none"
                                  style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                                />
                                <div className="flex items-center gap-1">
                                  {['#重点', '#公式', '#疑问', '#AI助教'].map((tg) => (
                                    <button
                                      key={tg}
                                      type="button"
                                      onClick={() => setEditNoteTag(tg)}
                                      className="px-1.5 py-0.5 rounded border text-[10px] cursor-pointer"
                                      style={{
                                        borderColor: editNoteTag === tg ? 'var(--desk-accent)' : 'var(--desk-border)',
                                        backgroundColor: editNoteTag === tg ? 'var(--desk-accent-soft)' : 'transparent',
                                        color: editNoteTag === tg ? 'var(--desk-accent-strong)' : 'var(--desk-muted)',
                                      }}
                                    >
                                      {tg}
                                    </button>
                                  ))}
                                </div>
                              </div>
                              <textarea
                                rows={3}
                                value={editNoteContent}
                                onChange={(e) => setEditNoteContent(e.target.value)}
                                className="w-full p-2 rounded-lg border outline-none resize-none text-xs"
                                style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                              />
                              <div className="flex justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setEditingNoteId(null)}
                                  className="px-2.5 py-1 rounded-lg border cursor-pointer"
                                  style={{ borderColor: 'var(--desk-border)' }}
                                >
                                  取消
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleSaveEditNote(n)}
                                  className="px-2.5 py-1 rounded-lg font-medium cursor-pointer"
                                  style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
                                >
                                  保存修改
                                </button>
                              </div>
                            </div>
                          ) : (
                            <>
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleSeekToNote(n)}
                                    className="px-1.5 py-0.5 rounded-md font-mono font-semibold cursor-pointer hover:opacity-80"
                                    style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}
                                    title="点击定位回跳至对应集数与时间点"
                                  >
                                    ⏱ P{n.ep_index} · {n.timestamp_label}
                                  </button>
                                  <span className="text-[10px]" style={{ color: 'var(--desk-muted)' }}>{n.tag}</span>
                                </div>
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => startEditNote(n)}
                                    className="p-0.5 opacity-60 hover:opacity-100 cursor-pointer"
                                    title="编辑笔记"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteNote(n.id)}
                                    className="p-0.5 opacity-60 hover:opacity-100 cursor-pointer"
                                    title="删除笔记"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                              {n.image_data && (
                                <img
                                  src={n.image_data}
                                  alt="课程截帧"
                                  onClick={() => setLightboxImg(n.image_data)}
                                  className="w-full max-h-40 object-cover rounded-lg bg-black cursor-zoom-in border"
                                  style={{ borderColor: 'var(--desk-border)' }}
                                  title="点击查看大图"
                                />
                              )}
                              <div
                                className="md-preview text-xs"
                                dangerouslySetInnerHTML={{ __html: renderMarkdownWithLatex(n.content || '').html }}
                              />
                            </>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Export Course Notes to Knowledge Base */}
                <div className="p-2.5 border-t shrink-0" style={{ borderColor: 'var(--desk-border)' }}>
                  <button
                    type="button"
                    disabled={exportingKb || notes.length === 0}
                    onClick={handleExportNotes}
                    className="w-full py-1.5 rounded-xl border font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45"
                    style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-accent-strong)' }}
                  >
                    <FileOutput className="w-3.5 h-3.5" />
                    <span>{exportingKb ? '正在导出...' : '一键导出全部课程笔记至「03 我的知识库」'}</span>
                  </button>
                </div>
              </>
            ) : rightTab === 'episodes' ? (
              <>
                <div className="p-3 border-b flex items-center justify-between gap-2 shrink-0" style={{ borderColor: 'var(--desk-border)' }}>
                  <span className="font-semibold">课程选集与进度（{episodes.length || 1} 节）</span>
                  <input
                    ref={addEpInputRef}
                    type="file"
                    accept="video/*,.mp4,.webm,.mkv,.mov"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      if (e.target.files?.length) handleUploadEpisodeFile(e.target.files);
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    disabled={addingEp}
                    onClick={() => addEpInputRef.current?.click()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl font-medium cursor-pointer disabled:opacity-50"
                    style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}
                  >
                    <Upload className="w-3 h-3" />
                    <span>{addingEp ? '上传中...' : '添加本地视频节'}</span>
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto desk-scrollbar p-2.5 space-y-1.5">
                  {episodes.length === 0 ? (
                    <div className="py-10 text-center space-y-1" style={{ color: 'var(--desk-muted)' }}>
                      <div>当前为单节课程</div>
                      <div>点击右上角「添加本地视频节」可追加多节合集</div>
                    </div>
                  ) : (
                    episodes.map((ep) => {
                      const isCur = ep.ep_index === activeEpIndex;
                      return (
                        <div
                          key={ep.id}
                          onClick={() => {
                            setActiveEpIndex(ep.ep_index);
                            latestRef.current.epIndex = ep.ep_index;
                            latestRef.current.epId = ep.id;
                            flushPosition(false);
                          }}
                          className="p-2.5 rounded-xl border flex items-center justify-between gap-2 cursor-pointer transition"
                          style={{
                            borderColor: isCur ? 'var(--desk-accent)' : 'var(--desk-border)',
                            backgroundColor: isCur ? 'var(--desk-accent-soft)' : 'var(--desk-card-soft)',
                          }}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleToggleEpisodeDone(ep);
                              }}
                              className="w-4 h-4 rounded flex items-center justify-center border shrink-0 cursor-pointer"
                              style={{
                                borderColor: ep.done === 1 ? 'var(--desk-accent)' : 'var(--desk-border-strong)',
                                backgroundColor: ep.done === 1 ? 'var(--desk-accent)' : 'transparent',
                                color: '#ffffff',
                              }}
                              title="标记本节已学完"
                            >
                              {ep.done === 1 && <Check className="w-3 h-3" />}
                            </button>
                            <span className="font-mono text-[11px] opacity-70 shrink-0">P{ep.ep_index}</span>
                            <span className="truncate font-medium" style={{ color: isCur ? 'var(--desk-accent-strong)' : 'var(--desk-text)' }}>
                              {ep.title}
                            </span>
                          </div>
                          {ep.duration_sec > 0 && (
                            <span className="tabular-nums opacity-65 shrink-0">{formatTimeSec(ep.duration_sec)}</span>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </>
            ) : (
              <CourseAiSuitePanel
                courseMeta={courseMeta}
                activeEpisode={activeEpisode}
                activeEpIndex={activeEpIndex}
                currentSec={currentSec}
                durationSec={durationSec}
                hasAutoTimestamp={hasAutoTimestamp}
                aiConfigured={aiConfigured}
                aiModel={aiModel}
                aiMessages={aiMessages}
                setAiMessages={setAiMessages}
                aiInput={aiInput}
                setAiInput={setAiInput}
                aiImageData={aiImageData}
                setAiImageData={setAiImageData}
                aiLoading={aiLoading}
                onAskChat={handleAskCourseAi}
                onOpenAiSettings={onOpenAiSettings}
                onSaveToNote={async (content, tag = '#AI助教') => {
                  const sec = hasAutoTimestamp ? Math.floor(currentSec) : 0;
                  const res = await api.createCourseNote(courseMeta.id, {
                    episode_id: activeEpisode?.id || 0,
                    ep_index: activeEpIndex,
                    timestamp_sec: sec,
                    timestamp_label: hasAutoTimestamp ? formatTimeSec(sec) : `P${activeEpIndex}`,
                    content,
                    tag,
                  });
                  setNotes((prev) => [...prev, res.note]);
                  showBanner('已存入课程时间戳笔记');
                  onCourseMutated?.();
                }}
                onJumpTo={(epIdx, sec, label) => handleSeekToNote({ ep_index: epIdx, timestamp_sec: sec, timestamp_label: label || formatTimeSec(sec) })}
                onCaptureFrameRaw={captureFrameRaw}
                mistakes={mistakes}
                setMistakes={setMistakes}
                subtitles={subtitles}
                onSubtitleUploaded={(sub) => {
                  setSubtitles((prev) => [...prev.filter((s) => s.ep_index !== sub.ep_index), sub]);
                }}
                onSegmentsGenerated={(segs) => {
                  if (!activeEpisode) return;
                  setEpisodes((prev) => prev.map((x) => (x.id === activeEpisode.id ? { ...x, segments_json: JSON.stringify(segs) } : x)));
                }}
                onNotifyBanner={showBanner}
                externalTrigger={aiExternalTrigger}
              />
            )}
          </aside>
          )}
        </div>
      </div>
      {lightboxImg && (
        <div
          className="fixed inset-0 z-[70] bg-black/85 flex items-center justify-center p-6 cursor-zoom-out"
          onClick={() => setLightboxImg('')}
        >
          <img src={lightboxImg} alt="截帧大图" className="max-w-[92vw] max-h-[90vh] rounded-xl shadow-2xl object-contain" />
        </div>
      )}
    </div>
  );
}
