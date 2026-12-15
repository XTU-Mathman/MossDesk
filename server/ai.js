import path from 'node:path';
import fs from 'node:fs';
import { getSettingsMap, getTodayStr, getWeekBounds } from './db.js';
import { buildBookContextSliceAsync, extractFullTextForFile } from './bookText.js';
import { parseOfficeFilePreview } from './officePreview.js';

export function isLocalEndpoint(baseUrl = '') {
  return /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?/i.test(String(baseUrl).trim());
}

export function isAiConfigured(settings) {
  const baseUrl = (settings.ai_base_url || '').trim();
  const apiKey = (settings.ai_api_key || '').trim();
  if (!baseUrl) return false;
  return Boolean(apiKey) || isLocalEndpoint(baseUrl);
}

function buildCompletionsUrl(baseUrl) {
  const trimmed = String(baseUrl || '').trim().replace(/\/+$/, '');
  if (trimmed.endsWith('/chat/completions')) return trimmed;
  return `${trimmed}/chat/completions`;
}

export async function callChatCompletions({ baseUrl, apiKey, model, messages, temperature = 0.5, maxTokens = 1200 }) {
  const url = buildCompletionsUrl(baseUrl);
  const headers = { 'Content-Type': 'application/json' };
  if (apiKey && apiKey.trim()) {
    headers.Authorization = `Bearer ${apiKey.trim()}`;
  }

  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: model || 'deepseek-chat',
        messages,
        temperature,
        max_tokens: maxTokens,
      }),
      signal: AbortSignal.timeout(45000),
    });
  } catch (err) {
    throw new Error(`无法连接到 AI 接口（${url}）：${err.message}`);
  }

  const rawText = await res.text();
  if (!res.ok) {
    if (res.status === 401 || res.status === 403) {
      throw new Error('API Key 无效或无权限，请检查「设置 -> AI 接口配置」。');
    }
    if (res.status === 404) {
      throw new Error('AI 接口地址或模型名称不正确（404），请确认 Base URL（通常以 /v1 结尾）和模型名。');
    }
    if (res.status === 429) {
      throw new Error('AI 接口触发频率限制或余额不足（429），请稍后重试。');
    }
    throw new Error(`AI 接口返回异常（HTTP ${res.status}）：${rawText.slice(0, 220)}`);
  }

  let data;
  try {
    data = JSON.parse(rawText);
  } catch {
    throw new Error('AI 接口返回的不是有效的 JSON 格式。');
  }

  const content = data?.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error('AI 接口返回内容为空。');
  }
  return String(content).trim();
}

export async function testAiConnection({ baseUrl, apiKey, model }) {
  if (!baseUrl || !baseUrl.trim()) {
    throw new Error('请填写接口地址（Base URL）');
  }
  if (!apiKey?.trim() && !isLocalEndpoint(baseUrl)) {
    throw new Error('请填写 API Key（本地 Ollama 地址可留空）');
  }
  const t0 = Date.now();
  const reply = await callChatCompletions({
    baseUrl,
    apiKey,
    model,
    messages: [{ role: 'user', content: '请只回复“连接正常”四个字。' }],
    temperature: 0,
    maxTokens: 24,
  });
  return { ok: true, reply, latencyMs: Date.now() - t0 };
}

function extractJsonFromText(text) {
  const cleaned = String(text || '').trim();
  const fenced = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : cleaned;
  return JSON.parse(candidate);
}

export function buildWeeklyMetrics(db) {
  const today = getTodayStr();
  const { start, end } = getWeekBounds(today);
  const weekTasks = db.prepare(`
    SELECT * FROM tasks WHERE due_date >= ? AND due_date <= ? ORDER BY due_date ASC, id ASC
  `).all(start, end);

  const total = weekTasks.length;
  const done = weekTasks.filter((t) => t.done === 1).length;
  const rate = total === 0 ? 0 : Math.round((done / total) * 100);
  const p0Pending = weekTasks.filter((t) => t.priority === 'P0' && t.done === 0);
  const goals = db.prepare('SELECT * FROM goals ORDER BY id ASC').all();
  const reading = db.prepare('SELECT * FROM reading ORDER BY is_current DESC, updated_at DESC LIMIT 1').get();

  const byModule = {};
  for (const t of weekTasks) {
    if (!byModule[t.module]) byModule[t.module] = { total: 0, done: 0 };
    byModule[t.module].total += 1;
    if (t.done === 1) byModule[t.module].done += 1;
  }

  return { today, start, end, weekTasks, total, done, rate, p0Pending, goals, reading, byModule };
}

function generateLocalFallbackReview(metrics) {
  const { total, done, rate, p0Pending, goals, reading } = metrics;

  if (total === 0) {
    return {
      highlight: '本周暂未录入任务，你的历史数据与本地知识库保持完好。',
      issue: '当前本周任务列表为空，尚未形成可执行焦点，建议先添加 1~3 条最想推进的小任务。',
      advice: '可先确定一个本周重点方向（如科研或阅读），点击“快速添加任务”启动记录；配置 AI API Key 后即可开启深度大模型复盘。',
    };
  }

  const topGoal = [...goals].sort((a, b) => b.week_pct - a.week_pct)[0];
  const lowGoal = [...goals].sort((a, b) => a.week_pct - b.week_pct)[0];

  const highlight = `本周已完成 ${done}/${total} 项任务（执行率 ${rate}%）${topGoal ? `，其中「${topGoal.module_name}」周目标推进最快（${topGoal.week_pct}%）` : ''}${reading ? `，当前书籍《${reading.title}》进度已达 ${reading.progress}%` : ''}。`;

  const issue = p0Pending.length > 0
    ? `目前仍有 ${p0Pending.length} 项 P0 高优任务待推进（如「${p0Pending[0].title}」），建议集中整块时间优先清空。`
    : (lowGoal && lowGoal.week_pct < 50
      ? `P0 任务已清空，但「${lowGoal.module_name}」模块进度偏低（${lowGoal.week_pct}%），容易在忙碌周被忽略。`
      : '整体执行节奏均衡，注意保持日常作息与本地快照备份习惯。');

  const advice = rate >= 80
    ? '本周完成度很高，下周可以适当提升科研或阅读任务的深度，并把已完成的资料及时沉淀到知识库。'
    : '建议明天早上先专注 45 分钟拿下最关键的一项未完成任务，把大目标拆成 20~40 分钟可执行的小步骤。';

  return { highlight, issue, advice };
}

export async function generateWeeklyReview(db) {
  const settings = getSettingsMap(db);
  const metrics = buildWeeklyMetrics(db);
  const weekLabel = `${metrics.start} ~ ${metrics.end}`;
  const nowIso = new Date().toISOString();

  let result;
  let isAi = 0;
  let modelLabel = '本地统计引擎（未配置 AI Key）';

  if (isAiConfigured(settings)) {
    const contextText = [
      `统计周期：${weekLabel}（今日 ${metrics.today}）`,
      `本周任务：共 ${metrics.total} 项，已完成 ${metrics.done} 项，执行率 ${metrics.rate}%，待完成 P0 有 ${metrics.p0Pending.length} 项。`,
      `任务明细：`,
      ...(metrics.weekTasks.length
        ? metrics.weekTasks.map((t) => `- [${t.done ? '已完成' : '待完成'}] (${t.priority}/${t.module}/${t.due_date}) ${t.title}`)
        : ['- 本周暂无任务']),
      `方向进度：`,
      ...metrics.goals.map((g) => `- ${g.module_name}：周目标「${g.week_goal}」${g.week_pct}%；阶段目标「${g.stage_goal}」${g.stage_pct}%`),
      metrics.reading ? `当前阅读：《${metrics.reading.title}》进度 ${metrics.reading.progress}%，累计 ${metrics.reading.minutes} 分钟。` : '',
    ].join('\n');

    const raw = await callChatCompletions({
      baseUrl: settings.ai_base_url,
      apiKey: settings.ai_api_key,
      model: settings.ai_model,
      messages: [
        {
          role: 'system',
          content: '你是用户的个人长期成长与科研复盘教练。请严格基于提供的真实数据做中文复盘，绝对不要在任务总数为 0 时说“任务已完成”。请只输出严格 JSON：{"highlight":"本周亮点(45-70字)","issue":"当前问题(45-70字)","advice":"下周建议(45-70字)"}',
        },
        { role: 'user', content: contextText },
      ],
      temperature: 0.4,
      maxTokens: 500,
    });

    try {
      const parsed = extractJsonFromText(raw);
      result = {
        highlight: String(parsed.highlight || '').trim() || '已完成 AI 复盘分析。',
        issue: String(parsed.issue || '').trim() || '暂未发现明显积压问题。',
        advice: String(parsed.advice || '').trim() || '保持稳健节奏推进核心方向。',
      };
    } catch {
      result = {
        highlight: raw.slice(0, 120),
        issue: 'AI 返回了非标准 JSON，已展示原文首段。',
        advice: '可点击“进入对话”进行更深入的交互式复盘。',
      };
    }
    isAi = 1;
    modelLabel = settings.ai_model || 'AI';
  } else {
    result = generateLocalFallbackReview(metrics);
  }

  const info = db.prepare(`
    INSERT INTO ai_reviews (week_label, model, highlight, issue, advice, is_ai, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(weekLabel, modelLabel, result.highlight, result.issue, result.advice, isAi, nowIso);

  return db.prepare('SELECT * FROM ai_reviews WHERE id = ?').get(info.lastInsertRowid);
}

export async function breakdownTasksWithAi(db, promptText, targetDate = getTodayStr()) {
  const settings = getSettingsMap(db);
  if (!isAiConfigured(settings)) {
    const err = new Error('尚未配置 AI API Key。请点击右上角「设置」填写接口地址和 Key（或填本地 Ollama 地址）后再使用 AI 任务拆解。');
    err.needsConfig = true;
    throw err;
  }

  const goals = db.prepare('SELECT module, module_name, week_goal, stage_goal FROM goals').all();
  const goalCtx = goals.map((g) => `- ${g.module} (${g.module_name}): 周目标「${g.week_goal}」`).join('\n');

  const raw = await callChatCompletions({
    baseUrl: settings.ai_base_url,
    apiKey: settings.ai_api_key,
    model: settings.ai_model,
    messages: [
      {
        role: 'system',
        content: `你是高效的 GTD 任务拆解助手。根据用户的目标与请求，拆解出 3 到 4 条具体、可在 30-90 分钟内执行的子任务。module 只能是 temp(临时任务) / research(学习) / reading(语言) / fitness(工作) / finance(其他事项) 之一，priority 只能是 P0 / P1 / P2 之一，due_date 默认使用 ${targetDate}。请只输出严格 JSON 数组：[{"title":"...","module":"research","priority":"P1","due_date":"${targetDate}"}]`,
      },
      {
        role: 'user',
        content: `当前方向目标：\n${goalCtx}\n\n用户需求：${promptText}`,
      },
    ],
    temperature: 0.4,
    maxTokens: 700,
  });

  const parsed = extractJsonFromText(raw);
  if (!Array.isArray(parsed)) {
    throw new Error('AI 未返回标准任务列表，请重试。');
  }
  const allowedModules = new Set(['temp', 'research', 'reading', 'fitness', 'finance']);
  const allowedPriority = new Set(['P0', 'P1', 'P2']);

  return parsed.slice(0, 6).map((item) => ({
    title: String(item.title || '').trim(),
    module: allowedModules.has(item.module) ? item.module : 'research',
    priority: allowedPriority.has(item.priority) ? item.priority : 'P1',
    due_date: /^\d{4}-\d{2}-\d{2}$/.test(String(item.due_date || '')) ? item.due_date : targetDate,
  })).filter((x) => x.title);
}

export async function summarizeFileWithAi(db, dataDir, fileId) {
  const settings = getSettingsMap(db);
  if (!isAiConfigured(settings)) {
    const err = new Error('尚未配置 AI API Key。请点击右上角「设置」填写接口地址和 Key 后再提取文件摘要。');
    err.needsConfig = true;
    throw err;
  }

  const file = db.prepare('SELECT * FROM files WHERE id = ?').get(fileId);
  if (!file) throw new Error('文件不存在');

  const extracted = await extractFullTextForFile(db, dataDir, file);
  const content = (extracted.text || file.extracted_text || '').trim();

  const userPrompt = content
    ? `文件名：${file.original_name}（分类：${file.module}，提取字数：${content.length}）\n以下是该文件的正文片段：\n\n${content.slice(0, 12000)}\n\n请用中文提炼 3-4 条结构化核心要点，并给出 1 条可落地的后续行动建议。`
    : `文件名：${file.original_name}（类型：${file.category}，所属模块：${file.module}，大小：${file.size_bytes} 字节）。当前未能从该文件自动提取到纯文本（可能是扫描版图片 PDF 或不支持的二进制格式）。请简短说明，并建议用户如何在右侧摘录框补充关键内容。`;

  const summary = await callChatCompletions({
    baseUrl: settings.ai_base_url,
    apiKey: settings.ai_api_key,
    model: settings.ai_model,
    messages: [
      { role: 'system', content: '你是严谨的个人知识库文献助理，输出清晰精炼的中文摘要。' },
      { role: 'user', content: userPrompt },
    ],
    temperature: 0.3,
    maxTokens: 600,
  });

  db.prepare('UPDATE files SET ai_summary = ? WHERE id = ?').run(summary, fileId);
  return db.prepare('SELECT * FROM files WHERE id = ?').get(fileId);
}

export async function chatWithAi(db, dataDir, userMessage, history = [], sources = { tasks: true, notes: true, files: true }) {
  const settings = getSettingsMap(db);
  if (!isAiConfigured(settings)) {
    const err = new Error('尚未配置 AI API Key。请先点击右上角「设置」配置你的模型接口（支持 DeepSeek、通义千问、Kimi、Gemini 或本地 Ollama）。');
    err.needsConfig = true;
    throw err;
  }

  const useTasks = sources?.tasks !== false;
  const useNotes = sources?.notes !== false;
  const useFiles = sources?.files !== false;
  const qTokens = Array.from(new Set(String(userMessage || '').toLowerCase().match(/[\u4e00-\u9fa5]{2,}|[a-z0-9_]{2,}/g) || []));

  const metrics = buildWeeklyMetrics(db);
  const allFiles = useFiles
    ? db.prepare("SELECT original_name, module, ai_summary, notes, substr(extracted_text, 1, 600) AS snippet FROM files WHERE COALESCE(deleted_at,'') = '' ORDER BY id DESC LIMIT 30").all()
    : [];
  const allNotes = useNotes
    ? db.prepare('SELECT folder, title, substr(content, 1, 800) AS snippet FROM notes ORDER BY updated_at DESC LIMIT 30').all()
    : [];

  // Keyword-boosted RAG ranking (#25)
  const scoreText = (txt) => {
    if (!qTokens.length) return 0;
    const low = String(txt || '').toLowerCase();
    return qTokens.reduce((s, tk) => s + (low.includes(tk) ? 2 : 0), 0);
  };
  const topFiles = allFiles
    .map((f) => ({ ...f, _s: scoreText(`${f.original_name} ${f.ai_summary} ${f.notes} ${f.snippet}`) }))
    .sort((a, b) => b._s - a._s)
    .slice(0, 6);
  const topNotes = allNotes
    .map((n) => ({ ...n, _s: scoreText(`${n.title} ${n.folder} ${n.snippet}`) }))
    .sort((a, b) => b._s - a._s)
    .slice(0, 6);

  let currentBookExcerpt = '';
  if (metrics.reading?.file_id && dataDir) {
    try {
      const bookFile = db.prepare('SELECT * FROM files WHERE id = ?').get(metrics.reading.file_id);
      const ext = await extractFullTextForFile(db, dataDir, bookFile);
      if (ext.text) {
        const start = Math.max(0, Math.floor(ext.text.length * (metrics.reading.last_scroll_ratio || 0)) - 400);
        currentBookExcerpt = ext.text.slice(start, start + 2200);
      }
    } catch {
      currentBookExcerpt = '';
    }
  }

  const workspaceContext = [
    `今天是 ${metrics.today}，本周范围 ${metrics.start} ~ ${metrics.end}。`,
    useTasks ? `本周任务完成情况：${metrics.done}/${metrics.total}（${metrics.rate}%）。` : '',
    useTasks ? `当前任务列表：\n${metrics.weekTasks.slice(0, 15).map((t) => `- [${t.done ? '✓' : ' '}] (${t.priority}/${t.module}/${t.due_date}) ${t.title}`).join('\n') || '暂无'}` : '',
    useTasks ? `方向目标：\n${metrics.goals.map((g) => `- ${g.module_name}：周目标「${g.week_goal}」，阶段目标「${g.stage_goal}」`).join('\n')}` : '',
    metrics.reading ? `当前正在阅读：《${metrics.reading.title}》（${metrics.reading.author || '未知作者'}）进度 ${metrics.reading.progress}%` : '',
    currentBookExcerpt ? `当前正在阅读书籍的附近正文片段：\n${currentBookExcerpt}` : '',
    topFiles.length ? `相关本地资料库文件（已按关键词检索）：\n${topFiles.map((f) => `- ${f.original_name} (${f.module})${f.ai_summary ? '｜摘要：' + f.ai_summary.slice(0, 160) : f.notes ? '｜备注：' + f.notes.slice(0, 120) : f.snippet ? '｜片段：' + f.snippet.slice(0, 160) : ''}`).join('\n')}` : '',
    topNotes.length ? `相关知识库笔记（已按关键词检索）：\n${topNotes.map((n) => `- [${n.folder}] ${n.title}：${String(n.snippet || '').replace(/\s+/g, ' ').slice(0, 220)}`).join('\n')}` : '',
  ].filter(Boolean).join('\n\n');

  const sanitizedHistory = Array.isArray(history)
    ? history.slice(-8).map((m) => ({
        role: m.role === 'user' ? 'user' : 'assistant',
        content: String(m.text || m.content || '').slice(0, 2000),
      }))
    : [];

  const reply = await callChatCompletions({
    baseUrl: settings.ai_base_url,
    apiKey: settings.ai_api_key,
    model: settings.ai_model,
    messages: [
      {
        role: 'system',
        content: `你是 MossDesk 本地工作台内置的个人 AI 助理。以下是用户电脑本地工作台的实时上下文数据，请结合这些真实数据给出精准、简洁、务实的中文回答：\n\n${workspaceContext}`,
      },
      ...sanitizedHistory,
      { role: 'user', content: String(userMessage || '').trim() },
    ],
    temperature: 0.5,
    maxTokens: 1200,
  });

  return { reply, model: settings.ai_model || 'AI' };
}

export async function chatWithBookAi(db, dataDir, bookId, payload = {}) {
  const settings = getSettingsMap(db);
  if (!isAiConfigured(settings)) {
    const err = new Error('尚未配置 AI 接口和 API Key。点击下方按钮去「设置 → AI 接口配置」填好 Key（或连本机 Ollama）即可边读边问。');
    err.needsConfig = true;
    throw err;
  }

  const book = db.prepare('SELECT * FROM reading WHERE id = ?').get(bookId);
  if (!book) throw new Error('书籍不存在');

  const question = String(payload.message || '').trim();
  if (!question) throw new Error('请输入你想问 AI 的问题');

  const selectedQuote = String(payload.quote || '').trim();
  const imageData = typeof payload.image_data === 'string' && payload.image_data.startsWith('data:image/')
    ? payload.image_data.slice(0, 4 * 1024 * 1024)
    : '';
  const scrollRatio = payload.scroll_ratio !== undefined ? Number(payload.scroll_ratio) : (book.last_scroll_ratio || 0);
  const progress = payload.progress !== undefined ? Math.round(Number(payload.progress)) : Math.round(scrollRatio * 100);
  const headingTitle = String(payload.heading_title || '').trim();

  const file = book.file_id ? db.prepare('SELECT * FROM files WHERE id = ?').get(book.file_id) : null;
  const extracted = await extractFullTextForFile(db, dataDir, file);
  const bookNotes = db.prepare('SELECT * FROM book_notes WHERE book_id = ? ORDER BY created_at DESC LIMIT 6').all(bookId);
  const historyRows = db.prepare('SELECT role, content FROM book_ai_messages WHERE book_id = ? ORDER BY id DESC LIMIT 10').all(bookId).reverse();

  const { contextText, citations, meta } = await buildBookContextSliceAsync({
    book,
    fileId: book.file_id,
    dataDir,
    aiSettings: settings,
    fullText: extracted.text,
    scrollRatio,
    selectedQuote,
    question,
    headingTitle,
    bookNotes,
  });

  const userTextForModel = selectedQuote
    ? `针对书中这段内容：\n「${selectedQuote.slice(0, 600)}」\n\n我的问题是：${question}`
    : question;

  const userMessageForModel = imageData
    ? {
        role: 'user',
        content: [
          {
            type: 'text',
            text: `${userTextForModel}\n（附带了用户从书页直接框选截取的公式/图表原图，请结合图片细节准确解答；如果包含数学公式，请给出标准 LaTeX 格式）`,
          },
          {
            type: 'image_url',
            image_url: { url: imageData },
          },
        ],
      }
    : { role: 'user', content: userTextForModel };

  let reply;
  try {
    reply = await callChatCompletions({
      baseUrl: settings.ai_base_url,
      apiKey: settings.ai_api_key,
      model: settings.ai_model,
      messages: [
        {
          role: 'system',
          content: [
            '你是 MossDesk 内置的专属「AI 伴读导师」。用户正在一边阅读书籍一边向你提问。',
            '要求：',
            '1. 严格结合下面提供的书籍真实正文片段、用户划词内容、框选截图与当前阅读位置作答，不要编造书中未出现的情节或公式；如果提供的片段里确实不包含该细节，请坦诚说明并给出通用的背景解释。',
            '2. 回答清晰、有启发、直接切中要点；涉及数学/物理/算法公式时，请使用标准 LaTeX 语法（行内 `$...$`，块级 `$$...$$`），客户端会自动渲染。',
            '3. 当你引用下方带有 `[出处: ...]` 标记的书籍片段时，请在对应句子末尾附上 `[[📍 出处名]]`（例如 `[[📍 第 12 页 · 40%]]`），客户端会将其渲染成可一键跳转回原文的溯源锚点。',
            '',
            contextText,
          ].join('\n'),
        },
        ...historyRows.map((h) => ({
          role: h.role === 'user' ? 'user' : 'assistant',
          content: String(h.content || '').slice(0, 1800),
        })),
        userMessageForModel,
      ],
      temperature: 0.45,
      maxTokens: 1400,
    });
  } catch (err) {
    if (imageData && /image|vision|multimodal|400|422|content/i.test(err.message || '')) {
      throw new Error(`当前配置的模型（${settings.ai_model || '未知'}）可能不支持图片识图输入，请在右上角设置中切换支持多模态视觉的模型（如 GPT-4o / Gemini / Qwen-VL / Claude）。原始错误：${err.message}`);
    }
    throw err;
  }

  const nowIso = new Date().toISOString();
  const modelName = settings.ai_model || 'AI';
  const citationsJson = JSON.stringify(citations || []);

  const uInfo = db.prepare(`
    INSERT INTO book_ai_messages (book_id, role, content, quote, progress, model, image_data, citations_json, created_at)
    VALUES (?, 'user', ?, ?, ?, '', ?, '', ?)
  `).run(bookId, question, selectedQuote.slice(0, 800), progress, imageData, nowIso);

  const aInfo = db.prepare(`
    INSERT INTO book_ai_messages (book_id, role, content, quote, progress, model, image_data, citations_json, created_at)
    VALUES (?, 'assistant', ?, '', ?, ?, '', ?, ?)
  `).run(bookId, reply, progress, modelName, citationsJson, new Date().toISOString());

  return {
    userMessage: db.prepare('SELECT * FROM book_ai_messages WHERE id = ?').get(uInfo.lastInsertRowid),
    aiMessage: db.prepare('SELECT * FROM book_ai_messages WHERE id = ?').get(aInfo.lastInsertRowid),
    citations,
    contextMeta: {
      ...meta,
      sourceKind: extracted.sourceKind,
      pageCount: extracted.pageCount,
      hasImage: Boolean(imageData),
    },
  };
}

/**
 * Feature #14: Academic dictionary lookup (word/selection) & paragraph-level bilingual translation.
 */
export async function translateWithBookAi(db, bookId, payload = {}) {
  const settings = getSettingsMap(db);
  if (!isAiConfigured(settings)) {
    const err = new Error('尚未配置 AI 接口，请先在右上角「设置」中配置 AI API Key 或本地 Ollama 后使用学术翻译与双语对照。');
    err.needsConfig = true;
    throw err;
  }

  const book = db.prepare('SELECT * FROM reading WHERE id = ?').get(bookId);
  const bookTitle = book ? book.title : '当前文档';
  const mode = payload.mode === 'paragraphs' ? 'paragraphs' : 'word';

  if (mode === 'paragraphs') {
    const paragraphs = Array.isArray(payload.paragraphs)
      ? payload.paragraphs.map((p) => String(p || '').trim()).filter((p) => p.length > 0).slice(0, 14)
      : [];
    if (!paragraphs.length) throw new Error('没有可翻译的段落内容');

    const numbered = paragraphs.map((p, i) => `[${i}] ${p.slice(0, 900)}`).join('\n\n');
    const raw = await callChatCompletions({
      baseUrl: settings.ai_base_url,
      apiKey: settings.ai_api_key,
      model: settings.ai_model,
      messages: [
        {
          role: 'system',
          content: `你是严谨的学术与文学双语翻译专家，正在协助用户阅读《${bookTitle}》。请将用户提供的每一段原文精准翻译成自然、专业的中文（若原文已是中文则翻译为地道英文），保留数学公式与专有名词。必须严格输出 JSON 数组，长度与输入段落一致：[{"idx":0,"translation":"..."}]`,
        },
        { role: 'user', content: numbered },
      ],
      temperature: 0.25,
      maxTokens: 2200,
    });

    let pairs = [];
    try {
      const parsed = extractJsonFromText(raw);
      if (Array.isArray(parsed)) {
        pairs = paragraphs.map((orig, i) => {
          const hit = parsed.find((x) => Number(x.idx) === i) || parsed[i];
          return { orig, translated: String(hit?.translation || hit?.zh || '').trim() || '（该段翻译为空）' };
        });
      }
    } catch {
      pairs = paragraphs.map((orig, i) => ({ orig, translated: i === 0 ? raw : '' }));
    }
    return { mode: 'paragraphs', pairs, model: settings.ai_model || 'AI' };
  }

  // mode === 'word' (selection academic dictionary + contextual translation)
  const text = String(payload.text || '').trim().slice(0, 1200);
  if (!text) throw new Error('请先选中需要翻译或查词的文字');
  const context = String(payload.context || '').trim().slice(0, 600);

  const raw = await callChatCompletions({
    baseUrl: settings.ai_base_url,
    apiKey: settings.ai_api_key,
    model: settings.ai_model,
    messages: [
      {
        role: 'system',
        content: `你是嵌入在《${bookTitle}》阅读器中的学术划词词典与翻译助手。如果是单词/术语，给出音标、专业领域释义和语境解释；如果是整句/段落，给出信达雅的中文翻译和关键词拆解。请严格输出 JSON：{"translation":"精准中文翻译/释义","phonetic":"音标或词性（可选，无则空串）","note":"结合本书学科语境的简明补充说明（40-90字）"}`,
      },
      {
        role: 'user',
        content: context ? `选中内容：${text}\n\n所在上下文：${context}` : `选中内容：${text}`,
      },
    ],
    temperature: 0.25,
    maxTokens: 500,
  });

  try {
    const parsed = extractJsonFromText(raw);
    return {
      mode: 'word',
      translation: String(parsed.translation || '').trim() || raw,
      phonetic: String(parsed.phonetic || '').trim(),
      note: String(parsed.note || '').trim(),
      model: settings.ai_model || 'AI',
    };
  } catch {
    return { mode: 'word', translation: raw, phonetic: '', note: '', model: settings.ai_model || 'AI' };
  }
}

/**
 * Feature #19: One-click Chapter Summary Card / Mind Map / Entity Relation Graph (Mermaid).
 */
export async function generateBookStudyCard(db, dataDir, bookId, payload = {}) {
  const settings = getSettingsMap(db);
  if (!isAiConfigured(settings)) {
    const err = new Error('尚未配置 AI 接口，请先在右上角「设置」中配置 AI API Key 或本地 Ollama 后生成章节速览与思维导图。');
    err.needsConfig = true;
    throw err;
  }

  const book = db.prepare('SELECT * FROM reading WHERE id = ?').get(bookId);
  if (!book) throw new Error('书籍不存在');

  const mode = ['summary', 'mindmap', 'relations'].includes(payload.mode) ? payload.mode : 'summary';
  const scrollRatio = payload.scroll_ratio !== undefined ? Number(payload.scroll_ratio) : (book.last_scroll_ratio || 0);
  const headingTitle = String(payload.heading_title || '').trim();

  const file = book.file_id ? db.prepare('SELECT * FROM files WHERE id = ?').get(book.file_id) : null;
  const extracted = await extractFullTextForFile(db, dataDir, file);
  const fullText = extracted.text || '';

  let sliceText = '';
  if (fullText.length > 0) {
    const center = Math.floor(fullText.length * Math.max(0, Math.min(1, scrollRatio)));
    const start = Math.max(0, center - 2400);
    const end = Math.min(fullText.length, center + 4800);
    sliceText = fullText.slice(start, end);
  } else {
    sliceText = book.notes || `《${book.title}》`;
  }

  const prompts = {
    summary: {
      title: `章节速览卡片 · ${headingTitle || book.title}`,
      sys: '你是专业学术精读教练。请基于提供的书籍当前章节正文，生成一份高密度的中文 Markdown「章节速览卡片」，包含：\n1. **一句话核心主旨**\n2. **3~5 条关键要点**\n3. **核心公式 / 关键概念速查表**（如有公式请用标准 LaTeX `$...$`）。',
    },
    mindmap: {
      title: `章节思维导图 · ${headingTitle || book.title}`,
      sys: '你是知识结构化专家。请基于提供的书籍正文，先输出一个标准且绝对无语法错误的 Mermaid `flowchart TD` 思维导图代码块（用 ```mermaid 包裹，节点文字用双引号包裹如 `A["核心主题"] --> B["分支1"]`，节点总数控制在 8~14 个，不要使用圆括号或特殊字符破坏语法），随后用 3 行精炼中文总结逻辑主线。',
    },
    relations: {
      title: `概念 / 人物关系图 · ${headingTitle || book.title}`,
      sys: '你是文本关系图谱分析专家。请提取提供正文中的核心人物或核心概念之间的因果/依赖/对立关系，先输出一个标准且绝对无语法错误的 Mermaid `flowchart LR` 关系图代码块（用 ```mermaid 包裹，节点用双引号如 `A["概念A"] -->|推导| B["概念B"]`，控制在 6~12 个节点），再附一张简洁的 Markdown 关系速查表。',
    },
  };

  const spec = prompts[mode];
  const markdown = await callChatCompletions({
    baseUrl: settings.ai_base_url,
    apiKey: settings.ai_api_key,
    model: settings.ai_model,
    messages: [
      { role: 'system', content: spec.sys },
      {
        role: 'user',
        content: `书名：《${book.title}》（${book.author || '未知'}）\n当前章节：${headingTitle || '当前进度附近'}\n\n正文片段：\n${sliceText}`,
      },
    ],
    temperature: 0.35,
    maxTokens: 1600,
  });

  const mermaidMatch = markdown.match(/```mermaid\s*([\s\S]*?)```/i);
  return {
    mode,
    title: spec.title,
    markdown,
    mermaidCode: mermaidMatch ? mermaidMatch[1].trim() : '',
    model: settings.ai_model || 'AI',
  };
}

/**
 * Online Course AI Teaching Assistant (supports course notes context + video frame screenshot).
 */
export async function chatWithCourseAi(db, courseId, payload = {}) {
  const settings = getSettingsMap(db);
  if (!isAiConfigured(settings)) {
    const err = new Error('尚未配置 AI 接口和 API Key，请先在右上角「设置」中配置后使用课程 AI 助教。');
    err.needsConfig = true;
    throw err;
  }

  const course = db.prepare('SELECT * FROM courses WHERE id = ?').get(courseId);
  if (!course) throw new Error('课程不存在');

  const question = String(payload.message || '').trim();
  if (!question) throw new Error('请输入你想问 AI 助教的问题');

  const episodeTitle = String(payload.episode_title || '').trim();
  const timestampLabel = String(payload.timestamp_label || '').trim();
  const imageData = typeof payload.image_data === 'string' && payload.image_data.startsWith('data:image/')
    ? payload.image_data.slice(0, 4 * 1024 * 1024)
    : '';
  const recentNotes = db.prepare('SELECT timestamp_label, content, tag FROM course_notes WHERE course_id = ? ORDER BY id DESC LIMIT 10').all(courseId);
  const history = Array.isArray(payload.history)
    ? payload.history.slice(-8).map((m) => ({
        role: m.role === 'user' ? 'user' : 'assistant',
        content: String(m.content || '').slice(0, 1500),
      }))
    : [];

  const ctx = [
    `当前学习课程：《${course.title}》`,
    course.instructor ? `讲师 / UP主：${course.instructor}` : '',
    `来源平台：${course.platform} · 分类：${course.category}`,
    episodeTitle ? `当前小节：${episodeTitle}` : '',
    timestampLabel ? `当前播放时间点：${timestampLabel}` : '',
    course.notes ? `课程简介：${course.notes.slice(0, 600)}` : '',
    recentNotes.length
      ? `用户已记下的课程时间戳笔记：\n${recentNotes.map((n) => `- [${n.timestamp_label}] (${n.tag}) ${n.content.slice(0, 150)}`).join('\n')}`
      : '',
  ].filter(Boolean).join('\n');

  const userMsg = imageData
    ? {
        role: 'user',
        content: [
          { type: 'text', text: `${question}\n（附带了当前课程视频帧截图，请结合板书/PPT/公式内容详细解答；公式请使用标准 LaTeX）` },
          { type: 'image_url', image_url: { url: imageData } },
        ],
      }
    : { role: 'user', content: question };

  const reply = await callChatCompletions({
    baseUrl: settings.ai_base_url,
    apiKey: settings.ai_api_key,
    model: settings.ai_model,
    messages: [
      {
        role: 'system',
        content: `你是 MossDesk 在线课程模块的专属「AI 助教」。请结合当前课程信息、用户笔记与视频截图，用清晰、启发式的中文解答问题；涉及数学或代码公式请使用标准 LaTeX（\`$...$\` / \`$$...$$\`）和 Markdown 代码块。\n\n${ctx}`,
      },
      ...history,
      userMsg,
    ],
    temperature: 0.45,
    maxTokens: 1400,
  });

  // Persist course AI chat history in SQLite
  const nowIso = new Date().toISOString();
  const modelName = settings.ai_model || 'AI';
  const epIdx = Math.max(1, Number(payload.ep_index || 1));
  const uInfo = db.prepare(`
    INSERT INTO course_ai_messages (course_id, role, content, image_data, ep_index, timestamp_label, model, created_at)
    VALUES (?, 'user', ?, ?, ?, ?, '', ?)
  `).run(courseId, question, imageData, epIdx, timestampLabel, nowIso);
  const aInfo = db.prepare(`
    INSERT INTO course_ai_messages (course_id, role, content, image_data, ep_index, timestamp_label, model, created_at)
    VALUES (?, 'assistant', ?, '', ?, ?, ?, ?)
  `).run(courseId, reply, epIdx, timestampLabel, modelName, new Date().toISOString());

  return {
    reply,
    model: modelName,
    userMessage: db.prepare('SELECT * FROM course_ai_messages WHERE id = ?').get(uInfo.lastInsertRowid),
    aiMessage: db.prepare('SELECT * FROM course_ai_messages WHERE id = ?').get(aInfo.lastInsertRowid),
  };
}

function fmtSec(sec = 0) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

function parseSrtTimeToSec(str = '') {
  const clean = String(str || '').trim().replace(',', '.');
  const parts = clean.split(':').map((x) => Number(x));
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return Number(clean) || 0;
}

/**
 * Parse .srt / .vtt / plain subtitle text into structured cues [{ start, end, text }].
 */
export function parseSubtitleText(rawText = '') {
  const text = String(rawText || '').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').trim();
  if (!text) return [];
  const cues = [];
  const blocks = text.split(/\n{2,}/);
  for (const blk of blocks) {
    const lines = blk.split('\n').map((l) => l.trim()).filter(Boolean);
    if (!lines.length) continue;
    if (/^WEBVTT/i.test(lines[0]) || /^NOTE\b/i.test(lines[0])) continue;
    const timeIdx = lines.findIndex((l) => l.includes('-->'));
    if (timeIdx >= 0) {
      const [sRaw, eRaw] = lines[timeIdx].split('-->').map((s) => s.trim().split(/\s+/)[0]);
      const start = parseSrtTimeToSec(sRaw);
      const end = parseSrtTimeToSec(eRaw);
      const body = lines.slice(timeIdx + 1).join(' ').replace(/<[^>]+>/g, '').trim();
      if (body) cues.push({ start: Math.round(start * 10) / 10, end: Math.round(end * 10) / 10, text: body });
    }
  }
  return cues;
}

/**
 * Local cross-episode retrieval across subtitles, notes & episode titles (Feature 12).
 */
export function searchCourseKnowledge(db, courseId, query = '', limit = 8) {
  const q = String(query || '').trim().toLowerCase();
  const terms = Array.from(new Set(q.split(/[\s,，。？！?!、;；:：()（）]+/).filter((t) => t.length >= 1)));
  // Also extract 2-gram Chinese chunks for CJK queries without spaces
  const cjk = q.replace(/[^\u4e00-\u9fa5]/g, '');
  for (let i = 0; i < cjk.length - 1; i++) {
    terms.push(cjk.slice(i, i + 2));
  }
  const uniqTerms = Array.from(new Set(terms)).filter(Boolean);

  const hits = [];
  const scoreText = (str) => {
    const low = String(str || '').toLowerCase();
    if (!low) return 0;
    let sc = 0;
    if (q && low.includes(q)) sc += 8;
    for (const t of uniqTerms) {
      if (low.includes(t)) sc += t.length >= 2 ? 2.5 : 1;
    }
    return sc;
  };

  // 1. Search course_notes
  const notes = db.prepare('SELECT ep_index, timestamp_sec, timestamp_label, content, tag FROM course_notes WHERE course_id = ?').all(courseId);
  for (const n of notes) {
    const sc = scoreText(`${n.tag} ${n.content}`);
    if (sc > 0) {
      hits.push({
        ep_index: n.ep_index || 1,
        timestamp_sec: n.timestamp_sec || 0,
        timestamp_label: n.timestamp_label || fmtSec(n.timestamp_sec || 0),
        source: '笔记',
        snippet: n.content.slice(0, 140),
        score: sc + 1.5,
      });
    }
  }

  // 2. Search course_subtitles (group nearby cues into readable ~3-cue snippets)
  const subs = db.prepare('SELECT ep_index, cues_json FROM course_subtitles WHERE course_id = ?').all(courseId);
  for (const s of subs) {
    let cues = [];
    try { cues = JSON.parse(s.cues_json || '[]'); } catch { cues = []; }
    for (let i = 0; i < cues.length; i++) {
      const c = cues[i];
      const sc = scoreText(c.text);
      if (sc > 0) {
        const merged = cues.slice(Math.max(0, i - 1), Math.min(cues.length, i + 2)).map((x) => x.text).join(' ');
        hits.push({
          ep_index: s.ep_index || 1,
          timestamp_sec: Math.floor(c.start || 0),
          timestamp_label: fmtSec(c.start || 0),
          source: '字幕',
          snippet: merged.slice(0, 160),
          score: sc,
        });
        i += 2; // avoid duplicate adjacent hits
      }
    }
  }

  // 3. Search episode titles & segments
  const eps = db.prepare('SELECT ep_index, title, segments_json FROM course_episodes WHERE course_id = ?').all(courseId);
  for (const ep of eps) {
    const sc = scoreText(ep.title);
    if (sc > 0) {
      hits.push({
        ep_index: ep.ep_index || 1,
        timestamp_sec: 0,
        timestamp_label: '00:00',
        source: '目录',
        snippet: `第 ${ep.ep_index} 集：${ep.title}`,
        score: sc + 1,
      });
    }
    if (ep.segments_json) {
      try {
        const segs = JSON.parse(ep.segments_json);
        for (const seg of segs) {
          const ssc = scoreText(`${seg.label} ${seg.summary || ''}`);
          if (ssc > 0) {
            hits.push({
              ep_index: ep.ep_index || 1,
              timestamp_sec: Number(seg.time_sec) || 0,
              timestamp_label: fmtSec(seg.time_sec || 0),
              source: '分段',
              snippet: `${seg.label}${seg.summary ? `：${seg.summary}` : ''}`,
              score: ssc + 1.2,
            });
          }
        }
      } catch { /* ignore */ }
    }
  }

  hits.sort((a, b) => b.score - a.score);
  return hits.slice(0, limit);
}

/**
 * Unified Course AI Learning Suite (Features 7, 8, 9, 10, 11, 12, 13).
 * mode: 'mindmap' | 'ocr_latex' | 'quiz' | 'segments' | 'reexplain' | 'cross_search' | 'study_guide'
 */
export async function runCourseAiTool(db, courseId, payload = {}) {
  const mode = String(payload.mode || 'mindmap');
  const epIndex = Math.max(1, Number(payload.ep_index || 1));
  const currentSec = Math.max(0, Number(payload.current_sec || 0));
  const durationSec = Math.max(0, Number(payload.duration_sec || 0));
  const query = String(payload.query || '').trim();
  const imageData = typeof payload.image_data === 'string' && payload.image_data.startsWith('data:image/')
    ? payload.image_data.slice(0, 4 * 1024 * 1024)
    : '';

  const course = db.prepare('SELECT * FROM courses WHERE id = ?').get(courseId);
  if (!course) throw new Error('课程不存在');

  // Allow local cross_search citations even before AI check
  if (mode === 'cross_search') {
    const localHits = searchCourseKnowledge(db, courseId, query, 8);
    const settings = getSettingsMap(db);
    if (!isAiConfigured(settings)) {
      return {
        mode,
        citations: localHits,
        markdown: localHits.length
          ? `已在本课程的笔记、字幕与目录中找到 **${localHits.length}** 处相关片段（点击下方定位卡片可直接跳转集数与秒数）。配置 AI Key 后可由 AI 自动综合解答。`
          : `未在当前课程的笔记、字幕或目录中找到与「${query}」匹配的片段。可先导入本集字幕或记录几条笔记。`,
        model: '本地索引',
      };
    }
    const ctxHits = localHits.length
      ? localHits.map((h, i) => `[${i + 1}] [P${h.ep_index} · ${h.timestamp_label}] (${h.source}) ${h.snippet}`).join('\n')
      : '（暂未检索到精确匹配字幕或笔记，请结合课程主题给出学习指引）';
    const reply = await callChatCompletions({
      baseUrl: settings.ai_base_url,
      apiKey: settings.ai_api_key,
      model: settings.ai_model,
      messages: [
        {
          role: 'system',
          content: `你是 MossDesk 课程跨集检索导师。请基于下方从整门课《${course.title}》检索出的字幕/笔记/目录片段回答用户问题，明确指出知识点出现在哪一集、哪个时间点（如 P${epIndex} · 12:30），并使用标准 Markdown 与 LaTeX。\n\n检索片段：\n${ctxHits}`,
        },
        { role: 'user', content: query || '请总结这门课的核心知识点分布' },
      ],
      temperature: 0.35,
      maxTokens: 1200,
    });
    return { mode, citations: localHits, markdown: reply, model: settings.ai_model || 'AI' };
  }

  const settings = getSettingsMap(db);
  if (!isAiConfigured(settings)) {
    const err = new Error('尚未配置 AI 接口和 API Key，请先在右上角「设置」中配置后再使用课程 AI 工具。');
    err.needsConfig = true;
    throw err;
  }

  const episodes = db.prepare('SELECT * FROM course_episodes WHERE course_id = ? ORDER BY ep_index ASC').all(courseId);
  const activeEp = episodes.find((e) => e.ep_index === epIndex) || episodes[0] || null;
  const allNotes = db.prepare('SELECT ep_index, timestamp_sec, timestamp_label, content, tag FROM course_notes WHERE course_id = ? ORDER BY ep_index ASC, timestamp_sec ASC').all(courseId);
  const epNotes = allNotes.filter((n) => (n.ep_index || 1) === epIndex);
  const subRow = db.prepare('SELECT cues_json, raw_text FROM course_subtitles WHERE course_id = ? AND ep_index = ? ORDER BY id DESC LIMIT 1').get(courseId, epIndex);
  let cues = [];
  if (subRow?.cues_json) {
    try { cues = JSON.parse(subRow.cues_json); } catch { cues = []; }
  }

  const formatCuesSlice = (list, maxChars = 6500) => {
    const out = [];
    let len = 0;
    for (const c of list) {
      const line = `[${fmtSec(c.start)}] ${c.text}`;
      if (len + line.length > maxChars) break;
      out.push(line);
      len += line.length + 1;
    }
    return out.join('\n');
  };

  const baseCtx = [
    `课程：《${course.title}》（${course.platform} · ${course.category}）`,
    activeEp ? `当前小节：P${activeEp.ep_index} ${activeEp.title}` : `当前小节：P${epIndex}`,
    durationSec > 0 ? `本集总时长：${fmtSec(durationSec)}（${Math.round(durationSec)} 秒）` : '',
    epNotes.length ? `本集笔记：\n${epNotes.map((n) => `- [${n.timestamp_label}] (${n.tag}) ${n.content}`).join('\n')}` : '',
    cues.length ? `本集带时间戳字幕：\n${formatCuesSlice(cues)}` : (subRow?.raw_text ? `本集字幕文本：\n${subRow.raw_text.slice(0, 5000)}` : ''),
  ].filter(Boolean).join('\n\n');

  // Mode 8: OCR Board / PPT Formula -> LaTeX & Code
  if (mode === 'ocr_latex') {
    if (!imageData) throw new Error('未能获取到视频画面截图，请确保视频已开始加载后再试');
    const reply = await callChatCompletions({
      baseUrl: settings.ai_base_url,
      apiKey: settings.ai_api_key,
      model: settings.ai_model,
      messages: [
        {
          role: 'system',
          content: '你是顶尖的学术板书/PPT OCR 与公式识别专家。请精准识别图片中的数学公式、定理、图表要点或代码。要求：1. 所有公式必须输出标准可渲染的 LaTeX（行内用 `$...$`，独立公式用 `$$...$$`）；2. 如果有代码请用对应语言的 Markdown 代码块；3. 简要补充 1-2 句公式含义解释。',
        },
        {
          role: 'user',
          content: [
            { type: 'text', text: `请识别这张课程画面（《${course.title}》P${epIndex} · ${fmtSec(currentSec)}）中的所有公式、板书或代码，转为清晰的 LaTeX/Markdown 源码：` },
            { type: 'image_url', image_url: { url: imageData } },
          ],
        },
      ],
      temperature: 0.2,
      maxTokens: 1400,
    });
    return { mode, markdown: reply, model: settings.ai_model || 'AI' };
  }

  // Mode 7: Chapter Outline + Mermaid Mindmap
  if (mode === 'mindmap') {
    const reply = await callChatCompletions({
      baseUrl: settings.ai_base_url,
      apiKey: settings.ai_api_key,
      model: settings.ai_model,
      messages: [
        {
          role: 'system',
          content: '你是专业的课程知识架构师。请根据课程字幕、笔记与小节信息，生成：1）一份结构化「章节核心大纲」（用 Markdown 标题与要点，公式用 LaTeX）；2）一个标准 Mermaid 流程图思维导图（必须使用 ```mermaid 和 `flowchart LR` 或 `flowchart TD` 语法，节点文字用双引号包裹避免括号语法报错）。',
        },
        { role: 'user', content: `请为以下课程内容生成章节大纲与 Mermaid 思维导图：\n\n${baseCtx}` },
      ],
      temperature: 0.4,
      maxTokens: 1600,
    });
    const m = reply.match(/```mermaid\s*([\s\S]*?)```/i);
    return {
      mode,
      markdown: reply,
      mermaidCode: m ? m[1].trim() : '',
      model: settings.ai_model || 'AI',
    };
  }

  // Mode 9: Active Recall Quiz (Structured JSON)
  if (mode === 'quiz') {
    const raw = await callChatCompletions({
      baseUrl: settings.ai_base_url,
      apiKey: settings.ai_api_key,
      model: settings.ai_model,
      messages: [
        {
          role: 'system',
          content: '你是严谨的课程随堂测验出题官。请严格只输出 JSON 数组（不要输出多余解释），包含 3 道检验理解的选择题，每项结构：{"question":"题干（可用 $LaTeX$）","options":["A. ...","B. ...","C. ...","D. ..."],"answer":"A","explanation":"简明解析"}。',
        },
        { role: 'user', content: `请围绕以下本节课程内容出 3 道高质量随堂测验题：\n\n${baseCtx}` },
      ],
      temperature: 0.45,
      maxTokens: 1400,
    });
    let questions = [];
    try {
      const jsonMatch = raw.match(/\[[\s\S]*\]/);
      questions = JSON.parse(jsonMatch ? jsonMatch[0] : raw);
      if (!Array.isArray(questions)) questions = [];
    } catch {
      questions = [];
    }
    return { mode, questions, raw, model: settings.ai_model || 'AI' };
  }

  // Mode 10: Timeline Knowledge Segments (Structured JSON + persisted on episode)
  if (mode === 'segments') {
    const raw = await callChatCompletions({
      baseUrl: settings.ai_base_url,
      apiKey: settings.ai_api_key,
      model: settings.ai_model,
      messages: [
        {
          role: 'system',
          content: '你是课程时间轴剪辑师。请根据字幕、笔记与总时长，提炼 4 到 7 个关键知识点分段气泡，严格只输出 JSON 数组，每项格式：{"time_sec": 120, "label": "4-10字核心主题", "summary": "一句话要点"}，按 time_sec 升序排列。',
        },
        { role: 'user', content: `请为这节课生成时间轴知识点分段：\n\n${baseCtx}` },
      ],
      temperature: 0.35,
      maxTokens: 1000,
    });
    let segments = [];
    try {
      const jsonMatch = raw.match(/\[[\s\S]*\]/);
      const parsed = JSON.parse(jsonMatch ? jsonMatch[0] : raw);
      if (Array.isArray(parsed)) {
        segments = parsed
          .map((x) => ({
            time_sec: Math.max(0, Math.round(Number(x.time_sec) || 0)),
            label: String(x.label || '知识点').trim().slice(0, 24),
            summary: String(x.summary || '').trim().slice(0, 120),
          }))
          .sort((a, b) => a.time_sec - b.time_sec);
      }
    } catch {
      segments = [];
    }
    if (activeEp && segments.length > 0) {
      db.prepare('UPDATE course_episodes SET segments_json = ? WHERE id = ?').run(JSON.stringify(segments), activeEp.id);
    }
    return { mode, segments, model: settings.ai_model || 'AI' };
  }

  // Mode 11: "Didn't Understand Here" -> 2-minute subtitle window + frame re-explain
  if (mode === 'reexplain') {
    const winStart = Math.max(0, currentSec - 120);
    const winEnd = currentSec + 30;
    const nearbyCues = cues.filter((c) => c.start >= winStart && c.start <= winEnd);
    const nearbyText = nearbyCues.length
      ? formatCuesSlice(nearbyCues, 3000)
      : '（当前集未导入字幕，请结合视频截帧与课程上下文进行通俗讲解）';

    const promptText = [
      `用户在《${course.title}》P${epIndex} 的 **${fmtSec(currentSec)}** 处点击了「这里没听懂」！`,
      `过去 2 分钟的讲解字幕（${fmtSec(winStart)} - ${fmtSec(winEnd)}）：`,
      nearbyText,
      '',
      '请用最通俗的大白话 + 一个直观的生活/几何类比 + 拆成 3 个小步骤把这里重新讲明白；如果有数学公式请用 LaTeX 写出每一步怎么推出来的。',
    ].join('\n');

    const userMsg = imageData
      ? {
          role: 'user',
          content: [
            { type: 'text', text: promptText },
            { type: 'image_url', image_url: { url: imageData } },
          ],
        }
      : { role: 'user', content: promptText };

    const reply = await callChatCompletions({
      baseUrl: settings.ai_base_url,
      apiKey: settings.ai_api_key,
      model: settings.ai_model,
      messages: [
        { role: 'system', content: '你是极擅长费曼学习法的耐心导师，专门把难懂的网课片段讲成一听就懂的大白话。' },
        userMsg,
      ],
      temperature: 0.5,
      maxTokens: 1400,
    });
    return { mode, markdown: reply, timestamp_label: fmtSec(currentSec), model: settings.ai_model || 'AI' };
  }

  // Mode 13: "3-Minute Pre-Exam Quick Review Guide"
  if (mode === 'study_guide') {
    const allNotesText = allNotes.length
      ? allNotes.map((n) => `- [P${n.ep_index} · ${n.timestamp_label}] (${n.tag}) ${n.content}`).join('\n').slice(0, 7000)
      : '（暂未记录笔记，请结合课程目录与当前字幕生成速览复盘）';
    const epListText = episodes.map((e) => `P${e.ep_index}: ${e.title}`).join('；').slice(0, 2000);
    const reply = await callChatCompletions({
      baseUrl: settings.ai_base_url,
      apiKey: settings.ai_api_key,
      model: settings.ai_model,
      messages: [
        {
          role: 'system',
          content: '你是高效的考前复习教练。请将整门课的笔记、目录与字幕浓缩为一篇「3 分钟考前速览讲稿」，包含：1. 一句话核心主线；2. 核心概念与公式速查表（Markdown 表格 + LaTeX）；3. 高频易错点清单；4. 一段适合朗读/通勤听的 300 字口语化复盘总结。',
        },
        {
          role: 'user',
          content: `课程：《${course.title}》\n分集目录：${epListText}\n全部课程笔记：\n${allNotesText}`,
        },
      ],
      temperature: 0.4,
      maxTokens: 1800,
    });
    return { mode, markdown: reply, model: settings.ai_model || 'AI' };
  }

  throw new Error(`不支持的课程 AI 工具模式: ${mode}`);
}

/**
 * IELTS & CET-4/6 AI Study Engine.
 * mode: 'grade_writing' | 'grade_speaking' | 'analyze_reading' | 'lookup_word' | 'generate_vocab'
 */
export async function runEnglishAi(db, payload = {}) {
  const settings = getSettingsMap(db);
  if (!isAiConfigured(settings)) {
    const err = new Error('尚未配置 AI 接口和 API Key，请先在右上角「设置」中配置后使用英语 AI 精批与导师功能。');
    err.needsConfig = true;
    throw err;
  }

  const mode = String(payload.mode || 'grade_writing');
  const exam = String(payload.exam || 'IELTS Task 2');
  const modelName = settings.ai_model || 'AI';

  if (mode === 'grade_writing') {
    const promptTitle = String(payload.prompt_title || '英语写作练习').trim();
    const promptText = String(payload.prompt_text || '').trim();
    const userText = String(payload.user_text || '').trim();
    if (!userText) throw new Error('请先输入你的英文作文或翻译内容再提交批改');

    const isIelts = /ielts/i.test(exam);
    const rubric = isIelts
      ? '请严格按照雅思官方写作 4 项标准（TR 任务回应、CC 连贯与衔接、LR 词汇丰富度、GRA 语法多样性与准确性）逐项给出 0–9.0 估分与总分（第一行请以 `估分：X.X / 9.0` 开头）。'
      : '请严格按照大学英语四六级（CET-4/6）官方 15 分制及 106.5 分折算标准给出估分（第一行请以 `估分：XX / 15（约 XX / 106.5）` 开头）。';

    const reply = await callChatCompletions({
      baseUrl: settings.ai_base_url,
      apiKey: settings.ai_api_key,
      model: settings.ai_model,
      messages: [
        {
          role: 'system',
          content: `你是拥有 10 年阅卷经验的雅思/四六级官方考官。${rubric}\n输出结构：\n1. **官方维度估分与总评**\n2. **逐句语法/中式表达纠错**（原句 → 修改句 → 原因）\n3. **高分同义替换与亮眼词伙建议**（Markdown 表格）\n4. **高分升格范文**（保留考生核心观点，升格为雅思 7.5+ 或四六级满分表达）。`,
        },
        {
          role: 'user',
          content: `考试类型：${exam}\n题目：${promptText || promptTitle}\n\n考生作答：\n${userText}`,
        },
      ],
      temperature: 0.35,
      maxTokens: 2000,
    });

    const scoreMatch = reply.match(/估分[：:]\s*([^\n\r]+)/);
    const scoreLabel = scoreMatch ? scoreMatch[1].trim().slice(0, 40) : (isIelts ? '6.5 / 9.0' : '11 / 15');
    const wordCount = userText.split(/\s+/).filter(Boolean).length;
    const nowIso = new Date().toISOString();
    const parentId = Number(payload.parent_id || 0);
    const parent = parentId ? db.prepare('SELECT id, draft_no FROM english_essays WHERE id = ?').get(parentId) : null;
    const info = db.prepare(`
      INSERT INTO english_essays (kind, exam, prompt_title, prompt_text, user_text, word_count, score_label, feedback_md, model, created_at, draft_no, parent_id)
      VALUES ('writing', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(exam, promptTitle, promptText, userText, wordCount, scoreLabel, reply, modelName, nowIso, parent ? (parent.draft_no || 1) + 1 : 1, parent ? parent.id : 0);

    const today = nowIso.slice(0, 10);
    db.prepare(`
      INSERT INTO english_study_logs (study_date, words_reviewed, minutes, listening_done, writing_done)
      VALUES (?, 0, 15, 0, 1)
      ON CONFLICT(study_date) DO UPDATE SET writing_done = writing_done + 1, minutes = minutes + 15
    `).run(today);

    return {
      mode,
      essay: db.prepare('SELECT * FROM english_essays WHERE id = ?').get(info.lastInsertRowid),
      markdown: reply,
      model: modelName,
    };
  }

  if (mode === 'parse_syntax') {
    const sentence = String(payload.sentence || '').trim().slice(0, 700);
    if (!sentence) throw new Error('请先选中或输入一个英文长难句');
    const raw = await callChatCompletions({
      baseUrl: settings.ai_base_url,
      apiKey: settings.ai_api_key,
      model: settings.ai_model,
      messages: [
        {
          role: 'system',
          content: '你是英语语法分析专家。把用户给的英文句子按原顺序切分成连续片段（拼接后必须与原句逐字一致），并给每段标注语法成分。role 只能取：subject(主语)、predicate(谓语)、object(宾语)、attributive(定语/定语从句)、adverbial(状语/状语从句)、nonfinite(非谓语结构)、complement(补语/表语)、connective(连接词)、other。严格只输出 JSON：{"segments":[{"text":"...","role":"subject","note":"简短中文说明"}],"backbone":"主干：...","translation":"中文翻译"}。',
        },
        { role: 'user', content: sentence },
      ],
      temperature: 0.1,
      maxTokens: 1200,
    });
    let data = null;
    try {
      const m = raw.match(/\{[\s\S]*\}/);
      data = JSON.parse(m ? m[0] : raw);
    } catch {
      throw new Error('AI 返回的语法拆解格式无法解析，请重试一次');
    }
    if (!Array.isArray(data.segments) || !data.segments.length) throw new Error('AI 未返回有效的成分切分，请重试');
    return { mode, parse: data, model: modelName };
  }

  if (mode === 'ocr_handwriting') {
    const imageData = String(payload.image_data || '');
    if (!/^data:image\//.test(imageData)) throw new Error('请上传一张手写作文的图片');
    let text = '';
    try {
      text = await callChatCompletions({
        baseUrl: settings.ai_base_url,
        apiKey: settings.ai_api_key,
        model: settings.ai_model,
        messages: [
          {
            role: 'system',
            content: '你是手写英文识别专家。请逐字转录图片中的手写英文作文，保留原有拼写错误与语法错误（不要纠正），保持段落换行。只输出转录出的英文正文，不要任何解释。字迹无法辨认处用 [?] 标记。',
          },
          {
            role: 'user',
            content: [
              { type: 'text', text: '请转录这张手写英文作文：' },
              { type: 'image_url', image_url: { url: imageData } },
            ],
          },
        ],
        temperature: 0,
        maxTokens: 1800,
      });
    } catch (err) {
      const e = new Error(`当前模型可能不支持图片识别（需多模态模型，如 gpt-4o / gemini / qwen-vl）：${err.message}`);
      throw e;
    }
    return { mode, text: String(text || '').trim(), model: modelName };
  }

  if (mode === 'speaking_followup') {
    const topic = String(payload.topic || 'daily life').slice(0, 200);
    const part = String(payload.part || 'Part 3').slice(0, 20);
    const maxTurns = Math.max(2, Math.min(8, Number(payload.max_turns || 4)));
    const history = (Array.isArray(payload.history) ? payload.history : []).slice(-16)
      .map((h) => ({ role: h.role === 'candidate' ? 'candidate' : 'examiner', text: String(h.text || '').slice(0, 900) }));
    const answered = history.filter((h) => h.role === 'candidate').length;
    if (answered >= maxTurns) return { mode, done: true, question: '', answered, model: modelName };
    const transcript = history.map((h) => `${h.role === 'examiner' ? 'Examiner' : 'Candidate'}: ${h.text}`).join('\n');
    const question = await callChatCompletions({
      baseUrl: settings.ai_base_url,
      apiKey: settings.ai_api_key,
      model: settings.ai_model,
      messages: [
        {
          role: 'system',
          content: `你是雅思口语真人考官，正在进行 ${part} 对话，话题：${topic}。根据考生上一句回答，追问 1 个自然、有针对性的英文问题（抓住对方提到的具体细节，如原因、对比、假设或影响；难度随轮次递增；${part.includes('3') ? '偏抽象与社会层面讨论' : '贴近个人经历'}）。只输出这一个问题本身，不超过 25 个英文单词，不要点评、不要中文、不要前缀。`,
        },
        { role: 'user', content: transcript || `Begin the discussion about ${topic}.` },
      ],
      temperature: 0.7,
      maxTokens: 120,
    });
    const q = String(question || '').trim().replace(/^Examiner:\s*/i, '').split('\n')[0].slice(0, 300);
    return { mode, done: false, question: q, answered, remaining: maxTurns - answered, model: modelName };
  }

  if (mode === 'grade_speaking') {
    const promptTitle = String(payload.prompt_title || 'IELTS Speaking').trim();
    const promptText = String(payload.prompt_text || '').trim();
    const userText = String(payload.user_text || '').trim();
    if (!userText) throw new Error('请先口述或输入你的英文口语回答');

    const reply = await callChatCompletions({
      baseUrl: settings.ai_base_url,
      apiKey: settings.ai_api_key,
      model: settings.ai_model,
      messages: [
        {
          role: 'system',
          content: '你是资深雅思口语考官。第一行必须以 `口语估分：X.X / 9.0` 开头。请按 FC(流利连贯)、LR(地道词汇)、GRA(语法多样性) 点评考生回答，指出中式表达，并给出 1 段自然口语化的 **Band 7.5+ 母语者地道改写示范** 以及 5 个可直接背诵的加分地道短语（Idiomatic Expressions）。',
        },
        {
          role: 'user',
          content: `口语题卡：${promptTitle}\n问题列表：\n${promptText}\n\n考生回答稿：\n${userText}`,
        },
      ],
      temperature: 0.45,
      maxTokens: 1600,
    });

    const scoreMatch = reply.match(/口语估分[：:]\s*([^\n\r]+)/);
    const scoreLabel = scoreMatch ? scoreMatch[1].trim().slice(0, 40) : '6.5 / 9.0';
    const wordCount = userText.split(/\s+/).filter(Boolean).length;
    const nowIso = new Date().toISOString();
    const info = db.prepare(`
      INSERT INTO english_essays (kind, exam, prompt_title, prompt_text, user_text, word_count, score_label, feedback_md, model, created_at)
      VALUES ('speaking', 'IELTS Speaking', ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(promptTitle, promptText, userText, wordCount, scoreLabel, reply, modelName, nowIso);

    const today = nowIso.slice(0, 10);
    db.prepare(`
      INSERT INTO english_study_logs (study_date, words_reviewed, minutes, listening_done, writing_done)
      VALUES (?, 0, 10, 0, 1)
      ON CONFLICT(study_date) DO UPDATE SET writing_done = writing_done + 1, minutes = minutes + 10
    `).run(today);

    return {
      mode,
      essay: db.prepare('SELECT * FROM english_essays WHERE id = ?').get(info.lastInsertRowid),
      markdown: reply,
      model: modelName,
    };
  }

  if (mode === 'analyze_reading') {
    const passage = String(payload.passage || '').trim();
    if (!passage) throw new Error('请先输入或选择一段英文精读文章');
    const reply = await callChatCompletions({
      baseUrl: settings.ai_base_url,
      apiKey: settings.ai_api_key,
      model: settings.ai_model,
      messages: [
        {
          role: 'system',
          content: '你是顶尖雅思/四六级阅读名师。请对这段英文进行深度精读拆解：\n1. **一句话主旨与逻辑结构**\n2. **核心长难句拆解**（挑出 2-3 句最复杂的长难句，拆出主干、从句/非谓语修饰及精准中文翻译）\n3. **雅思/四六级高频同义替换对照表（Paraphrasing）**（Markdown 表格：原文表达 | 考题常见同义替换 | 中文含义）\n4. **核心考点词汇精讲**。',
        },
        { role: 'user', content: passage.slice(0, 4500) },
      ],
      temperature: 0.35,
      maxTokens: 1800,
    });
    return { mode, markdown: reply, model: modelName };
  }

  if (mode === 'lookup_word') {
    const word = String(payload.word || '').trim();
    const context = String(payload.context || '').trim();
    if (!word) throw new Error('请输入要查询的单词');
    const raw = await callChatCompletions({
      baseUrl: settings.ai_base_url,
      apiKey: settings.ai_api_key,
      model: settings.ai_model,
      messages: [
        {
          role: 'system',
          content: '你是精准的英汉词典与雅思词汇专家。请严格只输出一个 JSON 对象（不要多余说明）：{"word":"原词","phonetic":"/音标/","pos":"词性","meaning":"精准中文释义","synonyms":"2-4个英文同义替换词","example":"地道英文例句","example_cn":"例句中文翻译","mnemonic":"简短词根词缀或联想法助记"}。',
        },
        { role: 'user', content: `单词：${word}${context ? `\n语境：${context.slice(0, 300)}` : ''}` },
      ],
      temperature: 0.2,
      maxTokens: 450,
    });
    let entry = null;
    try {
      const m = raw.match(/\{[\s\S]*\}/);
      entry = JSON.parse(m ? m[0] : raw);
    } catch {
      entry = { word, phonetic: '', pos: '', meaning: raw.slice(0, 200), synonyms: '', example: '', example_cn: '', mnemonic: '' };
    }
    return { mode, entry, model: modelName };
  }

  if (mode === 'generate_vocab') {
    const topic = String(payload.topic || '人工智能与教育').trim();
    const targetExam = String(payload.exam || 'IELTS').toUpperCase();
    const raw = await callChatCompletions({
      baseUrl: settings.ai_base_url,
      apiKey: settings.ai_api_key,
      model: settings.ai_model,
      messages: [
        {
          role: 'system',
          content: `你是雅思/四六级词汇编纂专家。请围绕主题生成 8 个高质量、真题高频的 ${targetExam} 核心词汇，严格只输出 JSON 数组：[{"word":"...","phonetic":"/.../","pos":"v./n./adj.","meaning":"中文释义","example":"地道真题例句","example_cn":"例句翻译","synonyms":"英文同义替换词","mnemonic":"词根助记"}]。`,
        },
        { role: 'user', content: `考试目标：${targetExam}，话题主题：${topic}` },
      ],
      temperature: 0.5,
      maxTokens: 1800,
    });
    let list = [];
    try {
      const m = raw.match(/\[[\s\S]*\]/);
      list = JSON.parse(m ? m[0] : raw);
      if (!Array.isArray(list)) list = [];
    } catch {
      list = [];
    }
    const today = new Date().toISOString().slice(0, 10);
    const nowIso = new Date().toISOString();
    const ins = db.prepare(`
      INSERT OR IGNORE INTO english_vocab
        (word, phonetic, pos, meaning, exam, topic, example, example_cn, synonyms, mnemonic, status, reps, interval_days, ease_factor, next_review_date, lapses, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', 0, 0, 2.5, ?, 0, ?)
    `);
    let added = 0;
    for (const item of list) {
      const w = String(item.word || '').trim().toLowerCase();
      if (!w || !item.meaning) continue;
      const r = ins.run(
        w,
        String(item.phonetic || ''),
        String(item.pos || ''),
        String(item.meaning || ''),
        targetExam,
        topic,
        String(item.example || ''),
        String(item.example_cn || ''),
        String(item.synonyms || ''),
        String(item.mnemonic || ''),
        today,
        nowIso,
      );
      if (r.changes > 0) added += 1;
    }
    return { mode, added, totalGenerated: list.length, model: modelName };
  }

  throw new Error(`不支持的英语 AI 模式: ${mode}`);
}

// =========================================================================
// File Vault AI Suite: #20 Chat with File, #21 Auto-Tag & Classify, #23 Extract to KB Note
// =========================================================================

async function getFileTextForAi(db, dataDir, file) {
  let text = '';
  try {
    const extracted = await extractFullTextForFile(db, dataDir, file);
    text = String(extracted?.text || file.extracted_text || '').trim();
  } catch {
    text = String(file.extracted_text || '').trim();
  }

  // Fallback for Office files (.docx, .xlsx, .csv, .tsv)
  if (!text && file.rel_path) {
    const lower = String(file.original_name || '').toLowerCase();
    if (/\.(docx|xlsx|csv|tsv)$/.test(lower)) {
      const absPath = path.resolve(dataDir, file.rel_path);
      if (fs.existsSync(absPath)) {
        try {
          const parsed = await parseOfficeFilePreview(absPath, file.original_name);
          if (parsed?.kind === 'docx' && Array.isArray(parsed.paragraphs)) {
            text = parsed.paragraphs.map((p) => (p.isHeading ? `## ${p.text}` : p.text)).join('\n');
          } else if (parsed?.kind === 'spreadsheet' && Array.isArray(parsed.sheets)) {
            text = parsed.sheets
              .slice(0, 3)
              .map((sh) => `### Sheet: ${sh.name}\n${(sh.rows || []).slice(0, 80).map((r) => r.join(' | ')).join('\n')}`)
              .join('\n\n');
          }
          if (text) {
            db.prepare('UPDATE files SET extracted_text = ? WHERE id = ?').run(text.slice(0, 120000), file.id);
          }
        } catch {
          // ignore parse failure
        }
      }
    }
  }
  return text;
}

function localFileQaFallback(file, content, question) {
  const q = String(question || '').trim();
  if (!content) {
    return [
      `> 当前未配置 AI 大模型接口（本地智能检索模式）。`,
      '',
      `文件 **${file.original_name}** 暂未提取到可读正文（可能是图片、音视频或扫描件）。`,
      file.notes ? `- **已有备注**：${file.notes}` : '',
      file.ai_summary ? `- **已有摘要**：${file.ai_summary}` : '',
      `- 建议在右上角「设置 → AI 接口配置」填入 DeepSeek / 通义千问 / Gemini / Ollama 后解锁完整大模型问答。`,
    ].filter(Boolean).join('\n');
  }

  const paragraphs = content
    .split(/\n{2,}|\r?\n/)
    .map((p) => p.trim())
    .filter((p) => p.length >= 12);

  // Extract keywords (Chinese 2+ chars or English words 2+ chars)
  const tokens = Array.from(new Set(
    q.toLowerCase().match(/[\u4e00-\u9fa5]{2,}|[a-z0-9_]{2,}/g) || [],
  )).filter((t) => !['什么', '怎么', '哪些', '一下', '帮我', '总结', '概括', '核心', '要点', '文件', '内容', '请问', '这个'].includes(t));

  if (tokens.length === 0 || /总结|概括|要点|大纲|提炼|核心/.test(q)) {
    const headings = paragraphs.filter((p) => /^#{1,4}\s|^[一二三四五六七八九十]+[、.]|^\d+[.、]/.test(p)).slice(0, 8);
    const intro = paragraphs.slice(0, 5);
    return [
      `### 📄 《${file.original_name}》本地快速要点提炼`,
      `> 当前处于**本地离线检索模式**（配置 AI API Key 后可进行深度推理问答）`,
      '',
      headings.length ? `**文档结构脉络：**\n${headings.map((h) => `- ${h.replace(/^#+\s*/, '').slice(0, 120)}`).join('\n')}` : '',
      `**前文核心片段：**`,
      ...intro.map((p) => `- ${p.slice(0, 180)}${p.length > 180 ? '…' : ''}`),
    ].filter(Boolean).join('\n\n');
  }

  const scored = paragraphs
    .map((p) => {
      const lower = p.toLowerCase();
      let score = 0;
      for (const tk of tokens) {
        if (lower.includes(tk)) score += tk.length >= 3 ? 3 : 2;
      }
      return { p, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);

  if (scored.length === 0) {
    return [
      `> 当前处于**本地离线检索模式**，未在《${file.original_name}》正文中精确匹配到关键词「${tokens.join('、')}」。`,
      '',
      `可以尝试换一个文档中出现的术语提问，或在右上角「设置」配置 AI 大模型以支持语义理解问答。`,
    ].join('\n');
  }

  return [
    `### 🔍 在《${file.original_name}》中找到 ${scored.length} 处相关原文（本地检索模式）`,
    ...scored.map((s, idx) => `${idx + 1}. ${s.p.slice(0, 260)}${s.p.length > 260 ? '…' : ''}`),
    '',
    `> 提示：配置 AI API Key 后，可基于以上原文为你做深度解读、推导与对比。`,
  ].join('\n\n');
}

export async function chatFileWithAi(db, dataDir, fileId, userMessage) {
  const file = db.prepare('SELECT * FROM files WHERE id = ?').get(fileId);
  if (!file) throw new Error('文件不存在');
  const question = String(userMessage || '').trim();
  if (!question) throw new Error('请输入提问内容');

  const nowIso = new Date().toISOString();
  const uInfo = db.prepare('INSERT INTO file_ai_messages (file_id, role, content, created_at) VALUES (?, ?, ?, ?)')
    .run(fileId, 'user', question, nowIso);
  const userMsgRow = db.prepare('SELECT * FROM file_ai_messages WHERE id = ?').get(uInfo.lastInsertRowid);

  const content = await getFileTextForAi(db, dataDir, file);
  const settings = getSettingsMap(db);
  let reply = '';
  let mode = 'local';

  if (isAiConfigured(settings)) {
    const historyRows = db.prepare('SELECT role, content FROM file_ai_messages WHERE file_id = ? AND id < ? ORDER BY id DESC LIMIT 10')
      .all(fileId, uInfo.lastInsertRowid)
      .reverse();

    const docContext = content
      ? `文件名称：${file.original_name}\n分组：${file.module || '未分组'}\n备注：${file.notes || '无'}\n正文内容（截取前 14000 字）：\n\n${content.slice(0, 14000)}`
      : `文件名称：${file.original_name}（类型：${file.category}，大小：${file.size_bytes} 字节）。备注：${file.notes || '无'}。摘要：${file.ai_summary || '无'}。该文件暂无可提取的纯文本。`;

    try {
      reply = await callChatCompletions({
        baseUrl: settings.ai_base_url,
        apiKey: settings.ai_api_key,
        model: settings.ai_model,
        messages: [
          {
            role: 'system',
            content: '你是严谨高效的「本地资料库 AI 文档阅读助手」。请严格依据提供的文档内容回答用户问题，使用清晰的中文 Markdown（必要时可用 LaTeX 公式），引用原文关键论点或数据，绝不编造文档中不存在的事实。',
          },
          { role: 'user', content: `以下是当前正在查阅的资料文档：\n\n${docContext}` },
          { role: 'assistant', content: `好的，我已完整阅读《${file.original_name}》，请直接提问。` },
          ...historyRows.map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.content })),
          { role: 'user', content: question },
        ],
        temperature: 0.35,
        maxTokens: 1400,
      });
      mode = 'ai';
    } catch {
      reply = localFileQaFallback(file, content, question);
      mode = 'local';
    }
  } else {
    reply = localFileQaFallback(file, content, question);
  }

  const aInfo = db.prepare('INSERT INTO file_ai_messages (file_id, role, content, created_at) VALUES (?, ?, ?, ?)')
    .run(fileId, 'assistant', reply, new Date().toISOString());
  const assistantMsgRow = db.prepare('SELECT * FROM file_ai_messages WHERE id = ?').get(aInfo.lastInsertRowid);

  return { userMessage: userMsgRow, assistantMessage: assistantMsgRow, mode };
}

function localClassifyFile(file, content, customGroups, folders) {
  const name = String(file.original_name || '');
  const ext = (name.toLowerCase().match(/\.([a-z0-9]+)$/) || ['', ''])[1];
  const sample = `${name}\n${content.slice(0, 2500)}`.toLowerCase();

  const tags = [];
  const rules = [
    [/数据库|sql|mysql|postgres|范式|索引|事务/, '数据库'],
    [/机器学习|深度学习|神经网络|transformer|llm|大模型|ai|gpt/, 'AI与深度学习'],
    [/论文|abstract|methodology|experiment|arxiv|ieee|cvpr|neurips/, '学术论文'],
    [/雅思|ielts|托福|toefl|四级|六级|cet4|cet6|english|词汇/, '英语备考'],
    [/算法|数据结构|leetcode|动态规划|图论|复杂度/, '算法'],
    [/数学|微积分|线性代数|概率论|矩阵|定理|证明/, '数学'],
    [/简历|resume|cv|面试|offer|求职/, '求职简历'],
    [/合同|协议|发票|报销|预算|财务|账单/, '财务文档'],
    [/计划|方案|报告|总结|周报|复盘|okr/, '计划复盘'],
    [/笔记|复习|重点|考点|讲义|课件|题库/, '学习笔记'],
  ];
  for (const [re, label] of rules) {
    if (re.test(sample) && !tags.includes(label)) tags.push(label);
    if (tags.length >= 3) break;
  }

  const extTagMap = {
    pdf: 'PDF文档',
    md: 'Markdown',
    docx: 'Word文档',
    xlsx: 'Excel表格',
    csv: '数据表格',
    py: 'Python代码',
    js: 'JavaScript',
    ts: 'TypeScript',
    png: '图片素材',
    jpg: '图片素材',
    jpeg: '图片素材',
    mp4: '视频资料',
    mp3: '音频资料',
  };
  if (extTagMap[ext] && !tags.includes(extTagMap[ext])) tags.push(extTagMap[ext]);
  if (tags.length === 0) tags.push('待整理');

  // Match best custom group
  let recommendedGroup = file.module && file.module !== '未分组' ? file.module : '';
  if (!recommendedGroup) {
    if (['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg'].includes(ext) && customGroups.includes('图片素材')) {
      recommendedGroup = '图片素材';
    } else if (['pdf', 'docx', 'xlsx', 'csv', 'md', 'txt'].includes(ext) && customGroups.includes('文档归档')) {
      recommendedGroup = '文档归档';
    } else {
      recommendedGroup = customGroups[0] || '常用资料';
    }
  }

  // Match folder by name similarity
  let matchedFolderId = Number(file.folder_id || 0);
  if (!matchedFolderId && folders.length > 0) {
    for (const fl of folders) {
      const fn = String(fl.name || '').toLowerCase();
      if (fn && (sample.includes(fn) || tags.some((t) => t.toLowerCase().includes(fn)))) {
        matchedFolderId = fl.id;
        break;
      }
    }
  }

  // Extract 1-sentence remark
  const firstLine = content
    .split(/\r?\n/)
    .map((l) => l.replace(/^[#>*\-\s]+/, '').trim())
    .find((l) => l.length >= 10 && l.length <= 140);
  const notes = firstLine
    ? `核心内容：${firstLine.slice(0, 100)}`
    : `本地自动归类（${tags.join(' / ')}）`;

  return { tags: tags.slice(0, 4), group: recommendedGroup, folder_id: matchedFolderId, notes };
}

export async function classifyFileWithAi(db, dataDir, fileId, apply = true) {
  const file = db.prepare('SELECT * FROM files WHERE id = ?').get(fileId);
  if (!file) throw new Error('文件不存在');

  const settings = getSettingsMap(db);
  let customGroups = ['常用资料', '文档归档', '图片素材'];
  try {
    const parsed = JSON.parse(settings.file_groups_json || '[]');
    if (Array.isArray(parsed) && parsed.length) customGroups = parsed.map(String).filter(Boolean);
  } catch { /* ignore */ }
  const folders = db.prepare('SELECT id, name, icon FROM file_folders ORDER BY id ASC').all();
  const content = await getFileTextForAi(db, dataDir, file);

  let suggestion;
  let mode = 'local';

  if (isAiConfigured(settings)) {
    try {
      const folderCtx = folders.length
        ? folders.map((f) => `${f.id}:${f.name}`).join('、')
        : '无';
      const raw = await callChatCompletions({
        baseUrl: settings.ai_base_url,
        apiKey: settings.ai_api_key,
        model: settings.ai_model,
        messages: [
          {
            role: 'system',
            content: '你是个人资料库智能归类专家。请根据文件名与内容片段，给出精准标签（2~4个简短中文标签，不含#号）、推荐分组（优先从用户已有分组中选择）与文件夹ID（若不匹配填0）以及一句30~60字中文核心备注。严格只输出JSON：{"tags":["标签1","标签2"],"group":"分组名","folder_id":0,"notes":"一句话备注"}',
          },
          {
            role: 'user',
            content: [
              `文件名：${file.original_name}`,
              `用户已有分组：${customGroups.join('、')}`,
              `用户已有文件夹(id:名称)：${folderCtx}`,
              `正文片段：\n${content.slice(0, 4000) || '（无正文，仅凭文件名与类型推断）'}`,
            ].join('\n'),
          },
        ],
        temperature: 0.25,
        maxTokens: 350,
      });
      const parsed = extractJsonFromText(raw);
      const validFolderIds = new Set(folders.map((f) => f.id));
      suggestion = {
        tags: Array.isArray(parsed.tags)
          ? parsed.tags.map((t) => String(t || '').trim().replace(/^#/, '').slice(0, 16)).filter(Boolean).slice(0, 4)
          : [],
        group: String(parsed.group || '').trim().slice(0, 20) || customGroups[0] || '常用资料',
        folder_id: validFolderIds.has(Number(parsed.folder_id)) ? Number(parsed.folder_id) : Number(file.folder_id || 0),
        notes: String(parsed.notes || '').trim().slice(0, 160),
      };
      if (suggestion.tags.length === 0) {
        suggestion = localClassifyFile(file, content, customGroups, folders);
      } else {
        mode = 'ai';
      }
    } catch {
      suggestion = localClassifyFile(file, content, customGroups, folders);
    }
  } else {
    suggestion = localClassifyFile(file, content, customGroups, folders);
  }

  let updatedFile = file;
  if (apply) {
    let existingTags = [];
    try { existingTags = JSON.parse(file.tags_json || '[]'); } catch { existingTags = []; }
    const mergedTags = Array.from(new Set([...(Array.isArray(existingTags) ? existingTags : []), ...suggestion.tags])).slice(0, 10);
    const nextModule = suggestion.group || file.module || '未分组';
    const nextFolderId = suggestion.folder_id || Number(file.folder_id || 0);
    const nextNotes = file.notes?.trim() ? file.notes : suggestion.notes;

    db.prepare('UPDATE files SET tags_json = ?, module = ?, folder_id = ?, notes = ? WHERE id = ?')
      .run(JSON.stringify(mergedTags), nextModule, nextFolderId, nextNotes, fileId);
    updatedFile = db.prepare('SELECT * FROM files WHERE id = ?').get(fileId);
  }

  return { file: updatedFile, suggestion, mode };
}

export async function extractFileToKnowledgeNote(db, dataDir, fileId, syncNoteToDiskFn) {
  const file = db.prepare('SELECT * FROM files WHERE id = ?').get(fileId);
  if (!file) throw new Error('文件不存在');

  const content = await getFileTextForAi(db, dataDir, file);
  const settings = getSettingsMap(db);
  const baseTitle = file.original_name.replace(/\.[^.]+$/, '');
  const noteTitle = `《${baseTitle}》资料提炼笔记`;
  const folder = '资料提炼';
  let bodyMd = '';
  let mode = 'local';

  if (isAiConfigured(settings) && content) {
    try {
      bodyMd = await callChatCompletions({
        baseUrl: settings.ai_base_url,
        apiKey: settings.ai_api_key,
        model: settings.ai_model,
        messages: [
          {
            role: 'system',
            content: '你是顶尖的知识管理与文献提炼专家。请把用户上传的资料提炼为结构清晰、可直接沉淀进个人知识库的中文 Markdown 笔记，包含：## 核心概述、## 知识框架与重点、## 关键结论 / 术语 / 公式、## 启发与后续行动。公式可用标准 LaTeX（$...$ 或 $$...$$）。不要输出寒暄。',
          },
          {
            role: 'user',
            content: `源文件名：${file.original_name}\n分组：${file.module || '未分组'}\n用户备注：${file.notes || '无'}\n\n资料正文（截取前 15000 字）：\n\n${content.slice(0, 15000)}`,
          },
        ],
        temperature: 0.35,
        maxTokens: 1800,
      });
      mode = 'ai';
    } catch {
      bodyMd = '';
    }
  }

  if (!bodyMd) {
    const lines = content
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const headings = lines.filter((l) => /^#{1,4}\s|^[一二三四五六七八九十]+[、.]|^\d+[.、]/.test(l)).slice(0, 15);
    const excerpts = lines.slice(0, 30).join('\n');
    bodyMd = [
      '## 核心概述',
      file.ai_summary || file.notes || `整理自本地资料 **${file.original_name}**（共提取 ${content.length} 字符）。`,
      '',
      headings.length ? `## 文档目录与核心脉络\n${headings.map((h) => `- ${h.replace(/^#+\s*/, '')}`).join('\n')}\n` : '',
      '## 关键原文摘录',
      excerpts ? excerpts.slice(0, 2800) : '（该文件为非纯文本格式，建议配合 AI 摘要或手动补充重点笔记。）',
      '',
      '## 后续行动与思考',
      '- [ ] 复核上述核心要点并补充个人理解',
      '- [ ] 如需深度结构化重写，可在右上角配置 AI API Key 后再次一键提炼',
    ].filter(Boolean).join('\n');
  }

  let tags = [];
  try { tags = JSON.parse(file.tags_json || '[]'); } catch { tags = []; }
  const fullMd = [
    `> 源资料：**${file.original_name}** ｜ 分组：${file.module || '未分组'}${tags.length ? ` ｜ 标签：${tags.map((t) => `#${t}`).join(' ')}` : ''} ｜ 提炼方式：${mode === 'ai' ? 'AI 深度提炼' : '本地结构化提炼'}`,
    '',
    bodyMd.trim(),
  ].join('\n');

  const nowIso = new Date().toISOString();
  const existingNote = db.prepare('SELECT * FROM notes WHERE folder = ? AND title = ?').get(folder, noteTitle);
  let savedNote;
  if (existingNote) {
    const relPath = syncNoteToDiskFn(dataDir, folder, noteTitle, fullMd, existingNote.rel_path);
    db.prepare('UPDATE notes SET content = ?, rel_path = ?, updated_at = ? WHERE id = ?')
      .run(fullMd, relPath, nowIso, existingNote.id);
    savedNote = db.prepare('SELECT * FROM notes WHERE id = ?').get(existingNote.id);
  } else {
    const relPath = syncNoteToDiskFn(dataDir, folder, noteTitle, fullMd);
    const info = db.prepare('INSERT INTO notes (folder, title, content, rel_path, updated_at, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(folder, noteTitle, fullMd, relPath, nowIso, nowIso);
    savedNote = db.prepare('SELECT * FROM notes WHERE id = ?').get(info.lastInsertRowid);
  }

  return { note: savedNote, mode };
}
