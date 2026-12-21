export const DEFAULT_PERIODS = [
  { p: 1, start: '08:00', end: '08:45', slot: '上午' },
  { p: 2, start: '08:55', end: '09:40', slot: '上午' },
  { p: 3, start: '10:00', end: '10:45', slot: '上午' },
  { p: 4, start: '10:55', end: '11:40', slot: '上午' },
  { p: 5, start: '14:00', end: '14:45', slot: '下午' },
  { p: 6, start: '14:55', end: '15:40', slot: '下午' },
  { p: 7, start: '16:00', end: '16:45', slot: '下午' },
  { p: 8, start: '16:55', end: '17:40', slot: '下午' },
  { p: 9, start: '19:00', end: '19:45', slot: '晚上' },
  { p: 10, start: '19:55', end: '20:40', slot: '晚上' },
  { p: 11, start: '20:50', end: '21:35', slot: '晚上' },
  { p: 12, start: '21:45', end: '22:30', slot: '晚上' },
];

export const DAY_LABELS = [
  { d: 1, label: '周一', short: '一' },
  { d: 2, label: '周二', short: '二' },
  { d: 3, label: '周三', short: '三' },
  { d: 4, label: '周四', short: '四' },
  { d: 5, label: '周五', short: '五' },
  { d: 6, label: '周六', short: '六' },
  { d: 7, label: '周日', short: '日' },
];

export const COURSE_PALETTE = [
  '#5e8b49', // 苔藓绿
  '#4a85b5', // 雾霭蓝
  '#8b5cf6', // 薰衣草紫
  '#d4942a', // 暖琥珀
  '#c96f84', // 玫瑰粉
  '#0d9488', // 青碧绿
  '#e11d48', // 绯红
  '#6366f1', // 靛青
];

export function parsePeriods(rawJson = '') {
  try {
    const arr = JSON.parse(rawJson || '[]');
    if (Array.isArray(arr) && arr.length === 12 && arr[0]?.start) return arr;
  } catch { /* ignore */ }
  return DEFAULT_PERIODS;
}

export function getCurrentSemesterWeek(semesterStartStr = '', now = new Date()) {
  if (!semesterStartStr) return 1;
  const start = new Date(`${semesterStartStr}T00:00:00`);
  if (Number.isNaN(start.getTime())) return 1;
  const diffDays = Math.floor((now.getTime() - start.getTime()) / 86400000);
  if (diffDays < 0) return 1;
  return Math.max(1, Math.min(30, Math.floor(diffDays / 7) + 1));
}

export function isEntryActiveInWeek(entry, weekNum) {
  if (!entry) return false;
  const sw = Number(entry.start_week || 1);
  const ew = Number(entry.end_week || 16);
  if (weekNum < sw || weekNum > ew) return false;
  if (entry.week_type === 'odd' && weekNum % 2 === 0) return false;
  if (entry.week_type === 'even' && weekNum % 2 === 1) return false;
  return true;
}

function toMin(hhmm = '08:00') {
  const [h, m] = String(hhmm).split(':').map(Number);
  return (Number.isFinite(h) ? h : 8) * 60 + (Number.isFinite(m) ? m : 0);
}

// Returns { status: 'ongoing' | 'upcoming', entry, startTime, endTime, minutesUntil, minutesLeft } or null
export function getNextTimetableClass(entries = [], settings = {}, now = new Date()) {
  if (!entries.length) return null;
  const periods = parsePeriods(settings?.timetable_periods_json);
  const weekNum = getCurrentSemesterWeek(settings?.semester_start_date, now);
  const jsDow = now.getDay();
  const todayDow = jsDow === 0 ? 7 : jsDow;
  const curMin = now.getHours() * 60 + now.getMinutes();

  const todayClasses = entries
    .filter((e) => Number(e.day_of_week) === todayDow && isEntryActiveInWeek(e, weekNum))
    .map((entry) => {
      const pStart = periods[(Number(entry.start_period) || 1) - 1] || periods[0];
      const pEnd = periods[(Number(entry.end_period) || 1) - 1] || pStart;
      return {
        entry,
        startTime: pStart.start,
        endTime: pEnd.end,
        startMin: toMin(pStart.start),
        endMin: toMin(pEnd.end),
      };
    })
    .sort((a, b) => a.startMin - b.startMin);

  for (const item of todayClasses) {
    if (curMin >= item.startMin && curMin <= item.endMin) {
      return { status: 'ongoing', ...item, minutesLeft: item.endMin - curMin };
    }
    if (item.startMin > curMin) {
      return { status: 'upcoming', ...item, minutesUntil: item.startMin - curMin };
    }
  }
  return null;
}

// Parse basic .ics calendar events (compatible with WakeUp / SuperCourse / Google Calendar exports)
export function parseIcsTimetable(icsText = '', periods = DEFAULT_PERIODS) {
  const blocks = String(icsText || '').split(/BEGIN:VEVENT/i).slice(1);
  const out = [];
  const seen = new Set();

  const nearestPeriod = (hhmm) => {
    const target = toMin(hhmm);
    let best = 1;
    let bestDiff = 9999;
    for (const p of periods) {
      const diff = Math.abs(toMin(p.start) - target);
      if (diff < bestDiff) {
        bestDiff = diff;
        best = p.p;
      }
    }
    return best;
  };

  for (const raw of blocks) {
    const summary = (raw.match(/SUMMARY[^:]*:([^\r\n]+)/i)?.[1] || '').trim();
    if (!summary) continue;
    const location = (raw.match(/LOCATION[^:]*:([^\r\n]+)/i)?.[1] || '').trim();
    const desc = (raw.match(/DESCRIPTION[^:]*:([^\r\n]+)/i)?.[1] || '').replace(/\\n/g, ' ').trim();
    const dtStart = raw.match(/DTSTART[^:]*:(\d{8})T(\d{4})/i);
    const dtEnd = raw.match(/DTEND[^:]*:(\d{8})T(\d{4})/i);
    if (!dtStart) continue;
    const y = Number(dtStart[1].slice(0, 4));
    const m = Number(dtStart[1].slice(4, 6)) - 1;
    const d = Number(dtStart[1].slice(6, 8));
    const dt = new Date(y, m, d);
    const dow = dt.getDay() === 0 ? 7 : dt.getDay();
    const startHHMM = `${dtStart[2].slice(0, 2)}:${dtStart[2].slice(2, 4)}`;
    const startP = nearestPeriod(startHHMM);
    let endP = Math.min(12, startP + 1);
    if (dtEnd) {
      const endMin = toMin(`${dtEnd[2].slice(0, 2)}:${dtEnd[2].slice(2, 4)}`);
      const durMins = Math.max(45, endMin - toMin(startHHMM));
      endP = Math.min(12, startP + Math.max(0, Math.round(durMins / 50) - 1));
    }
    const key = `${summary}|${dow}|${startP}|${endP}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      title: summary.slice(0, 60),
      location: location.slice(0, 50),
      teacher: desc.slice(0, 30),
      day_of_week: dow,
      start_period: startP,
      end_period: endP,
      start_week: 1,
      end_week: 16,
      week_type: 'all',
      color: COURSE_PALETTE[out.length % COURSE_PALETTE.length],
      kind: 'course',
    });
  }
  return out;
}

export function exportTimetableToIcs(entries = [], periods = DEFAULT_PERIODS, semesterStartStr = '') {
  const baseDate = semesterStartStr ? new Date(`${semesterStartStr}T00:00:00`) : new Date();
  const baseDow = baseDate.getDay() === 0 ? 7 : baseDate.getDay();
  const monday = new Date(baseDate.getTime() - (baseDow - 1) * 86400000);

  const fmtDate = (dt, hhmm) => {
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const d = String(dt.getDate()).padStart(2, '0');
    const hm = String(hhmm || '08:00').replace(':', '');
    return `${y}${m}${d}T${hm}00`;
  };

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//MossDesk//Timetable 1.2//CN',
  ];

  for (const e of entries) {
    const pStart = periods[(Number(e.start_period) || 1) - 1] || periods[0];
    const pEnd = periods[(Number(e.end_period) || 1) - 1] || pStart;
    const sw = Number(e.start_week || 1);
    const ew = Number(e.end_week || 16);
    const eventDay = new Date(monday.getTime() + ((sw - 1) * 7 + (Number(e.day_of_week) - 1)) * 86400000);
    const count = Math.max(1, Math.ceil((ew - sw + 1) / (e.week_type === 'all' ? 1 : 2)));
    const interval = e.week_type === 'all' ? 1 : 2;
    lines.push(
      'BEGIN:VEVENT',
      `UID:mossdesk-tt-${e.id}@local`,
      `SUMMARY:${e.title}`,
      ...(e.location ? [`LOCATION:${e.location}`] : []),
      ...(e.teacher ? [`DESCRIPTION:教师：${e.teacher}${e.notes ? ` | ${e.notes}` : ''}`] : []),
      `DTSTART:${fmtDate(eventDay, pStart.start)}`,
      `DTEND:${fmtDate(eventDay, pEnd.end)}`,
      `RRULE:FREQ=WEEKLY;INTERVAL=${interval};COUNT=${count}`,
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}
