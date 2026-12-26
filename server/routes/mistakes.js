import { getSettingsMap, getTodayStr } from '../db.js';
import { callChatCompletions, isAiConfigured } from '../ai.js';
import { recordTrashItem } from './healthTrash.js';

function normalizeTags(raw) {
  if (Array.isArray(raw)) return raw.map((t) => String(t || '').trim().replace(/^#+/, '')).filter(Boolean).slice(0, 10);
  if (typeof raw === 'string') {
    try {
      const p = JSON.parse(raw);
      if (Array.isArray(p)) return p.map((t) => String(t || '').trim().replace(/^#+/, '')).filter(Boolean).slice(0, 10);
    } catch { /* fallback */ }
    return raw.split(/[,，;；]+/).map((t) => t.trim().replace(/^#+/, '')).filter(Boolean).slice(0, 10);
  }
  return [];
}

function addDays(baseDateStr, days) {
  const dt = new Date(`${baseDateStr}T12:00:00`);
  dt.setDate(dt.getDate() + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

export async function handleMistakeRoutes({ req, res, pathname, method, url, db, sendJson, readJsonBody }) {
  if (method === 'GET' && pathname === '/api/mistakes') {
    const today = getTodayStr();
    const subject = url.searchParams.get('subject') || '';
    const filter = url.searchParams.get('filter') || 'all'; // 'all' | 'due' | 'mastered' | 'active'
    const q = (url.searchParams.get('q') || '').trim().toLowerCase();

    const rows = db.prepare('SELECT * FROM smart_mistakes ORDER BY mastered ASC, next_review_date ASC, id DESC').all();
    const parsedAll = rows.map((r) => ({ ...r, tags: normalizeTags(r.tags_json) }));

    // Stats & weak tags
    const tagCounts = new Map();
    let dueToday = 0;
    let mastered = 0;
    for (const m of parsedAll) {
      if (m.mastered) mastered += 1;
      else if (!m.next_review_date || m.next_review_date <= today) dueToday += 1;
      if (!m.mastered) {
        const weight = 1 + (Number(m.lapses) || 0);
        tagCounts.set(m.subject || '综合', (tagCounts.get(m.subject || '综合') || 0) + weight);
        for (const t of m.tags) tagCounts.set(t, (tagCounts.get(t) || 0) + weight);
      }
    }
    const weakTags = Array.from(tagCounts.entries())
      .map(([tag, score]) => ({ tag, score }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 8);

    // Unsynced counts from course_mistakes and lapsed english_vocab
    let unsyncedCourses = 0;
    let unsyncedEnglish = 0;
    try {
      unsyncedCourses = Number(db.prepare(`
        SELECT COUNT(*) AS c FROM course_mistakes
        WHERE id NOT IN (SELECT source_ref_id FROM smart_mistakes WHERE source_type = 'course')
      `).get()?.c || 0);
    } catch { /* ignore */ }
    try {
      unsyncedEnglish = Number(db.prepare(`
        SELECT COUNT(*) AS c FROM english_vocab
        WHERE lapses > 0 AND id NOT IN (SELECT source_ref_id FROM smart_mistakes WHERE source_type = 'english')
      `).get()?.c || 0);
    } catch { /* ignore */ }

    const items = parsedAll.filter((m) => {
      if (subject && subject !== '全部' && m.subject !== subject) return false;
      if (filter === 'due') return !m.mastered && (!m.next_review_date || m.next_review_date <= today);
      if (filter === 'mastered') return m.mastered === 1;
      if (filter === 'active') return m.mastered === 0;
      return true;
    }).filter((m) => {
      if (!q) return true;
      return [m.question, m.correct_answer, m.explanation, m.subject, m.tags_json].some((v) => String(v || '').toLowerCase().includes(q));
    });

    const subjects = Array.from(new Set(parsedAll.map((m) => m.subject).filter(Boolean)));
    return sendJson(res, 200, {
      items,
      stats: {
        total: parsedAll.length,
        dueToday,
        mastered,
        active: parsedAll.length - mastered,
        unsyncedCourses,
        unsyncedEnglish,
      },
      weakTags,
      subjects,
    }), true;
  }

  if (method === 'POST' && pathname === '/api/mistakes/sync') {
    const today = getTodayStr();
    const now = new Date().toISOString();
    let importedCourses = 0;
    let importedEnglish = 0;

    try {
      const cRows = db.prepare(`
        SELECT cm.*, c.title AS course_title, c.category AS course_cat
        FROM course_mistakes cm
        LEFT JOIN courses c ON cm.course_id = c.id
        WHERE cm.id NOT IN (SELECT source_ref_id FROM smart_mistakes WHERE source_type = 'course')
      `).all();
      const ins = db.prepare(`
        INSERT INTO smart_mistakes (source_type, source_ref_id, subject, tags_json, question, options_json, user_answer, correct_answer, explanation, next_review_date, mastered, created_at, updated_at)
        VALUES ('course', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const r of cRows) {
        const subj = r.course_cat || '网课错题';
        const tags = [r.course_title || '课程', `第${r.ep_index || 1}集`].filter(Boolean);
        ins.run(r.id, subj, JSON.stringify(tags), r.question, r.options_json || '[]', r.user_answer || '', r.answer || '', r.explanation || '', today, r.mastered ? 1 : 0, r.created_at || now, now);
        importedCourses += 1;
      }
    } catch { /* ignore */ }

    try {
      const eRows = db.prepare(`
        SELECT * FROM english_vocab
        WHERE lapses > 0 AND id NOT IN (SELECT source_ref_id FROM smart_mistakes WHERE source_type = 'english')
        ORDER BY lapses DESC LIMIT 100
      `).all();
      const ins = db.prepare(`
        INSERT INTO smart_mistakes (source_type, source_ref_id, subject, tags_json, question, user_answer, correct_answer, explanation, lapses, next_review_date, mastered, created_at, updated_at)
        VALUES ('english', ?, '英语词汇', ?, ?, '', ?, ?, ?, ?, 0, ?, ?)
      `);
      for (const v of eRows) {
        ins.run(
          v.id,
          JSON.stringify([v.exam || '英语', v.topic || '高频易错'].filter(Boolean)),
          `【易错词】请写出单词 "${v.word}" ${v.phonetic ? `(${v.phonetic})` : ''} 的中文释义与用法`,
          `${v.pos ? `${v.pos} ` : ''}${v.meaning}`,
          [v.example ? `例句：${v.example}` : '', v.example_cn ? `译文：${v.example_cn}` : '', v.mnemonic ? `助记：${v.mnemonic}` : ''].filter(Boolean).join('\n'),
          Number(v.lapses) || 1,
          today,
          now,
          now,
        );
        importedEnglish += 1;
      }
    } catch { /* ignore */ }

    return sendJson(res, 200, { ok: true, importedCourses, importedEnglish, totalImported: importedCourses + importedEnglish }), true;
  }

  if (method === 'POST' && pathname === '/api/mistakes') {
    const body = await readJsonBody(req);
    const question = String(body.question || '').trim();
    if (!question) return sendJson(res, 400, { error: '请输入错题题干或知识点问题' }), true;
    const today = getTodayStr();
    const now = new Date().toISOString();
    const tags = normalizeTags(body.tags || body.tags_json);
    const info = db.prepare(`
      INSERT INTO smart_mistakes (source_type, source_ref_id, subject, tags_json, question, user_answer, correct_answer, explanation, next_review_date, mastered, created_at, updated_at)
      VALUES ('manual', 0, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
    `).run(
      String(body.subject || '综合').trim() || '综合',
      JSON.stringify(tags),
      question,
      String(body.user_answer || '').trim(),
      String(body.correct_answer || '').trim(),
      String(body.explanation || '').trim(),
      today,
      now,
      now,
    );
    const item = db.prepare('SELECT * FROM smart_mistakes WHERE id = ?').get(info.lastInsertRowid);
    return sendJson(res, 201, { item: { ...item, tags: normalizeTags(item.tags_json) } }), true;
  }

  const revMatch = pathname.match(/^\/api\/mistakes\/(\d+)\/review$/);
  if (revMatch && method === 'POST') {
    const id = Number(revMatch[1]);
    const item = db.prepare('SELECT * FROM smart_mistakes WHERE id = ?').get(id);
    if (!item) return sendJson(res, 404, { error: '错题不存在' }), true;
    const body = await readJsonBody(req);
    const rating = Math.max(1, Math.min(4, Number(body.rating) || 3));
    const today = getTodayStr();
    let reps = Number(item.reps) || 0;
    let interval = Number(item.interval_days) || 0;
    let ease = Number(item.ease_factor) || 2.5;
    let lapses = Number(item.lapses) || 0;
    let mastered = Number(item.mastered) || 0;

    if (rating === 1) {
      reps = 0;
      interval = 1;
      lapses += 1;
      ease = Math.max(1.3, ease - 0.2);
      mastered = 0;
    } else if (rating === 2) {
      reps = Math.max(1, reps);
      interval = Math.max(1, Math.round((interval || 1) * 1.2));
      ease = Math.max(1.3, ease - 0.12);
      mastered = 0;
    } else if (rating === 3) {
      reps += 1;
      interval = reps === 1 ? 2 : reps === 2 ? 5 : Math.round(interval * ease);
      mastered = reps >= 3 ? 1 : 0;
    } else {
      reps += 1;
      interval = reps === 1 ? 4 : Math.round((interval || 2) * ease * 1.3);
      ease = Math.min(3.2, ease + 0.15);
      mastered = reps >= 2 ? 1 : 0;
    }
    const nextDate = addDays(today, interval);
    db.prepare(`
      UPDATE smart_mistakes
      SET reps = ?, interval_days = ?, ease_factor = ?, next_review_date = ?, lapses = ?, mastered = ?, updated_at = ?
      WHERE id = ?
    `).run(reps, interval, ease, nextDate, lapses, mastered, new Date().toISOString(), id);
    const updated = db.prepare('SELECT * FROM smart_mistakes WHERE id = ?').get(id);
    return sendJson(res, 200, { item: { ...updated, tags: normalizeTags(updated.tags_json) } }), true;
  }

  const aiMatch = pathname.match(/^\/api\/mistakes\/(\d+)\/ai-variation$/);
  if (aiMatch && method === 'POST') {
    const id = Number(aiMatch[1]);
    const item = db.prepare('SELECT * FROM smart_mistakes WHERE id = ?').get(id);
    if (!item) return sendJson(res, 404, { error: '错题不存在' }), true;
    const settings = getSettingsMap(db);
    const configured = isAiConfigured(settings);
    let variationMd = '';
    let aiMode = 'local';

    if (configured) {
      try {
        const prompt = [
          '你是一位严谨的高效学习教练。请针对下面这道错题：',
          '1. 简明剖析「易错根因」（1-2 条）',
          '2. 生成 **1 道同类变式练习题**（改变数据/语境但考察同一核心知识点）',
          '3. 给出「变式题参考答案与关键步骤」',
          '输出使用简洁 Markdown。',
          '',
          `学科：${item.subject}`,
          `原题：${item.question}`,
          item.user_answer ? `我的错误作答：${item.user_answer}` : '',
          item.correct_answer ? `正确答案：${item.correct_answer}` : '',
          item.explanation ? `已有解析：${item.explanation}` : '',
        ].filter(Boolean).join('\n');
        const out = await callChatCompletions({
          baseUrl: settings.ai_base_url,
          apiKey: settings.ai_api_key,
          model: settings.ai_model,
          messages: [{ role: 'user', content: prompt }],
          maxTokens: 900,
        });
        variationMd = String(out || '').trim();
        aiMode = 'ai';
      } catch {
        variationMd = '';
      }
    }

    if (!variationMd) {
      variationMd = [
        `### 🧠 薄弱点自检提示（本地模式）`,
        `- **核心考点**：${item.subject}${normalizeTags(item.tags_json).length ? ` · ${normalizeTags(item.tags_json).join(' / ')}` : ''}`,
        `- **易错检查**：对照原题答案「${item.correct_answer || '（未填写）'}」与你的作答「${item.user_answer || '（未记录）'}」，用自己的话复述**第一步为什么应该这样做**。`,
        `- **变式自练建议**：试着把题目中的条件/对象替换成一个反例或边界情况，重新推演一遍。`,
        '',
        `> 💡 在右上角配置 AI API Key（支持 DeepSeek / 通义千问 / Gemini / 本地 Ollama）后，可一键生成全新定制变式题与分步解析。`,
      ].join('\n');
    }

    db.prepare('UPDATE smart_mistakes SET ai_variation = ?, updated_at = ? WHERE id = ?').run(variationMd, new Date().toISOString(), id);
    const updated = db.prepare('SELECT * FROM smart_mistakes WHERE id = ?').get(id);
    return sendJson(res, 200, { ok: true, aiMode, ai_variation: variationMd, item: { ...updated, tags: normalizeTags(updated.tags_json) } }), true;
  }

  const mMatch = pathname.match(/^\/api\/mistakes\/(\d+)$/);
  if (mMatch) {
    const id = Number(mMatch[1]);
    const existing = db.prepare('SELECT * FROM smart_mistakes WHERE id = ?').get(id);
    if (!existing) return sendJson(res, 404, { error: '错题不存在' }), true;

    if (method === 'PATCH') {
      const body = await readJsonBody(req);
      db.prepare(`
        UPDATE smart_mistakes
        SET subject = ?, tags_json = ?, question = ?, user_answer = ?, correct_answer = ?, explanation = ?, mastered = ?, updated_at = ?
        WHERE id = ?
      `).run(
        body.subject !== undefined ? String(body.subject).trim() || existing.subject : existing.subject,
        body.tags !== undefined ? JSON.stringify(normalizeTags(body.tags)) : existing.tags_json,
        body.question !== undefined ? String(body.question).trim() || existing.question : existing.question,
        body.user_answer !== undefined ? String(body.user_answer) : existing.user_answer,
        body.correct_answer !== undefined ? String(body.correct_answer) : existing.correct_answer,
        body.explanation !== undefined ? String(body.explanation) : existing.explanation,
        body.mastered !== undefined ? (body.mastered ? 1 : 0) : existing.mastered,
        new Date().toISOString(),
        id,
      );
      const updated = db.prepare('SELECT * FROM smart_mistakes WHERE id = ?').get(id);
      return sendJson(res, 200, { item: { ...updated, tags: normalizeTags(updated.tags_json) } }), true;
    }

    if (method === 'DELETE') {
      recordTrashItem(db, { itemType: 'mistake', originalId: existing.id, title: existing.question.slice(0, 80), payload: existing });
      db.prepare('DELETE FROM smart_mistakes WHERE id = ?').run(id);
      return sendJson(res, 200, { ok: true }), true;
    }
  }

  return false;
}
