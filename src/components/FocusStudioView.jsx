import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  BarChart3,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  Edit3,
  FileText,
  Flame,
  GripVertical,
  Headphones,
  History,
  Maximize2,
  Minimize2,
  Pause,
  PictureInPicture2,
  Pin,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Target,
  Timer,
  Trash2,
  Volume2,
} from 'lucide-react';
import { api } from '../api.js';
import { AMBIENT_PRESETS, AMBIENT_TRACKS, CHIME_OPTIONS, ambientMixer, playGentleChime } from '../utils/whiteNoise.js';

const TAG_COLORS = {
  '英语': '#3b82f6',
  '科研': '#8b5cf6',
  '阅读': '#10b981',
  '写代码': '#06b6d4',
  '学习': '#5e8b49',
  '自习': '#f59e0b',
  '习惯': '#ec4899',
};
const TAG_LIST = Object.keys(TAG_COLORS);
const DURATION_OPTIONS = [15, 25, 35, 45, 60, 90];
const INTERRUPT_REASONS = ['被消息打断', '走神了', '临时有事', '太困了', '设备/环境打扰'];
const SCHOLAR_THEMES = [
  { id: 'forest', label: '🌲 森林深空', bg: 'radial-gradient(circle at 50% 35%, #1f3327 0%, #0d1510 65%, #070b09 100%)', accent: '#6ee7b7' },
  { id: 'starlight', label: '🌌 星空夜航', bg: 'radial-gradient(circle at 30% 25%, #1e1b4b 0%, #090d1f 65%, #03050c 100%)', accent: '#a5b4fc' },
  { id: 'rain', label: '🌧️ 雨夜微光', bg: 'radial-gradient(circle at 70% 25%, #164e63 0%, #081c24 65%, #040d12 100%)', accent: '#67e8f9' },
  { id: 'library', label: '🕯️ 暖灯书房', bg: 'radial-gradient(circle at 50% 35%, #3b2818 0%, #1a120b 65%, #0c0805 100%)', accent: '#fcd34d' },
];

function fmtClock(sec) {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

function fmtHM(iso) {
  if (!iso) return '--:--';
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function TagDonut({ tagDist = [] }) {
  const total = tagDist.reduce((a, b) => a + (b.minutes || 0), 0);
  if (!total) {
    return (
      <div className="py-10 text-center text-xs" style={{ color: 'var(--desk-muted)' }}>
        完成一次专注后，这里会生成学科/标签时间占比环形图
      </div>
    );
  }
  const R = 56;
  const C = 2 * Math.PI * R;
  let acc = 0;
  return (
    <div className="flex flex-col sm:flex-row items-center gap-5">
      <div className="relative w-36 h-36 shrink-0">
        <svg viewBox="0 0 150 150" className="w-full h-full -rotate-90">
          {tagDist.map((item) => {
            const frac = item.minutes / total;
            const dash = frac * C;
            const offset = -acc * C;
            acc += frac;
            return (
              <circle
                key={item.tag}
                cx="75"
                cy="75"
                r={R}
                fill="none"
                stroke={TAG_COLORS[item.tag] || '#64748b'}
                strokeWidth="22"
                strokeDasharray={`${dash} ${C - dash}`}
                strokeDashoffset={offset}
              />
            );
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-lg font-bold tabular-nums">{total}</span>
          <span className="text-[10px]" style={{ color: 'var(--desk-muted)' }}>近30天(分)</span>
        </div>
      </div>
      <div className="flex-1 w-full space-y-1.5 text-xs">
        {tagDist.map((item) => {
          const pct = Math.round((item.minutes / total) * 100);
          return (
            <div key={item.tag} className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: TAG_COLORS[item.tag] || '#64748b' }} />
                <span className="font-medium truncate">{item.tag}</span>
              </div>
              <span className="tabular-nums shrink-0" style={{ color: 'var(--desk-muted)' }}>
                {item.minutes} 分钟 · <strong style={{ color: 'var(--desk-text)' }}>{pct}%</strong>
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function FocusStudioView({
  todayTasks = [],
  quote = '保持节奏，把时间留给真正重要的事',
  settings = {},
  onRefreshAll,
  onNotify,
}) {
  const [loading, setLoading] = useState(true);
  const [dash, setDash] = useState(null);
  const [subTab, setSubTab] = useState('timer'); // 'timer' | 'stats' | 'timeline' | 'milestones'
  const [selectedDate, setSelectedDate] = useState('');
  const [selectedMonth, setSelectedMonth] = useState('');

  // Weekly Goal (#24)
  const [editingGoal, setEditingGoal] = useState(false);
  const [goalHoursInput, setGoalHoursInput] = useState('25');

  // Backfill / Edit Session (#21)
  const [backfillOpen, setBackfillOpen] = useState(false);
  const [bfTitle, setBfTitle] = useState('');
  const [bfTag, setBfTag] = useState('学习');
  const [bfDate, setBfDate] = useState('');
  const [bfTime, setBfTime] = useState('09:00');
  const [bfMins, setBfMins] = useState(45);
  const [bfNote, setBfNote] = useState('');
  const [editingSessId, setEditingSessId] = useState(null);
  const [editSessForm, setEditSessForm] = useState({ title: '', tag: '学习', duration_min: 25, note: '' });

  // AI Coach (#27)
  const [coachLoading, setCoachLoading] = useState(false);
  const [coachResult, setCoachResult] = useState(null);

  // Study Contract (#28)
  const [editingContract, setEditingContract] = useState(false);
  const [contractTitle, setContractTitle] = useState('考前冲刺自习契约');
  const [contractHours, setContractHours] = useState('100');
  const [contractDeadline, setContractDeadline] = useState('');

  // Custom Collections (待办集)
  const [activeCollectionId, setActiveCollectionId] = useState(0);
  const [newColOpen, setNewColOpen] = useState(false);
  const [newColName, setNewColName] = useState('');
  const [newColIcon, setNewColIcon] = useState('📁');
  const [newColColor, setNewColColor] = useState('#5e8b49');

  // Add Todo Form (#2 habit, #5 custom minutes)
  const [newTitle, setNewTitle] = useState('');
  const [newTag, setNewTag] = useState('学习');
  const [newMode, setNewMode] = useState('countdown');
  const [newMins, setNewMins] = useState(25);
  const [newIsHabit, setNewIsHabit] = useState(false);
  const [dragId, setDragId] = useState(null);

  // Active Focus Session State
  const [activeTask, setActiveTask] = useState({ id: 0, title: '自由专注', tag: '学习', mode: 'countdown', duration_min: 25 });
  const [running, setRunning] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [startedAt, setStartedAt] = useState('');
  const [scholarMode, setScholarMode] = useState(false);
  const [scholarTheme, setScholarTheme] = useState('forest');
  const [clockStyle, setClockStyle] = useState('ring');
  const [chimeStyle, setChimeStyle] = useState('bowl');
  const [miniOpen, setMiniOpen] = useState(false);

  // Multi-track Ambient Mixer (#13)
  const [activeTracks, setActiveTracks] = useState([]); // array of track IDs
  const [trackVols, setTrackVols] = useState({});

  // Reflection / Interrupt Modal (#6)
  const [finishModal, setFinishModal] = useState(null); // { durationMin, startedAt, endedAt, status }
  const [finishNote, setFinishNote] = useState('');
  const [interruptReason, setInterruptReason] = useState('');
  const savingRef = useRef(false);

  const loadDashboard = async (dateOverride = selectedDate, monthOverride = selectedMonth) => {
    try {
      const res = await api.getFocusDashboard(dateOverride || '', monthOverride || '');
      setDash(res);
      if (!selectedDate && res.date) setSelectedDate(res.date);
      if (!selectedMonth && res.month) setSelectedMonth(res.month);
      if (!bfDate && res.today) setBfDate(res.today);
      if (res.weeklyGoal?.goalHours) setGoalHoursInput(String(res.weeklyGoal.goalHours));
      if (res.contract) {
        setContractTitle(res.contract.title || '考前冲刺自习契约');
        setContractHours(String(res.contract.targetHours || 100));
        setContractDeadline(res.contract.deadline || '');
      }
      if (res.todos?.length && activeTask.id === 0 && !running && elapsedSec === 0) {
        const first = res.todos.find((t) => !t.is_habit) || res.todos[0];
        setActiveTask({
          id: first.id,
          title: first.title,
          tag: first.tag,
          mode: first.mode,
          duration_min: first.duration_min || 25,
        });
      }
    } catch (err) {
      onNotify?.(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard();
    return () => {
      ambientMixer.stopAll();
      window.mossDesktop?.setTaskbarProgress?.(-1);
    };
  }, []);

  // Listen to Electron Mini Widget toggle/close actions (#7)
  useEffect(() => {
    const off = window.mossDesktop?.onMiniFocusAction?.((action) => {
      if (action === 'toggle') setRunning((v) => !v);
      if (action === 'close') setMiniOpen(false);
    });
    return () => off?.();
  }, []);

  const displaySec = activeTask.mode === 'countdown'
    ? Math.max(0, (activeTask.duration_min || 25) * 60 - elapsedSec)
    : elapsedSec;
  const progressPct = activeTask.mode === 'countdown'
    ? Math.min(1, elapsedSec / Math.max(1, (activeTask.duration_min || 25) * 60))
    : ((elapsedSec % 3600) / 3600);

  // Tick timer + sync Windows Taskbar Progress (#12) & Mini Widget (#7)
  useEffect(() => {
    if (!running) {
      window.mossDesktop?.setTaskbarProgress?.(-1);
      if (miniOpen) window.mossDesktop?.updateMiniFocus?.({ title: activeTask.title, clock: fmtClock(displaySec), running: false });
      return undefined;
    }
    const iv = setInterval(() => {
      setElapsedSec((prev) => {
        const next = prev + 1;
        if (activeTask.mode === 'countdown') {
          const targetSec = (activeTask.duration_min || 25) * 60;
          if (next >= targetSec) {
            setRunning(false);
            playGentleChime(chimeStyle);
            ambientMixer.stopAll();
            setActiveTracks([]);
            window.mossDesktop?.setTaskbarProgress?.(-1);
            window.mossDesktop?.notifyDesktop?.('🍅 专注完成！', `「${activeTask.title}」已完成 ${activeTask.duration_min || 25} 分钟专注`);
            setFinishModal({
              durationMin: activeTask.duration_min || 25,
              startedAt: startedAt || new Date(Date.now() - targetSec * 1000).toISOString(),
              endedAt: new Date().toISOString(),
              status: 'done',
            });
            return targetSec;
          }
        }
        return next;
      });
    }, 1000);
    return () => clearInterval(iv);
  }, [running, activeTask, startedAt, chimeStyle]);

  useEffect(() => {
    if (running) {
      window.mossDesktop?.setTaskbarProgress?.(activeTask.mode === 'countdown' ? progressPct : 0.08);
    }
    if (miniOpen) {
      window.mossDesktop?.updateMiniFocus?.({ title: activeTask.title, clock: fmtClock(displaySec), running });
    }
  }, [elapsedSec, running, miniOpen, activeTask.title, activeTask.mode, progressPct, displaySec]);

  useEffect(() => {
    if (!scholarMode) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setScholarMode(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [scholarMode]);

  const toggleAmbientTrack = (id) => {
    const on = ambientMixer.toggleTrack(id, trackVols[id] ?? 0.5);
    setActiveTracks(ambientMixer.getActiveIds());
    if (on && trackVols[id] === undefined) {
      setTrackVols((p) => ({ ...p, [id]: 0.5 }));
    }
  };

  const changeTrackVol = (id, val) => {
    setTrackVols((p) => ({ ...p, [id]: val }));
    ambientMixer.setTrackVolume(id, val);
  };

  const startFocusTask = (taskObj, openFull = false) => {
    setActiveTask({
      id: taskObj.id || 0,
      title: taskObj.title,
      tag: taskObj.tag || '学习',
      mode: taskObj.mode === 'countup' ? 'countup' : 'countdown',
      duration_min: taskObj.mode === 'countup' ? 0 : (taskObj.duration_min || 25),
    });
    setElapsedSec(0);
    setStartedAt(new Date().toISOString());
    setRunning(true);
    if (openFull) setScholarMode(true);
  };

  const handleTogglePlay = () => {
    if (!running && elapsedSec === 0) setStartedAt(new Date().toISOString());
    setRunning((v) => !v);
  };

  const handleFinishOrInterrupt = (isInterrupt = false) => {
    setRunning(false);
    ambientMixer.stopAll();
    setActiveTracks([]);
    window.mossDesktop?.setTaskbarProgress?.(-1);
    const mins = Math.max(isInterrupt ? 0 : 1, Math.round(elapsedSec / 60));
    if (!isInterrupt && elapsedSec < 20) {
      setElapsedSec(0);
      onNotify?.('专注时长不足 20 秒，未计入完成记录');
      return;
    }
    setInterruptReason(isInterrupt ? INTERRUPT_REASONS[0] : '');
    setFinishModal({
      durationMin: mins,
      startedAt: startedAt || new Date(Date.now() - elapsedSec * 1000).toISOString(),
      endedAt: new Date().toISOString(),
      status: isInterrupt ? 'stopped' : 'done',
    });
  };

  const commitSession = async () => {
    if (!finishModal || savingRef.current) return;
    savingRef.current = true;
    try {
      await api.logFocusSession({
        todo_id: activeTask.id || 0,
        title: activeTask.title,
        tag: activeTask.tag,
        mode: activeTask.mode,
        started_at: finishModal.startedAt,
        ended_at: finishModal.endedAt,
        duration_min: finishModal.durationMin,
        note: finishNote,
        interrupt_reason: finishModal.status === 'stopped' ? interruptReason : '',
        status: finishModal.status,
      });
      setFinishModal(null);
      setFinishNote('');
      setInterruptReason('');
      setElapsedSec(0);
      setScholarMode(false);
      await loadDashboard();
      onRefreshAll?.();
      onNotify?.(
        finishModal.status === 'stopped'
          ? `已记录中断复盘（${interruptReason}）`
          : `🎉 已记录本次专注 ${finishModal.durationMin} 分钟，并同步今日热力图！`,
      );
    } catch (err) {
      onNotify?.(err.message);
    } finally {
      savingRef.current = false;
    }
  };

  const handleAddCollection = async (e) => {
    e.preventDefault();
    if (!newColName.trim()) return;
    try {
      const res = await api.addFocusCollection({ name: newColName.trim(), icon: newColIcon, color: newColColor });
      setNewColName('');
      setNewColOpen(false);
      setActiveCollectionId(res.collection.id);
      await loadDashboard();
      onNotify?.(`已新建待办集「${res.collection.name}」`);
    } catch (err) {
      onNotify?.(err.message);
    }
  };

  const handleAddTodo = async (e) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    try {
      await api.addFocusTodo({
        collection_id: activeCollectionId,
        title: newTitle.trim(),
        tag: newTag.trim() || '学习',
        mode: newMode,
        duration_min: newMode === 'countup' ? 0 : Math.max(1, Math.min(240, Number(newMins) || 25)),
        is_habit: newIsHabit,
      });
      setNewTitle('');
      await loadDashboard();
      onNotify?.(newIsHabit ? '已添加每日习惯打卡' : '已添加到专注待办清单');
    } catch (err) {
      onNotify?.(err.message);
    }
  };

  const handleDropReorder = async (targetId) => {
    if (!dragId || dragId === targetId || !dash?.todos) return;
    const list = [...dash.todos];
    const fromIdx = list.findIndex((x) => x.id === dragId);
    const toIdx = list.findIndex((x) => x.id === targetId);
    if (fromIdx < 0 || toIdx < 0) return;
    const [moved] = list.splice(fromIdx, 1);
    list.splice(toIdx, 0, moved);
    setDash((d) => ({ ...d, todos: list }));
    setDragId(null);
    await api.reorderFocusTodos(list.map((x) => x.id)).catch(() => {});
  };

  // #24 Weekly Goal
  const handleSaveWeeklyGoal = async () => {
    const hrs = Math.max(1, Math.min(120, Number(goalHoursInput) || 25));
    await api.updateSettings({ focus_weekly_goal_hours: String(hrs) });
    setEditingGoal(false);
    await loadDashboard();
    onRefreshAll?.();
    onNotify?.(`🎯 本周专注目标已更新为 ${hrs} 小时`);
  };

  // #21 Backfill & Edit Session
  const handleBackfillSession = async (e) => {
    e.preventDefault();
    const title = bfTitle.trim() || '补录专注';
    const mins = Math.max(1, Math.min(360, Number(bfMins) || 25));
    const dateStr = bfDate || dash?.today || new Date().toISOString().slice(0, 10);
    const startLocal = new Date(`${dateStr}T${bfTime || '09:00'}:00`);
    const startIso = Number.isNaN(startLocal.getTime()) ? new Date().toISOString() : startLocal.toISOString();
    const endIso = new Date(new Date(startIso).getTime() + mins * 60000).toISOString();
    await api.logFocusSession({
      todo_id: 0,
      title,
      tag: bfTag,
      mode: 'manual',
      started_at: startIso,
      ended_at: endIso,
      duration_min: mins,
      note: bfNote.trim(),
      status: 'done',
      focus_date: dateStr,
    });
    setBfTitle('');
    setBfNote('');
    setBackfillOpen(false);
    await loadDashboard(dateStr, dateStr.slice(0, 7));
    onRefreshAll?.();
    onNotify?.(`🕒 已补录 ${mins} 分钟专注记录`);
  };

  const handleSaveEditSession = async (id) => {
    await api.updateFocusSession(id, {
      title: editSessForm.title,
      tag: editSessForm.tag,
      duration_min: Number(editSessForm.duration_min) || 25,
      note: editSessForm.note,
    });
    setEditingSessId(null);
    await loadDashboard();
    onRefreshAll?.();
    onNotify?.('✅ 时间轴记录已更新');
  };

  // #27 AI Coach
  const handleRunAiCoach = async () => {
    setCoachLoading(true);
    try {
      const res = await api.runFocusAiCoach();
      setCoachResult(res);
    } catch (err) {
      onNotify?.(err.message || '复盘生成失败', true);
    } finally {
      setCoachLoading(false);
    }
  };

  // #28 Study Contract
  const handleSaveContract = async () => {
    await api.updateSettings({
      focus_contract_title: contractTitle.trim() || '考前冲刺自习契约',
      focus_contract_target_hours: String(Math.max(1, Number(contractHours) || 100)),
      focus_contract_deadline: contractDeadline || '',
    });
    setEditingContract(false);
    await loadDashboard();
    onNotify?.('📜 自习打卡契约已更新');
  };

  // #19 Export Poster PNG + Markdown to KB
  const exportFocusPosterPng = () => {
    if (!dash) return;
    const canvas = document.createElement('canvas');
    canvas.width = 900;
    canvas.height = 1180;
    const ctx = canvas.getContext('2d');
    const grad = ctx.createLinearGradient(0, 0, 900, 1180);
    grad.addColorStop(0, '#16281e');
    grad.addColorStop(0.55, '#1e3528');
    grad.addColorStop(1, '#0f1c15');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 900, 1180);

    // Subtle border card
    ctx.strokeStyle = 'rgba(167, 243, 208, 0.25)';
    ctx.lineWidth = 3;
    ctx.strokeRect(36, 36, 828, 1108);

    ctx.fillStyle = '#a7f3d0';
    ctx.font = 'bold 26px "Microsoft YaHei", sans-serif';
    ctx.fillText('MOSSDESK · 专注自习室成就海报', 72, 100);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 48px "Microsoft YaHei", sans-serif';
    ctx.fillText(`${dash.month || dash.today?.slice(0, 7)} 专注战报`, 72, 168);

    ctx.fillStyle = 'rgba(255,255,255,0.72)';
    ctx.font = '22px "Microsoft YaHei", sans-serif';
    ctx.fillText(`“${quote}”`, 72, 214);

    // 4 stat boxes
    const kpis = [
      { k: '累计专注', v: `${dash.stats.totalHours || 0} 小时` },
      { k: '本周投入', v: `${((dash.weeklyGoal?.weekMinutes || 0) / 60).toFixed(1)} 小时` },
      { k: '最长连续', v: `${dash.stats.longestStreak || 0} 天` },
      { k: '坚持活跃', v: `${dash.stats.activeDays || 0} 天` },
    ];
    kpis.forEach((item, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const bx = 72 + col * 388;
      const by = 265 + row * 150;
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.fillRect(bx, by, 368, 125);
      ctx.fillStyle = '#a7f3d0';
      ctx.font = '20px "Microsoft YaHei", sans-serif';
      ctx.fillText(item.k, bx + 26, by + 44);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 38px "Microsoft YaHei", sans-serif';
      ctx.fillText(item.v, bx + 26, by + 96);
    });

    // Golden hours
    const sortedHrs = [...(dash.hourlyHeatmap || [])].sort((a, b) => b.minutes - a.minutes);
    const bestHr = sortedHrs[0]?.minutes > 0 ? `${String(sortedHrs[0].hour).padStart(2, '0')}:00 – ${String((sortedHrs[0].hour + 1) % 24).padStart(2, '0')}:00` : '待解锁';
    ctx.fillStyle = '#fde68a';
    ctx.font = 'bold 26px "Microsoft YaHei", sans-serif';
    ctx.fillText(`⚡ 黄金高效时段：${bestHr}`, 72, 625);

    // Top tags
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 26px "Microsoft YaHei", sans-serif';
    ctx.fillText('🏷️ 学科 / 标签投入排行', 72, 690);
    (dash.tagDist || []).slice(0, 5).forEach((t, i) => {
      const y = 740 + i * 52;
      ctx.fillStyle = 'rgba(255,255,255,0.86)';
      ctx.font = '22px "Microsoft YaHei", sans-serif';
      ctx.fillText(`${i + 1}. ${t.tag}`, 84, y);
      ctx.fillStyle = '#a7f3d0';
      ctx.fillText(`${t.minutes} 分钟（${t.count} 次）`, 520, y);
    });

    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.font = '18px "Microsoft YaHei", sans-serif';
    ctx.fillText(`生成日期：${dash.today}  ·  MossDesk Local-First Workbench`, 72, 1106);

    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `MossDesk-专注战报-${dash.today}.png`;
    a.click();
    onNotify?.('🖼️ 专注成就海报 PNG 已生成并下载');
  };

  const exportFocusReportToKb = async () => {
    if (!dash) return;
    const sortedHrs = [...(dash.hourlyHeatmap || [])].sort((a, b) => b.minutes - a.minutes);
    const bestHr = sortedHrs[0]?.minutes > 0 ? `${String(sortedHrs[0].hour).padStart(2, '0')}:00` : '暂无';
    const md = [
      `# 🍅 MossDesk 专注周/月报（${dash.today}）`,
      '',
      `> ${quote}`,
      '',
      '## 核心数据',
      `- **累计专注**：${dash.stats.totalMinutes} 分钟（${dash.stats.totalHours} 小时）`,
      `- **本周目标进度**：${((dash.weeklyGoal?.weekMinutes || 0) / 60).toFixed(1)}h / ${dash.weeklyGoal?.goalHours || 25}h（${dash.weeklyGoal?.pct || 0}%）`,
      `- **活跃天数 / 最长连续**：${dash.stats.activeDays} 天 / ${dash.stats.longestStreak || 0} 天`,
      `- **黄金高效时段**：${bestHr}`,
      '',
      '## 标签投入分布',
      ...(dash.tagDist || []).map((t) => `- **${t.tag}**：${t.minutes} 分钟（${t.count} 次）`),
      '',
      '## 待办集对比',
      ...(dash.collectionDist || []).map((c) => `- ${c.icon} **${c.name}**：${c.minutes} 分钟（${c.count} 次）`),
    ].join('\n');
    await api.createNote({
      folder: '专注复盘',
      title: `专注战报 ${dash.today}`,
      content: md,
    });
    onRefreshAll?.();
    onNotify?.('📝 专注战报 Markdown 已存入「知识库 / 专注复盘」');
  };

  const [mmStr, ssStr] = useMemo(() => {
    const formatted = fmtClock(displaySec);
    const parts = formatted.split(':');
    return parts.length === 3 ? [`${parts[0]}:${parts[1]}`, parts[2]] : [parts[0], parts[1]];
  }, [displaySec]);

  if (loading || !dash) {
    return (
      <div className="desk-card rounded-2xl p-12 text-center text-sm" style={{ color: 'var(--desk-muted)' }}>
        正在加载番茄专注自习室...
      </div>
    );
  }

  const ringR = 86;
  const ringC = 2 * Math.PI * ringR;
  const habits = dash.todos.filter((t) => t.is_habit === 1);
  const focusTodos = dash.todos.filter((t) => t.is_habit !== 1 && (activeCollectionId === 0 || t.collection_id === activeCollectionId));
  const activeScholarTheme = SCHOLAR_THEMES.find((s) => s.id === scholarTheme) || SCHOLAR_THEMES[0];

  return (
    <section className="space-y-4">
      {/* Header */}
      <div className="desk-card rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-bold tracking-tight flex items-center gap-2">
              <span>🍅</span>
              <span>专注 · 番茄自习室</span>
            </h2>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold tabular-nums" style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}>
              今日专注 {dash.stats.todayMinutes} 分钟 · {dash.stats.todayCount} 次
            </span>
            <span className="px-2.5 py-0.5 rounded-full text-xs tabular-nums" style={{ backgroundColor: 'var(--desk-card-soft)', border: '1px solid var(--desk-border)', color: 'var(--desk-muted)' }}>
              累计 {dash.stats.totalMinutes} 分钟
            </span>
          </div>
          <p className="text-xs" style={{ color: 'var(--desk-muted)' }}>
            自定义待办集与习惯打卡 · 桌面置顶悬浮小窗 · 多轨真实环境音混音 · 任务栏进度条与系统提醒
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => setSubTab('timer')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-semibold cursor-pointer"
            style={subTab === 'timer' ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' } : { backgroundColor: 'var(--desk-card-soft)', border: '1px solid var(--desk-border)' }}
          >
            <Timer className="w-3.5 h-3.5" /> 待办与计时
          </button>
          <button
            type="button"
            onClick={() => setSubTab('stats')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-semibold cursor-pointer"
            style={subTab === 'stats' ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' } : { backgroundColor: 'var(--desk-card-soft)', border: '1px solid var(--desk-border)' }}
          >
            <BarChart3 className="w-3.5 h-3.5" /> 统计 & AI复盘
          </button>
          <button
            type="button"
            onClick={() => setSubTab('timeline')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-semibold cursor-pointer"
            style={subTab === 'timeline' ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' } : { backgroundColor: 'var(--desk-card-soft)', border: '1px solid var(--desk-border)' }}
          >
            <History className="w-3.5 h-3.5" /> 时间轴 · 日记 · 月历
          </button>
          <button
            type="button"
            onClick={() => setSubTab('milestones')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-semibold cursor-pointer"
            style={subTab === 'milestones' ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' } : { backgroundColor: 'var(--desk-card-soft)', border: '1px solid var(--desk-border)' }}
          >
            <Award className="w-3.5 h-3.5" /> 徽章 · 契约
          </button>
          {window.mossDesktop?.isDesktop && (
            <button
              type="button"
              onClick={() => {
                if (miniOpen) {
                  window.mossDesktop.closeMiniFocus();
                  setMiniOpen(false);
                } else {
                  window.mossDesktop.openMiniFocus({ title: activeTask.title, clock: fmtClock(displaySec), running });
                  setMiniOpen(true);
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-semibold cursor-pointer border"
              style={miniOpen ? { backgroundColor: 'var(--desk-accent-soft)', borderColor: 'var(--desk-accent)', color: 'var(--desk-accent-strong)' } : { backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
            >
              <PictureInPicture2 className="w-3.5 h-3.5" /> {miniOpen ? '关闭悬浮窗' : '桌面置顶小窗'}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (!running && elapsedSec === 0) setStartedAt(new Date().toISOString());
              setScholarMode(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl font-semibold cursor-pointer border"
            style={{ backgroundColor: 'var(--desk-accent-soft)', borderColor: 'var(--desk-accent)', color: 'var(--desk-accent-strong)' }}
          >
            <Maximize2 className="w-3.5 h-3.5" /> 全屏学霸模式
          </button>
        </div>
      </div>

      {/* Weekly Focus Goal Progress Bar (#24) */}
      <div className="desk-card rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs">
          <Target className="w-4 h-4 shrink-0" style={{ color: 'var(--desk-accent-strong)' }} />
          <span className="font-bold">本周专注目标</span>
          <span className="tabular-nums font-semibold" style={{ color: 'var(--desk-accent-strong)' }}>
            {((dash.weeklyGoal?.weekMinutes || 0) / 60).toFixed(1)}h / {dash.weeklyGoal?.goalHours || 25}h
          </span>
          <span className="text-[11px]" style={{ color: 'var(--desk-muted)' }}>
            {dash.weeklyGoal?.remainingMinutes > 0 ? `还差 ${dash.weeklyGoal.remainingMinutes} 分钟` : '🎉 本周目标已达成！'}
          </span>
        </div>
        <div className="flex items-center gap-3 flex-1 min-w-[200px] max-w-md">
          <div className="flex-1 h-2.5 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--desk-card-soft)', border: '1px solid var(--desk-border)' }}>
            <div className="h-full rounded-full transition-all" style={{ width: `${dash.weeklyGoal?.pct || 0}%`, backgroundColor: 'var(--desk-accent)' }} />
          </div>
          <span className="text-xs font-bold tabular-nums w-10 text-right">{dash.weeklyGoal?.pct || 0}%</span>
          {editingGoal ? (
            <div className="flex items-center gap-1">
              <input
                type="number"
                min={1}
                max={120}
                value={goalHoursInput}
                onChange={(e) => setGoalHoursInput(e.target.value)}
                className="w-14 px-2 py-1 rounded-lg border text-xs bg-transparent text-center"
                style={{ borderColor: 'var(--desk-border)' }}
              />
              <button type="button" onClick={handleSaveWeeklyGoal} className="px-2 py-1 rounded-lg text-[11px] font-semibold cursor-pointer" style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}>保存</button>
            </div>
          ) : (
            <button type="button" onClick={() => setEditingGoal(true)} className="text-[11px] px-2 py-1 rounded-lg border cursor-pointer hover:opacity-80" style={{ borderColor: 'var(--desk-border)', color: 'var(--desk-muted)' }}>
              调目标
            </button>
          )}
        </div>
      </div>

      {/* Sub-tab 1 */}
      {subTab === 'timer' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left Column */}
          <div className="lg:col-span-7 space-y-4">
            {/* Custom Collections */}
            <div className="desk-card rounded-2xl p-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-sm font-bold">📁 我的待办集（自定义分类）</span>
                <button
                  type="button"
                  onClick={() => setNewColOpen((v) => !v)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl font-semibold cursor-pointer"
                  style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}
                >
                  <Plus className="w-3.5 h-3.5" /> {newColOpen ? '收起' : '新建待办集'}
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <button
                  type="button"
                  onClick={() => setActiveCollectionId(0)}
                  className="px-3 py-1.5 rounded-xl border cursor-pointer font-medium"
                  style={activeCollectionId === 0 ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)', borderColor: 'var(--desk-accent)' } : { backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
                >
                  全部 ({dash.todos.filter((t) => t.is_habit !== 1).length})
                </button>
                {(dash.collections || []).map((col) => {
                  const active = activeCollectionId === col.id;
                  const cnt = dash.todos.filter((t) => t.is_habit !== 1 && t.collection_id === col.id).length;
                  return (
                    <div key={col.id} className="group relative inline-flex items-center">
                      <button
                        type="button"
                        onClick={() => setActiveCollectionId(col.id)}
                        className="px-3 py-1.5 rounded-xl border cursor-pointer flex items-center gap-1.5 font-medium"
                        style={active ? { backgroundColor: col.color, color: '#fff', borderColor: col.color } : { backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
                      >
                        <span>{col.icon}</span>
                        <span>{col.name}</span>
                        <span className="opacity-75 text-[11px]">({cnt})</span>
                      </button>
                      <button
                        type="button"
                        onClick={async () => { await api.deleteFocusCollection(col.id); if (activeCollectionId === col.id) setActiveCollectionId(0); loadDashboard(); }}
                        className="opacity-0 group-hover:opacity-100 -ml-2 mr-0.5 w-4 h-4 rounded-full bg-red-500 text-white text-[10px] flex items-center justify-center cursor-pointer transition"
                        title="删除此待办集"
                      >
                        ×
                      </button>
                    </div>
                  );
                })}
              </div>
              {newColOpen && (
                <form onSubmit={handleAddCollection} className="p-3 rounded-xl border space-y-2 text-xs" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      required
                      value={newColName}
                      onChange={(e) => setNewColName(e.target.value)}
                      placeholder="待办集名称（如：考研数学 / 毕业论文）"
                      className="flex-1 min-w-[180px] px-2.5 py-1.5 rounded-lg border outline-none"
                      style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)' }}
                    />
                    <button type="submit" className="px-3 py-1.5 rounded-lg font-semibold cursor-pointer" style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}>创建</button>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1">
                      <span className="opacity-70 mr-1">图标:</span>
                      {['📁', '📚', '🔤', '🔬', '💻', '🎯', '🔥', '🌱'].map((ic) => (
                        <button key={ic} type="button" onClick={() => setNewColIcon(ic)} className="w-6 h-6 rounded cursor-pointer" style={newColIcon === ic ? { backgroundColor: 'var(--desk-accent-soft)' } : {}}>{ic}</button>
                      ))}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="opacity-70">配色:</span>
                      {['#5e8b49', '#3b82f6', '#8b5cf6', '#f59e0b', '#ec4899', '#06b6d4', '#ef4444'].map((c) => (
                        <button key={c} type="button" onClick={() => setNewColColor(c)} className="w-4 h-4 rounded-full cursor-pointer border-2" style={{ backgroundColor: c, borderColor: newColColor === c ? '#111' : 'transparent' }} />
                      ))}
                    </div>
                  </div>
                </form>
              )}
            </div>

            {/* Quick Add Todo / Habit (#2, #5) */}
            <form onSubmit={handleAddTodo} className="desk-card rounded-2xl p-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-sm font-bold flex items-center gap-1.5">
                  <Plus className="w-4 h-4" style={{ color: 'var(--desk-accent-strong)' }} />
                  <span>新建专注待办 / 习惯</span>
                </span>
                <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                  <input type="checkbox" checked={newIsHabit} onChange={(e) => setNewIsHabit(e.target.checked)} className="accent-emerald-600" />
                  <span>设为每日习惯打卡（统计连续天数）</span>
                </label>
              </div>
              <div className="flex flex-wrap gap-2 text-xs">
                <input
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder={newIsHabit ? '如：每天背 50 个单词 / 早睡打卡...' : '输入要专注的事项...'}
                  className="flex-1 min-w-[170px] px-3 py-2 rounded-xl border outline-none"
                  style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
                />
                <input
                  type="text"
                  list="focus-tag-list"
                  value={newTag}
                  onChange={(e) => setNewTag(e.target.value)}
                  placeholder="标签"
                  className="w-20 px-2.5 py-2 rounded-xl border outline-none"
                  style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
                />
                <datalist id="focus-tag-list">
                  {TAG_LIST.map((tg) => <option key={tg} value={tg} />)}
                </datalist>
                <select
                  value={newMode}
                  onChange={(e) => setNewMode(e.target.value)}
                  className="px-2 py-2 rounded-xl border outline-none"
                  style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
                >
                  <option value="countdown">🍅 倒计时</option>
                  <option value="countup">∞ 正计时</option>
                </select>
                {newMode === 'countdown' && (
                  <div className="inline-flex items-center gap-1">
                    <input
                      type="number"
                      min={1}
                      max={240}
                      value={newMins}
                      onChange={(e) => setNewMins(Number(e.target.value))}
                      className="w-16 px-2 py-2 rounded-xl border outline-none text-center tabular-nums"
                      style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
                      title="自定义任意分钟数 (1–240)"
                    />
                    <span style={{ color: 'var(--desk-muted)' }}>分</span>
                  </div>
                )}
                <button type="submit" className="px-4 py-2 rounded-xl font-semibold cursor-pointer" style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}>
                  + 添加
                </button>
              </div>
              {newMode === 'countdown' && (
                <div className="flex flex-wrap items-center gap-1 text-[11px]">
                  <span style={{ color: 'var(--desk-muted)' }}>快捷预设:</span>
                  {DURATION_OPTIONS.map((m) => (
                    <button key={m} type="button" onClick={() => setNewMins(m)} className="px-2 py-0.5 rounded-lg border cursor-pointer"
                      style={newMins === m ? { backgroundColor: 'var(--desk-accent-soft)', borderColor: 'var(--desk-accent)', color: 'var(--desk-accent-strong)', fontWeight: 600 } : { borderColor: 'var(--desk-border)' }}>
                      {m}m
                    </button>
                  ))}
                </div>
              )}
            </form>

            {/* Daily Habits Strip (#2) */}
            {habits.length > 0 && (
              <div className="desk-card rounded-2xl p-4 space-y-2.5">
                <div className="text-sm font-bold flex items-center justify-between">
                  <span>🌱 每日习惯打卡（连续坚持天数）</span>
                  <span className="text-[11px] font-normal" style={{ color: 'var(--desk-muted)' }}>{habits.filter((h) => h.last_checkin_date === dash.today).length} / {habits.length} 今日已打卡</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {habits.map((hb) => {
                    const checkedToday = hb.last_checkin_date === dash.today;
                    return (
                      <div key={hb.id} className="group flex items-center justify-between gap-2 p-2.5 rounded-xl border text-xs" style={{ backgroundColor: checkedToday ? 'var(--desk-accent-soft)' : 'var(--desk-card-soft)', borderColor: checkedToday ? 'var(--desk-accent)' : 'var(--desk-border)' }}>
                        <button
                          type="button"
                          onClick={async () => { await api.checkinFocusHabit(hb.id); loadDashboard(); onNotify?.(checkedToday ? '今日已打卡过啦' : `🌱 「${hb.title}」打卡成功！`); }}
                          className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <span className="w-5 h-5 rounded-lg border flex items-center justify-center shrink-0" style={{ backgroundColor: checkedToday ? 'var(--desk-accent)' : 'transparent', borderColor: checkedToday ? 'var(--desk-accent)' : 'var(--desk-border-strong)', color: '#fff' }}>
                            {checkedToday && <Check className="w-3.5 h-3.5" />}
                          </span>
                          <div className="min-w-0">
                            <div className="font-semibold truncate">{hb.title}</div>
                            <div className="text-[10px] flex items-center gap-1" style={{ color: 'var(--desk-accent-strong)' }}>
                              <Flame className="w-3 h-3" /> 连续 {hb.streak || 0} 天 · 累计 {hb.completed_count || 0} 次
                            </div>
                          </div>
                        </button>
                        <div className="flex items-center gap-1 shrink-0">
                          <button type="button" onClick={() => startFocusTask(hb, false)} className="p-1.5 rounded-lg cursor-pointer hover:opacity-80" style={{ backgroundColor: 'var(--desk-card)' }} title="开始专注计时">
                            <Play className="w-3 h-3 fill-current" />
                          </button>
                          <button type="button" onClick={async () => { await api.deleteFocusTodo(hb.id); loadDashboard(); }} className="opacity-0 group-hover:opacity-100 p-1 rounded cursor-pointer hover:text-red-600">
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Focus Todo Card List (Draggable + Pinnable #3) */}
            <div className="desk-card rounded-2xl p-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-sm font-bold">📋 专注待办清单（支持拖拽排序与置顶）</span>
                <span style={{ color: 'var(--desk-muted)' }}>共 {focusTodos.length} 项</span>
              </div>
              <div className="space-y-2">
                {focusTodos.map((td) => {
                  const isCurrent = activeTask.id === td.id;
                  const colObj = (dash.collections || []).find((c) => c.id === td.collection_id);
                  const color = colObj?.color || TAG_COLORS[td.tag] || '#5e8b49';
                  return (
                    <div
                      key={td.id}
                      draggable
                      onDragStart={() => setDragId(td.id)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => handleDropReorder(td.id)}
                      className="group flex items-center justify-between gap-2.5 p-3 rounded-xl border transition"
                      style={{
                        backgroundColor: isCurrent ? 'var(--desk-accent-soft)' : 'var(--desk-card-soft)',
                        borderColor: isCurrent ? 'var(--desk-accent)' : 'var(--desk-border)',
                        borderLeftWidth: '4px',
                        borderLeftColor: color,
                      }}
                    >
                      <GripVertical className="w-4 h-4 shrink-0 opacity-35 group-hover:opacity-75 cursor-grab" />
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-2">
                          {td.is_pinned === 1 && <span className="text-[11px]" title="已置顶">📌</span>}
                          <span className="font-semibold text-sm truncate">{td.title}</span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold text-white shrink-0" style={{ backgroundColor: color }}>
                            {td.tag}
                          </span>
                        </div>
                        <div className="text-[11px] flex flex-wrap items-center gap-3" style={{ color: 'var(--desk-muted)' }}>
                          <span>{td.mode === 'countup' ? '∞ 正计时' : `🍅 ${td.duration_min} 分钟`}</span>
                          <span>已完成 {td.completed_count || 0} 次 · 累计 {td.total_minutes || 0} 分钟</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={async () => { await api.updateFocusTodo(td.id, { is_pinned: td.is_pinned ? 0 : 1 }); loadDashboard(); }}
                          className="p-1.5 rounded-xl border text-xs cursor-pointer"
                          style={td.is_pinned ? { borderColor: 'var(--desk-accent)', color: 'var(--desk-accent-strong)', backgroundColor: 'var(--desk-accent-soft)' } : { borderColor: 'var(--desk-border)', opacity: 0.65 }}
                          title={td.is_pinned ? '取消置顶' : '置顶'}
                        >
                          <Pin className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => startFocusTask(td, false)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer"
                          style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
                        >
                          <Play className="w-3 h-3 fill-current" /> 开始
                        </button>
                        <button
                          type="button"
                          onClick={() => startFocusTask(td, true)}
                          className="p-1.5 rounded-xl border text-xs cursor-pointer"
                          style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)' }}
                          title="全屏学霸模式"
                        >
                          <Maximize2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={async () => { await api.deleteFocusTodo(td.id); loadDashboard(); }}
                          className="opacity-0 group-hover:opacity-100 p-1.5 rounded-xl text-xs cursor-pointer hover:text-red-600 transition"
                          title="删除"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {todayTasks.filter((t) => t.done !== 1).length > 0 && (
                <div className="pt-3 mt-2 border-t space-y-2" style={{ borderColor: 'var(--desk-border)' }}>
                  <div className="text-[11px] font-semibold" style={{ color: 'var(--desk-muted)' }}>
                    ⚡ 从工作台今日待办直接开始专注：
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {todayTasks.filter((t) => t.done !== 1).slice(0, 5).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => startFocusTask({ id: 0, title: t.title, tag: '学习', mode: 'countdown', duration_min: 25 }, false)}
                        className="px-2.5 py-1 rounded-xl border text-[11px] cursor-pointer hover:opacity-85 truncate max-w-[240px]"
                        style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)' }}
                      >
                        ▶ {t.title}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Clock + Chime + Real Multi-Track Ambient Mixer */}
          <div className="lg:col-span-5 space-y-4">
            <div className="desk-card rounded-2xl p-5 flex flex-col items-center text-center space-y-4">
              <div className="w-full flex items-center justify-between text-xs gap-2">
                <span className="px-2.5 py-0.5 rounded-full font-semibold" style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}>
                  {activeTask.tag} · {activeTask.mode === 'countup' ? '正计时' : `${activeTask.duration_min} 分钟`}
                </span>
                <div className="flex items-center gap-1.5">
                  <select
                    value={chimeStyle}
                    onChange={(e) => { setChimeStyle(e.target.value); playGentleChime(e.target.value); }}
                    className="px-2 py-0.5 rounded-lg border text-[11px] outline-none"
                    style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
                    title="结束唤醒音效 (#16)"
                  >
                    {CHIME_OPTIONS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                  </select>
                  <button
                    type="button"
                    onClick={() => setClockStyle((s) => (s === 'ring' ? 'flip' : 'ring'))}
                    className="px-2 py-0.5 rounded-lg border text-[11px] cursor-pointer"
                    style={{ borderColor: 'var(--desk-border)' }}
                  >
                    {clockStyle === 'ring' ? '翻页钟' : '圆环'}
                  </button>
                </div>
              </div>

              <div className="text-sm font-bold line-clamp-1 px-2">{activeTask.title}</div>

              {clockStyle === 'ring' ? (
                <div className="relative w-48 h-48 flex items-center justify-center">
                  <svg viewBox="0 0 200 200" className="w-full h-full -rotate-90">
                    <circle cx="100" cy="100" r={ringR} fill="none" stroke="var(--desk-border)" strokeWidth="10" />
                    <circle
                      cx="100"
                      cy="100"
                      r={ringR}
                      fill="none"
                      stroke="var(--desk-accent)"
                      strokeWidth="10"
                      strokeLinecap="round"
                      strokeDasharray={ringC}
                      strokeDashoffset={ringC * (1 - progressPct)}
                      style={{ transition: 'stroke-dashoffset 0.5s ease' }}
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <span className="text-4xl font-bold font-mono tabular-nums tracking-tight">{fmtClock(displaySec)}</span>
                    <span className="text-[11px] mt-1" style={{ color: 'var(--desk-muted)' }}>
                      {running ? '专注进行中...' : elapsedSec > 0 ? '已暂停' : '准备就绪'}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="py-6 flex items-center justify-center gap-2 font-mono">
                  <div className="px-5 py-4 rounded-2xl border text-5xl font-bold tabular-nums shadow-inner" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>{mmStr}</div>
                  <span className="text-3xl font-bold opacity-50">:</span>
                  <div className="px-5 py-4 rounded-2xl border text-5xl font-bold tabular-nums shadow-inner" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>{ssStr}</div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-center gap-2 text-xs w-full">
                <button
                  type="button"
                  onClick={handleTogglePlay}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl font-semibold cursor-pointer"
                  style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
                >
                  {running ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 fill-current" />}
                  <span>{running ? '暂停' : elapsedSec > 0 ? '继续' : '开始专注'}</span>
                </button>
                {elapsedSec > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleFinishOrInterrupt(false)}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border font-semibold cursor-pointer"
                      style={{ borderColor: 'var(--desk-accent)', color: 'var(--desk-accent-strong)', backgroundColor: 'var(--desk-accent-soft)' }}
                    >
                      <Check className="w-3.5 h-3.5" /> 完成记账
                    </button>
                    <button
                      type="button"
                      onClick={() => handleFinishOrInterrupt(true)}
                      className="px-3 py-2 rounded-xl border cursor-pointer"
                      style={{ borderColor: 'var(--desk-border)', color: 'var(--desk-danger-text)' }}
                    >
                      中断复盘
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => { setRunning(false); setElapsedSec(0); ambientMixer.stopAll(); setActiveTracks([]); window.mossDesktop?.setTaskbarProgress?.(-1); }}
                  className="p-2 rounded-xl border cursor-pointer"
                  style={{ borderColor: 'var(--desk-border)' }}
                  title="重置"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Real Multi-Track Ambient Mixer (#6 Expanded 14 Tracks + 5 Curated Presets + Local Study Music) */}
            <div className="desk-card rounded-2xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-sm font-bold flex items-center gap-1.5">
                  <Headphones className="w-4 h-4" style={{ color: 'var(--desk-accent-strong)' }} />
                  <span>真实录音声景混音台（14 轨离线高保真 · 支持叠加）</span>
                </span>
                {activeTracks.length > 0 && (
                  <button
                    type="button"
                    onClick={() => { ambientMixer.stopAll(); setActiveTracks([]); }}
                    className="text-[11px] cursor-pointer underline"
                    style={{ color: 'var(--desk-muted)' }}
                  >
                    全部静音
                  </button>
                )}
              </div>
              {/* One-Click Study Soundscape Presets */}
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="opacity-65" style={{ color: 'var(--desk-muted)' }}>场景预设:</span>
                {AMBIENT_PRESETS.map((pr) => (
                  <button
                    key={pr.id}
                    type="button"
                    onClick={() => {
                      const ids = ambientMixer.applyPreset(pr.tracks);
                      setActiveTracks(ids);
                      setTrackVols((prev) => ({ ...prev, ...pr.tracks }));
                      onNotify?.(`🎧 已切换声景预设「${pr.label}」`);
                    }}
                    className="px-2.5 py-1 rounded-full border cursor-pointer hover:opacity-85 transition"
                    style={{ backgroundColor: 'var(--desk-accent-soft)', borderColor: 'var(--desk-accent)', color: 'var(--desk-accent-strong)', fontWeight: 500 }}
                  >
                    {pr.label}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-1.5 text-xs">
                {AMBIENT_TRACKS.map((n) => {
                  const active = activeTracks.includes(n.id);
                  return (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => toggleAmbientTrack(n.id)}
                      className="px-2 py-2 rounded-xl border cursor-pointer flex items-center justify-center gap-1 transition"
                      style={active ? { backgroundColor: 'var(--desk-accent-soft)', borderColor: 'var(--desk-accent)', color: 'var(--desk-accent-strong)', fontWeight: 600 } : { backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
                    >
                      <span>{n.icon}</span>
                      <span className="truncate">{n.label}</span>
                    </button>
                  );
                })}
              </div>
              {activeTracks.length > 0 && (
                <div className="space-y-1.5 pt-2 border-t text-xs" style={{ borderColor: 'var(--desk-border)' }}>
                  {activeTracks.map((id) => {
                    const tr = AMBIENT_TRACKS.find((x) => x.id === id);
                    const vol = trackVols[id] ?? 0.5;
                    return (
                      <div key={id} className="flex items-center gap-2">
                        <span className="w-20 truncate text-[11px]">{tr?.icon} {tr?.label}</span>
                        <Volume2 className="w-3 h-3 opacity-60 shrink-0" />
                        <input
                          type="range"
                          min="0.05"
                          max="1"
                          step="0.05"
                          value={vol}
                          onChange={(e) => changeTrackVol(id, Number(e.target.value))}
                          className="flex-1 cursor-pointer accent-emerald-600"
                        />
                        <span className="w-8 text-right tabular-nums text-[10px] opacity-70">{Math.round(vol * 100)}%</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Sub-tab 2: Stats, 24h Golden Time (#20), Collections (#23), Poster (#19), AI Coach (#27) */}
      {subTab === 'stats' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs" style={{ color: 'var(--desk-muted)' }}>
              当前连续坚持 <strong style={{ color: 'var(--desk-accent-strong)' }}>{dash.stats.currentStreak || 0}</strong> 天 · 最长连续 <strong>{dash.stats.longestStreak || 0}</strong> 天
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <button type="button" onClick={exportFocusPosterPng} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-semibold cursor-pointer border" style={{ backgroundColor: 'var(--desk-accent-soft)', borderColor: 'var(--desk-accent)', color: 'var(--desk-accent-strong)' }}>
                <Download className="w-3.5 h-3.5" /> 一键导出成就海报 PNG
              </button>
              <button type="button" onClick={exportFocusReportToKb} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-semibold cursor-pointer border" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
                <FileText className="w-3.5 h-3.5" /> 战报存入知识库 (MD)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              { label: '今日专注', val: `${dash.stats.todayMinutes} 分钟`, sub: `完成 ${dash.stats.todayCount} 次` },
              { label: '累计专注', val: `${dash.stats.totalMinutes} 分钟`, sub: `约 ${dash.stats.totalHours || 0} 小时` },
              { label: '日均专注', val: `${dash.stats.avgDailyMinutes} 分钟`, sub: '按活跃日计算' },
              { label: '坚持天数', val: `${dash.stats.activeDays} 天`, sub: `最长连续 ${dash.stats.longestStreak || 0} 天` },
            ].map((k) => (
              <div key={k.label} className="desk-card rounded-2xl p-4 space-y-1">
                <div className="text-xs" style={{ color: 'var(--desk-muted)' }}>{k.label}</div>
                <div className="text-xl font-bold tabular-nums">{k.val}</div>
                <div className="text-[11px]" style={{ color: 'var(--desk-accent-strong)' }}>{k.sub}</div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-5 desk-card rounded-2xl p-5 space-y-3">
              <div className="text-sm font-bold">🍩 学科 / 标签时间分布</div>
              <TagDonut tagDist={dash.tagDist} />
            </div>

            <div className="lg:col-span-7 desk-card rounded-2xl p-5 space-y-3">
              <div className="text-sm font-bold">📊 最近 7 天专注时长趋势（分钟）</div>
              <div className="flex items-end gap-2.5 h-36 pt-4">
                {(dash.trend7 || []).map((d) => {
                  const maxM = Math.max(30, ...(dash.trend7 || []).map((x) => x.minutes));
                  const hPct = Math.max(6, Math.round((d.minutes / maxM) * 100));
                  return (
                    <div key={d.date} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end">
                      <span className="text-[10px] font-semibold tabular-nums" style={{ color: 'var(--desk-muted)' }}>{d.minutes}</span>
                      <div className="w-full max-w-[36px] rounded-t-xl transition-all" style={{ height: `${hPct}%`, backgroundColor: d.minutes > 0 ? 'var(--desk-accent)' : 'var(--desk-border)' }} />
                      <span className="text-[11px]" style={{ color: 'var(--desk-muted)' }}>{d.label}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* #20 24h Golden Time Heatmap & #23 Collection Bar Chart */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7 desk-card rounded-2xl p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm font-bold">⚡ 24 小时高效时段热力分布（黄金时间分析）</div>
                {(() => {
                  const topHrs = [...(dash.hourlyHeatmap || [])].filter((h) => h.minutes > 0).sort((a, b) => b.minutes - a.minutes).slice(0, 2);
                  return topHrs.length > 0 ? (
                    <span className="text-[11px] px-2.5 py-0.5 rounded-full font-semibold" style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}>
                      黄金高峰：{topHrs.map((h) => `${String(h.hour).padStart(2, '0')}:00`).join(' & ')}
                    </span>
                  ) : null;
                })()}
              </div>
              <div className="grid grid-cols-12 gap-1.5 pt-1">
                {(dash.hourlyHeatmap || []).map((h) => {
                  const maxH = Math.max(15, ...(dash.hourlyHeatmap || []).map((x) => x.minutes));
                  const ratio = h.minutes / maxH;
                  const bg = h.minutes === 0
                    ? 'var(--desk-card-soft)'
                    : ratio > 0.66
                      ? 'var(--desk-accent)'
                      : ratio > 0.3
                        ? 'var(--desk-accent-soft)'
                        : 'rgba(94, 139, 73, 0.16)';
                  return (
                    <div
                      key={h.hour}
                      className="rounded-lg p-1.5 border text-center"
                      style={{ backgroundColor: bg, borderColor: 'var(--desk-border)', color: ratio > 0.66 ? 'var(--desk-accent-fg)' : 'var(--desk-text)' }}
                      title={`${String(h.hour).padStart(2, '0')}:00 · ${h.minutes} 分钟 (${h.count} 次)`}
                    >
                      <div className="text-[10px] font-mono tabular-nums">{String(h.hour).padStart(2, '0')}</div>
                      <div className="text-[10px] font-bold tabular-nums">{h.minutes > 0 ? `${h.minutes}m` : '·'}</div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-5 desk-card rounded-2xl p-5 space-y-3">
              <div className="text-sm font-bold">📁 待办集维度对比柱状图</div>
              {(dash.collectionDist || []).length === 0 ? (
                <div className="text-xs py-8 text-center" style={{ color: 'var(--desk-muted)' }}>暂无待办集专注数据</div>
              ) : (
                <div className="space-y-2.5">
                  {(dash.collectionDist || []).map((c) => {
                    const maxC = Math.max(10, ...(dash.collectionDist || []).map((x) => x.minutes));
                    const wPct = Math.max(5, Math.round((c.minutes / maxC) * 100));
                    return (
                      <div key={`${c.id}-${c.name}`} className="space-y-1 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold">{c.icon} {c.name}</span>
                          <span className="tabular-nums" style={{ color: 'var(--desk-muted)' }}>{(c.minutes / 60).toFixed(1)}h ({c.minutes}m · {c.count}次)</span>
                        </div>
                        <div className="h-2.5 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--desk-card-soft)' }}>
                          <div className="h-full rounded-full" style={{ width: `${wPct}%`, backgroundColor: c.color || 'var(--desk-accent)' }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {(dash.interruptStats || []).length > 0 && (
            <div className="desk-card rounded-2xl p-4 space-y-2">
              <div className="text-sm font-bold">⚠️ 中断原因复盘统计（找出最大干扰源）</div>
              <div className="flex flex-wrap gap-2 text-xs">
                {dash.interruptStats.map((it) => (
                  <span key={it.reason} className="px-3 py-1 rounded-xl border" style={{ backgroundColor: 'var(--desk-danger-bg)', color: 'var(--desk-danger-text)', borderColor: 'var(--desk-border)' }}>
                    {it.reason} · <strong>{it.count} 次</strong>
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* #27 AI Focus Coach */}
          <div className="desk-card rounded-2xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-sm font-bold flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4" style={{ color: 'var(--desk-accent-strong)' }} />
                  <span>AI 专注复盘教练</span>
                </div>
                <div className="text-[11px]" style={{ color: 'var(--desk-muted)' }}>
                  结合近 14 天专注时长、黄金时段、中断原因与心得生成诊断与下周排期建议（未配置 API Key 时自动启用本地智能诊断）
                </div>
              </div>
              <button
                type="button"
                disabled={coachLoading}
                onClick={handleRunAiCoach}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-60"
                style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
              >
                <Sparkles className="w-3.5 h-3.5" /> {coachLoading ? '正在深度诊断...' : '生成复盘诊断'}
              </button>
            </div>
            {coachResult?.coachReport && (
              <div className="p-4 rounded-xl border text-xs leading-relaxed whitespace-pre-wrap" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
                {coachResult.coachReport}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Sub-tab 3: Timeline, Backfill (#21), Diary Wall (#22), Monthly Calendar Heatmap (#29) */}
      {subTab === 'timeline' && (
        <div className="space-y-4">
          {/* #29 Monthly Calendar Heatmap */}
          <div className="desk-card rounded-2xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4" style={{ color: 'var(--desk-accent-strong)' }} />
                <span className="text-sm font-bold">月历专注时长热力对比（点击日期回看当天时间轴）</span>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    const [y, m] = (dash.month || dash.today.slice(0, 7)).split('-').map(Number);
                    const prev = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
                    setSelectedMonth(prev);
                    loadDashboard(selectedDate, prev);
                  }}
                  className="p-1.5 rounded-lg border cursor-pointer"
                  style={{ borderColor: 'var(--desk-border)' }}
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <span className="font-mono font-bold px-2">{dash.month}</span>
                <button
                  type="button"
                  onClick={() => {
                    const [y, m] = (dash.month || dash.today.slice(0, 7)).split('-').map(Number);
                    const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
                    setSelectedMonth(next);
                    loadDashboard(selectedDate, next);
                  }}
                  className="p-1.5 rounded-lg border cursor-pointer"
                  style={{ borderColor: 'var(--desk-border)' }}
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 text-[11px]">
              <span className="px-2.5 py-1 rounded-lg border" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
                本月累计 <strong>{dash.monthStats?.totalMinutes || 0} 分钟</strong>
              </span>
              <span className="px-2.5 py-1 rounded-lg border" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
                日均 <strong>{dash.monthStats?.avgDailyMinutes || 0} 分钟</strong>
              </span>
              <span className="px-2.5 py-1 rounded-lg border" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
                单日峰值 <strong>{dash.monthStats?.peakMinutes || 0} 分钟</strong> {dash.monthStats?.peakDate ? `(${dash.monthStats.peakDate})` : ''}
              </span>
              <span className="px-2.5 py-1 rounded-lg border" style={{ backgroundColor: 'var(--desk-accent-soft)', borderColor: 'var(--desk-accent)', color: 'var(--desk-accent-strong)' }}>
                连续 {dash.stats.currentStreak || 0} 天
              </span>
            </div>

            <div className="grid grid-cols-7 gap-1.5">
              {(dash.monthCalendar || []).map((cell) => {
                const isSelected = cell.date === dash.date;
                const intensity = cell.minutes >= 120 ? 0.95 : cell.minutes >= 60 ? 0.65 : cell.minutes >= 30 ? 0.4 : cell.minutes > 0 ? 0.2 : 0;
                return (
                  <button
                    key={cell.date}
                    type="button"
                    onClick={() => { setSelectedDate(cell.date); loadDashboard(cell.date, dash.month); }}
                    className="p-2 rounded-xl border text-left cursor-pointer transition-all"
                    style={{
                      borderColor: isSelected ? 'var(--desk-accent-strong)' : 'var(--desk-border)',
                      borderWidth: isSelected ? '2px' : '1px',
                      backgroundColor: intensity > 0 ? `rgba(94, 139, 73, ${intensity})` : 'var(--desk-card-soft)',
                      color: intensity >= 0.6 ? '#ffffff' : 'var(--desk-text)',
                    }}
                  >
                    <div className="text-[11px] font-bold tabular-nums">{cell.day}</div>
                    <div className="text-[10px] tabular-nums opacity-90">{cell.minutes > 0 ? `${cell.minutes}m` : '—'}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* #21 Timeline + Backfill / Edit / Delete */}
          <div className="desk-card rounded-2xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-bold">
                🕒 {dash.date} 专注时间轴 <span className="text-xs font-normal" style={{ color: 'var(--desk-muted)' }}>（共 {dash.sessions.length} 条）</span>
              </div>
              <button
                type="button"
                onClick={() => setBackfillOpen((v) => !v)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
              >
                <Plus className="w-3.5 h-3.5" /> 补录漏记专注
              </button>
            </div>

            {backfillOpen && (
              <form onSubmit={handleBackfillSession} className="p-3.5 rounded-xl border grid grid-cols-1 sm:grid-cols-6 gap-2 text-xs" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
                <input value={bfTitle} onChange={(e) => setBfTitle(e.target.value)} placeholder="补录任务名称（如：高数刷题）" className="sm:col-span-2 px-2.5 py-1.5 rounded-lg border bg-transparent" style={{ borderColor: 'var(--desk-border)' }} />
                <select value={bfTag} onChange={(e) => setBfTag(e.target.value)} className="px-2 py-1.5 rounded-lg border bg-transparent" style={{ borderColor: 'var(--desk-border)' }}>
                  {TAG_LIST.map((tg) => <option key={tg} value={tg}>{tg}</option>)}
                </select>
                <input type="date" value={bfDate} onChange={(e) => setBfDate(e.target.value)} className="px-2 py-1.5 rounded-lg border bg-transparent" style={{ borderColor: 'var(--desk-border)' }} />
                <input type="time" value={bfTime} onChange={(e) => setBfTime(e.target.value)} className="px-2 py-1.5 rounded-lg border bg-transparent" style={{ borderColor: 'var(--desk-border)' }} />
                <div className="flex items-center gap-1">
                  <input type="number" min={1} max={360} value={bfMins} onChange={(e) => setBfMins(e.target.value)} className="w-16 px-2 py-1.5 rounded-lg border bg-transparent text-center" style={{ borderColor: 'var(--desk-border)' }} />
                  <span>分钟</span>
                </div>
                <input value={bfNote} onChange={(e) => setBfNote(e.target.value)} placeholder="顺手记一句专注心得（可选）" className="sm:col-span-5 px-2.5 py-1.5 rounded-lg border bg-transparent" style={{ borderColor: 'var(--desk-border)' }} />
                <button type="submit" className="px-3 py-1.5 rounded-lg font-semibold cursor-pointer" style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}>确认补录</button>
              </form>
            )}

            {dash.sessions.length === 0 ? (
              <div className="py-8 text-center text-xs" style={{ color: 'var(--desk-muted)' }}>
                {dash.date} 暂无专注记录，可点击右上角「补录漏记专注」或回自习室开启番茄钟。
              </div>
            ) : (
              <div className="space-y-2.5">
                {dash.sessions.map((s) => (
                  <div key={s.id} className="p-3 rounded-xl border text-xs space-y-2" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
                    {editingSessId === s.id ? (
                      <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                        <input value={editSessForm.title} onChange={(e) => setEditSessForm((f) => ({ ...f, title: e.target.value }))} className="sm:col-span-2 px-2 py-1 rounded-lg border bg-transparent" style={{ borderColor: 'var(--desk-border)' }} />
                        <select value={editSessForm.tag} onChange={(e) => setEditSessForm((f) => ({ ...f, tag: e.target.value }))} className="px-2 py-1 rounded-lg border bg-transparent" style={{ borderColor: 'var(--desk-border)' }}>
                          {TAG_LIST.map((tg) => <option key={tg} value={tg}>{tg}</option>)}
                        </select>
                        <input type="number" min={1} max={360} value={editSessForm.duration_min} onChange={(e) => setEditSessForm((f) => ({ ...f, duration_min: e.target.value }))} className="px-2 py-1 rounded-lg border bg-transparent" style={{ borderColor: 'var(--desk-border)' }} />
                        <div className="flex gap-1">
                          <button type="button" onClick={() => handleSaveEditSession(s.id)} className="px-2.5 py-1 rounded-lg font-semibold cursor-pointer" style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}>保存</button>
                          <button type="button" onClick={() => setEditingSessId(null)} className="px-2 py-1 rounded-lg border cursor-pointer" style={{ borderColor: 'var(--desk-border)' }}>取消</button>
                        </div>
                        <input value={editSessForm.note} onChange={(e) => setEditSessForm((f) => ({ ...f, note: e.target.value }))} placeholder="心得备注" className="sm:col-span-5 px-2 py-1 rounded-lg border bg-transparent" style={{ borderColor: 'var(--desk-border)' }} />
                      </div>
                    ) : (
                      <div className="flex items-start gap-3">
                        <div className="font-mono tabular-nums shrink-0 pt-0.5" style={{ color: 'var(--desk-muted)' }}>
                          {fmtHM(s.started_at)} – {fmtHM(s.ended_at)}
                        </div>
                        <span className="w-2.5 h-2.5 rounded-full mt-1 shrink-0" style={{ backgroundColor: TAG_COLORS[s.tag] || '#5e8b49' }} />
                        <div className="flex-1 min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold text-sm">{s.title}</span>
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold" style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}>
                              {s.tag} · {s.duration_min} 分钟
                            </span>
                            {s.mode === 'manual' && <span className="px-2 py-0.5 rounded-full text-[10px] border" style={{ borderColor: 'var(--desk-border)', color: 'var(--desk-muted)' }}>补录</span>}
                            {s.interrupt_reason && (
                              <span className="px-2 py-0.5 rounded-full text-[10px]" style={{ backgroundColor: 'var(--desk-danger-bg)', color: 'var(--desk-danger-text)' }}>
                                中断：{s.interrupt_reason}
                              </span>
                            )}
                          </div>
                          {s.note && <div className="text-[11px] italic" style={{ color: 'var(--desk-muted)' }}>“{s.note}”</div>}
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => { setEditingSessId(s.id); setEditSessForm({ title: s.title, tag: s.tag, duration_min: s.duration_min, note: s.note || '' }); }}
                            className="p-1 rounded-lg border cursor-pointer hover:opacity-80"
                            style={{ borderColor: 'var(--desk-border)' }}
                            title="修正时间轴记录"
                          >
                            <Edit3 className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={async () => { await api.deleteFocusSession(s.id); loadDashboard(); onRefreshAll?.(); }}
                            className="p-1 rounded-lg border cursor-pointer hover:text-red-500"
                            style={{ borderColor: 'var(--desk-border)' }}
                            title="删除记录"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* #22 Focus Reflection Diary Wall */}
          <div className="desk-card rounded-2xl p-5 space-y-3">
            <div className="text-sm font-bold">📝 专注心得日记墙（卡片流回顾）</div>
            {(dash.diaryEntries || []).length === 0 ? (
              <div className="text-xs py-6 text-center" style={{ color: 'var(--desk-muted)' }}>
                每次番茄结束写下一句话心得，这里会自动汇成你的学习日记墙。
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {(dash.diaryEntries || []).map((d) => (
                  <div key={d.id} className="p-3.5 rounded-xl border space-y-1.5 text-xs" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
                    <div className="flex items-center justify-between text-[11px]" style={{ color: 'var(--desk-muted)' }}>
                      <span>{d.focus_date} · {fmtHM(d.started_at)}</span>
                      <span className="px-2 py-0.5 rounded-full font-semibold" style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}>{d.tag} · {d.duration_min}m</span>
                    </div>
                    <div className="font-bold">{d.title}</div>
                    <div className="italic leading-relaxed" style={{ color: 'var(--desk-muted)' }}>“{d.note}”</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Sub-tab 4: Milestones & Study Contract (#28) */}
      {subTab === 'milestones' && (
        <div className="space-y-4">
          <div className="desk-card rounded-2xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-sm font-bold">📜 {dash.contract?.title || '考前冲刺自习契约'}</div>
                <div className="text-xs" style={{ color: 'var(--desk-muted)' }}>
                  累计目标：{dash.contract?.targetHours || 100} 小时
                  {dash.contract?.deadline ? ` · 截止日期：${dash.contract.deadline}` : ''}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingContract((v) => !v)}
                className="px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer"
                style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card-soft)' }}
              >
                {editingContract ? '收起' : '编辑自习契约'}
              </button>
            </div>

            {editingContract && (
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs pt-1">
                <input value={contractTitle} onChange={(e) => setContractTitle(e.target.value)} placeholder="契约名称" className="sm:col-span-2 px-2.5 py-1.5 rounded-lg border bg-transparent" style={{ borderColor: 'var(--desk-border)' }} />
                <input type="number" min={1} max={5000} value={contractHours} onChange={(e) => setContractHours(e.target.value)} placeholder="目标小时数" className="px-2.5 py-1.5 rounded-lg border bg-transparent" style={{ borderColor: 'var(--desk-border)' }} />
                <div className="flex gap-1">
                  <input type="date" value={contractDeadline} onChange={(e) => setContractDeadline(e.target.value)} className="flex-1 px-2 py-1.5 rounded-lg border bg-transparent" style={{ borderColor: 'var(--desk-border)' }} />
                  <button type="button" onClick={handleSaveContract} className="px-3 py-1.5 rounded-lg font-semibold cursor-pointer" style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}>保存</button>
                </div>
              </div>
            )}

            {(() => {
              const curH = dash.stats.totalHours || 0;
              const tgtH = dash.contract?.targetHours || 100;
              const pct = Math.min(100, Math.round((curH / tgtH) * 100));
              return (
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs font-semibold tabular-nums">
                    <span>已达成 {curH} 小时</span>
                    <span style={{ color: 'var(--desk-accent-strong)' }}>{pct}%</span>
                  </div>
                  <div className="h-3 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--desk-card-soft)', border: '1px solid var(--desk-border)' }}>
                    <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, backgroundColor: 'var(--desk-accent)' }} />
                  </div>
                </div>
              );
            })()}
          </div>

          <div className="desk-card rounded-2xl p-5 space-y-3">
            <div className="text-sm font-bold">🏆 个人里程碑徽章墙</div>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
              {(dash.milestones || []).map((m) => (
                <div
                  key={m.hours}
                  className="p-3.5 rounded-2xl border text-center space-y-1.5 transition-all"
                  style={{
                    backgroundColor: m.unlocked ? 'var(--desk-accent-soft)' : 'var(--desk-card-soft)',
                    borderColor: m.unlocked ? 'var(--desk-accent)' : 'var(--desk-border)',
                    opacity: m.unlocked ? 1 : 0.6,
                  }}
                >
                  <div className="text-3xl">{m.icon}</div>
                  <div className="text-xs font-bold">{m.title}</div>
                  <div className="text-[10px]" style={{ color: 'var(--desk-muted)' }}>{m.desc}</div>
                  <div className="text-[10px] font-semibold" style={{ color: m.unlocked ? 'var(--desk-accent-strong)' : 'var(--desk-muted)' }}>
                    {m.unlocked ? '✓ 已解锁' : `差 ${Math.max(0, (m.hours - (dash.stats.totalHours || 0)).toFixed(1))}h`}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Full-Screen Scholar Mode with 4 Ambient Themes (#11) */}
      {scholarMode && (
        <div
          className="fixed inset-0 z-50 flex flex-col items-center justify-between p-6 sm:p-10 text-white select-none"
          style={{ background: activeScholarTheme.bg }}
        >
          <div className="w-full max-w-4xl flex flex-wrap items-center justify-between gap-2 text-xs opacity-90">
            <div className="flex items-center gap-1.5">
              {SCHOLAR_THEMES.map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setScholarTheme(st.id)}
                  className={`px-2.5 py-1 rounded-full border cursor-pointer transition ${scholarTheme === st.id ? 'bg-white/20 border-white/50 font-semibold' : 'bg-white/5 border-white/15 opacity-70 hover:opacity-100'}`}
                >
                  {st.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setScholarMode(false)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 cursor-pointer transition"
            >
              <Minimize2 className="w-3.5 h-3.5" /> 退出全屏 (Esc)
            </button>
          </div>

          <div className="flex flex-col items-center text-center space-y-6 my-auto">
            <div className="space-y-2 max-w-xl">
              <div className="text-xl sm:text-2xl font-bold tracking-wide">{activeTask.title}</div>
              <div className="text-xs sm:text-sm opacity-75 italic" style={{ color: activeScholarTheme.accent }}>“{quote}”</div>
            </div>

            <div className="flex items-center gap-3 sm:gap-5 font-mono">
              <div className="px-7 py-6 sm:px-10 sm:py-8 rounded-3xl bg-white/10 border border-white/15 text-6xl sm:text-8xl font-bold tabular-nums shadow-2xl backdrop-blur-md">
                {mmStr}
              </div>
              <span className="text-5xl sm:text-7xl font-bold opacity-50">:</span>
              <div className="px-7 py-6 sm:px-10 sm:py-8 rounded-3xl bg-white/10 border border-white/15 text-6xl sm:text-8xl font-bold tabular-nums shadow-2xl backdrop-blur-md">
                {ssStr}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={handleTogglePlay}
                className="inline-flex items-center gap-2 px-7 py-3 rounded-full text-slate-950 font-bold text-sm cursor-pointer transition"
                style={{ backgroundColor: activeScholarTheme.accent }}
              >
                {running ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 fill-current" />}
                <span>{running ? '暂停专注' : '开始 / 继续'}</span>
              </button>
              {elapsedSec > 0 && (
                <button
                  type="button"
                  onClick={() => handleFinishOrInterrupt(false)}
                  className="inline-flex items-center gap-1.5 px-5 py-3 rounded-full bg-white/15 hover:bg-white/25 text-white font-semibold text-sm cursor-pointer transition"
                >
                  <Check className="w-4 h-4" /> 完成并记录
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2 text-xs">
            {AMBIENT_TRACKS.map((n) => {
              const active = activeTracks.includes(n.id);
              return (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => toggleAmbientTrack(n.id)}
                  className={`px-3 py-1.5 rounded-full border cursor-pointer transition ${active ? 'bg-white/25 border-white/60 text-white font-semibold' : 'bg-white/5 border-white/15 text-white/75 hover:bg-white/15'}`}
                >
                  {n.icon} {n.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Completion / Interrupt Reflection Modal (#6) */}
      {finishModal && (
        <div className="fixed inset-0 z-[60] bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="desk-card rounded-2xl p-5 w-full max-w-md space-y-4">
            <div className="space-y-1">
              <div className="text-base font-bold flex items-center gap-2">
                <Sparkles className="w-4 h-4" style={{ color: 'var(--desk-accent-strong)' }} />
                <span>{finishModal.status === 'stopped' ? '记录中断原因与复盘' : `专注完成！本次专注 ${finishModal.durationMin} 分钟`}</span>
              </div>
              <div className="text-xs" style={{ color: 'var(--desk-muted)' }}>
                事项：{activeTask.title}（{activeTask.tag}）
              </div>
            </div>

            {finishModal.status === 'stopped' && (
              <div className="space-y-1.5 text-xs">
                <div className="font-semibold">是什么打断了这次专注？</div>
                <div className="flex flex-wrap gap-1.5">
                  {INTERRUPT_REASONS.map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setInterruptReason(r)}
                      className="px-2.5 py-1 rounded-xl border cursor-pointer"
                      style={interruptReason === r ? { backgroundColor: 'var(--desk-danger-bg)', borderColor: '#c55b5b', color: 'var(--desk-danger-text)', fontWeight: 600 } : { borderColor: 'var(--desk-border)' }}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <textarea
              rows={3}
              value={finishNote}
              onChange={(e) => setFinishNote(e.target.value)}
              placeholder={finishModal.status === 'stopped' ? '简短复盘（选填）...' : '写一句此刻的专注心得（选填，将记录在今日时间轴中）...'}
              className="w-full p-3 rounded-xl border outline-none text-xs leading-relaxed"
              style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
            />
            <div className="flex justify-end gap-2 text-xs">
              <button
                type="button"
                onClick={() => { setFinishModal(null); setFinishNote(''); setInterruptReason(''); setElapsedSec(0); }}
                className="px-3.5 py-2 rounded-xl border cursor-pointer"
                style={{ borderColor: 'var(--desk-border)' }}
              >
                放弃
              </button>
              <button
                type="button"
                onClick={commitSession}
                className="px-4 py-2 rounded-xl font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
              >
                {finishModal.status === 'stopped' ? '保存中断复盘' : '保存并点亮热力图'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
