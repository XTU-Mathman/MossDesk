import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { deleteStoredFile, getStorageStats, guessMimeType, resolveSafeDataPath, saveUploadedFile } from '../storage.js';
import JSZip from 'jszip';
import { getTodayStr } from '../db.js';
import { decodeTextBuffer, extractEpubCoverBuffer, parseEpubBook } from '../ebook.js';
import { parseOfficeFilePreview } from '../officePreview.js';
import { recordTrashItem } from './healthTrash.js';

/**
 * File Vault, Folders, Streaming, Full-Text & Office Preview routes (#4.A).
 */
export async function handleFilesRoutes({ req, res, urlObj, pathname, method, db, dataDir, sendJson, readJsonBody, readRawBody }) {
      // --- File Folders CRUD (#1) ---
      if (method === 'POST' && pathname === '/api/file-folders') {
        const body = await readJsonBody(req);
        const name = String(body.name || '').trim().slice(0, 32);
        if (!name) return sendJson(res, 400, { error: '文件夹名称不能为空' }), true;
        const icon = String(body.icon || '📁').trim().slice(0, 4) || '📁';
        const color = /^#[0-9a-fA-F]{6}$/.test(String(body.color || '')) ? String(body.color) : '#5e8b49';
        const info = db.prepare('INSERT INTO file_folders (name, icon, color, created_at) VALUES (?, ?, ?, ?)')
          .run(name, icon, color, new Date().toISOString());
        return sendJson(res, 201, { folder: db.prepare('SELECT * FROM file_folders WHERE id = ?').get(info.lastInsertRowid) }), true;
      }

      const fileFolderMatch = pathname.match(/^\/api\/file-folders\/(\d+)$/);
      if (fileFolderMatch) {
        const fid = Number(fileFolderMatch[1]);
        const existing = db.prepare('SELECT * FROM file_folders WHERE id = ?').get(fid);
        if (!existing) return sendJson(res, 404, { error: '文件夹不存在' }), true;
        if (method === 'PATCH') {
          const body = await readJsonBody(req);
          db.prepare('UPDATE file_folders SET name = ?, icon = ?, color = ? WHERE id = ?').run(
            body.name !== undefined ? String(body.name).trim().slice(0, 32) || existing.name : existing.name,
            body.icon !== undefined ? String(body.icon).trim().slice(0, 4) || existing.icon : existing.icon,
            /^#[0-9a-fA-F]{6}$/.test(String(body.color || '')) ? String(body.color) : existing.color,
            fid,
          );
          return sendJson(res, 200, { folder: db.prepare('SELECT * FROM file_folders WHERE id = ?').get(fid) }), true;
        }
        if (method === 'DELETE') {
          db.prepare('UPDATE files SET folder_id = 0 WHERE folder_id = ?').run(fid);
          db.prepare('DELETE FROM file_folders WHERE id = ?').run(fid);
          return sendJson(res, 200, { ok: true }), true;
        }
      }

      // --- Local File Vault ---
      if (method === 'POST' && pathname === '/api/files') {
        const buffer = await readRawBody(req, 1500 * 1024 * 1024);
        const rawName = req.headers['x-filename'] ? decodeURIComponent(String(req.headers['x-filename'])) : 'upload.bin';
        const moduleName = req.headers['x-module'] ? decodeURIComponent(String(req.headers['x-module'])) : '学习';
        const category = req.headers['x-category'] ? decodeURIComponent(String(req.headers['x-category'])) : 'auto';
        const folderId = Number(req.headers['x-folder-id'] || 0);
        const mimeType = String(req.headers['x-mime'] || req.headers['content-type'] || 'application/octet-stream');
        const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');

        const saved = saveUploadedFile({
          dataDir,
          buffer,
          originalName: rawName,
          mimeType,
          category,
        });

        const info = db.prepare(`
          INSERT INTO files (original_name, stored_name, rel_path, category, module, mime_type, size_bytes, extracted_text, ai_summary, folder_id, tags_json, is_starred, notes, deleted_at, sha256, last_opened_at, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, '', ?, '[]', 0, '', '', ?, '', ?)
        `).run(
          saved.originalName,
          saved.storedName,
          saved.relPath,
          saved.category,
          moduleName,
          saved.mimeType,
          saved.sizeBytes,
          saved.extractedText,
          folderId,
          sha256,
          new Date().toISOString(),
        );

        const file = db.prepare('SELECT * FROM files WHERE id = ?').get(info.lastInsertRowid);
        let ebookMeta = null;
        if (/\.epub$/i.test(file.original_name || '')) {
          try {
            const absPath = resolveSafeDataPath(dataDir, file.rel_path);
            const parsed = await parseEpubBook(absPath);
            let coverImage = '';
            try {
              const cov = await extractEpubCoverBuffer(absPath);
              if (cov?.buffer) {
                const covDir = path.join(dataDir, 'files', 'covers');
                fs.mkdirSync(covDir, { recursive: true });
                const covName = `epub_${file.id}_${Date.now()}${cov.ext}`;
                fs.writeFileSync(path.join(covDir, covName), cov.buffer);
                coverImage = `/api/covers/${covName}`;
              }
            } catch {
              coverImage = '';
            }
            ebookMeta = {
              title: parsed.metaTitle || '',
              author: parsed.metaAuthor || '',
              chapterCount: parsed.chapters.length,
              coverImage,
            };
          } catch {
            ebookMeta = null;
          }
        }
        return sendJson(res, 201, { file, ebookMeta, storageStats: getStorageStats(dataDir) }), true;
      }

      const fileContentMatch = pathname.match(/^\/api\/files\/(\d+)\/content$/);
      if (fileContentMatch && method === 'GET') {
        const id = Number(fileContentMatch[1]);
        const file = db.prepare('SELECT * FROM files WHERE id = ?').get(id);
        if (!file) return sendJson(res, 404, { error: '文件不存在' }), true;
        const absPath = resolveSafeDataPath(dataDir, file.rel_path);
        if (!fs.existsSync(absPath)) return sendJson(res, 404, { error: '磁盘上的原文件已被移动或删除' }), true;

        const stat = fs.statSync(absPath);
        const totalSize = stat.size;
        const download = urlObj.searchParams.get('download') === '1';
        const disp = download ? 'attachment' : 'inline';
        const mime = file.mime_type && file.mime_type !== 'application/octet-stream'
          ? file.mime_type
          : guessMimeType(file.original_name);

        // Support HTTP Range (206 Partial Content) for smooth HTML5 local video seeking
        const rangeHeader = req.headers.range;
        if (rangeHeader && !download) {
          const match = String(rangeHeader).match(/bytes=(\d*)-(\d*)/);
          if (match) {
            const start = match[1] ? Number(match[1]) : 0;
            const end = match[2] ? Math.min(totalSize - 1, Number(match[2])) : totalSize - 1;
            if (start >= totalSize || start > end) {
              res.writeHead(416, { 'Content-Range': `bytes */${totalSize}` });
              res.end();
              return true;
            }
            const chunkSize = end - start + 1;
            res.writeHead(206, {
              'Content-Range': `bytes ${start}-${end}/${totalSize}`,
              'Accept-Ranges': 'bytes',
              'Content-Length': chunkSize,
              'Content-Type': mime,
            });
            fs.createReadStream(absPath, { start, end }).pipe(res);
            return true;
          }
        }

        res.writeHead(200, {
          'Content-Type': mime,
          'Content-Disposition': `${disp}; filename*=UTF-8''${encodeURIComponent(file.original_name)}`,
          'Content-Length': totalSize,
          'Accept-Ranges': 'bytes',
        });
        fs.createReadStream(absPath).pipe(res);
        return true;
      }

      // #16 Duplicate File Detection (SHA-256)
      if (method === 'GET' && pathname === '/api/files/duplicates') {
        const activeFiles = db.prepare("SELECT * FROM files WHERE COALESCE(deleted_at, '') = '' ORDER BY id DESC").all();
        const updHash = db.prepare('UPDATE files SET sha256 = ? WHERE id = ?');
        const byHash = new Map();
        for (const f of activeFiles) {
          let h = f.sha256 || '';
          if (!h) {
            try {
              const abs = resolveSafeDataPath(dataDir, f.rel_path);
              if (fs.existsSync(abs)) {
                h = crypto.createHash('sha256').update(fs.readFileSync(abs)).digest('hex');
                updHash.run(h, f.id);
              }
            } catch { /* ignore */ }
          }
          if (!h) continue;
          if (!byHash.has(h)) byHash.set(h, []);
          byHash.get(h).push(f);
        }
        const groups = [];
        let wastedBytes = 0;
        for (const [hash, list] of byHash.entries()) {
          if (list.length > 1) {
            groups.push({ hash, files: list, sizeBytes: list[0].size_bytes || 0 });
            wastedBytes += (list[0].size_bytes || 0) * (list.length - 1);
          }
        }
        return sendJson(res, 200, { groups, wastedBytes }), true;
      }

      // #17 Local Storage Analytics
      if (method === 'GET' && pathname === '/api/files/storage-analytics') {
        const activeFiles = db.prepare("SELECT * FROM files WHERE COALESCE(deleted_at, '') = ''").all();
        const trashFiles = db.prepare("SELECT * FROM files WHERE COALESCE(deleted_at, '') != ''").all();
        const totalBytes = activeFiles.reduce((a, b) => a + Number(b.size_bytes || 0), 0);
        const trashBytes = trashFiles.reduce((a, b) => a + Number(b.size_bytes || 0), 0);
        const catMap = {};
        for (const f of activeFiles) {
          const cat = f.category || 'document';
          if (!catMap[cat]) catMap[cat] = { category: cat, count: 0, bytes: 0 };
          catMap[cat].count += 1;
          catMap[cat].bytes += Number(f.size_bytes || 0);
        }
        const byCategory = Object.values(catMap).sort((a, b) => b.bytes - a.bytes);
        const topLargest = [...activeFiles]
          .sort((a, b) => Number(b.size_bytes || 0) - Number(a.size_bytes || 0))
          .slice(0, 10)
          .map((f) => ({ id: f.id, original_name: f.original_name, size_bytes: f.size_bytes, category: f.category, module: f.module, rel_path: f.rel_path }));
        return sendJson(res, 200, { totalBytes, totalCount: activeFiles.length, trashBytes, trashCount: trashFiles.length, byCategory, topLargest }), true;
      }

      // #15 Empty Recycle Bin
      if (method === 'POST' && pathname === '/api/files/empty-trash') {
        const trashed = db.prepare("SELECT * FROM files WHERE COALESCE(deleted_at, '') != ''").all();
        for (const f of trashed) {
          deleteStoredFile(dataDir, f.rel_path);
          db.prepare('DELETE FROM files WHERE id = ?').run(f.id);
        }
        return sendJson(res, 200, { ok: true, count: trashed.length, storageStats: getStorageStats(dataDir) }), true;
      }

      // #14 Batch File Actions
      if (method === 'POST' && pathname === '/api/files/batch-action') {
        const body = await readJsonBody(req);
        const ids = Array.isArray(body.ids) ? body.ids.map(Number).filter(Boolean) : [];
        const action = String(body.action || '');
        if (!ids.length) return sendJson(res, 400, { error: '未选择文件' }), true;
        const nowIso = new Date().toISOString();
        for (const fid of ids) {
          const f = db.prepare('SELECT * FROM files WHERE id = ?').get(fid);
          if (!f) continue;
          if (action === 'move_folder') {
            db.prepare('UPDATE files SET folder_id = ? WHERE id = ?').run(Number(body.folder_id || 0), fid);
          } else if (action === 'add_tag') {
            const tag = String(body.tag || '').trim().slice(0, 20);
            if (tag) {
              let tags = [];
              try { tags = JSON.parse(f.tags_json || '[]'); } catch { tags = []; }
              if (!Array.isArray(tags)) tags = [];
              if (!tags.includes(tag)) tags.push(tag);
              db.prepare('UPDATE files SET tags_json = ? WHERE id = ?').run(JSON.stringify(tags), fid);
            }
          } else if (action === 'star') {
            db.prepare('UPDATE files SET is_starred = 1 WHERE id = ?').run(fid);
          } else if (action === 'trash') {
            db.prepare('UPDATE files SET deleted_at = ? WHERE id = ?').run(nowIso, fid);
          } else if (action === 'restore') {
            db.prepare("UPDATE files SET deleted_at = '' WHERE id = ?").run(fid);
          } else if (action === 'permanent_delete') {
            deleteStoredFile(dataDir, f.rel_path);
            db.prepare('DELETE FROM files WHERE id = ?').run(fid);
          }
        }
        return sendJson(res, 200, { ok: true, count: ids.length, storageStats: getStorageStats(dataDir) }), true;
      }

      // #14 Batch Download ZIP
      if (method === 'POST' && pathname === '/api/files/batch-zip') {
        const body = await readJsonBody(req);
        const ids = Array.isArray(body.ids) ? body.ids.map(Number).filter(Boolean) : [];
        if (!ids.length) return sendJson(res, 400, { error: '未选择文件' }), true;
        const zip = new JSZip();
        const usedNames = new Set();
        for (const fid of ids) {
          const f = db.prepare('SELECT * FROM files WHERE id = ?').get(fid);
          if (!f) continue;
          try {
            const abs = resolveSafeDataPath(dataDir, f.rel_path);
            if (!fs.existsSync(abs)) continue;
            let name = f.original_name || `file_${fid}`;
            if (usedNames.has(name)) name = `${fid}_${name}`;
            usedNames.add(name);
            zip.file(name, fs.readFileSync(abs));
          } catch { /* ignore */ }
        }
        const zipBuf = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
        res.writeHead(200, {
          'Content-Type': 'application/zip',
          'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(`MossDesk_资料打包_${getTodayStr()}.zip`)}`,
          'Content-Length': zipBuf.length,
        });
        res.end(zipBuf);
        return true;
      }

      // Full untruncated text preview from disk (for .md / .txt / code / LaTeX)
      const fullTextMatch = pathname.match(/^\/api\/files\/(\d+)\/text$/);
      if (fullTextMatch && method === 'GET') {
        const fid = Number(fullTextMatch[1]);
        const file = db.prepare('SELECT * FROM files WHERE id = ?').get(fid);
        if (!file) return sendJson(res, 404, { error: '文件不存在' }), true;
        try {
          const absPath = resolveSafeDataPath(dataDir, file.rel_path);
          if (fs.existsSync(absPath)) {
            const stat = fs.statSync(absPath);
            if (stat.size <= 10 * 1024 * 1024) {
              const buf = fs.readFileSync(absPath);
              const decoded = decodeTextBuffer(buf).text || '';
              return sendJson(res, 200, { text: decoded, length: decoded.length }), true;
            }
          }
        } catch { /* fall back to extracted_text */ }
        const fallback = String(file.extracted_text || '');
        return sendJson(res, 200, { text: fallback, length: fallback.length }), true;
      }

      // #7 Offline Office Preview (.docx / .xlsx / .csv)
      const officePreviewMatch = pathname.match(/^\/api\/files\/(\d+)\/office-preview$/);
      if (officePreviewMatch && method === 'GET') {
        const fid = Number(officePreviewMatch[1]);
        const file = db.prepare('SELECT * FROM files WHERE id = ?').get(fid);
        if (!file) return sendJson(res, 404, { error: '文件不存在' }), true;
        const absPath = resolveSafeDataPath(dataDir, file.rel_path);
        if (!fs.existsSync(absPath)) return sendJson(res, 404, { error: '磁盘原文件不存在' }), true;
        try {
          const preview = await parseOfficeFilePreview(absPath, file.original_name);
          return sendJson(res, 200, { preview }), true;
        } catch (err) {
          return sendJson(res, 400, { error: err.message || '办公文档解析失败' }), true;
        }
      }

      // #15 Restore Soft-Deleted File
      const restoreFileMatch = pathname.match(/^\/api\/files\/(\d+)\/restore$/);
      if (restoreFileMatch && method === 'POST') {
        const fid = Number(restoreFileMatch[1]);
        db.prepare("UPDATE files SET deleted_at = '' WHERE id = ?").run(fid);
        return sendJson(res, 200, { file: db.prepare('SELECT * FROM files WHERE id = ?').get(fid) }), true;
      }

      const fileMatch = pathname.match(/^\/api\/files\/(\d+)$/);
      if (fileMatch) {
        const id = Number(fileMatch[1]);
        const existing = db.prepare('SELECT * FROM files WHERE id = ?').get(id);
        if (!existing) return sendJson(res, 404, { error: '文件不存在' }), true;

        if (method === 'PATCH') {
          const body = await readJsonBody(req);
          const nextName = body.original_name !== undefined ? String(body.original_name).trim().slice(0, 180) || existing.original_name : existing.original_name;
          const nextTags = body.tags_json !== undefined
            ? String(body.tags_json)
            : (Array.isArray(body.tags) ? JSON.stringify(body.tags) : (existing.tags_json || '[]'));
          db.prepare(`
            UPDATE files
            SET original_name = ?, module = ?, folder_id = ?, tags_json = ?, is_starred = ?, notes = ?, extracted_text = ?, ai_summary = ?, last_opened_at = ?
            WHERE id = ?
          `).run(
            nextName,
            body.module !== undefined ? String(body.module) : existing.module,
            body.folder_id !== undefined ? Number(body.folder_id || 0) : (existing.folder_id || 0),
            nextTags,
            body.is_starred !== undefined ? (body.is_starred ? 1 : 0) : (existing.is_starred || 0),
            body.notes !== undefined ? String(body.notes) : (existing.notes || ''),
            body.extracted_text !== undefined ? String(body.extracted_text) : existing.extracted_text,
            body.ai_summary !== undefined ? String(body.ai_summary) : existing.ai_summary,
            body.last_opened_at !== undefined ? String(body.last_opened_at) : (existing.last_opened_at || ''),
            id,
          );
          return sendJson(res, 200, { file: db.prepare('SELECT * FROM files WHERE id = ?').get(id) }), true;
        }
        if (method === 'DELETE') {
          const permanent = urlObj.searchParams.get('permanent') === '1';
          if (permanent || existing.deleted_at) {
            deleteStoredFile(dataDir, existing.rel_path);
            db.prepare('DELETE FROM files WHERE id = ?').run(id);
          } else {
            db.prepare('UPDATE files SET deleted_at = ? WHERE id = ?').run(new Date().toISOString(), id);
          }
          return sendJson(res, 200, { ok: true, permanent: Boolean(permanent || existing.deleted_at), storageStats: getStorageStats(dataDir) }), true;
        }
      }

  return false;
}
