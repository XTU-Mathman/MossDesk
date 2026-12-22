import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  RefreshCw,
  Save,
  Sparkles,
  X,
} from 'lucide-react';
import { api } from '../api.js';
import { renderMarkdownWithLatex } from '../utils/renderMarkdown.js';

const CATEGORY_FILTERS = [
  { id: 'all', label: '全部' },
  { id: 'timetable', label: '课表' },
  { id: 'focus', label: '专注' },
  { id: 'task', label: '任务' },
  { id: 'english', label: '英语' },
  { id: 'learning', label: '书库 / 课程' },
  { id: 'note', label: '笔记' },
];

function shiftDate(dateStr, deltaDays) {
  const dt = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(dt.getTime())) return dateStr;
  dt.setDate(dt.getDate() + deltaDays);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

function getLocalToday() {
  const dt = new Date();
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

export default function DailyTimelineModal({
  open,
  initialDate = '',
  onClose,
  onJumpNote,
  onRefreshAll,
  onNotify,
}) {
  const today = getLocalToday();
  const [date, setDate] = useState(initialDate || today);
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState(null);
  const [catFilter, setCatFilter] = useState('all');
  const [reviewMd, setReviewMd] = useState('');
  const [reviewMode, setReviewMode] = useState('');
  const [generating, setGenerating] = useState(false);
  const [savingKb, setSavingKb] = useState(false);

  const loadTimeline = async (targetDate) => {
    setLoading(true);
    try {
      const res = await api.getDailyTimeline(targetDate);
      setData(res);
    } catch (err) {
      onNotify?.(err.message || '加载今日时间轴失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    const d = initialDate || today;
    setDate(d);
    setReviewMd('');
    setReviewMode('');
    loadTimeline(d);
  }, [open, initialDate]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const changeDate = (nextDate) => {
    setDate(nextDate);
    setReviewMd('');
    setReviewMode('');
    loadTimeline(nextDate);
  };

  const handleGenerateReview = async (saveToKb = false) => {
    if (saveToKb) setSavingKb(true);
    else setGenerating(true);
    try {
      const res = await api.generateDailyTimelineReview({ date, saveToKb });
      setReviewMd(res.reviewMd || '');
      setReviewMode(res.mode || 'local');
      if (saveToKb && res.note) {
        onRefreshAll?.();
        onNotify?.(`📝 已将《${res.note.title}》存入知识库「每日复盘」`);
      } else {
        onNotify?.(res.mode === 'ai' ? '✨ AI 全景日复盘已生成' : '📊 已基于本地统计引擎生成今日复盘');
      }
    } catch (err) {
      onNotify?.(err.message || '生成复盘失败');
    } finally {
      setGenerating(false);
      setSavingKb(false);
    }
  };

  const filteredEvents = useMemo(() => {
    const list = data?.events || [];
    if (catFilter === 'all') return list;
    return list.filter((e) => e.category === catFilter);
  }, [data, catFilter]);

  const renderedReviewHtml = useMemo(
    () => (reviewMd ? renderMarkdownWithLatex(reviewMd).html : ''),
    [reviewMd],
  );

  if (!open) return null;

  const s = data?.summary || { focusMinutes: 0, tasksDone: 0, tasksTotal: 0, classesCount: 0, englishWords: 0, courseMinutes: 0, notesTouched: 0 };

  return (
    <div
      className="fixed inset-0 z-[105] flex items-center justify-center p-3 sm:p-5 bg-black/45 backdrop-blur-[3px]"
      onClick={(e) => { if (e.target === e.currentTarget) onClose?.(); }}
    >
      <div
        className="w-full max-w-5xl h-[86vh] max-h-[780px] desk-card rounded-2xl overflow-hidden shadow-2xl border flex flex-col text-xs view-enter"
        style={{ borderColor: 'var(--desk-border-strong)' }}
      >
        {/* Header */}
        <div
          className="px-4 py-3 border-b flex flex-wrap items-center justify-between gap-2 shrink-0"
          style={{ backgroundColor: 'var(--desk-sidebar)', borderColor: 'var(--desk-border)' }}
        >
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-sm font-bold flex items-center gap-1.5">
              <Clock className="w-4 h-4" style={{ color: 'var(--desk-accent-strong)' }} />
              <span>每日时间轴全景复盘</span>
            </span>

            <div className="inline-flex items-center gap-1 p-0.5 rounded-xl border text-[11px]" style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)' }}>
              <button
                type="button"
                onClick={() => changeDate(shiftDate(date, -1))}
                className="p-1 rounded-lg hover:bg-black/5 cursor-pointer"
                title="前一天"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <input
                type="date"
                value={date}
                onChange={(e) => e.target.value && changeDate(e.target.value)}
                className="px-1.5 py-0.5 bg-transparent outline-none tabular-nums font-medium cursor-pointer"
                style={{ color: 'var(--desk-text)' }}
              />
              {date !== today && (
                <button
                  type="button"
                  onClick={() => changeDate(today)}
                  className="px-2 py-0.5 rounded-lg font-semibold cursor-pointer"
                  style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}
                >
                  今天
                </button>
              )}
              <button
                type="button"
                onClick={() => changeDate(shiftDate(date, 1))}
                className="p-1 rounded-lg hover:bg-black/5 cursor-pointer"
                title="后一天"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <button type="button" onClick={onClose} className="p-1 rounded-lg opacity-65 hover:opacity-100 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 5 KPI Summary Strip */}
        <div className="px-4 py-2.5 border-b flex flex-wrap items-center gap-2 shrink-0" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
          {[
            { icon: '🍅', label: '番茄专注', val: `${s.focusMinutes} 分钟` },
            { icon: '✅', label: '任务完成', val: `${s.tasksDone}/${s.tasksTotal}` },
            { icon: '🎓', label: '课表日程', val: `${s.classesCount} 门` },
            { icon: '🔤', label: '英语背词', val: `${s.englishWords} 词` },
            { icon: '📝', label: '沉淀笔记', val: `${s.notesTouched} 篇` },
          ].map((kpi) => (
            <div
              key={kpi.label}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl border"
              style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)' }}
            >
              <span>{kpi.icon}</span>
              <span style={{ color: 'var(--desk-muted)' }}>{kpi.label}</span>
              <span className="font-bold tabular-nums" style={{ color: 'var(--desk-accent-strong)' }}>{kpi.val}</span>
            </div>
          ))}
        </div>

        {/* Body: Left Timeline + Right AI Daily Review */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
          {/* Left: Vertical Chronological Footprint */}
          <div className="lg:col-span-7 flex flex-col min-h-0 border-b lg:border-b-0 lg:border-r" style={{ borderColor: 'var(--desk-border)' }}>
            <div className="px-4 py-2 border-b flex items-center gap-1.5 overflow-x-auto desk-scrollbar shrink-0" style={{ borderColor: 'var(--desk-border)' }}>
              {CATEGORY_FILTERS.map((cf) => {
                const active = catFilter === cf.id;
                return (
                  <button
                    key={cf.id}
                    type="button"
                    onClick={() => setCatFilter(cf.id)}
                    className="px-2.5 py-1 rounded-full border shrink-0 cursor-pointer transition text-[11px]"
                    style={
                      active
                        ? { backgroundColor: 'var(--desk-accent)', borderColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)', fontWeight: 600 }
                        : { backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-muted)' }
                    }
                  >
                    {cf.label}
                  </button>
                );
              })}
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto doc-scrollbar p-4">
              {loading ? (
                <div className="py-16 text-center" style={{ color: 'var(--desk-muted)' }}>正在汇总 {date} 的学习足迹...</div>
              ) : filteredEvents.length === 0 ? (
                <div className="py-16 text-center space-y-2" style={{ color: 'var(--desk-muted)' }}>
                  <div className="text-3xl opacity-60">🌤️</div>
                  <div className="font-semibold text-sm" style={{ color: 'var(--desk-text)' }}>这一天暂无匹配的足迹记录</div>
                  <div className="text-[11px]">完成的任务、上过的课、番茄专注、背词和笔记都会自动汇聚在这里</div>
                </div>
              ) : (
                <div className="relative pl-14 space-y-2.5">
                  <div
                    className="absolute left-[46px] top-2 bottom-2 w-px"
                    style={{ backgroundColor: 'var(--desk-border-strong)' }}
                  />
                  {filteredEvents.map((ev) => (
                    <div key={ev.id} className="relative flex items-start gap-2.5">
                      <span
                        className="absolute -left-14 w-10 text-right font-mono text-[10px] pt-2 tabular-nums"
                        style={{ color: 'var(--desk-muted)' }}
                      >
                        {ev.time || '全天'}
                      </span>
                      <span
                        className="absolute -left-[12px] top-2.5 w-2.5 h-2.5 rounded-full border-2"
                        style={{ backgroundColor: ev.color || 'var(--desk-accent)', borderColor: 'var(--desk-card)' }}
                      />
                      <div
                        className={`flex-1 min-w-0 p-2.5 rounded-xl border transition ${ev.noteId ? 'cursor-pointer hover:opacity-90' : ''}`}
                        style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
                        onClick={() => {
                          if (ev.noteId && onJumpNote) {
                            onJumpNote({ id: ev.noteId, folder: ev.folder });
                            onClose?.();
                          }
                        }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-xs truncate">
                            {ev.icon} {ev.title}
                          </span>
                          {ev.endTime && (
                            <span className="text-[10px] font-mono tabular-nums shrink-0 opacity-70" style={{ color: 'var(--desk-muted)' }}>
                              → {ev.endTime}
                            </span>
                          )}
                        </div>
                        {ev.detail && (
                          <div className="text-[11px] mt-0.5 leading-relaxed" style={{ color: 'var(--desk-muted)' }}>
                            {ev.detail}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right: AI Panoramic Daily Review */}
          <div className="lg:col-span-5 flex flex-col min-h-0 p-4 gap-3" style={{ backgroundColor: 'var(--desk-card-soft)' }}>
            <div className="flex items-center justify-between gap-2 shrink-0">
              <span className="font-bold text-xs flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" style={{ color: 'var(--desk-accent-strong)' }} />
                <span>AI 全景日复盘</span>
                {reviewMode && (
                  <span className="px-1.5 py-0.5 rounded-full text-[10px] font-medium" style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}>
                    {reviewMode === 'ai' ? 'AI 深度生成' : '本地统计引擎'}
                  </span>
                )}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={generating || savingKb}
                  onClick={() => handleGenerateReview(false)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl font-semibold cursor-pointer disabled:opacity-50"
                  style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
                >
                  <RefreshCw className={`w-3 h-3 ${generating ? 'animate-spin' : ''}`} />
                  <span>{generating ? '生成中...' : (reviewMd ? '重新生成' : '生成今日复盘')}</span>
                </button>
                <button
                  type="button"
                  disabled={generating || savingKb}
                  onClick={() => handleGenerateReview(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border font-semibold cursor-pointer disabled:opacity-50"
                  style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-accent)', color: 'var(--desk-accent-strong)' }}
                  title="将时间轴与日复盘保存为知识库 Markdown 笔记"
                >
                  <Save className="w-3 h-3" />
                  <span>{savingKb ? '保存中...' : '存知识库'}</span>
                </button>
              </div>
            </div>

            <div
              className="flex-1 min-h-0 overflow-y-auto doc-scrollbar rounded-2xl border p-4"
              style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)' }}
            >
              {!reviewMd ? (
                <div className="h-full flex flex-col items-center justify-center text-center gap-2 py-10" style={{ color: 'var(--desk-muted)' }}>
                  <div className="text-3xl">🪞</div>
                  <div className="text-xs font-semibold" style={{ color: 'var(--desk-text)' }}>一键把今天的足迹变成高质量复盘</div>
                  <div className="text-[11px] leading-relaxed max-w-xs">
                    点击右上角「生成今日复盘」，自动汇总课表、专注、任务、英语与笔记，输出高光总结、节奏诊断与明日 3 条可执行建议（未配置 AI 亦可离线生成）。
                  </div>
                </div>
              ) : (
                <div
                  className="md-preview prose prose-xs max-w-none text-xs leading-relaxed"
                  style={{ color: 'var(--desk-text)' }}
                  dangerouslySetInnerHTML={{ __html: renderedReviewHtml }}
                />
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
