import { deleteStoredFile, syncNoteToDisk } from '../storage.js';
import { recordTrashItem } from './healthTrash.js';

/**
 * Knowledge Base Notes CRUD routes extracted from server/index.js (#4.2).
 */
export async function handleNotesRoutes({ req, res, pathname, method, db, dataDir, sendJson, readJsonBody }) {
  if (method === 'POST' && pathname === '/api/notes') {
    const body = await readJsonBody(req);
    const folder = String(body.folder || '科研笔记').trim() || '科研笔记';
    const title = String(body.title || '未命名笔记').trim() || '未命名笔记';
    const content = String(body.content || '');
    const nowIso = new Date().toISOString();

    const relPath = syncNoteToDisk(dataDir, folder, title, content);
    const info = db.prepare(`
      INSERT INTO notes (folder, title, content, rel_path, updated_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(folder, title, content, relPath, nowIso, nowIso);
    return sendJson(res, 201, { note: db.prepare('SELECT * FROM notes WHERE id = ?').get(info.lastInsertRowid) }), true;
  }

  const noteMatch = pathname.match(/^\/api\/notes\/(\d+)$/);
  if (noteMatch) {
    const id = Number(noteMatch[1]);
    const existing = db.prepare('SELECT * FROM notes WHERE id = ?').get(id);
    if (!existing) return sendJson(res, 404, { error: '笔记不存在' }), true;

    if (method === 'PATCH') {
      const body = await readJsonBody(req);
      const folder = body.folder !== undefined ? String(body.folder).trim() || '未分类' : existing.folder;
      const title = body.title !== undefined ? String(body.title).trim() || '未命名笔记' : existing.title;
      const content = body.content !== undefined ? String(body.content) : existing.content;
      const relPath = syncNoteToDisk(dataDir, folder, title, content, existing.rel_path);

      db.prepare(`
        UPDATE notes SET folder = ?, title = ?, content = ?, rel_path = ?, updated_at = ? WHERE id = ?
      `).run(folder, title, content, relPath, new Date().toISOString(), id);
      return sendJson(res, 200, { note: db.prepare('SELECT * FROM notes WHERE id = ?').get(id) }), true;
    }
    if (method === 'DELETE') {
      recordTrashItem(db, { itemType: 'note', originalId: existing.id, title: existing.title, payload: existing });
      deleteStoredFile(dataDir, existing.rel_path);
      db.prepare('DELETE FROM notes WHERE id = ?').run(id);
      return sendJson(res, 200, { ok: true }), true;
    }
  }

  return false;
}
