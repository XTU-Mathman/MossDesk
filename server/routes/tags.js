function normalizeTag(raw = '') {
  return String(raw || '').trim().replace(/^#+/, '').replace(/[,，;；\s]+$/, '').trim();
}

function parseJsonTags(raw = '') {
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw);
    if (Array.isArray(arr)) return arr.map(normalizeTag).filter((t) => t && t.length <= 32);
  } catch { /* ignore */ }
  return [];
}

function parseCsvTags(raw = '') {
  return String(raw || '')
    .split(/[,，;；\s]+/)
    .map(normalizeTag)
    .filter((t) => t && t.length <= 32);
}

function extractInlineHashTags(text = '') {
  const out = new Set();
  const str = String(text || '');
  const re = /(?:^|[\s(（[【])#([\p{L}\p{N}_/-]{1,24})/gu;
  let m;
  while ((m = re.exec(str)) !== null) {
    const tag = normalizeTag(m[1]);
    // Skip pure hex colors like #ff00aa or Markdown headings (# already rejected by regex)
    if (tag && !/^[0-9a-fA-F]{3,8}$/.test(tag) && !/^\d+$/.test(tag)) {
      out.add(tag);
    }
  }
  return Array.from(out);
}

function collectAllTaggedItems(db) {
  const tagMap = new Map(); // normalized tag -> { tag, count, modules: { ... }, items: [] }

  const add = (rawTag, moduleKey, item) => {
    const tag = normalizeTag(rawTag);
    if (!tag || tag.length > 32) return;
    if (!tagMap.has(tag)) {
      tagMap.set(tag, { tag, count: 0, modules: {}, items: [] });
    }
    const bucket = tagMap.get(tag);
    const dedupKey = `${moduleKey}:${item.id}`;
    if (bucket.items.some((x) => `${x.moduleKey}:${x.id}` === dedupKey)) return;
    bucket.items.push({ ...item, moduleKey });
    bucket.count += 1;
    bucket.modules[moduleKey] = (bucket.modules[moduleKey] || 0) + 1;
  };

  // 1. Files
  try {
    const files = db.prepare("SELECT id, original_name, module, category, tags_json, ai_summary, created_at FROM files WHERE COALESCE(deleted_at, '') = ''").all();
    for (const f of files) {
      const tags = new Set(parseJsonTags(f.tags_json));
      if (f.module && f.module !== '未分组') tags.add(f.module);
      for (const t of tags) {
        add(t, 'files', { id: f.id, title: f.original_name, sub: f.module || f.category, kind: f.category, date: String(f.created_at || '').slice(0, 10) });
      }
    }
  } catch { /* ignore */ }

  // 2. Knowledge Base Notes
  try {
    const notes = db.prepare('SELECT id, folder, title, content, updated_at FROM notes').all();
    for (const n of notes) {
      const tags = new Set(extractInlineHashTags(`${n.title} ${n.content}`));
      if (n.folder && n.folder !== '未分类') tags.add(n.folder);
      for (const t of tags) {
        add(t, 'notes', { id: n.id, title: n.title, sub: n.folder || '未分类', folder: n.folder, date: String(n.updated_at || '').slice(0, 10) });
      }
    }
  } catch { /* ignore */ }

  // 3. Tasks
  try {
    const tasks = db.prepare('SELECT id, title, module, priority, due_date, done, notes FROM tasks').all();
    for (const t of tasks) {
      const tags = extractInlineHashTags(`${t.title} ${t.notes || ''}`);
      for (const tag of tags) {
        add(tag, 'tasks', { id: t.id, title: t.title, sub: `${t.priority} · ${t.due_date || ''}`, done: t.done, due_date: t.due_date });
      }
    }
  } catch { /* ignore */ }

  // 4. Books & Book Notes
  try {
    const books = db.prepare('SELECT id, title, author, category, progress, updated_at FROM reading').all();
    for (const b of books) {
      if (b.category && b.category !== '未分类') {
        add(b.category, 'books', { id: b.id, title: `《${b.title}》`, sub: `${b.author || '未知作者'} · ${b.progress || 0}%`, date: String(b.updated_at || '').slice(0, 10) });
      }
    }
    const bNotes = db.prepare('SELECT bn.id, bn.book_id, bn.quote, bn.note, bn.tags, r.title AS book_title, bn.created_at FROM book_notes bn LEFT JOIN reading r ON bn.book_id = r.id').all();
    for (const bn of bNotes) {
      const tags = new Set([...parseCsvTags(bn.tags), ...extractInlineHashTags(bn.note)]);
      for (const t of tags) {
        add(t, 'books', { id: `bn-${bn.id}`, book_id: bn.book_id, title: bn.book_title ? `书摘 · 《${bn.book_title}》` : '书摘笔记', sub: String(bn.note || bn.quote || '').slice(0, 70), date: String(bn.created_at || '').slice(0, 10) });
      }
    }
  } catch { /* ignore */ }

  // 5. Courses & Course Notes
  try {
    const courses = db.prepare('SELECT id, title, category, progress, updated_at FROM courses').all();
    for (const c of courses) {
      if (c.category && c.category !== '未分类') {
        add(c.category, 'courses', { id: c.id, title: c.title, sub: `课程进度 ${c.progress || 0}%`, date: String(c.updated_at || '').slice(0, 10) });
      }
    }
    const cNotes = db.prepare('SELECT cn.id, cn.course_id, cn.content, cn.tag, c.title AS course_title, cn.created_at FROM course_notes cn LEFT JOIN courses c ON cn.course_id = c.id').all();
    for (const cn of cNotes) {
      const tags = new Set([...parseCsvTags(cn.tag), ...extractInlineHashTags(cn.content)]);
      for (const t of tags) {
        add(t, 'courses', { id: `cn-${cn.id}`, course_id: cn.course_id, title: cn.course_title ? `笔记 · ${cn.course_title}` : '课程笔记', sub: String(cn.content || '').slice(0, 70), date: String(cn.created_at || '').slice(0, 10) });
      }
    }
  } catch { /* ignore */ }

  // 6. Literature Items
  try {
    const lit = db.prepare('SELECT id, title, authors, year, tags_json, created_at FROM literature_items').all();
    for (const l of lit) {
      for (const t of parseJsonTags(l.tags_json)) {
        add(t, 'literature', { id: l.id, title: l.title, sub: [l.authors, l.year].filter(Boolean).join(' · '), date: String(l.created_at || '').slice(0, 10) });
      }
    }
  } catch { /* ignore */ }

  // 7. Smart Mistakes
  try {
    const ms = db.prepare('SELECT id, subject, tags_json, question, mastered, created_at FROM smart_mistakes').all();
    for (const m of ms) {
      const tags = new Set(parseJsonTags(m.tags_json));
      if (m.subject && m.subject !== '综合') tags.add(m.subject);
      for (const t of tags) {
        add(t, 'mistakes', { id: m.id, title: String(m.question || '').slice(0, 60), sub: m.mastered ? `${m.subject} · 已掌握` : `${m.subject} · 待巩固`, date: String(m.created_at || '').slice(0, 10) });
      }
    }
  } catch { /* ignore */ }

  return tagMap;
}

export async function handleTagRoutes({ res, pathname, method, url, db, sendJson }) {
  if (method === 'GET' && pathname === '/api/tags') {
    const map = collectAllTaggedItems(db);
    const tags = Array.from(map.values())
      .map(({ tag, count, modules }) => ({ tag, count, modules }))
      .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'zh-CN'));
    return sendJson(res, 200, { tags, totalTags: tags.length }), true;
  }

  if (method === 'GET' && pathname === '/api/tags/items') {
    const rawTag = normalizeTag(url.searchParams.get('tag') || '');
    if (!rawTag) return sendJson(res, 400, { error: '请指定标签名称' }), true;
    const map = collectAllTaggedItems(db);
    const bucket = map.get(rawTag);
    if (!bucket) {
      return sendJson(res, 200, { tag: rawTag, count: 0, modules: {}, grouped: { files: [], notes: [], tasks: [], books: [], courses: [], literature: [], mistakes: [] } }), true;
    }
    const grouped = { files: [], notes: [], tasks: [], books: [], courses: [], literature: [], mistakes: [] };
    for (const item of bucket.items) {
      if (grouped[item.moduleKey]) grouped[item.moduleKey].push(item);
    }
    return sendJson(res, 200, { tag: bucket.tag, count: bucket.count, modules: bucket.modules, grouped }), true;
  }

  return false;
}
