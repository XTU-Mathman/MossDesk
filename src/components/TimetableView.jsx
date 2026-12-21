import React, { useMemo, useRef, useState } from 'react';
import {
  CalendarClock,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  MapPin,
  Plus,
  Settings2,
  Trash2,
  Upload,
  User,
  X,
} from 'lucide-react';
import { api } from '../api.js';
import {
  COURSE_PALETTE,
  DAY_LABELS,
  DEFAULT_PERIODS,
  exportTimetableToIcs,
  getCurrentSemesterWeek,
  getNextTimetableClass,
  isEntryActiveInWeek,
  parseIcsTimetable,
  parsePeriods,
} from '../utils/timetableHelper.js';

const KIND_LABELS = {
  course: { label: '课程', icon: '🎓' },
  meeting: { label: '组会 / 研讨', icon: '🧪' },
  study: { label: '固定自习', icon: '📖' },
  other: { label: '其他日程', icon: '📌' },
};

const EMPTY_FORM = {
  title: '',
  teacher: '',
  location: '',
  day_of_week: 1,
  start_period: 1,
  end_period: 2,
  start_week: 1,
  end_week: 16,
  week_type: 'all',
  color: '#5e8b49',
  kind: 'course',
  exam_date: '',
  notes: '',
};

export default function TimetableView({
  entries = [],
  settings = {},
  onSaveSettings,
  onPinDeadline,
  onRefreshAll,
  onNotify,
}) {
  const periods = useMemo(() => parsePeriods(settings?.timetable_periods_json), [settings?.timetable_periods_json]);
  const semesterStart = settings?.semester_start_date || '';
  const actualCurrentWeek = useMemo(() => getCurrentSemesterWeek(semesterStart), [semesterStart]);

  const [viewWeek, setViewWeek] = useState(actualCurrentWeek);
  const [showInactive, setShowInactive] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [periodModalOpen, setPeriodModalOpen] = useState(false);
  const [periodDrafts, setPeriodDrafts] = useState(periods);
  const [semesterDraft, setSemesterDraft] = useState(semesterStart);
  const importRef = useRef(null);

  const now = new Date();
  const todayDow = now.getDay() === 0 ? 7 : now.getDay();
  const nextClass = useMemo(() => getNextTimetableClass(entries, settings, now), [entries, settings]);

  // Compute dates for each weekday in viewWeek if semesterStart is set
  const weekDayDates = useMemo(() => {
    const base = semesterStart ? new Date(`${semesterStart}T00:00:00`) : new Date();
    const baseDow = base.getDay() === 0 ? 7 : base.getDay();
    const week1Mon = new Date(base.getTime() - (baseDow - 1) * 86400000);
    const targetMon = semesterStart
      ? new Date(week1Mon.getTime() + (viewWeek - 1) * 7 * 86400000)
      : week1Mon;
    return DAY_LABELS.map((dl, idx) => {
      const dt = new Date(targetMon.getTime() + idx * 86400000);
      return `${dt.getMonth() + 1}/${dt.getDate()}`;
    });
  }, [semesterStart, viewWeek]);

  const openAddModal = (day = 1, startP = 1) => {
    setEditingId(null);
    setForm({
      ...EMPTY_FORM,
      day_of_week: day,
      start_period: startP,
      end_period: Math.min(12, startP + 1),
      color: COURSE_PALETTE[entries.length % COURSE_PALETTE.length],
    });
    setModalOpen(true);
  };

  const openEditModal = (entry) => {
    setEditingId(entry.id);
    setForm({
      title: entry.title || '',
      teacher: entry.teacher || '',
      location: entry.location || '',
      day_of_week: Number(entry.day_of_week || 1),
      start_period: Number(entry.start_period || 1),
      end_period: Number(entry.end_period || 2),
      start_week: Number(entry.start_week || 1),
      end_week: Number(entry.end_week || 16),
      week_type: entry.week_type || 'all',
      color: entry.color || '#5e8b49',
      kind: entry.kind || 'course',
      exam_date: entry.exam_date || '',
      notes: entry.notes || '',
    });
    setModalOpen(true);
  };

  const handleSaveEntry = async (e) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    try {
      if (editingId) {
        await api.updateTimetableEntry(editingId, form);
        onNotify?.(`✅ 已更新「${form.title.trim()}」`);
      } else {
        await api.createTimetableEntry(form);
        onNotify?.(`📅 已添加到课表：「${form.title.trim()}」`);
      }
      setModalOpen(false);
      await onRefreshAll?.();
    } catch (err) {
      onNotify?.(err.message || '保存失败');
    }
  };

  const handleDeleteEntry = async (id, title) => {
    try {
      await api.deleteTimetableEntry(id);
      setModalOpen(false);
      await onRefreshAll?.();
      onNotify?.(`已删除「${title}」`);
    } catch (err) {
      if (!err?.isCancelled) onNotify?.(err.message || '删除失败');
    }
  };

  const handleImportFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      let parsed = [];
      if (file.name.toLowerCase().endsWith('.json')) {
        const json = JSON.parse(text);
        parsed = Array.isArray(json) ? json : (Array.isArray(json.entries) ? json.entries : []);
      } else {
        parsed = parseIcsTimetable(text, periods);
      }
      if (!parsed.length) {
        onNotify?.('未解析到有效的课程日程，请检查 ICS 或 JSON 文件格式');
        return;
      }
      const res = await api.importTimetableEntries(parsed);
      await onRefreshAll?.();
      onNotify?.(`📥 已成功导入 ${res.imported} 节课程 / 日程`);
    } catch (err) {
      onNotify?.(err.message || '导入失败');
    }
  };

  const handleExportIcs = () => {
    const ics = exportTimetableToIcs(entries, periods, semesterStart);
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `MossDesk-课表-第${viewWeek}周.ics`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify?.('📤 已导出标准 .ics 课表文件');
  };

  const handleSaveTimeConfig = async (e) => {
    e.preventDefault();
    await onSaveSettings?.({
      semester_start_date: semesterDraft,
      timetable_periods_json: JSON.stringify(periodDrafts),
    });
    setViewWeek(getCurrentSemesterWeek(semesterDraft));
    setPeriodModalOpen(false);
    onNotify?.('⚙️ 学期开学日与节次时间表已保存');
  };

  // Weekly stats for viewWeek
  const activeWeekEntries = useMemo(
    () => entries.filter((e) => isEntryActiveInWeek(e, viewWeek)),
    [entries, viewWeek],
  );
  const totalPeriodsThisWeek = useMemo(
    () => activeWeekEntries.reduce((s, e) => s + Math.max(1, Number(e.end_period) - Number(e.start_period) + 1), 0),
    [activeWeekEntries],
  );

  const ROW_H = 54;

  return (
    <section className="flex-1 min-h-0 flex flex-col gap-3 overflow-hidden">
      <input ref={importRef} type="file" accept=".ics,.json" className="hidden" onChange={handleImportFile} />

      {/* Top Cockpit Header */}
      <div className="desk-card rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="text-base font-bold flex items-center gap-2">
            <CalendarDays className="w-4 h-4" style={{ color: 'var(--desk-accent-strong)' }} />
            <span>大学课表 & 固定日程</span>
          </h2>

          {/* Week Switcher */}
          <div className="inline-flex items-center gap-1 p-0.5 rounded-xl border text-xs" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
            <button
              type="button"
              onClick={() => setViewWeek((w) => Math.max(1, w - 1))}
              className="p-1 rounded-lg hover:bg-black/5 cursor-pointer"
              title="上一周"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setViewWeek(actualCurrentWeek)}
              className="px-2.5 py-0.5 rounded-lg font-bold tabular-nums cursor-pointer"
              style={viewWeek === actualCurrentWeek ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' } : { color: 'var(--desk-text)' }}
              title="点击回到当前周"
            >
              第 {viewWeek} 周{viewWeek === actualCurrentWeek ? ' · 本周' : ''}
            </button>
            <button
              type="button"
              onClick={() => setViewWeek((w) => Math.min(30, w + 1))}
              className="p-1 rounded-lg hover:bg-black/5 cursor-pointer"
              title="下一周"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium border" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-muted)' }}>
            本周 {activeWeekEntries.length} 门 · 共 {totalPeriodsThisWeek} 节
          </span>

          {nextClass && (
            <span
              className="px-2.5 py-1 rounded-full text-[11px] font-semibold inline-flex items-center gap-1.5"
              style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}
            >
              <Clock className="w-3 h-3" />
              {nextClass.status === 'ongoing'
                ? `正在进行：${nextClass.entry.title}${nextClass.entry.location ? ` · ${nextClass.entry.location}` : ''}（剩 ${nextClass.minutesLeft} 分）`
                : `下一节：${nextClass.entry.title}${nextClass.entry.location ? ` · ${nextClass.entry.location}` : ''}（${nextClass.minutesUntil} 分钟后）`}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => setShowInactive((v) => !v)}
            className="px-2.5 py-1.5 rounded-xl border text-[11px] cursor-pointer"
            style={showInactive ? { borderColor: 'var(--desk-accent)', backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' } : { borderColor: 'var(--desk-border)', color: 'var(--desk-muted)' }}
          >
            {showInactive ? '显示非本周' : '仅看本周'}
          </button>
          <button
            type="button"
            onClick={() => { setPeriodDrafts(periods); setSemesterDraft(semesterStart); setPeriodModalOpen(true); }}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-[11px] cursor-pointer hover:opacity-85"
            style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card-soft)' }}
            title="设置开学第一周日期与各节次上下课时间"
          >
            <Settings2 className="w-3.5 h-3.5" /> 节次与学期
          </button>
          <button
            type="button"
            onClick={() => importRef.current?.click()}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-[11px] cursor-pointer hover:opacity-85"
            style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card-soft)' }}
            title="支持导入 WakeUp / 超级课程表 / Google Calendar 导出的 .ics 或 .json 文件"
          >
            <Upload className="w-3.5 h-3.5" /> 导入 ICS
          </button>
          {entries.length > 0 && (
            <button
              type="button"
              onClick={handleExportIcs}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-[11px] cursor-pointer hover:opacity-85"
              style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card-soft)' }}
            >
              <Download className="w-3.5 h-3.5" /> 导出
            </button>
          )}
          <button
            type="button"
            onClick={() => openAddModal(todayDow, 1)}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl font-semibold text-[11px] cursor-pointer shadow-sm"
            style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
          >
            <Plus className="w-3.5 h-3.5" /> 添加课程 / 日程
          </button>
        </div>
      </div>

      {/* Main Weekly Schedule Grid */}
      <div className="flex-1 min-h-0 desk-card rounded-2xl overflow-hidden flex flex-col">
        {/* Day Header Row */}
        <div className="grid grid-cols-[68px_repeat(7,minmax(0,1fr))] border-b shrink-0 text-xs" style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card-soft)' }}>
          <div className="py-2.5 text-center text-[11px] font-semibold" style={{ color: 'var(--desk-muted)' }}>
            节次
          </div>
          {DAY_LABELS.map((dl, idx) => {
            const isToday = viewWeek === actualCurrentWeek && dl.d === todayDow;
            return (
              <div
                key={dl.d}
                className="py-2 text-center border-l"
                style={{
                  borderColor: 'var(--desk-border)',
                  backgroundColor: isToday ? 'var(--desk-accent-soft)' : 'transparent',
                }}
              >
                <div className="font-bold text-xs" style={{ color: isToday ? 'var(--desk-accent-strong)' : 'var(--desk-text)' }}>
                  {dl.label}
                </div>
                <div className="text-[10px] tabular-nums" style={{ color: isToday ? 'var(--desk-accent-strong)' : 'var(--desk-muted)' }}>
                  {weekDayDates[idx]}
                </div>
              </div>
            );
          })}
        </div>

        {/* Scrollable 12-Period Grid */}
        <div className="flex-1 min-h-0 overflow-y-auto doc-scrollbar">
          <div className="grid grid-cols-[68px_repeat(7,minmax(0,1fr))] relative" style={{ minHeight: `${12 * ROW_H}px` }}>
            {/* Left Period Time Axis */}
            <div className="flex flex-col">
              {periods.map((p) => (
                <div
                  key={p.p}
                  className="border-b flex flex-col items-center justify-center text-[10px] tabular-nums select-none px-1"
                  style={{
                    height: `${ROW_H}px`,
                    borderColor: 'var(--desk-border)',
                    backgroundColor: p.p === 5 || p.p === 9 ? 'color-mix(in srgb, var(--desk-accent-soft) 35%, transparent)' : 'transparent',
                  }}
                >
                  <span className="font-bold text-xs" style={{ color: 'var(--desk-text)' }}>{p.p}</span>
                  <span style={{ color: 'var(--desk-muted)' }}>{p.start}</span>
                  <span className="opacity-65 text-[9px]" style={{ color: 'var(--desk-muted)' }}>{p.end}</span>
                </div>
              ))}
            </div>

            {/* 7 Day Columns */}
            {DAY_LABELS.map((dl) => {
              const isToday = viewWeek === actualCurrentWeek && dl.d === todayDow;
              const dayItems = entries.filter((e) => Number(e.day_of_week) === dl.d);
              return (
                <div
                  key={dl.d}
                  className="relative border-l"
                  style={{
                    borderColor: 'var(--desk-border)',
                    backgroundColor: isToday ? 'color-mix(in srgb, var(--desk-accent-soft) 18%, transparent)' : 'transparent',
                  }}
                >
                  {/* Clickable Empty Background Slots */}
                  {periods.map((p) => (
                    <button
                      key={p.p}
                      type="button"
                      onClick={() => openAddModal(dl.d, p.p)}
                      className="w-full block border-b text-left hover:bg-black/[0.03] transition cursor-pointer group"
                      style={{ height: `${ROW_H}px`, borderColor: 'var(--desk-border)' }}
                      title={`点击在 ${dl.label} 第 ${p.p} 节添加课程或日程`}
                    >
                      <span className="opacity-0 group-hover:opacity-45 text-[10px] pl-1.5 pt-1 block" style={{ color: 'var(--desk-muted)' }}>+</span>
                    </button>
                  ))}

                  {/* Positioned Course Cards */}
                  {dayItems.map((item) => {
                    const active = isEntryActiveInWeek(item, viewWeek);
                    if (!active && !showInactive) return null;
                    const top = (Number(item.start_period) - 1) * ROW_H + 3;
                    const span = Math.max(1, Number(item.end_period) - Number(item.start_period) + 1);
                    const height = span * ROW_H - 6;
                    const color = item.color || '#5e8b49';
                    const kindMeta = KIND_LABELS[item.kind] || KIND_LABELS.course;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={(e) => { e.stopPropagation(); openEditModal(item); }}
                        className="absolute left-1 right-1 rounded-xl p-1.5 text-left overflow-hidden flex flex-col justify-between cursor-pointer transition hover:scale-[1.01] hover:shadow-md border"
                        style={{
                          top: `${top}px`,
                          height: `${height}px`,
                          backgroundColor: active
                            ? `color-mix(in srgb, ${color} 18%, var(--desk-card))`
                            : 'var(--desk-card-soft)',
                          borderColor: active ? `color-mix(in srgb, ${color} 55%, transparent)` : 'var(--desk-border)',
                          borderLeftWidth: '3.5px',
                          borderLeftColor: active ? color : 'var(--desk-muted)',
                          opacity: active ? 1 : 0.45,
                          zIndex: active ? 10 : 5,
                        }}
                        title={`${item.title}${item.location ? ` @${item.location}` : ''}${item.teacher ? ` · ${item.teacher}` : ''}（第 ${item.start_week}-${item.end_week} 周）`}
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="font-bold text-[11px] leading-tight line-clamp-2" style={{ color: 'var(--desk-text)' }}>
                            {!active && <span className="text-[9px] font-normal opacity-80">[非本周] </span>}
                            {kindMeta.icon} {item.title}
                          </div>
                          {item.location && (
                            <div className="text-[10px] truncate flex items-center gap-0.5 opacity-85" style={{ color: 'var(--desk-text)' }}>
                              <MapPin className="w-2.5 h-2.5 shrink-0" />
                              <span className="truncate">{item.location}</span>
                            </div>
                          )}
                        </div>
                        {span >= 2 && (
                          <div className="text-[9px] truncate flex items-center justify-between gap-1 opacity-75" style={{ color: 'var(--desk-muted)' }}>
                            <span className="truncate">{item.teacher || `${item.start_week}-${item.end_week}周`}</span>
                            {item.week_type !== 'all' && (
                              <span className="px-1 rounded font-semibold shrink-0" style={{ backgroundColor: 'var(--desk-card)' }}>
                                {item.week_type === 'odd' ? '单周' : '双周'}
                              </span>
                            )}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Add / Edit Timetable Entry Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-[95] flex items-center justify-center p-4 bg-black/45 backdrop-blur-[2px]"
          onClick={(e) => { if (e.target === e.currentTarget) setModalOpen(false); }}
        >
          <form onSubmit={handleSaveEntry} className="w-full max-w-md desk-card rounded-2xl overflow-hidden shadow-2xl border text-xs" style={{ borderColor: 'var(--desk-border-strong)' }}>
            <div className="px-4 py-3 border-b flex items-center justify-between" style={{ backgroundColor: 'var(--desk-sidebar)', borderColor: 'var(--desk-border)' }}>
              <span className="text-sm font-bold">{editingId ? '✏️ 编辑课程 / 固定日程' : '📅 添加课程 / 固定日程'}</span>
              <button type="button" onClick={() => setModalOpen(false)} className="cursor-pointer opacity-70 hover:opacity-100"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-4 space-y-3 max-h-[75vh] overflow-y-auto desk-scrollbar">
              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2 space-y-1">
                  <label className="text-[10px]" style={{ color: 'var(--desk-muted)' }}>课程 / 日程名称 *</label>
                  <input
                    autoFocus
                    required
                    value={form.title}
                    onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                    placeholder="如：数学物理方程 / 课题组例会"
                    className="w-full px-2.5 py-1.5 rounded-xl border outline-none"
                    style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px]" style={{ color: 'var(--desk-muted)' }}>类型</label>
                  <select
                    value={form.kind}
                    onChange={(e) => setForm((f) => ({ ...f, kind: e.target.value }))}
                    className="w-full px-2 py-1.5 rounded-xl border outline-none"
                    style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
                  >
                    {Object.entries(KIND_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>{v.icon} {v.label}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label className="text-[10px] flex items-center gap-1" style={{ color: 'var(--desk-muted)' }}><MapPin className="w-3 h-3" /> 教室 / 地点</label>
                  <input
                    value={form.location}
                    onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))}
                    placeholder="如：逸夫楼 302 / 腾讯会议"
                    className="w-full px-2.5 py-1.5 rounded-xl border outline-none"
                    style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] flex items-center gap-1" style={{ color: 'var(--desk-muted)' }}><User className="w-3 h-3" /> 任课教师 / 联系人</label>
                  <input
                    value={form.teacher}
                    onChange={(e) => setForm((f) => ({ ...f, teacher: e.target.value }))}
                    placeholder="可选"
                    className="w-full px-2.5 py-1.5 rounded-xl border outline-none"
                    style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="space-y-1">
                  <label className="text-[10px]" style={{ color: 'var(--desk-muted)' }}>星期</label>
                  <select
                    value={form.day_of_week}
                    onChange={(e) => setForm((f) => ({ ...f, day_of_week: Number(e.target.value) }))}
                    className="w-full px-2 py-1.5 rounded-xl border outline-none"
                    style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
                  >
                    {DAY_LABELS.map((d) => <option key={d.d} value={d.d}>{d.label}</option>)}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-[10px]" style={{ color: 'var(--desk-muted)' }}>开始节次</label>
                  <select
                    value={form.start_period}
                    onChange={(e) => {
                      const sp = Number(e.target.value);
                      setForm((f) => ({ ...f, start_period: sp, end_period: Math.max(sp, f.end_period) }));
                    }}
                    className="w-full px-2 py-1.5 rounded-xl border outline-none"
                    style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
                  >
                    {periods.map((p) => <option key={p.p} value={p.p}>第 {p.p} 节 ({p.start})</option>)}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-[10px]" style={{ color: 'var(--desk-muted)' }}>结束节次</label>
                  <select
                    value={form.end_period}
                    onChange={(e) => setForm((f) => ({ ...f, end_period: Number(e.target.value) }))}
                    className="w-full px-2 py-1.5 rounded-xl border outline-none"
                    style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
                  >
                    {periods.filter((p) => p.p >= form.start_period).map((p) => <option key={p.p} value={p.p}>第 {p.p} 节 ({p.end})</option>)}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="space-y-1">
                  <label className="text-[10px]" style={{ color: 'var(--desk-muted)' }}>起始周</label>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    value={form.start_week}
                    onChange={(e) => setForm((f) => ({ ...f, start_week: Number(e.target.value) || 1 }))}
                    className="w-full px-2.5 py-1.5 rounded-xl border outline-none"
                    style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px]" style={{ color: 'var(--desk-muted)' }}>结束周</label>
                  <input
                    type="number"
                    min={form.start_week}
                    max={30}
                    value={form.end_week}
                    onChange={(e) => setForm((f) => ({ ...f, end_week: Number(e.target.value) || 16 }))}
                    className="w-full px-2.5 py-1.5 rounded-xl border outline-none"
                    style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px]" style={{ color: 'var(--desk-muted)' }}>单双周</label>
                  <select
                    value={form.week_type}
                    onChange={(e) => setForm((f) => ({ ...f, week_type: e.target.value }))}
                    className="w-full px-2 py-1.5 rounded-xl border outline-none"
                    style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
                  >
                    <option value="all">全周</option>
                    <option value="odd">仅单周</option>
                    <option value="even">仅双周</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 items-end">
                <div className="space-y-1">
                  <label className="text-[10px]" style={{ color: 'var(--desk-muted)' }}>期末考试 / 结课日期（可选）</label>
                  <input
                    type="date"
                    value={form.exam_date}
                    onChange={(e) => setForm((f) => ({ ...f, exam_date: e.target.value }))}
                    className="w-full px-2.5 py-1.5 rounded-xl border outline-none"
                    style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
                  />
                </div>
                {form.exam_date && onPinDeadline && (
                  <button
                    type="button"
                    onClick={() => onPinDeadline({ title: `${form.title || '课程'} 考试`, due_date: form.exam_date })}
                    className="px-2.5 py-1.5 rounded-xl border text-[11px] font-medium cursor-pointer inline-flex items-center justify-center gap-1"
                    style={{ borderColor: 'var(--desk-accent)', backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}
                  >
                    <CalendarClock className="w-3.5 h-3.5" /> 置顶考试倒计时
                  </button>
                )}
              </div>

              <div className="space-y-1">
                <label className="text-[10px]" style={{ color: 'var(--desk-muted)' }}>卡片颜色</label>
                <div className="flex items-center gap-2">
                  {COURSE_PALETTE.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setForm((f) => ({ ...f, color: c }))}
                      className="w-6 h-6 rounded-full cursor-pointer transition"
                      style={{ backgroundColor: c, boxShadow: form.color === c ? '0 0 0 2px var(--desk-card), 0 0 0 4px var(--desk-text)' : 'none' }}
                    />
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[10px]" style={{ color: 'var(--desk-muted)' }}>备注（教材 / 考核方式 / 作业要求）</label>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                  placeholder="可选记录..."
                  className="w-full px-2.5 py-1.5 rounded-xl border outline-none resize-none"
                  style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
                />
              </div>
            </div>

            <div className="px-4 py-2.5 border-t flex items-center justify-between" style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card-soft)' }}>
              {editingId ? (
                <button
                  type="button"
                  onClick={() => handleDeleteEntry(editingId, form.title)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl cursor-pointer font-medium"
                  style={{ backgroundColor: 'var(--desk-danger-bg)', color: 'var(--desk-danger-text)' }}
                >
                  <Trash2 className="w-3.5 h-3.5" /> 删除
                </button>
              ) : <span />}
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => setModalOpen(false)} className="px-3 py-1.5 rounded-xl border cursor-pointer" style={{ borderColor: 'var(--desk-border)' }}>取消</button>
                <button type="submit" className="px-4 py-1.5 rounded-xl font-semibold cursor-pointer" style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}>保存</button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Semester Start Date & Period Times Config Modal */}
      {periodModalOpen && (
        <div
          className="fixed inset-0 z-[95] flex items-center justify-center p-4 bg-black/45 backdrop-blur-[2px]"
          onClick={(e) => { if (e.target === e.currentTarget) setPeriodModalOpen(false); }}
        >
          <form onSubmit={handleSaveTimeConfig} className="w-full max-w-md desk-card rounded-2xl overflow-hidden shadow-2xl border text-xs" style={{ borderColor: 'var(--desk-border-strong)' }}>
            <div className="px-4 py-3 border-b flex items-center justify-between" style={{ backgroundColor: 'var(--desk-sidebar)', borderColor: 'var(--desk-border)' }}>
              <span className="text-sm font-bold">⚙️ 学期开学日 & 作息节次表</span>
              <button type="button" onClick={() => setPeriodModalOpen(false)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-4 space-y-3 max-h-[70vh] overflow-y-auto desk-scrollbar">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold">本学期第 1 周周一日期（用于自动计算当前周数）</label>
                <input
                  type="date"
                  value={semesterDraft}
                  onChange={(e) => setSemesterDraft(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-xl border outline-none"
                  style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
                />
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold">各节次上下课时间（共 12 节）</span>
                  <button type="button" onClick={() => setPeriodDrafts(DEFAULT_PERIODS)} className="text-[10px] underline cursor-pointer" style={{ color: 'var(--desk-accent-strong)' }}>
                    恢复高校默认作息
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {periodDrafts.map((p, idx) => (
                    <div key={p.p} className="flex items-center gap-1 p-1.5 rounded-xl border" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
                      <span className="w-9 text-center font-bold shrink-0">第{p.p}节</span>
                      <input
                        type="time"
                        value={p.start}
                        onChange={(e) => setPeriodDrafts((arr) => arr.map((x, i) => (i === idx ? { ...x, start: e.target.value } : x)))}
                        className="flex-1 min-w-0 bg-transparent outline-none text-[11px]"
                      />
                      <span>-</span>
                      <input
                        type="time"
                        value={p.end}
                        onChange={(e) => setPeriodDrafts((arr) => arr.map((x, i) => (i === idx ? { ...x, end: e.target.value } : x)))}
                        className="flex-1 min-w-0 bg-transparent outline-none text-[11px]"
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>
            <div className="px-4 py-2.5 border-t flex justify-end gap-2" style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card-soft)' }}>
              <button type="button" onClick={() => setPeriodModalOpen(false)} className="px-3 py-1.5 rounded-xl border cursor-pointer" style={{ borderColor: 'var(--desk-border)' }}>取消</button>
              <button type="submit" className="px-4 py-1.5 rounded-xl font-semibold cursor-pointer" style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}>保存作息</button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}
