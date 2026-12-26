import { getTodayStr } from '../db.js';

function toLocalDateStr(isoStr = '') {
  const s = String(isoStr || '').trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return s.slice(0, 10);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function toLocalHour(isoStr = '') {
  const s = String(isoStr || '').trim();
  if (!s) return -1;
  const d = new Date(s);
  if (!Number.isNaN(d.getTime())) return d.getHours();
  const m = s.match(/(?:T|\s)(\d{2}):\d{2}/);
  return m ? Number(m[1]) : -1;
}

function inScope(dateStr, scope, year, month) {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  if (scope === 'all') return true;
  if (scope === 'year') return dateStr.startsWith(`${year}-`);
  const ym = `${year}-${String(month).padStart(2, '0')}-`;
  return dateStr.startsWith(ym);
}

function computeStreaks(activeDateSet, todayStr) {
  if (!activeDateSet.size) return { currentStreak: 0, longestStreak: 0 };
  const sorted = Array.from(activeDateSet).sort();
  let longest = 1;
  let run = 1;
  for (let i = 1; i < sorted.length; i++) {
    const prev = new Date(`${sorted[i - 1]}T12:00:00`);
    const cur = new Date(`${sorted[i]}T12:00:00`);
    const diff = Math.round((cur.getTime() - prev.getTime()) / 86400000);
    if (diff === 1) {
      run += 1;
      if (run > longest) longest = run;
    } else if (diff > 1) {
      run = 1;
    }
  }
  let current = 0;
  const todayObj = new Date(`${todayStr}T12:00:00`);
  const startOffset = activeDateSet.has(todayStr) ? 0 : 1;
  for (let offset = startOffset; offset < 3650; offset++) {
    const dt = new Date(todayObj.getTime() - offset * 86400000);
    const ds = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    if (activeDateSet.has(ds)) current += 1;
    else break;
  }
  return { currentStreak: current, longestStreak: longest };
}

function deriveGoldenWindow(hourlyMinutes) {
  let maxVal = 0;
  let peakHour = 20;
  for (let h = 0; h < 24; h++) {
    if (hourlyMinutes[h] > maxVal) {
      maxVal = hourlyMinutes[h];
      peakHour = h;
    }
  }
  if (maxVal === 0) {
    return {
      peakHour: 20,
      rangeLabel: '暂无数据',
      personaTitle: '蓄势待发探索者',
      personaEmoji: '🌱',
      personaDesc: '开启你的第一个番茄专注时段，解锁专属黄金高效时刻画像。',
    };
  }
  const endHour = (peakHour + 2) % 24;
  const rangeLabel = `${String(peakHour).padStart(2, '0')}:00–${String(endHour).padStart(2, '0')}:00`;
  if (peakHour >= 5 && peakHour < 9) {
    return {
      peakHour,
      rangeLabel,
      personaTitle: '晨曦破晓行者',
      personaEmoji: '🌅',
      personaDesc: '你擅长在清晨万籁俱寂时率先进入心流，用高质量早读与深度思考开启一天。',
    };
  }
  if (peakHour >= 9 && peakHour < 13) {
    return {
      peakHour,
      rangeLabel,
      personaTitle: '日晷锋芒学者',
      personaEmoji: '☀️',
      personaDesc: '上午是你的绝对主场，理性推理与核心攻坚效率达到全天峰值。',
    };
  }
  if (peakHour >= 13 && peakHour < 18) {
    return {
      peakHour,
      rangeLabel,
      personaTitle: '午后稳流匠人',
      personaEmoji: '🍃',
      personaDesc: '你在午后保持稳定的能量输出，适合长线阅读、实验推进与课程精学。',
    };
  }
  if (peakHour >= 18 && peakHour < 22) {
    return {
      peakHour,
      rangeLabel,
      personaTitle: '灯下沉思学者',
      personaEmoji: '🕯️',
      personaDesc: '夜幕降临后你的专注力格外凝聚，复盘、写作与深度内化效率极佳。',
    };
  }
  return {
    peakHour,
    rangeLabel,
    personaTitle: '星夜巡航极客',
    personaEmoji: '🌙',
    personaDesc: '你习惯在深夜独享整块时间，沉浸在没有打扰的深度创造中，记得注意作息。',
  };
}

function makeBadge({ id, title, desc, icon, category, tier, current, target, unit }) {
  const safeCur = Math.max(0, Math.round(Number(current) || 0));
  const safeTarget = Math.max(1, Number(target) || 1);
  return {
    id,
    title,
    desc,
    icon,
    category,
    tier,
    unlocked: safeCur >= safeTarget,
    progress: Math.min(100, Math.round((safeCur / safeTarget) * 100)),
    current: safeCur,
    target: safeTarget,
    unit,
  };
}

function getRankTitle(level) {
  if (level >= 15) return '真理追光大师';
  if (level >= 10) return '博学沉思领航者';
  if (level >= 7) return '心流架构师';
  if (level >= 5) return '知行合一学者';
  if (level >= 3) return '专注进阶旅人';
  return '苔原初芽探索者';
}

/**
 * @param {any} db
 * @param {{ scope?: string, year?: string | number, month?: string | number }} [opts]
 */
export function buildAchievementsReport(db, { scope = 'year', year, month } = {}) {
  const today = getTodayStr();
  const safeScope = ['month', 'year', 'all'].includes(scope) ? scope : 'year';
  const safeYear = /^\d{4}$/.test(String(year || '')) ? Number(year) : Number(today.slice(0, 4));
  const safeMonth = Number(month) >= 1 && Number(month) <= 12 ? Number(month) : Number(today.slice(5, 7));

  const periodLabel = safeScope === 'month'
    ? `${safeYear}年${safeMonth}月`
    : safeScope === 'year'
      ? `${safeYear}年度`
      : '全部累计';

  const activeDateSet = new Set();
  const dayMinutes = new Map();
  const addDayMinutes = (d, mins) => {
    if (!d || !inScope(d, safeScope, safeYear, safeMonth)) return;
    const m = Math.max(0, Number(mins) || 0);
    if (m > 0) activeDateSet.add(d);
    dayMinutes.set(d, (dayMinutes.get(d) || 0) + m);
  };

  // 1. Focus sessions
  let focusMinutes = 0;
  let focusSessions = 0;
  const tagMap = new Map();
  const hourlyMinutes = Array(24).fill(0);
  try {
    const rows = db.prepare('SELECT * FROM focus_sessions').all();
    for (const r of rows) {
      if (r.status === 'abandoned') continue;
      const d = r.focus_date || toLocalDateStr(r.ended_at || r.started_at);
      if (!inScope(d, safeScope, safeYear, safeMonth)) continue;
      const mins = Math.max(0, Number(r.duration_min) || 0);
      focusMinutes += mins;
      focusSessions += 1;
      addDayMinutes(d, mins);
      const tag = String(r.tag || '自习').trim() || '自习';
      tagMap.set(tag, (tagMap.get(tag) || 0) + mins);
      const h = toLocalHour(r.started_at || r.ended_at);
      if (h >= 0 && h < 24) hourlyMinutes[h] += mins;
    }
  } catch { /* ignore */ }

  // 2. Tasks
  let tasksDone = 0;
  let p0Done = 0;
  try {
    const rows = db.prepare('SELECT done, done_at, last_done_date, due_date, priority, done_dates_json FROM tasks').all();
    for (const r of rows) {
      if (r.done === 1) {
        const d = toLocalDateStr(r.done_at) || r.last_done_date || r.due_date;
        if (inScope(d, safeScope, safeYear, safeMonth)) {
          tasksDone += 1;
          if (r.priority === 'P0') p0Done += 1;
          activeDateSet.add(d);
        }
      }
      // Count historical recurring completions if available
      if (r.done_dates_json) {
        try {
          const arr = JSON.parse(r.done_dates_json);
          if (Array.isArray(arr)) {
            for (const dd of arr) {
              if (inScope(String(dd), safeScope, safeYear, safeMonth)) activeDateSet.add(String(dd));
            }
          }
        } catch { /* ignore */ }
      }
    }
  } catch { /* ignore */ }

  // 3. Books & Reading
  let readingMinutes = 0;
  let booksFinished = 0;
  let booksTotal = 0;
  let bookNotesCount = 0;
  try {
    const books = db.prepare('SELECT status, progress, minutes, updated_at FROM reading').all();
    booksTotal = books.length;
    for (const b of books) {
      const d = toLocalDateStr(b.updated_at);
      if (safeScope === 'all' || inScope(d, safeScope, safeYear, safeMonth)) {
        readingMinutes += Math.max(0, Number(b.minutes) || 0);
        if (b.status === 'finished' || Number(b.progress) >= 100) booksFinished += 1;
      }
    }
  } catch { /* ignore */ }
  try {
    const rows = db.prepare('SELECT created_at FROM book_notes').all();
    for (const r of rows) {
      const d = toLocalDateStr(r.created_at);
      if (inScope(d, safeScope, safeYear, safeMonth)) {
        bookNotesCount += 1;
        activeDateSet.add(d);
      }
    }
  } catch { /* ignore */ }

  // 4. Online Courses
  let courseMinutes = 0;
  let courseNotesCount = 0;
  try {
    const logs = db.prepare('SELECT study_date, minutes FROM course_study_logs').all();
    for (const l of logs) {
      if (inScope(l.study_date, safeScope, safeYear, safeMonth)) {
        const mins = Math.max(0, Number(l.minutes) || 0);
        courseMinutes += mins;
        addDayMinutes(l.study_date, mins);
      }
    }
  } catch { /* ignore */ }
  try {
    const rows = db.prepare('SELECT created_at FROM course_notes').all();
    for (const r of rows) {
      const d = toLocalDateStr(r.created_at);
      if (inScope(d, safeScope, safeYear, safeMonth)) {
        courseNotesCount += 1;
        activeDateSet.add(d);
      }
    }
  } catch { /* ignore */ }

  // 5. English learning
  let englishMinutes = 0;
  let wordsReviewed = 0;
  let wordsMastered = 0;
  let essaysCount = 0;
  try {
    const logs = db.prepare('SELECT study_date, words_reviewed, minutes FROM english_study_logs').all();
    for (const l of logs) {
      if (inScope(l.study_date, safeScope, safeYear, safeMonth)) {
        const mins = Math.max(0, Number(l.minutes) || 0);
        englishMinutes += mins;
        wordsReviewed += Math.max(0, Number(l.words_reviewed) || 0);
        addDayMinutes(l.study_date, mins);
      }
    }
  } catch { /* ignore */ }
  try {
    const row = db.prepare("SELECT COUNT(*) AS c FROM english_vocab WHERE status IN ('mastered','known') OR reps >= 3").get();
    wordsMastered = Number(row?.c || 0);
  } catch { /* ignore */ }
  try {
    const rows = db.prepare('SELECT created_at FROM english_essays').all();
    for (const r of rows) {
      const d = toLocalDateStr(r.created_at);
      if (inScope(d, safeScope, safeYear, safeMonth)) {
        essaysCount += 1;
        activeDateSet.add(d);
      }
    }
  } catch { /* ignore */ }

  // 6. Notes, Files & PDF Annotations
  let notesCount = 0;
  let noteChars = 0;
  try {
    const rows = db.prepare('SELECT content, updated_at, created_at FROM notes').all();
    for (const r of rows) {
      const d = toLocalDateStr(r.updated_at || r.created_at);
      if (inScope(d, safeScope, safeYear, safeMonth)) {
        notesCount += 1;
        noteChars += String(r.content || '').replace(/\s+/g, '').length;
        activeDateSet.add(d);
      }
    }
  } catch { /* ignore */ }

  let filesCount = 0;
  try {
    const rows = db.prepare("SELECT created_at FROM files WHERE COALESCE(deleted_at, '') = ''").all();
    for (const r of rows) {
      const d = toLocalDateStr(r.created_at);
      if (inScope(d, safeScope, safeYear, safeMonth)) filesCount += 1;
    }
  } catch { /* ignore */ }

  let annotationsCount = 0;
  try {
    const rows = db.prepare('SELECT created_at FROM file_annotations').all();
    for (const r of rows) {
      const d = toLocalDateStr(r.created_at);
      if (inScope(d, safeScope, safeYear, safeMonth)) {
        annotationsCount += 1;
        activeDateSet.add(d);
      }
    }
  } catch { /* ignore */ }

  const totalStudyMinutes = focusMinutes + readingMinutes + courseMinutes + englishMinutes;
  const totalStudyHours = Number((totalStudyMinutes / 60).toFixed(1));
  const { currentStreak, longestStreak } = computeStreaks(activeDateSet, today);
  const goldenWindow = deriveGoldenWindow(hourlyMinutes);

  // Focus tag breakdown
  const totalTagMins = Array.from(tagMap.values()).reduce((a, b) => a + b, 0);
  const tagBreakdown = Array.from(tagMap.entries())
    .map(([tag, minutes]) => ({
      tag,
      minutes,
      pct: totalTagMins > 0 ? Math.round((minutes / totalTagMins) * 100) : 0,
    }))
    .sort((a, b) => b.minutes - a.minutes)
    .slice(0, 6);

  // Trend series
  const trend = [];
  if (safeScope === 'month') {
    const daysInMonth = new Date(safeYear, safeMonth, 0).getDate();
    for (let day = 1; day <= daysInMonth; day++) {
      const ds = `${safeYear}-${String(safeMonth).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      trend.push({ label: `${day}`, minutes: dayMinutes.get(ds) || 0, date: ds });
    }
  } else {
    for (let m = 1; m <= 12; m++) {
      let sum = 0;
      const prefix = safeScope === 'all' ? null : `${safeYear}-${String(m).padStart(2, '0')}-`;
      for (const [d, mins] of dayMinutes.entries()) {
        if (safeScope === 'all') {
          if (Number(d.slice(5, 7)) === m) sum += mins;
        } else if (d.startsWith(prefix)) {
          sum += mins;
        }
      }
      trend.push({ label: `${m}月`, minutes: sum });
    }
  }

  // 16 Tiered Achievement Badges across 5 categories
  const allNotesTotal = notesCount + bookNotesCount + courseNotesCount;
  const badges = [
    // 专注 (4)
    makeBadge({ id: 'focus_first', title: '初次心流', desc: '完成至少 1 个专注时段', icon: '🍅', category: '专注', tier: 'bronze', current: focusSessions, target: 1, unit: '次' }),
    makeBadge({ id: 'focus_10h', title: '十小时沉浸', desc: '累计专注达到 10 小时', icon: '⏳', category: '专注', tier: 'silver', current: Math.round(focusMinutes / 60), target: 10, unit: 'h' }),
    makeBadge({ id: 'focus_50h', title: '深度工作行者', desc: '累计专注达到 50 小时', icon: '🔥', category: '专注', tier: 'gold', current: Math.round(focusMinutes / 60), target: 50, unit: 'h' }),
    makeBadge({ id: 'focus_100h', title: '百时心流宗师', desc: '累计专注达到 100 小时', icon: '👑', category: '专注', tier: 'legend', current: Math.round(focusMinutes / 60), target: 100, unit: 'h' }),
    // 自律 (3)
    makeBadge({ id: 'streak_7', title: '七日破局者', desc: '最长连续活跃达到 7 天', icon: '📅', category: '自律', tier: 'bronze', current: longestStreak, target: 7, unit: '天' }),
    makeBadge({ id: 'streak_30', title: '月度铁律', desc: '最长连续活跃达到 30 天', icon: '🛡️', category: '自律', tier: 'gold', current: longestStreak, target: 30, unit: '天' }),
    makeBadge({ id: 'tasks_50', title: '清单清道夫', desc: '累计完成 50 项任务', icon: '✅', category: '自律', tier: 'silver', current: tasksDone, target: 50, unit: '项' }),
    // 阅读 (3)
    makeBadge({ id: 'read_300m', title: '书海启航', desc: '累计阅读时长达到 5 小时', icon: '📖', category: '阅读', tier: 'bronze', current: Math.round(readingMinutes / 60), target: 5, unit: 'h' }),
    makeBadge({ id: 'books_3', title: '博闻强识', desc: '精读完结 3 本书籍', icon: '📚', category: '阅读', tier: 'silver', current: booksFinished, target: 3, unit: '本' }),
    makeBadge({ id: 'course_10h', title: '求知若渴', desc: '累计在线课程学习 10 小时', icon: '🎓', category: '阅读', tier: 'gold', current: Math.round(courseMinutes / 60), target: 10, unit: 'h' }),
    // 英语 (3)
    makeBadge({ id: 'vocab_100', title: '百词斩锋', desc: '复习累计达到 100 词次', icon: '🔤', category: '英语', tier: 'bronze', current: wordsReviewed, target: 100, unit: '词' }),
    makeBadge({ id: 'vocab_1000', title: '千词筑基', desc: '复习累计达到 1,000 词次', icon: '🌐', category: '英语', tier: 'gold', current: wordsReviewed, target: 1000, unit: '词' }),
    makeBadge({ id: 'essay_5', title: '生花妙笔', desc: '完成 5 篇英语写作或口语练习', icon: '✍️', category: '英语', tier: 'silver', current: essaysCount, target: 5, unit: '篇' }),
    // 知识 (3)
    makeBadge({ id: 'notes_10', title: '灵感捕手', desc: '沉淀 10 条知识库/书摘/课程笔记', icon: '📝', category: '知识', tier: 'bronze', current: allNotesTotal, target: 10, unit: '条' }),
    makeBadge({ id: 'annot_20', title: '精读批注家', desc: '在 PDF 文档留下 20 条高亮批注', icon: '🖍️', category: '知识', tier: 'silver', current: annotationsCount, target: 20, unit: '条' }),
    makeBadge({ id: 'chars_10k', title: '万言著述者', desc: '知识库笔记累计写作超过 10,000 字', icon: '💎', category: '知识', tier: 'legend', current: noteChars, target: 10000, unit: '字' }),
  ];

  const unlockedCount = badges.filter((b) => b.unlocked).length;
  const xp = Math.round(
    totalStudyMinutes * 2
    + tasksDone * 30
    + p0Done * 20
    + wordsReviewed * 2
    + essaysCount * 120
    + allNotesTotal * 40
    + annotationsCount * 25
    + booksFinished * 200
    + unlockedCount * 150,
  );
  const xpPerLevel = 1000;
  const level = Math.max(1, Math.floor(xp / xpPerLevel) + 1);
  const progressPct = Math.round(((xp % xpPerLevel) / xpPerLevel) * 100);

  return {
    scope: safeScope,
    year: safeYear,
    month: safeMonth,
    periodLabel,
    generatedAt: new Date().toISOString(),
    summary: {
      totalStudyHours,
      totalStudyMinutes,
      focusMinutes,
      focusSessions,
      readingMinutes,
      courseMinutes,
      englishMinutes,
      tasksDone,
      p0Done,
      booksFinished,
      booksTotal,
      wordsReviewed,
      wordsMastered,
      essaysCount,
      notesCount,
      noteChars,
      filesCount,
      annotationsCount,
      activeDays: activeDateSet.size,
      currentStreak,
      longestStreak,
    },
    tagBreakdown,
    hourlyMinutes,
    goldenWindow,
    trend,
    badges,
    level: {
      level,
      xp,
      nextLevelXp: level * xpPerLevel,
      progressPct,
      rankTitle: getRankTitle(level),
      unlockedCount,
      totalBadges: badges.length,
    },
  };
}

export async function handleAchievementsRoutes({ res, pathname, method, url, db, sendJson }) {
  if (method === 'GET' && pathname === '/api/achievements/report') {
    const scope = url.searchParams.get('scope') || 'year';
    const year = url.searchParams.get('year') || '';
    const month = url.searchParams.get('month') || '';
    const report = buildAchievementsReport(db, { scope, year, month });
    sendJson(res, 200, report);
    return true;
  }
  return false;
}
