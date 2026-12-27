import { getTodayStr } from '../db.js';
import { syncNoteToDisk } from '../storage.js';
import { runSemanticSearch } from '../routes/semanticSearch.js';

/**
 * Safe Workbench Tool-Calling Definitions & Executor for MossDesk AI Agent (#6.4).
 */
export const AGENT_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'search_knowledge',
      description: '使用混合向量+BM25语义检索在本地资料库、PDF批注、知识库笔记、书摘与课程笔记中查找相关内容。',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: '检索问题或关键词' },
          scope: { type: 'string', enum: ['all', 'files', 'notes'], description: '检索范围，默认 all' },
          topK: { type: 'number', description: '返回条数，默认 5，最大 8' },
        },
        required: ['query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'list_tasks',
      description: '查询用户本地工作台的任务列表（今日/未完成/全部）。',
      parameters: {
        type: 'object',
        properties: {
          scope: { type: 'string', enum: ['today', 'pending', 'all'], description: '默认 pending' },
          module: { type: 'string', description: '可选板块过滤，如 study/lang/work/other' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_task',
      description: '在用户工作台创建一条真实待办任务。仅在用户明确要求新增/创建/安排任务时调用。',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string', description: '任务标题（简洁明确）' },
          module: { type: 'string', enum: ['study', 'lang', 'work', 'other'], description: '所属模块，默认 study' },
          priority: { type: 'string', enum: ['P0', 'P1', 'P2'], description: '优先级，默认 P1' },
          due_date: { type: 'string', description: '截止日期 YYYY-MM-DD，默认今天' },
        },
        required: ['title'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_note',
      description: '在知识库中新建一篇 Markdown 笔记并自动同步落盘 .md。仅在用户明确要求保存/记录笔记时调用。',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string', description: '笔记标题' },
          folder: { type: 'string', description: '分类目录，默认 AI整理' },
          content: { type: 'string', description: 'Markdown 正文内容' },
        },
        required: ['title', 'content'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_today_timeline',
      description: '查看今天（或指定日期）的课表课程、番茄专注会话、完成任务概览。',
      parameters: {
        type: 'object',
        properties: {
          date: { type: 'string', description: '日期 YYYY-MM-DD，默认今天' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_focus_stats',
      description: '获取近 7 天的专注时长统计、分类分布与完成番茄次数。',
      parameters: {
        type: 'object',
        properties: {},
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'list_due_mistakes',
      description: '查询 AI 错题本中当前到期复习或未掌握的薄弱点题目。',
      parameters: {
        type: 'object',
        properties: {
          limit: { type: 'number', description: '返回条数，默认 6' },
        },
      },
    },
  },
];

export function listAgentToolSummaries() {
  return AGENT_TOOLS.map((t) => ({
    name: t.function.name,
    description: t.function.description,
    mutating: t.function.name === 'create_task' || t.function.name === 'create_note',
  }));
}

/**
 * Execute one AI Agent tool call safely against SQLite.
 * @param {string} name
 * @param {Record<string, any>} rawArgs
 * @param {{ db: import('node:sqlite').DatabaseSync, dataDir: string }} ctx
 */
export async function executeAgentTool(name, rawArgs, { db, dataDir }) {
  const args = rawArgs && typeof rawArgs === 'object' ? rawArgs : {};
  const today = getTodayStr();
  const nowIso = new Date().toISOString();

  if (name === 'search_knowledge') {
    const query = String(args.query || '').trim();
    if (!query) return { ok: false, mutating: false, summary: '缺少检索关键词', data: { results: [] } };
    const scope = ['all', 'files', 'notes'].includes(args.scope) ? args.scope : 'all';
    const topK = Math.max(1, Math.min(8, Number(args.topK) || 5));
    const res = await runSemanticSearch({ db, dataDir, query, scope, topK, withAiAnswer: false });
    return {
      ok: true,
      mutating: false,
      summary: `混合检索（${res.retrievalMode}）命中 ${res.results.length} 条结果`,
      data: {
        retrievalMode: res.retrievalMode,
        results: res.results.map((r) => ({
          rank: r.rank,
          title: r.title,
          location: r.location,
          relevance: r.relevance,
          matchSource: r.matchSource,
          excerpt: r.excerpt,
        })),
      },
    };
  }

  if (name === 'list_tasks') {
    const scope = ['today', 'pending', 'all'].includes(args.scope) ? args.scope : 'pending';
    const mod = args.module ? String(args.module).trim() : '';
    let sql = 'SELECT id, title, module, priority, due_date, done FROM tasks WHERE 1=1';
    const params = [];
    if (scope === 'today') {
      sql += ' AND due_date = ?';
      params.push(today);
    } else if (scope === 'pending') {
      sql += ' AND done = 0';
    }
    if (mod) {
      sql += ' AND module = ?';
      params.push(mod);
    }
    sql += ' ORDER BY done ASC, due_date ASC, priority ASC LIMIT 25';
    const rows = db.prepare(sql).all(...params);
    return {
      ok: true,
      mutating: false,
      summary: `查到 ${rows.length} 条任务（scope=${scope}）`,
      data: { tasks: rows },
    };
  }

  if (name === 'create_task') {
    const title = String(args.title || '').trim().slice(0, 120);
    if (!title) return { ok: false, mutating: false, summary: '任务标题为空', data: null };
    const module = ['study', 'lang', 'work', 'other'].includes(args.module) ? args.module : 'study';
    const priority = ['P0', 'P1', 'P2'].includes(args.priority) ? args.priority : 'P1';
    const dueDate = /^\d{4}-\d{2}-\d{2}$/.test(String(args.due_date || '')) ? String(args.due_date) : today;
    const info = db.prepare(`
      INSERT INTO tasks (title, module, priority, due_date, done, created_at)
      VALUES (?, ?, ?, ?, 0, ?)
    `).run(title, module, priority, dueDate, nowIso);
    return {
      ok: true,
      mutating: true,
      summary: `已创建任务：${title}（${priority} · ${dueDate}）`,
      data: { id: Number(info.lastInsertRowid), title, module, priority, due_date: dueDate },
    };
  }

  if (name === 'create_note') {
    const title = String(args.title || '').trim().slice(0, 100);
    const content = String(args.content || '').trim();
    const folder = String(args.folder || 'AI整理').trim().slice(0, 40) || 'AI整理';
    if (!title || !content) return { ok: false, mutating: false, summary: '笔记标题或正文为空', data: null };
    const relPath = syncNoteToDisk(dataDir, folder, title, content);
    const info = db.prepare(`
      INSERT INTO notes (folder, title, content, rel_path, updated_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(folder, title, content, relPath, nowIso, nowIso);
    return {
      ok: true,
      mutating: true,
      summary: `已写入笔记：《${title}》（${folder}）`,
      data: { id: Number(info.lastInsertRowid), title, folder, rel_path: relPath },
    };
  }

  if (name === 'get_today_timeline') {
    const date = /^\d{4}-\d{2}-\d{2}$/.test(String(args.date || '')) ? String(args.date) : today;
    const jsDay = new Date(`${date}T12:00:00`).getDay();
    const isoDay = jsDay === 0 ? 7 : jsDay;
    const classes = db.prepare('SELECT title, location, start_period, end_period FROM timetable_entries WHERE day_of_week = ? ORDER BY start_period ASC').all(isoDay);
    const focus = db.prepare('SELECT title, tag, duration_min FROM focus_sessions WHERE focus_date = ? ORDER BY id DESC LIMIT 15').all(date);
    const tasksDone = db.prepare('SELECT title, module, priority FROM tasks WHERE due_date = ? AND done = 1 LIMIT 20').all(date);
    const focusMins = focus.reduce((s, r) => s + (Number(r.duration_min) || 0), 0);
    return {
      ok: true,
      mutating: false,
      summary: `${date}：课程 ${classes.length} 节 · 专注 ${focusMins} 分钟 · 完成任务 ${tasksDone.length} 条`,
      data: { date, classes, focusMinutes: focusMins, focusSessions: focus, tasksDone },
    };
  }

  if (name === 'get_focus_stats') {
    const startDate = getTodayStr(-6);
    const rows = db.prepare(`
      SELECT focus_date, COALESCE(NULLIF(tag, ''), '未分类') AS tag, SUM(duration_min) AS mins, COUNT(*) AS cnt
      FROM focus_sessions
      WHERE focus_date >= ? AND duration_min > 0
      GROUP BY focus_date, tag
      ORDER BY focus_date ASC
    `).all(startDate);
    const totalMins = rows.reduce((s, r) => s + (Number(r.mins) || 0), 0);
    /** @type {Record<string, number>} */
    const byTag = {};
    for (const r of rows) {
      const tag = String(r.tag || '未分类');
      byTag[tag] = (byTag[tag] || 0) + (Number(r.mins) || 0);
    }
    return {
      ok: true,
      mutating: false,
      summary: `近 7 天累计专注 ${totalMins} 分钟`,
      data: { startDate, totalMinutes: totalMins, byTag, daily: rows },
    };
  }

  if (name === 'list_due_mistakes') {
    const limit = Math.max(1, Math.min(12, Number(args.limit) || 6));
    try {
      const rows = db.prepare(`
        SELECT id, subject, tags_json, question, next_review_date, lapses
        FROM smart_mistakes
        WHERE mastered = 0 AND (next_review_date = '' OR next_review_date <= ?)
        ORDER BY lapses DESC, id DESC
        LIMIT ?
      `).all(today, limit);
      return {
        ok: true,
        mutating: false,
        summary: `到期/待复习错题 ${rows.length} 道`,
        data: { mistakes: rows },
      };
    } catch {
      return { ok: true, mutating: false, summary: '暂无错题记录', data: { mistakes: [] } };
    }
  }

  return { ok: false, mutating: false, summary: `未知工具：${name}`, data: null };
}
