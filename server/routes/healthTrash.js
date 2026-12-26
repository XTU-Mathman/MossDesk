import fs from 'node:fs';
import { deleteStoredFile, resolveSafeDataPath, syncNoteToDisk } from '../storage.js';

export function recordTrashItem(db, { itemType, originalId = 0, title = '', payload = {} }) {
  try {
    const now = new Date();
    const expires = new Date(now.getTime() + 30 * 86400000);
    db.prepare(`
      INSERT INTO trash_items (item_type, original_id, title, payload_json, deleted_at, expires_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(
      String(itemType),
      Number(originalId) || 0,
      String(title || '未命名项目').slice(0, 160),
      JSON.stringify(payload || {}),
      now.toISOString(),
      expires.toISOString(),
    );
  } catch { /* non-fatal */ }
}

function daysLeftFromIso(isoStr = '') {
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return 30;
  return Math.max(0, Math.ceil((d.getTime() - Date.now()) / 86400000));
}

function safeFileExists(dataDir, relPath) {
  if (!relPath) return false;
  try {
    const p = resolveSafeDataPath(dataDir, relPath);
    return fs.existsSync(p);
  } catch {
    return false;
  }
}

export function buildHealthReport(db, dbPath, dataDir) {
  let dbSizeBytes = 0;
  try {
    if (dbPath && fs.existsSync(dbPath)) dbSizeBytes = fs.statSync(dbPath).size;
  } catch { /* ignore */ }

  let integrity = 'ok';
  try {
    const row = db.prepare('PRAGMA integrity_check').get();
    integrity = Object.values(row || {})[0] || 'ok';
  } catch (err) {
    integrity = err.message || 'error';
  }

  // 1. Missing local files on disk
  const allFiles = db.prepare("SELECT id, original_name, rel_path, size_bytes, category, deleted_at FROM files WHERE COALESCE(deleted_at, '') = ''").all();
  const missingFiles = [];
  const largestFiles = [];
  for (const f of allFiles) {
    if (!safeFileExists(dataDir, f.rel_path)) {
      missingFiles.push({ id: f.id, name: f.original_name, rel_path: f.rel_path, size_bytes: f.size_bytes });
    }
    largestFiles.push({ id: f.id, name: f.original_name, category: f.category, size_bytes: Number(f.size_bytes) || 0 });
  }
  largestFiles.sort((a, b) => b.size_bytes - a.size_bytes);

  // 2. Orphaned records
  let orphanAnnotations = 0;
  let orphanAiMessages = 0;
  let orphanBookmarks = 0;
  let orphanBookNotes = 0;
  let orphanCourseNotes = 0;
  try {
    orphanAnnotations = Number(db.prepare('SELECT COUNT(*) AS c FROM file_annotations WHERE file_id NOT IN (SELECT id FROM files)').get()?.c || 0);
  } catch { /* ignore */ }
  try {
    orphanAiMessages = Number(db.prepare('SELECT COUNT(*) AS c FROM file_ai_messages WHERE file_id NOT IN (SELECT id FROM files)').get()?.c || 0);
  } catch { /* ignore */ }
  try {
    orphanBookmarks = Number(db.prepare('SELECT COUNT(*) AS c FROM book_bookmarks WHERE book_id NOT IN (SELECT id FROM reading)').get()?.c || 0);
  } catch { /* ignore */ }
  try {
    orphanBookNotes = Number(db.prepare('SELECT COUNT(*) AS c FROM book_notes WHERE book_id NOT IN (SELECT id FROM reading)').get()?.c || 0);
  } catch { /* ignore */ }
  try {
    orphanCourseNotes = Number(db.prepare('SELECT COUNT(*) AS c FROM course_notes WHERE course_id NOT IN (SELECT id FROM courses)').get()?.c || 0);
  } catch { /* ignore */ }

  const totalOrphans = orphanAnnotations + orphanAiMessages + orphanBookmarks + orphanBookNotes + orphanCourseNotes;

  // 3. Trash counts
  const trashRowsCount = Number(db.prepare('SELECT COUNT(*) AS c FROM trash_items').get()?.c || 0);
  const trashedFilesCount = Number(db.prepare("SELECT COUNT(*) AS c FROM files WHERE COALESCE(deleted_at, '') != ''").get()?.c || 0);
  const expiredTrashCount = Number(db.prepare('SELECT COUNT(*) AS c FROM trash_items WHERE expires_at < ?').get(new Date().toISOString())?.c || 0);

  // 4. Overall table stats
  const counts = {
    files: allFiles.length,
    tasks: Number(db.prepare('SELECT COUNT(*) AS c FROM tasks').get()?.c || 0),
    notes: Number(db.prepare('SELECT COUNT(*) AS c FROM notes').get()?.c || 0),
    books: Number(db.prepare('SELECT COUNT(*) AS c FROM reading').get()?.c || 0),
    courses: Number(db.prepare('SELECT COUNT(*) AS c FROM courses').get()?.c || 0),
    annotations: Number(db.prepare('SELECT COUNT(*) AS c FROM file_annotations').get()?.c || 0),
    literature: Number(db.prepare('SELECT COUNT(*) AS c FROM literature_items').get()?.c || 0),
    mistakes: Number(db.prepare('SELECT COUNT(*) AS c FROM smart_mistakes').get()?.c || 0),
  };

  let score = 100;
  if (integrity !== 'ok') score -= 40;
  score -= Math.min(30, missingFiles.length * 5);
  score -= Math.min(20, totalOrphans * 2);
  score -= Math.min(10, expiredTrashCount);
  score = Math.max(0, score);

  return {
    score,
    integrity,
    dbSizeBytes,
    counts,
    missingFiles,
    orphans: {
      annotations: orphanAnnotations,
      aiMessages: orphanAiMessages,
      bookmarks: orphanBookmarks,
      bookNotes: orphanBookNotes,
      courseNotes: orphanCourseNotes,
      total: totalOrphans,
    },
    trash: {
      items: trashRowsCount,
      files: trashedFilesCount,
      expired: expiredTrashCount,
      total: trashRowsCount + trashedFilesCount,
    },
    largestFiles: largestFiles.slice(0, 8),
    checkedAt: new Date().toISOString(),
  };
}

export async function handleHealthTrashRoutes({ req, res, pathname, method, db, dbPath, dataDir, sendJson, readJsonBody }) {
  // --- Unified 30-day Recycle Bin ---
  if (method === 'GET' && pathname === '/api/trash') {
    const typeFilter = '';
    const rows = db.prepare('SELECT * FROM trash_items ORDER BY deleted_at DESC, id DESC').all();
    const items = rows.map((r) => ({
      id: r.id,
      kind: 'snapshot',
      item_type: r.item_type,
      original_id: r.original_id,
      title: r.title,
      deleted_at: r.deleted_at,
      expires_at: r.expires_at,
      days_left: daysLeftFromIso(r.expires_at),
      preview: (() => {
        try {
          const p = JSON.parse(r.payload_json || '{}');
          return String(p.content || p.notes || p.quote || p.note || p.question || p.abstract || p.due_date || '').slice(0, 120);
        } catch {
          return '';
        }
      })(),
    }));

    const tFiles = db.prepare("SELECT id, original_name, module, category, size_bytes, deleted_at FROM files WHERE COALESCE(deleted_at, '') != '' ORDER BY deleted_at DESC").all();
    const fileItems = tFiles.map((f) => {
      const delDate = new Date(f.deleted_at || Date.now());
      const exp = new Date(delDate.getTime() + 30 * 86400000);
      return {
        id: f.id,
        kind: 'file',
        item_type: 'file',
        original_id: f.id,
        title: f.original_name,
        deleted_at: f.deleted_at,
        expires_at: exp.toISOString(),
        days_left: daysLeftFromIso(exp.toISOString()),
        preview: `${f.module || '未分组'} · ${f.category || 'file'}`,
        size_bytes: Number(f.size_bytes) || 0,
      };
    });

    const combined = [...items, ...fileItems].sort((a, b) => String(b.deleted_at).localeCompare(String(a.deleted_at)));
    return sendJson(res, 200, { items: combined, total: combined.length, typeFilter }), true;
  }

  if (method === 'POST' && pathname === '/api/trash/restore') {
    const body = await readJsonBody(req);
    const kind = body.kind === 'file' ? 'file' : 'snapshot';
    const id = Number(body.id);
    if (!id) return sendJson(res, 400, { error: '无效的恢复项目 ID' }), true;

    if (kind === 'file') {
      const f = db.prepare('SELECT id, original_name FROM files WHERE id = ?').get(id);
      if (!f) return sendJson(res, 404, { error: '文件不存在' }), true;
      db.prepare("UPDATE files SET deleted_at = '' WHERE id = ?").run(id);
      return sendJson(res, 200, { ok: true, restored: f.original_name, item_type: 'file' }), true;
    }

    const row = db.prepare('SELECT * FROM trash_items WHERE id = ?').get(id);
    if (!row) return sendJson(res, 404, { error: '回收站记录不存在' }), true;
    let p = {};
    try { p = JSON.parse(row.payload_json || '{}'); } catch { p = {}; }
    const nowIso = new Date().toISOString();

    if (row.item_type === 'task') {
      db.prepare(`
        INSERT INTO tasks (title, module, priority, due_date, done, done_at, notes, is_daily, task_set_id, subtasks_json, recurrence_type, recurrence_days, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        p.title || row.title,
        p.module || 'temp',
        p.priority || 'P1',
        p.due_date || nowIso.slice(0, 10),
        Number(p.done) || 0,
        p.done_at || null,
        p.notes || '',
        Number(p.is_daily) || 0,
        Number(p.task_set_id) || 0,
        p.subtasks_json || '[]',
        p.recurrence_type || 'none',
        p.recurrence_days || '',
        p.created_at || nowIso,
      );
    } else if (row.item_type === 'note') {
      const info = db.prepare(`
        INSERT INTO notes (folder, title, content, rel_path, updated_at, created_at)
        VALUES (?, ?, ?, '', ?, ?)
      `).run(
        p.folder || '未分类',
        p.title || row.title,
        p.content || '',
        nowIso,
        p.created_at || nowIso,
      );
      const newId = Number(info.lastInsertRowid);
      try {
        const rel = syncNoteToDisk(dataDir, newId, p.folder || '未分类', p.title || row.title, p.content || '');
        if (rel) db.prepare('UPDATE notes SET rel_path = ? WHERE id = ?').run(rel, newId);
      } catch { /* ignore */ }
    } else if (row.item_type === 'annotation') {
      const fileExists = db.prepare('SELECT id FROM files WHERE id = ?').get(Number(p.file_id) || 0);
      if (!fileExists) {
        return sendJson(res, 400, { error: '原 PDF 文件已被彻底删除，无法还原批注' }), true;
      }
      db.prepare(`
        INSERT INTO file_annotations (file_id, page_num, color, quote, note, rects_json, image_data, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        Number(p.file_id),
        Number(p.page_num) || 1,
        p.color || 'amber',
        p.quote || '',
        p.note || '',
        p.rects_json || '[]',
        p.image_data || '',
        p.created_at || nowIso,
      );
    } else if (row.item_type === 'literature') {
      db.prepare(`
        INSERT INTO literature_items (doi, arxiv_id, title, authors, year, venue, volume, pages, url, abstract, bibtex, tags_json, file_id, status, notes, rating, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        p.doi || '',
        p.arxiv_id || '',
        p.title || row.title,
        p.authors || '',
        p.year || '',
        p.venue || '',
        p.volume || '',
        p.pages || '',
        p.url || '',
        p.abstract || '',
        p.bibtex || '',
        p.tags_json || '[]',
        p.file_id && db.prepare('SELECT id FROM files WHERE id = ?').get(p.file_id) ? p.file_id : null,
        p.status || 'unread',
        p.notes || '',
        Number(p.rating) || 0,
        p.created_at || nowIso,
        nowIso,
      );
    } else if (row.item_type === 'mistake') {
      db.prepare(`
        INSERT INTO smart_mistakes (source_type, source_ref_id, subject, tags_json, question, options_json, user_answer, correct_answer, explanation, ai_variation, reps, interval_days, ease_factor, next_review_date, lapses, mastered, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        p.source_type || 'manual',
        Number(p.source_ref_id) || 0,
        p.subject || '综合',
        p.tags_json || '[]',
        p.question || row.title,
        p.options_json || '[]',
        p.user_answer || '',
        p.correct_answer || '',
        p.explanation || '',
        p.ai_variation || '',
        Number(p.reps) || 0,
        Number(p.interval_days) || 0,
        Number(p.ease_factor) || 2.5,
        p.next_review_date || nowIso.slice(0, 10),
        Number(p.lapses) || 0,
        Number(p.mastered) || 0,
        p.created_at || nowIso,
        nowIso,
      );
    } else {
      return sendJson(res, 400, { error: `不支持恢复的类型：${row.item_type}` }), true;
    }

    db.prepare('DELETE FROM trash_items WHERE id = ?').run(id);
    return sendJson(res, 200, { ok: true, restored: row.title, item_type: row.item_type }), true;
  }

  const trashDelMatch = pathname.match(/^\/api\/trash\/(snapshot|file)\/(\d+)$/);
  if (trashDelMatch && method === 'DELETE') {
    const kind = trashDelMatch[1];
    const id = Number(trashDelMatch[2]);
    if (kind === 'file') {
      const f = db.prepare('SELECT id, rel_path FROM files WHERE id = ?').get(id);
      if (f) {
        deleteStoredFile(dataDir, f.rel_path);
        db.prepare('DELETE FROM files WHERE id = ?').run(id);
      }
      return sendJson(res, 200, { ok: true }), true;
    }
    db.prepare('DELETE FROM trash_items WHERE id = ?').run(id);
    return sendJson(res, 200, { ok: true }), true;
  }

  if (method === 'POST' && pathname === '/api/trash/empty') {
    const body = await readJsonBody(req).catch(() => ({}));
    if (body?.onlyExpired) {
      const nowIso = new Date().toISOString();
      const info = db.prepare('DELETE FROM trash_items WHERE expires_at < ?').run(nowIso);
      return sendJson(res, 200, { ok: true, removed: Number(info.changes || 0) }), true;
    }
    const info = db.prepare('DELETE FROM trash_items').run();
    const tFiles = db.prepare("SELECT id, rel_path FROM files WHERE COALESCE(deleted_at, '') != ''").all();
    for (const f of tFiles) {
      deleteStoredFile(dataDir, f.rel_path);
      db.prepare('DELETE FROM files WHERE id = ?').run(f.id);
    }
    return sendJson(res, 200, { ok: true, removed: Number(info.changes || 0) + tFiles.length }), true;
  }

  // --- Data Health Check & Repair ---
  if (method === 'GET' && pathname === '/api/health/check') {
    return sendJson(res, 200, buildHealthReport(db, dbPath, dataDir)), true;
  }

  if (method === 'POST' && pathname === '/api/health/repair') {
    const body = await readJsonBody(req).catch(() => ({}));
    const action = String(body.action || 'all');
    const summary = { cleanedOrphans: 0, prunedTrash: 0, vacuumed: false };

    if (action === 'clean_orphans' || action === 'all') {
      const queries = [
        'DELETE FROM file_annotations WHERE file_id NOT IN (SELECT id FROM files)',
        'DELETE FROM file_ai_messages WHERE file_id NOT IN (SELECT id FROM files)',
        'DELETE FROM book_bookmarks WHERE book_id NOT IN (SELECT id FROM reading)',
        'DELETE FROM book_notes WHERE book_id NOT IN (SELECT id FROM reading)',
        'DELETE FROM course_notes WHERE course_id NOT IN (SELECT id FROM courses)',
      ];
      for (const q of queries) {
        try {
          const r = db.prepare(q).run();
          summary.cleanedOrphans += Number(r.changes || 0);
        } catch { /* ignore */ }
      }
    }

    if (action === 'prune_expired_trash' || action === 'all') {
      const r = db.prepare('DELETE FROM trash_items WHERE expires_at < ?').run(new Date().toISOString());
      summary.prunedTrash = Number(r.changes || 0);
    }

    if (action === 'vacuum' || action === 'all') {
      try {
        db.exec('VACUUM');
        summary.vacuumed = true;
      } catch { /* ignore */ }
    }

    return sendJson(res, 200, { ok: true, summary, report: buildHealthReport(db, dbPath, dataDir) }), true;
  }

  return false;
}
