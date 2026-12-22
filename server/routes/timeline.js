import { getSettingsMap, getTodayStr } from '../db.js';
import { callChatCompletions, isAiConfigured } from '../ai.js';
import { syncNoteToDisk } from '../storage.js';
import { DEFAULT_TIMETABLE_PERIODS } from './timetable.js';

function getSemesterWeekForDate(semesterStartStr = '', dateStr = '') {
  if (!semesterStartStr || !dateStr) return 1;
  const start = new Date(`${semesterStartStr}T00:00:00`);
  const target = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(target.getTime())) return 1;
  const diffDays = Math.floor((target.getTime() - start.getTime()) / 86400000);
  if (diffDays < 0) return 1;
  return Math.max(1, Math.min(30, Math.floor(diffDays / 7) + 1));
}

function parsePeriods(raw = '') {
  try {
    const arr = JSON.parse(raw || '[]');
    if (Array.isArray(arr) && arr.length === 12 && arr[0]?.start) return arr;
  } catch { /* ignore */ }
  return DEFAULT_TIMETABLE_PERIODS;
}

function toLocalDateStr(isoStr = '') {
  const s = String(isoStr || '').trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return s.slice(0, 10);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function extractHHMM(isoStr = '') {
  const s = String(isoStr || '').trim();
  if (!s) return '';
  if (/^\d{2}:\d{2}/.test(s)) return s.slice(0, 5);
  const d = new Date(s);
  if (!Number.isNaN(d.getTime())) {
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }
  const m = s.match(/(?:T|\s)(\d{2}:\d{2})/);
  return m ? m[1] : '';
}

function buildDailyTimelinePayload(db, dateStr) {
  const today = getTodayStr();
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(String(dateStr || '')) ? String(dateStr) : today;
  const settings = getSettingsMap(db);
  const periods = parsePeriods(settings.timetable_periods_json);
  const weekNum = getSemesterWeekForDate(settings.semester_start_date, safeDate);
  const dt = new Date(`${safeDate}T00:00:00`);
  const jsDow = Number.isNaN(dt.getTime()) ? new Date().getDay() : dt.getDay();
  const dow = jsDow === 0 ? 7 : jsDow;

  const events = [];

  // 1. Timetable courses/meetings for that weekday & week
  let classesCount = 0;
  try {
    const ttRows = db.prepare('SELECT * FROM timetable_entries WHERE day_of_week = ? ORDER BY start_period ASC').all(dow);
    for (const entry of ttRows) {
      const sw = Number(entry.start_week || 1);
      const ew = Number(entry.end_week || 16);
      if (weekNum < sw || weekNum > ew) continue;
      if (entry.week_type === 'odd' && weekNum % 2 === 0) continue;
      if (entry.week_type === 'even' && weekNum % 2 === 1) continue;
      const pStart = periods[(Number(entry.start_period) || 1) - 1] || periods[0];
      const pEnd = periods[(Number(entry.end_period) || 1) - 1] || pStart;
      classesCount += 1;
      events.push({
        id: `tt-${entry.id}`,
        category: 'timetable',
        icon: entry.kind === 'meeting' ? '🧪' : entry.kind === 'study' ? '📖' : '🎓',
        time: pStart.start || '08:00',
        endTime: pEnd.end || '',
        title: entry.title,
        detail: [
          `第 ${entry.start_period}-${entry.end_period} 节`,
          entry.location || '',
          entry.teacher || '',
        ].filter(Boolean).join(' · '),
        color: entry.color || '#5e8b49',
      });
    }
  } catch { /* ignore if table empty */ }

  // 2. Focus sessions completed on safeDate
  let focusMinutes = 0;
  try {
    const focusRows = db.prepare(`
      SELECT * FROM focus_sessions
      WHERE focus_date = ? AND status = 'done'
      ORDER BY started_at ASC
    `).all(safeDate);
    for (const f of focusRows) {
      focusMinutes += Number(f.duration_min || 0);
      events.push({
        id: `focus-${f.id}`,
        category: 'focus',
        icon: '🍅',
        time: extractHHMM(f.started_at),
        endTime: extractHHMM(f.ended_at),
        title: f.title || '专注时段',
        detail: `${f.duration_min || 0} 分钟 · 标签「${f.tag || '学习'}」${f.note ? ` · ${f.note}` : ''}`,
        color: '#ef4444',
      });
    }
  } catch { /* ignore */ }

  // 3. Tasks due on safeDate (plus recurring completed tasks if viewing today)
  let tasksDone = 0;
  let tasksTotal = 0;
  try {
    const taskRows = safeDate === today
      ? db.prepare(`
          SELECT * FROM tasks
          WHERE due_date = ? OR ((is_daily = 1 OR COALESCE(recurrence_type, 'none') != 'none') AND done = 1)
          ORDER BY done DESC, priority ASC, id ASC
        `).all(safeDate)
      : db.prepare('SELECT * FROM tasks WHERE due_date = ? ORDER BY done DESC, priority ASC, id ASC').all(safeDate);

    const seenTaskIds = new Set();
    for (const t of taskRows) {
      if (seenTaskIds.has(t.id)) continue;
      seenTaskIds.add(t.id);
      tasksTotal += 1;
      if (t.done) tasksDone += 1;
      events.push({
        id: `task-${t.id}`,
        category: 'task',
        icon: t.done ? '✅' : '⬜',
        time: t.remind_time || '',
        endTime: '',
        title: t.title,
        detail: `${t.done ? '已完成' : '待完成'} · ${t.priority || 'P1'}${t.module ? ` · ${t.module}` : ''}`,
        done: Boolean(t.done),
        color: t.done ? '#5e8b49' : '#d4942a',
      });
    }
  } catch { /* ignore */ }

  // 4. English study logs & essays
  let englishWords = 0;
  try {
    const engLog = db.prepare('SELECT * FROM english_study_logs WHERE study_date = ?').get(safeDate);
    if (engLog && (engLog.words_reviewed > 0 || engLog.minutes > 0 || engLog.listening_done > 0 || engLog.writing_done > 0)) {
      englishWords = Number(engLog.words_reviewed || 0);
      events.push({
        id: `eng-log-${safeDate}`,
        category: 'english',
        icon: '🔤',
        time: '',
        endTime: '',
        title: `英语备考打卡`,
        detail: [
          engLog.words_reviewed ? `背词 ${engLog.words_reviewed} 个` : '',
          engLog.minutes ? `时长 ${engLog.minutes} 分钟` : '',
          engLog.listening_done ? `精听 ${engLog.listening_done} 篇` : '',
          engLog.writing_done ? `写作 ${engLog.writing_done} 篇` : '',
        ].filter(Boolean).join(' · '),
        color: '#3b82f6',
      });
    }
    const essays = db.prepare('SELECT * FROM english_essays ORDER BY id ASC').all()
      .filter((es) => toLocalDateStr(es.created_at) === safeDate);
    for (const es of essays) {
      events.push({
        id: `eng-essay-${es.id}`,
        category: 'english',
        icon: '✍️',
        time: extractHHMM(es.created_at),
        endTime: '',
        title: `英语${es.kind === 'speaking' ? '口语' : '写作'}：${es.prompt_title}`,
        detail: `${es.exam || ''} · ${es.word_count || 0} 词${es.score_label ? ` · ${es.score_label}` : ''}`,
        color: '#2563eb',
      });
    }
  } catch { /* ignore */ }

  // 5. Books notes & Online Courses logs/notes
  let courseMinutes = 0;
  try {
    const bookNotes = db.prepare(`
      SELECT bn.*, r.title AS book_title FROM book_notes bn
      LEFT JOIN reading r ON r.id = bn.book_id
      ORDER BY bn.id ASC
    `).all().filter((bn) => toLocalDateStr(bn.created_at) === safeDate);
    for (const bn of bookNotes) {
      events.push({
        id: `bn-${bn.id}`,
        category: 'learning',
        icon: '📚',
        time: extractHHMM(bn.created_at),
        endTime: '',
        title: `书摘笔记：《${bn.book_title || '书库书籍'}》`,
        detail: (bn.note || bn.quote || '').slice(0, 80),
        color: '#10b981',
      });
    }
    const cLogs = db.prepare(`
      SELECT csl.*, c.title AS course_title FROM course_study_logs csl
      LEFT JOIN courses c ON c.id = csl.course_id
      WHERE csl.study_date = ?
    `).all(safeDate);
    for (const cl of cLogs) {
      courseMinutes += Number(cl.minutes || 0);
      events.push({
        id: `cl-${cl.id}`,
        category: 'learning',
        icon: '🎬',
        time: '',
        endTime: '',
        title: `网课学习：《${cl.course_title || '课程'}》`,
        detail: `观看 ${cl.minutes || 0} 分钟`,
        color: '#8b5cf6',
      });
    }
    const cNotes = db.prepare(`
      SELECT cn.*, c.title AS course_title FROM course_notes cn
      LEFT JOIN courses c ON c.id = cn.course_id
      ORDER BY cn.id ASC
    `).all().filter((cn) => toLocalDateStr(cn.created_at) === safeDate);
    for (const cn of cNotes) {
      events.push({
        id: `cn-${cn.id}`,
        category: 'learning',
        icon: '🎬',
        time: extractHHMM(cn.created_at),
        endTime: '',
        title: `课程笔记：《${cn.course_title || '课程'}》 P${cn.ep_index} ${cn.timestamp_label || ''}`,
        detail: String(cn.content || '').slice(0, 80),
        color: '#7c3aed',
      });
    }
  } catch { /* ignore */ }

  // 6. Knowledge Base notes updated on safeDate
  let notesTouched = 0;
  try {
    const noteRows = db.prepare(`
      SELECT id, folder, title, updated_at, substr(COALESCE(content, ''), 1, 120) AS snippet
      FROM notes
      ORDER BY updated_at ASC
    `).all().filter((n) => toLocalDateStr(n.updated_at) === safeDate);
    notesTouched = noteRows.length;
    for (const n of noteRows) {
      events.push({
        id: `note-${n.id}`,
        category: 'note',
        icon: '📘',
        time: extractHHMM(n.updated_at),
        endTime: '',
        title: `知识库笔记：《${n.title}》`,
        detail: `${n.folder || '未分类'}${n.snippet ? ` · ${String(n.snippet).replace(/[#>*`\n]+/g, ' ').trim().slice(0, 60)}` : ''}`,
        noteId: n.id,
        folder: n.folder || '未分类',
        color: '#0d9488',
      });
    }
  } catch { /* ignore */ }

  // Sort chronologically: events with HH:MM first ascending, then untimed by category
  const catOrder = { timetable: 1, focus: 2, task: 3, english: 4, learning: 5, note: 6 };
  events.sort((a, b) => {
    const hasA = Boolean(a.time);
    const hasB = Boolean(b.time);
    if (hasA && hasB) return a.time.localeCompare(b.time);
    if (hasA && !hasB) return -1;
    if (!hasA && hasB) return 1;
    return (catOrder[a.category] || 9) - (catOrder[b.category] || 9);
  });

  return {
    date: safeDate,
    weekNum,
    summary: {
      focusMinutes,
      tasksDone,
      tasksTotal,
      classesCount,
      englishWords,
      courseMinutes,
      notesTouched,
    },
    events,
  };
}

function buildLocalDailyReview(payload) {
  const { date, summary, events } = payload;
  const { focusMinutes, tasksDone, tasksTotal, classesCount, englishWords, courseMinutes, notesTouched } = summary;
  const totalStudyMin = focusMinutes + courseMinutes;
  const taskRate = tasksTotal > 0 ? Math.round((tasksDone / tasksTotal) * 100) : 0;

  const highlights = [];
  if (focusMinutes > 0) highlights.push(`- 累计完成 **${focusMinutes} 分钟**（约 ${(focusMinutes / 60).toFixed(1)} 小时）高质量番茄专注。`);
  if (tasksDone > 0) highlights.push(`- 当日完成 **${tasksDone} / ${tasksTotal}** 项任务（完成率 **${taskRate}%**）。`);
  if (classesCount > 0) highlights.push(`- 参与了 **${classesCount} 门**课表固定课程/研讨安排。`);
  if (englishWords > 0) highlights.push(`- 英语备考复习 **${englishWords} 个**词汇。`);
  if (notesTouched > 0) highlights.push(`- 新建/沉淀了 **${notesTouched} 篇**知识库 Markdown 笔记。`);
  if (!highlights.length) highlights.push(`- **${date}** 暂无已记录的学习足迹，可以从添加 1–2 个小任务或开启一个 25 分钟番茄钟开始。`);

  const issues = [];
  if (tasksTotal > 0 && tasksDone < tasksTotal) {
    issues.push(`- 仍有 **${tasksTotal - tasksDone} 项**当日任务待收尾，建议评估是否拆小或顺延。`);
  }
  if (totalStudyMin === 0 && events.length > 0) {
    issues.push('- 今日虽有日程或笔记活动，但未记录番茄专注时长，难以衡量深度投入比例。');
  }
  if (focusMinutes >= 240) {
    issues.push('- 今日专注强度较高（超过 4 小时），注意适度拉伸与护眼休息，避免疲劳积累。');
  }
  if (!issues.length) {
    issues.push('- 今日节奏整体平稳均衡，保持当前专注与复盘习惯。');
  }

  const pendingTitles = events.filter((e) => e.category === 'task' && !e.done).slice(0, 2).map((e) => `「${e.title}」`);
  const advice = [
    pendingTitles.length
      ? `- **优先收尾**：明天上午黄金时段优先推进 ${pendingTitles.join('、')}。`
      : '- **明确主线**：明天开工前先写下 1 条 P0 核心任务，确保全天有重心。',
    '- **保持专注块**：至少安排 2 个 25–45 分钟无打扰番茄块，关联具体任务方便自动复盘。',
    '- **知识沉淀**：花 5 分钟把零散灵感、书摘或 PDF 批注汇总到知识库，形成长期复利。',
  ];

  return [
    `## ✨ 今日高光（${date}）`,
    ...highlights,
    '',
    '## 🔍 节奏与问题诊断',
    ...issues,
    '',
    '## 🚀 明日 3 条可执行建议',
    ...advice,
  ].join('\n');
}

export async function handleTimelineRoutes({ req, res, pathname, method, url, db, dataDir, sendJson, readJsonBody }) {
  if (method === 'GET' && pathname === '/api/timeline') {
    const dateParam = url.searchParams.get('date') || getTodayStr();
    const payload = buildDailyTimelinePayload(db, dateParam);
    return sendJson(res, 200, payload), true;
  }

  if (method === 'POST' && pathname === '/api/timeline/ai-review') {
    const body = await readJsonBody(req);
    const dateParam = body.date || getTodayStr();
    const saveToKb = Boolean(body.saveToKb);
    const payload = buildDailyTimelinePayload(db, dateParam);
    const settings = getSettingsMap(db);

    let reviewMd = '';
    let mode = 'local';

    if (isAiConfigured(settings) && payload.events.length > 0) {
      const eventLines = payload.events.slice(0, 40).map((e) => {
        const tm = e.time ? `[${e.time}] ` : '[全天] ';
        return `- ${tm}${e.icon} ${e.title}${e.detail ? `（${e.detail}）` : ''}`;
      }).join('\n');
      const prompt = [
        `你是一位温柔而犀利的个人成长教练。请基于用户在 ${payload.date} 的学习与日程时间轴数据，输出结构化 Markdown 日复盘（不要编造不存在的数据）。`,
        `严格包含三个二级标题：`,
        `## ✨ 今日高光`,
        `## 🔍 节奏与问题诊断`,
        `## 🚀 明日 3 条可执行建议`,
        `总览统计：专注 ${payload.summary.focusMinutes} 分钟，任务 ${payload.summary.tasksDone}/${payload.summary.tasksTotal}，课表 ${payload.summary.classesCount} 节，背词 ${payload.summary.englishWords} 个，网课 ${payload.summary.courseMinutes} 分钟，知识库笔记 ${payload.summary.notesTouched} 篇。`,
        `时间轴明细：\n${eventLines}`,
      ].join('\n\n');
      try {
        reviewMd = await callChatCompletions({
          baseUrl: settings.ai_base_url,
          apiKey: settings.ai_api_key,
          model: settings.ai_model,
          messages: [
            { role: 'system', content: '你擅长做简洁、务实、有温度的每日时间轴全景复盘，使用清晰中文 Markdown 输出。' },
            { role: 'user', content: prompt },
          ],
          temperature: 0.45,
          maxTokens: 900,
        });
        mode = 'ai';
      } catch {
        reviewMd = buildLocalDailyReview(payload);
        mode = 'local';
      }
    } else {
      reviewMd = buildLocalDailyReview(payload);
    }

    let note = null;
    if (saveToKb) {
      const now = new Date().toISOString();
      const folder = '每日复盘';
      const title = `${payload.date} 每日全景复盘`;
      const timelineLines = payload.events.length
        ? payload.events.map((e) => `- ${e.time ? `**${e.time}** ` : ''}${e.icon} ${e.title}${e.detail ? ` — ${e.detail}` : ''}`).join('\n')
        : '- 当日暂无时间轴记录';
      const fullMd = [
        `# 🕒 ${title}`,
        '',
        `> 专注 ${payload.summary.focusMinutes} 分钟 · 任务 ${payload.summary.tasksDone}/${payload.summary.tasksTotal} · 课表 ${payload.summary.classesCount} 节 · 背词 ${payload.summary.englishWords} 个 · 笔记 ${payload.summary.notesTouched} 篇`,
        '',
        reviewMd,
        '',
        '---',
        '',
        '## 📅 今日时间轴足迹',
        timelineLines,
      ].join('\n');
      const relPath = syncNoteToDisk(dataDir, folder, title, fullMd);
      const info = db.prepare(`
        INSERT INTO notes (folder, title, content, rel_path, updated_at, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(folder, title, fullMd, relPath, now, now);
      note = db.prepare('SELECT * FROM notes WHERE id = ?').get(info.lastInsertRowid);
    }

    return sendJson(res, 200, {
      date: payload.date,
      mode,
      reviewMd,
      note,
    }), true;
  }

  return false;
}
