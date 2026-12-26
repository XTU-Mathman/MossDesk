import { syncNoteToDisk } from '../storage.js';
import { recordTrashItem } from './healthTrash.js';

const VALID_COLORS = new Set(['green', 'amber', 'blue', 'pink']);
const COLOR_LABELS = {
  green: '🟢 重点',
  amber: '🟡 高亮',
  blue: '🔵 疑问',
  pink: '🩷 金句',
};

export async function handleAnnotationRoutes({ req, res, pathname, method, db, dataDir, sendJson, readJsonBody }) {
  // List annotations for a file
  const listMatch = pathname.match(/^\/api\/files\/(\d+)\/annotations$/);
  if (listMatch && method === 'GET') {
    const fileId = Number(listMatch[1]);
    const file = db.prepare('SELECT id FROM files WHERE id = ?').get(fileId);
    if (!file) return sendJson(res, 404, { error: '文件不存在' }), true;
    const annotations = db.prepare(
      'SELECT * FROM file_annotations WHERE file_id = ? ORDER BY page_num ASC, id ASC',
    ).all(fileId);
    return sendJson(res, 200, { annotations }), true;
  }

  // Create annotation for a file
  if (listMatch && method === 'POST') {
    const fileId = Number(listMatch[1]);
    const file = db.prepare('SELECT id FROM files WHERE id = ?').get(fileId);
    if (!file) return sendJson(res, 404, { error: '文件不存在' }), true;
    const body = await readJsonBody(req);
    const pageNum = Math.max(1, Number(body.page_num) || 1);
    const color = VALID_COLORS.has(body.color) ? body.color : 'amber';
    const quote = String(body.quote || '').trim().slice(0, 2000);
    const note = String(body.note || '').trim().slice(0, 4000);
    const rectsJson = typeof body.rects_json === 'string'
      ? body.rects_json
      : JSON.stringify(Array.isArray(body.rects) ? body.rects : []);
    const imageData = String(body.image_data || '').slice(0, 3 * 1024 * 1024);
    const now = new Date().toISOString();

    if (!quote && !note && !imageData) {
      return sendJson(res, 400, { error: '高亮内容与批注不能同时为空' }), true;
    }

    const info = db.prepare(`
      INSERT INTO file_annotations (file_id, page_num, color, quote, note, rects_json, image_data, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(fileId, pageNum, color, quote, note, rectsJson, imageData, now);
    const annotation = db.prepare('SELECT * FROM file_annotations WHERE id = ?').get(info.lastInsertRowid);
    return sendJson(res, 201, { annotation }), true;
  }

  // Export all PDF annotations of a file to Knowledge Base Markdown note
  const exportMatch = pathname.match(/^\/api\/files\/(\d+)\/annotations\/export-note$/);
  if (exportMatch && method === 'POST') {
    const fileId = Number(exportMatch[1]);
    const file = db.prepare('SELECT * FROM files WHERE id = ?').get(fileId);
    if (!file) return sendJson(res, 404, { error: '文件不存在' }), true;
    const annotations = db.prepare(
      'SELECT * FROM file_annotations WHERE file_id = ? ORDER BY page_num ASC, id ASC',
    ).all(fileId);
    if (!annotations.length) {
      return sendJson(res, 400, { error: '当前 PDF 还没有任何高亮或批注可导出' }), true;
    }

    const byPage = new Map();
    for (const ann of annotations) {
      if (!byPage.has(ann.page_num)) byPage.set(ann.page_num, []);
      byPage.get(ann.page_num).push(ann);
    }

    const baseTitle = String(file.original_name || 'PDF 文档').replace(/\.pdf$/i, '');
    const title = `PDF批注：${baseTitle}`;
    const folder = 'PDF批注';
    const now = new Date().toISOString();
    const lines = [
      `# 📑 PDF 批注汇总：《${file.original_name}》`,
      '',
      `> 共汇总 **${annotations.length} 条**高亮与页边批注 · 导出时间：${now.replace('T', ' ').slice(0, 16)}`,
      '',
      '---',
    ];

    for (const [pageNum, items] of byPage.entries()) {
      lines.push('', `## 第 ${pageNum} 页`, '');
      for (const item of items) {
        const label = COLOR_LABELS[item.color] || COLOR_LABELS.amber;
        lines.push(`### ${label}`);
        if (item.quote) {
          lines.push(`> ${item.quote.replace(/\n+/g, '\n> ')}`, '');
        }
        if (item.image_data && item.image_data.startsWith('data:image/')) {
          lines.push(`![第 ${pageNum} 页截图批注](${item.image_data})`, '');
        }
        if (item.note) {
          lines.push(`**批注**：${item.note}`, '');
        }
      }
    }

    const md = lines.join('\n');
    const relPath = syncNoteToDisk(dataDir, folder, title, md);
    const info = db.prepare(`
      INSERT INTO notes (folder, title, content, rel_path, updated_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(folder, title, md, relPath, now, now);
    const note = db.prepare('SELECT * FROM notes WHERE id = ?').get(info.lastInsertRowid);
    return sendJson(res, 201, { note, count: annotations.length }), true;
  }

  // Update / Delete single annotation
  const singleMatch = pathname.match(/^\/api\/file-annotations\/(\d+)$/);
  if (singleMatch) {
    const id = Number(singleMatch[1]);
    const existing = db.prepare('SELECT * FROM file_annotations WHERE id = ?').get(id);
    if (!existing) return sendJson(res, 404, { error: '批注不存在' }), true;

    if (method === 'PATCH') {
      const body = await readJsonBody(req);
      const nextColor = body.color !== undefined && VALID_COLORS.has(body.color) ? body.color : existing.color;
      const nextNote = body.note !== undefined ? String(body.note).trim().slice(0, 4000) : existing.note;
      db.prepare('UPDATE file_annotations SET color = ?, note = ? WHERE id = ?').run(nextColor, nextNote, id);
      const annotation = db.prepare('SELECT * FROM file_annotations WHERE id = ?').get(id);
      return sendJson(res, 200, { annotation }), true;
    }

    if (method === 'DELETE') {
      recordTrashItem(db, { itemType: 'annotation', originalId: existing.id, title: existing.quote || existing.note || `PDF 第${existing.page_num}页批注`, payload: existing });
      db.prepare('DELETE FROM file_annotations WHERE id = ?').run(id);
      return sendJson(res, 200, { ok: true }), true;
    }
  }

  return false;
}
