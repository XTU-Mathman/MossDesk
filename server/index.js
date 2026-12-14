import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  PROJECT_ROOT,
  getMonthHeatmap,
  getRecordedDays,
  getSettingsMap,
  getTodayStr,
  initDatabase,
  setSettingsMap,
} from './db.js';
import {
  buildExportBundle,
  createBackupSnapshot,
  deleteStoredFile,
  getStorageStats,
  guessMimeType,
  resolveSafeDataPath,
  saveUploadedFile,
  syncNoteToDisk,
} from './storage.js';
import {
  breakdownTasksWithAi,
  chatWithAi,
  chatWithBookAi,
  generateBookStudyCard,
  generateWeeklyReview,
  isAiConfigured,
  summarizeFileWithAi,
  testAiConnection,
  translateWithBookAi,
} from './ai.js';
import {
  ensureTodayNews,
  fetchAndStoreDailyNews,
  getDailyNewsPayload,
  startDailyNewsScheduler,
} from './news.js';
import {
  extractEpubCoverBuffer,
  getEpubChapterContent,
  parseEpubBook,
  parseTxtBook,
} from './ebook.js';

const DEFAULT_PORT = Number(process.env.MOSSDESK_PORT || 3847);
const DIST_DIR = path.join(PROJECT_ROOT, 'dist');

export function createMossServer() {
  const { db, dbPath, dataDir } = initDatabase();

  function sendJson(res, statusCode, payload) {
    const body = JSON.stringify(payload);
    res.writeHead(statusCode, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    res.end(body);
  }

  function readRawBody(req, maxBytes = 100 * 1024 * 1024) {
    return new Promise((resolve, reject) => {
      const chunks = [];
      let total = 0;
      req.on('data', (chunk) => {
        total += chunk.length;
        if (total > maxBytes) {
          reject(new Error('请求体超过大小限制（最大 100MB）'));
          req.destroy();
          return;
        }
        chunks.push(chunk);
      });
      req.on('end', () => resolve(Buffer.concat(chunks)));
      req.on('error', reject);
    });
  }

  async function readJsonBody(req) {
    const raw = await readRawBody(req, 10 * 1024 * 1024);
    if (!raw.length) return {};
    try {
      return JSON.parse(raw.toString('utf8'));
    } catch {
      throw new Error('无效的 JSON 请求体');
    }
  }

  function getBootstrapPayload(urlObj) {
    const today = getTodayStr();
    const year = Number(urlObj.searchParams.get('year') || today.slice(0, 4));
    const month = Number(urlObj.searchParams.get('month') || today.slice(5, 7));

    const tasks = db.prepare(`
      SELECT t.*, f.original_name AS file_name
      FROM tasks t
      LEFT JOIN files f ON t.file_id = f.id
      ORDER BY t.done ASC, t.due_date DESC, t.id DESC
    `).all();
    const goals = db.prepare('SELECT * FROM goals ORDER BY id ASC').all();
    const books = db.prepare(`
      SELECT r.*, f.original_name AS file_name, f.category AS file_category, f.rel_path AS file_rel_path
      FROM reading r
      LEFT JOIN files f ON r.file_id = f.id
      ORDER BY r.is_pinned DESC, r.is_current DESC, CASE r.status WHEN 'reading' THEN 0 WHEN 'want' THEN 1 ELSE 2 END, r.updated_at DESC, r.id DESC
    `).all();
    const reading = books.find((b) => b.is_current === 1) || books[0] || null;
    const files = db.prepare('SELECT * FROM files ORDER BY id DESC').all();
    const notes = db.prepare('SELECT * FROM notes ORDER BY updated_at DESC, id DESC').all();
    const latestReview = db.prepare('SELECT * FROM ai_reviews ORDER BY id DESC LIMIT 1').get() || null;
    const settings = getSettingsMap(db);

    return {
      today,
      tasks,
      goals,
      reading,
      books,
      files,
      notes,
      latestReview,
      settings,
      aiConfigured: isAiConfigured(settings),
      recordedDays: getRecordedDays(db),
      heatmap: { year, month, days: getMonthHeatmap(db, year, month) },
      storageStats: getStorageStats(dataDir),
      dailyNews: getDailyNewsPayload(db, today),
    };
  }

  function serveStatic(req, res, pathname) {
    if (!fs.existsSync(DIST_DIR)) {
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('MossDesk backend is running. Run "npm run build" or use Vite dev server.');
      return;
    }

    const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    let target = path.resolve(DIST_DIR, rel);
    if (!target.startsWith(DIST_DIR)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }

    if (!fs.existsSync(target) || fs.statSync(target).isDirectory()) {
      target = path.join(DIST_DIR, 'index.html');
    }

    const mime = guessMimeType(target);
    res.writeHead(200, { 'Content-Type': mime });
    fs.createReadStream(target).pipe(res);
  }

  const server = http.createServer(async (req, res) => {
    const urlObj = new URL(req.url || '/', 'http://127.0.0.1');
    const pathname = urlObj.pathname;
    const method = req.method || 'GET';

    try {
      // --- Bootstrap & Heatmap ---
      if (method === 'GET' && pathname === '/api/bootstrap') {
        return sendJson(res, 200, getBootstrapPayload(urlObj));
      }

      if (method === 'GET' && pathname === '/api/heatmap') {
        const today = getTodayStr();
        const year = Number(urlObj.searchParams.get('year') || today.slice(0, 4));
        const month = Number(urlObj.searchParams.get('month') || today.slice(5, 7));
        return sendJson(res, 200, { year, month, days: getMonthHeatmap(db, year, month) });
      }

      // --- Daily News ---
      if (method === 'GET' && pathname === '/api/news') {
        const today = getTodayStr();
        const date = urlObj.searchParams.get('date') || today;
        const payload = date === today ? await ensureTodayNews(db) : getDailyNewsPayload(db, date);
        return sendJson(res, 200, payload);
      }

      if (method === 'POST' && pathname === '/api/news/refresh') {
        const payload = await fetchAndStoreDailyNews(db, getTodayStr());
        return sendJson(res, 200, payload);
      }

      // --- Tasks CRUD ---
      if (method === 'POST' && pathname === '/api/tasks') {
        const body = await readJsonBody(req);
        const title = String(body.title || '').trim();
        if (!title) return sendJson(res, 400, { error: '任务内容不能为空' });

        const nowIso = new Date().toISOString();
        const info = db.prepare(`
          INSERT INTO tasks (title, module, priority, due_date, done, file_id, notes, created_at)
          VALUES (?, ?, ?, ?, 0, ?, ?, ?)
        `).run(
          title,
          body.module || 'temp',
          body.priority || 'P1',
          body.due_date || getTodayStr(),
          body.file_id ? Number(body.file_id) : null,
          body.notes || '',
          nowIso,
        );
        const task = db.prepare(`
          SELECT t.*, f.original_name AS file_name FROM tasks t LEFT JOIN files f ON t.file_id = f.id WHERE t.id = ?
        `).get(info.lastInsertRowid);
        return sendJson(res, 201, { task });
      }

      if (method === 'POST' && pathname === '/api/tasks/batch') {
        const body = await readJsonBody(req);
        const items = Array.isArray(body.tasks) ? body.tasks : [];
        if (!items.length) return sendJson(res, 400, { error: '没有可导入的任务' });

        const nowIso = new Date().toISOString();
        const stmt = db.prepare(`
          INSERT INTO tasks (title, module, priority, due_date, done, file_id, notes, created_at)
          VALUES (?, ?, ?, ?, 0, ?, ?, ?)
        `);
        const created = [];
        for (const item of items) {
          const title = String(item.title || '').trim();
          if (!title) continue;
          const info = stmt.run(
            title,
            item.module || 'research',
            item.priority || 'P1',
            item.due_date || getTodayStr(),
            item.file_id ? Number(item.file_id) : null,
            item.notes || '',
            nowIso,
          );
          created.push(db.prepare('SELECT * FROM tasks WHERE id = ?').get(info.lastInsertRowid));
        }
        return sendJson(res, 201, { tasks: created });
      }

      const taskMatch = pathname.match(/^\/api\/tasks\/(\d+)$/);
      if (taskMatch) {
        const id = Number(taskMatch[1]);
        if (method === 'PATCH') {
          const body = await readJsonBody(req);
          const existing = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
          if (!existing) return sendJson(res, 404, { error: '任务不存在' });

          const doneVal = body.done !== undefined ? (body.done ? 1 : 0) : existing.done;
          const doneAt = doneVal === 1 ? (existing.done_at || new Date().toISOString()) : null;

          db.prepare(`
            UPDATE tasks
            SET title = ?, module = ?, priority = ?, due_date = ?, done = ?, done_at = ?, file_id = ?, notes = ?
            WHERE id = ?
          `).run(
            body.title !== undefined ? String(body.title).trim() : existing.title,
            body.module !== undefined ? body.module : existing.module,
            body.priority !== undefined ? body.priority : existing.priority,
            body.due_date !== undefined ? body.due_date : existing.due_date,
            doneVal,
            doneAt,
            body.file_id !== undefined ? (body.file_id ? Number(body.file_id) : null) : existing.file_id,
            body.notes !== undefined ? String(body.notes) : existing.notes,
            id,
          );
          const task = db.prepare(`
            SELECT t.*, f.original_name AS file_name FROM tasks t LEFT JOIN files f ON t.file_id = f.id WHERE t.id = ?
          `).get(id);
          return sendJson(res, 200, { task });
        }
        if (method === 'DELETE') {
          db.prepare('DELETE FROM tasks WHERE id = ?').run(id);
          return sendJson(res, 200, { ok: true });
        }
      }

      // --- Goals ---
      const goalMatch = pathname.match(/^\/api\/goals\/(\d+)$/);
      if (goalMatch && method === 'PATCH') {
        const id = Number(goalMatch[1]);
        const existing = db.prepare('SELECT * FROM goals WHERE id = ?').get(id);
        if (!existing) return sendJson(res, 404, { error: '目标不存在' });
        const body = await readJsonBody(req);
        const clamp = (n) => Math.max(0, Math.min(100, Number(n)));

        db.prepare(`
          UPDATE goals
          SET week_goal = ?, week_pct = ?, stage_goal = ?, stage_pct = ?, updated_at = ?
          WHERE id = ?
        `).run(
          body.week_goal !== undefined ? String(body.week_goal) : existing.week_goal,
          body.week_pct !== undefined ? clamp(body.week_pct) : existing.week_pct,
          body.stage_goal !== undefined ? String(body.stage_goal) : existing.stage_goal,
          body.stage_pct !== undefined ? clamp(body.stage_pct) : existing.stage_pct,
          new Date().toISOString(),
          id,
        );
        return sendJson(res, 200, { goal: db.prepare('SELECT * FROM goals WHERE id = ?').get(id) });
      }

      // --- Serve Stored Book Cover Images ---
      const coverFileMatch = pathname.match(/^\/api\/covers\/([^/]+)$/);
      if (coverFileMatch && method === 'GET') {
        const safeName = path.basename(decodeURIComponent(coverFileMatch[1]));
        const absPath = resolveSafeDataPath(dataDir, path.posix.join('files', 'covers', safeName));
        if (!fs.existsSync(absPath)) return sendJson(res, 404, { error: '封面不存在' });
        res.writeHead(200, {
          'Content-Type': guessMimeType(safeName),
          'Cache-Control': 'public, max-age=86400',
        });
        fs.createReadStream(absPath).pipe(res);
        return;
      }

      // --- OPDS Personal Library Feed Fetch & Direct Import ---
      if (method === 'POST' && pathname === '/api/books/opds-fetch') {
        const body = await readJsonBody(req);
        const feedUrl = String(body.url || '').trim();
        if (!/^https?:\/\//i.test(feedUrl)) {
          return sendJson(res, 400, { error: '请输入有效的 OPDS 订阅地址（http:// 或 https://）' });
        }
        let xmlText = '';
        try {
          const resp = await fetch(feedUrl, {
            headers: { 'User-Agent': 'MossDesk-OPDS/0.2', Accept: 'application/atom+xml, application/xml, text/xml, */*' },
            signal: AbortSignal.timeout(15000),
          });
          if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
          xmlText = await resp.text();
        } catch (err) {
          return sendJson(res, 502, { error: `无法拉取 OPDS 书库：${err.message}` });
        }

        const feedTitleMatch = xmlText.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
        const feedTitle = feedTitleMatch ? feedTitleMatch[1].replace(/<[^>]+>/g, '').trim() : 'OPDS 书库';
        const entries = [];
        const entryRe = /<entry\b[\s\S]*?<\/entry>/gi;
        let em;
        while ((em = entryRe.exec(xmlText)) !== null && entries.length < 40) {
          const block = em[0];
          const tMatch = block.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
          const aMatch = block.match(/<author[^>]*>[\s\S]*?<name[^>]*>([\s\S]*?)<\/name>/i);
          const sMatch = block.match(/<(?:summary|content)[^>]*>([\s\S]*?)<\/(?:summary|content)>/i);

          let downloadUrl = '';
          let downloadType = '';
          let navUrl = '';
          let coverUrl = '';
          const linkRe = /<link\b([^>]+)\/?>/gi;
          let lm;
          while ((lm = linkRe.exec(block)) !== null) {
            const attrs = lm[1];
            const hrefM = attrs.match(/href\s*=\s*["']([^"']+)["']/i);
            const relM = attrs.match(/rel\s*=\s*["']([^"']+)["']/i);
            const typeM = attrs.match(/type\s*=\s*["']([^"']+)["']/i);
            if (!hrefM) continue;
            let absHref = hrefM[1].replace(/&amp;/g, '&');
            try { absHref = new URL(absHref, feedUrl).href; } catch { /* keep */ }
            const rel = (relM?.[1] || '').toLowerCase();
            const type = (typeM?.[1] || '').toLowerCase();

            if ((rel.includes('acquisition') || type.includes('epub') || type.includes('pdf') || type.includes('text/plain')) && !downloadUrl) {
              if (type.includes('epub') || type.includes('pdf') || type.includes('text/plain') || /\.(epub|pdf|txt)(\?|$)/i.test(absHref)) {
                downloadUrl = absHref;
                downloadType = type;
              }
            }
            if ((rel.includes('image') || rel.includes('thumbnail')) && !coverUrl) {
              coverUrl = absHref;
            }
            if ((rel === 'subsection' || type.includes('atom+xml')) && !navUrl) {
              navUrl = absHref;
            }
          }

          const title = (tMatch?.[1] || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, '').trim();
          const author = (aMatch?.[1] || '').replace(/<[^>]+>/g, '').trim();
          const summary = (sMatch?.[1] || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 180);
          if (title) {
            entries.push({ title, author, summary, downloadUrl, downloadType, navUrl, coverUrl });
          }
        }
        return sendJson(res, 200, { feedTitle, feedUrl, entries });
      }

      if (method === 'POST' && pathname === '/api/books/opds-import') {
        const body = await readJsonBody(req);
        const dlUrl = String(body.downloadUrl || '').trim();
        if (!/^https?:\/\//i.test(dlUrl)) return sendJson(res, 400, { error: '无效的电子书下载链接' });

        let fileBuf;
        let contentType = String(body.downloadType || 'application/octet-stream');
        try {
          const resp = await fetch(dlUrl, {
            headers: { 'User-Agent': 'MossDesk-OPDS/0.2' },
            signal: AbortSignal.timeout(30000),
          });
          if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
          contentType = resp.headers.get('content-type') || contentType;
          fileBuf = Buffer.from(await resp.arrayBuffer());
        } catch (err) {
          return sendJson(res, 502, { error: `下载电子书失败：${err.message}` });
        }

        const ext = contentType.includes('pdf') || /\.pdf(\?|$)/i.test(dlUrl)
          ? '.pdf'
          : contentType.includes('text/plain') || /\.txt(\?|$)/i.test(dlUrl)
            ? '.txt'
            : '.epub';
        const rawTitle = String(body.title || 'OPDS电子书').trim();
        const saved = saveUploadedFile({
          dataDir,
          buffer: fileBuf,
          originalName: `${rawTitle}${ext}`,
          mimeType: contentType,
          category: 'auto',
        });

        const nowIso = new Date().toISOString();
        const fInfo = db.prepare(`
          INSERT INTO files (original_name, stored_name, rel_path, category, module, mime_type, size_bytes, extracted_text, ai_summary, created_at)
          VALUES (?, ?, ?, ?, '阅读', ?, ?, ?, '', ?)
        `).run(saved.originalName, saved.storedName, saved.relPath, saved.category, saved.mimeType, saved.sizeBytes, saved.extractedText, nowIso);
        const fileId = fInfo.lastInsertRowid;

        let coverImage = '';
        let finalTitle = rawTitle;
        let finalAuthor = String(body.author || '').trim();
        if (ext === '.epub') {
          try {
            const absPath = resolveSafeDataPath(dataDir, saved.relPath);
            const parsed = await parseEpubBook(absPath);
            if (parsed.metaTitle) finalTitle = parsed.metaTitle;
            if (parsed.metaAuthor && !finalAuthor) finalAuthor = parsed.metaAuthor;
            const cov = await extractEpubCoverBuffer(absPath);
            if (cov?.buffer) {
              const covDir = path.join(dataDir, 'files', 'covers');
              fs.mkdirSync(covDir, { recursive: true });
              const covName = `epub_${Date.now()}${cov.ext}`;
              fs.writeFileSync(path.join(covDir, covName), cov.buffer);
              coverImage = `/api/covers/${covName}`;
            }
          } catch {
            // keep defaults
          }
        }

        const bInfo = db.prepare(`
          INSERT INTO reading (title, author, progress, minutes, excerpts, file_id, notes, category, status, cover_color, cover_image, shelf_group, rating, is_current, created_at, updated_at)
          VALUES (?, ?, 0, 0, 0, ?, ?, '小说文学', 'reading', 'indigo', ?, 'OPDS 书库', 0, 0, ?, ?)
        `).run(finalTitle, finalAuthor, fileId, `通过 OPDS 导入：${dlUrl}`, coverImage, nowIso, nowIso);
        const book = db.prepare(`
          SELECT r.*, f.original_name AS file_name, f.category AS file_category, f.rel_path AS file_rel_path
          FROM reading r LEFT JOIN files f ON r.file_id = f.id WHERE r.id = ?
        `).get(bInfo.lastInsertRowid);
        return sendJson(res, 201, { book });
      }

      // --- Cross-Book Notes Plaza (#25) ---
      if (method === 'GET' && pathname === '/api/books/all-notes') {
        const rows = db.prepare(`
          SELECT bn.*, r.title AS book_title, r.author AS book_author, r.cover_color AS book_cover_color,
                 r.file_id AS book_file_id, f.original_name AS file_name, f.category AS file_category
          FROM book_notes bn
          JOIN reading r ON bn.book_id = r.id
          LEFT JOIN files f ON r.file_id = f.id
          ORDER BY bn.created_at DESC, bn.id DESC
          LIMIT 500
        `).all();
        return sendJson(res, 200, { notes: rows });
      }

      // --- Bookshelf / Reading CRUD ---
      if (method === 'POST' && pathname === '/api/books') {
        const body = await readJsonBody(req);
        const title = String(body.title || '').trim();
        if (!title) return sendJson(res, 400, { error: '书名不能为空' });

        const nowIso = new Date().toISOString();
        const isCurrent = body.is_current ? 1 : 0;
        if (isCurrent === 1) {
          db.prepare('UPDATE reading SET is_current = 0').run();
        }
        const progress = Math.max(0, Math.min(100, Number(body.progress || 0)));
        const status = body.status || (progress >= 100 ? 'finished' : progress > 0 ? 'reading' : 'want');

        const info = db.prepare(`
          INSERT INTO reading (title, author, progress, minutes, excerpts, file_id, notes, category, status, cover_color, cover_image, shelf_group, is_pinned, rating, is_current, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          title,
          String(body.author || '').trim(),
          progress,
          Math.max(0, Number(body.minutes || 0)),
          Math.max(0, Number(body.excerpts || 0)),
          body.file_id ? Number(body.file_id) : null,
          String(body.notes || ''),
          String(body.category || '小说文学').trim() || '小说文学',
          status,
          String(body.cover_color || 'matcha'),
          String(body.cover_image || ''),
          String(body.shelf_group || '').trim(),
          body.is_pinned ? 1 : 0,
          Math.max(0, Math.min(5, Number(body.rating || 0))),
          isCurrent,
          nowIso,
          nowIso,
        );
        const book = db.prepare(`
          SELECT r.*, f.original_name AS file_name, f.category AS file_category, f.rel_path AS file_rel_path
          FROM reading r LEFT JOIN files f ON r.file_id = f.id WHERE r.id = ?
        `).get(info.lastInsertRowid);
        return sendJson(res, 201, { book });
      }

      const readingMatch = pathname.match(/^\/api\/(?:reading|books)\/(\d+)$/);
      if (readingMatch) {
        const id = Number(readingMatch[1]);
        const existing = db.prepare('SELECT * FROM reading WHERE id = ?').get(id);
        if (!existing) return sendJson(res, 404, { error: '书籍不存在' });

        if (method === 'PATCH') {
          const body = await readJsonBody(req);
          const nextCurrent = body.is_current !== undefined ? (body.is_current ? 1 : 0) : existing.is_current;
          if (nextCurrent === 1) {
            db.prepare('UPDATE reading SET is_current = 0 WHERE id != ?').run(id);
          }

          const nextProgress = body.progress !== undefined
            ? Math.max(0, Math.min(100, Number(body.progress)))
            : existing.progress;
          let nextStatus = body.status !== undefined ? String(body.status) : existing.status;
          if (body.status === undefined && body.progress !== undefined) {
            if (nextProgress >= 100) nextStatus = 'finished';
            else if (nextProgress > 0 && nextStatus === 'want') nextStatus = 'reading';
          }

          db.prepare(`
            UPDATE reading
            SET title = ?, author = ?, progress = ?, minutes = ?, excerpts = ?, file_id = ?, notes = ?,
                category = ?, status = ?, cover_color = ?, cover_image = ?, shelf_group = ?, is_pinned = ?,
                rating = ?, is_current = ?, updated_at = ?
            WHERE id = ?
          `).run(
            body.title !== undefined ? String(body.title).trim() || existing.title : existing.title,
            body.author !== undefined ? String(body.author).trim() : existing.author,
            nextProgress,
            body.minutes !== undefined ? Math.max(0, Number(body.minutes)) : existing.minutes,
            body.excerpts !== undefined ? Math.max(0, Number(body.excerpts)) : existing.excerpts,
            body.file_id !== undefined ? (body.file_id ? Number(body.file_id) : null) : existing.file_id,
            body.notes !== undefined ? String(body.notes) : existing.notes,
            body.category !== undefined ? String(body.category) : existing.category,
            nextStatus,
            body.cover_color !== undefined ? String(body.cover_color) : existing.cover_color,
            body.cover_image !== undefined ? String(body.cover_image) : (existing.cover_image || ''),
            body.shelf_group !== undefined ? String(body.shelf_group).trim() : (existing.shelf_group || ''),
            body.is_pinned !== undefined ? (body.is_pinned ? 1 : 0) : (existing.is_pinned || 0),
            body.rating !== undefined ? Math.max(0, Math.min(5, Number(body.rating))) : existing.rating,
            nextCurrent,
            new Date().toISOString(),
            id,
          );
          const book = db.prepare(`
            SELECT r.*, f.original_name AS file_name, f.category AS file_category, f.rel_path AS file_rel_path
            FROM reading r LEFT JOIN files f ON r.file_id = f.id WHERE r.id = ?
          `).get(id);
          return sendJson(res, 200, { reading: book, book });
        }

        if (method === 'DELETE') {
          db.prepare('DELETE FROM reading WHERE id = ?').run(id);
          // Reassign current book if we deleted the current one
          if (existing.is_current === 1) {
            const fallback = db.prepare('SELECT id FROM reading ORDER BY updated_at DESC LIMIT 1').get();
            if (fallback) db.prepare('UPDATE reading SET is_current = 1 WHERE id = ?').run(fallback.id);
          }
          return sendJson(res, 200, { ok: true });
        }
      }

      // --- Custom Book Cover Image Upload / Reset ---
      const bookCoverMatch = pathname.match(/^\/api\/books\/(\d+)\/cover$/);
      if (bookCoverMatch) {
        const bookId = Number(bookCoverMatch[1]);
        const existing = db.prepare('SELECT * FROM reading WHERE id = ?').get(bookId);
        if (!existing) return sendJson(res, 404, { error: '书籍不存在' });
        if (method === 'POST') {
          const buf = await readRawBody(req, 15 * 1024 * 1024);
          if (!buf.length) return sendJson(res, 400, { error: '封面图片不能为空' });
          const orig = req.headers['x-filename'] ? decodeURIComponent(String(req.headers['x-filename'])) : 'cover.jpg';
          const ext = path.extname(orig).toLowerCase() || '.jpg';
          const covDir = path.join(dataDir, 'files', 'covers');
          fs.mkdirSync(covDir, { recursive: true });
          const covName = `book_${bookId}_${Date.now()}${ext}`;
          fs.writeFileSync(path.join(covDir, covName), buf);
          const coverUrl = `/api/covers/${covName}`;
          db.prepare('UPDATE reading SET cover_image = ?, updated_at = ? WHERE id = ?').run(coverUrl, new Date().toISOString(), bookId);
          const book = db.prepare(`
            SELECT r.*, f.original_name AS file_name, f.category AS file_category, f.rel_path AS file_rel_path
            FROM reading r LEFT JOIN files f ON r.file_id = f.id WHERE r.id = ?
          `).get(bookId);
          return sendJson(res, 200, { book, coverImage: coverUrl });
        }
        if (method === 'DELETE') {
          db.prepare("UPDATE reading SET cover_image = '', updated_at = ? WHERE id = ?").run(new Date().toISOString(), bookId);
          const book = db.prepare(`
            SELECT r.*, f.original_name AS file_name, f.category AS file_category, f.rel_path AS file_rel_path
            FROM reading r LEFT JOIN files f ON r.file_id = f.id WHERE r.id = ?
          `).get(bookId);
          return sendJson(res, 200, { book });
        }
      }

      // --- Reader Position, Bookmarks, Notes & Export to Knowledge Base ---
      const readerDataMatch = pathname.match(/^\/api\/books\/(\d+)\/reader-data$/);
      if (readerDataMatch && method === 'GET') {
        const bookId = Number(readerDataMatch[1]);
        const book = db.prepare(`
          SELECT r.*, f.original_name AS file_name, f.category AS file_category, f.rel_path AS file_rel_path
          FROM reading r LEFT JOIN files f ON r.file_id = f.id WHERE r.id = ?
        `).get(bookId);
        if (!book) return sendJson(res, 404, { error: '书籍不存在' });

        const bookmarks = db.prepare('SELECT * FROM book_bookmarks WHERE book_id = ? ORDER BY scroll_ratio ASC, id DESC').all(bookId);
        const notes = db.prepare('SELECT * FROM book_notes WHERE book_id = ? ORDER BY created_at DESC, id DESC').all(bookId);
        const aiMessages = db.prepare('SELECT * FROM book_ai_messages WHERE book_id = ? ORDER BY id ASC').all(bookId);
        const settings = getSettingsMap(db);
        return sendJson(res, 200, {
          book,
          bookmarks,
          notes,
          aiMessages,
          aiConfigured: isAiConfigured(settings),
          aiModel: settings.ai_model || '',
          bookReadable: Boolean(book.file_id),
        });
      }

      const bookStructureMatch = pathname.match(/^\/api\/books\/(\d+)\/structure$/);
      if (bookStructureMatch && method === 'GET') {
        const bookId = Number(bookStructureMatch[1]);
        const book = db.prepare(`
          SELECT r.*, f.original_name AS file_name, f.category AS file_category, f.rel_path AS file_rel_path
          FROM reading r LEFT JOIN files f ON r.file_id = f.id WHERE r.id = ?
        `).get(bookId);
        if (!book || !book.file_rel_path) return sendJson(res, 404, { error: '书籍文件不存在' });
        const absPath = resolveSafeDataPath(dataDir, book.file_rel_path);
        if (!fs.existsSync(absPath)) return sendJson(res, 404, { error: '本地书籍文件丢失' });

        if (/\.epub$/i.test(book.file_name || '')) {
          const parsed = await parseEpubBook(absPath);
          return sendJson(res, 200, {
            format: 'epub',
            metaTitle: parsed.metaTitle,
            metaAuthor: parsed.metaAuthor,
            totalChars: parsed.totalChars,
            chapters: parsed.chapters.map((c) => ({ index: c.index, title: c.title, charCount: c.charCount })),
          });
        }
        if (/\.txt$/i.test(book.file_name || '')) {
          const parsed = parseTxtBook(absPath);
          return sendJson(res, 200, {
            format: 'txt',
            encoding: parsed.encoding,
            totalChars: parsed.totalChars,
            hasDetectedChapters: parsed.hasDetectedChapters,
            chapters: parsed.chapters.map((c) => ({ index: c.index, title: c.title, charCount: c.charCount })),
          });
        }
        return sendJson(res, 200, { format: 'raw', chapters: [] });
      }

      const bookChapterMatch = pathname.match(/^\/api\/books\/(\d+)\/chapter\/(\d+)$/);
      if (bookChapterMatch && method === 'GET') {
        const bookId = Number(bookChapterMatch[1]);
        const chapterIdx = Number(bookChapterMatch[2]);
        const book = db.prepare(`
          SELECT r.*, f.original_name AS file_name, f.category AS file_category, f.rel_path AS file_rel_path
          FROM reading r LEFT JOIN files f ON r.file_id = f.id WHERE r.id = ?
        `).get(bookId);
        if (!book || !book.file_rel_path) return sendJson(res, 404, { error: '书籍文件不存在' });
        const absPath = resolveSafeDataPath(dataDir, book.file_rel_path);
        if (!fs.existsSync(absPath)) return sendJson(res, 404, { error: '本地书籍文件丢失' });

        if (/\.epub$/i.test(book.file_name || '')) {
          const ch = await getEpubChapterContent(absPath, chapterIdx);
          return sendJson(res, 200, { format: 'epub', ...ch });
        }
        if (/\.txt$/i.test(book.file_name || '')) {
          const parsed = parseTxtBook(absPath);
          const safeIdx = Math.max(0, Math.min(parsed.chapters.length - 1, chapterIdx));
          const ch = parsed.chapters[safeIdx];
          return sendJson(res, 200, {
            format: 'txt',
            index: ch.index,
            title: ch.title,
            text: ch.content,
            encoding: parsed.encoding,
          });
        }
        return sendJson(res, 400, { error: '该文件格式不支持按章读取' });
      }

      const bookAiChatMatch = pathname.match(/^\/api\/books\/(\d+)\/ai-chat$/);
      if (bookAiChatMatch) {
        const bookId = Number(bookAiChatMatch[1]);
        if (method === 'POST') {
          const body = await readJsonBody(req);
          const result = await chatWithBookAi(db, dataDir, bookId, body);
          return sendJson(res, 200, result);
        }
        if (method === 'DELETE') {
          db.prepare('DELETE FROM book_ai_messages WHERE book_id = ?').run(bookId);
          return sendJson(res, 200, { ok: true });
        }
      }

      const bookTranslateMatch = pathname.match(/^\/api\/books\/(\d+)\/translate$/);
      if (bookTranslateMatch && method === 'POST') {
        const bookId = Number(bookTranslateMatch[1]);
        const body = await readJsonBody(req);
        const result = await translateWithBookAi(db, bookId, body);
        return sendJson(res, 200, result);
      }

      const bookStudyCardMatch = pathname.match(/^\/api\/books\/(\d+)\/study-card$/);
      if (bookStudyCardMatch && method === 'POST') {
        const bookId = Number(bookStudyCardMatch[1]);
        const body = await readJsonBody(req);
        const result = await generateBookStudyCard(db, dataDir, bookId, body);
        return sendJson(res, 200, result);
      }

      const bookPosMatch = pathname.match(/^\/api\/books\/(\d+)\/position$/);
      if (bookPosMatch && method === 'POST') {
        const bookId = Number(bookPosMatch[1]);
        const existing = db.prepare('SELECT * FROM reading WHERE id = ?').get(bookId);
        if (!existing) return sendJson(res, 404, { error: '书籍不存在' });
        const body = await readJsonBody(req);

        const ratio = body.scroll_ratio !== undefined
          ? Math.max(0, Math.min(1, Number(body.scroll_ratio)))
          : existing.last_scroll_ratio;
        const scrollTop = body.scroll_top !== undefined
          ? Math.max(0, Math.round(Number(body.scroll_top)))
          : existing.last_scroll_top;
        const progress = body.progress !== undefined
          ? Math.max(0, Math.min(100, Math.round(Number(body.progress))))
          : Math.round(ratio * 100);
        const deltaMinutes = Math.max(0, Math.min(600, Math.round(Number(body.delta_minutes || 0))));
        const nextMinutes = (existing.minutes || 0) + deltaMinutes;
        const nextStatus = progress >= 99 ? 'finished' : (progress > 0 || deltaMinutes > 0 ? 'reading' : existing.status);
        const nowIso = new Date().toISOString();

        const lastPage = body.page_num !== undefined
          ? Math.max(1, Math.round(Number(body.page_num)))
          : (existing.last_page || 1);
        const lastChapterIndex = body.chapter_index !== undefined
          ? Math.max(0, Math.round(Number(body.chapter_index)))
          : (existing.last_chapter_index || 0);

        db.prepare(`
          UPDATE reading
          SET last_scroll_top = ?, last_scroll_ratio = ?, last_heading_id = ?, last_page = ?, last_chapter_index = ?,
              progress = ?, minutes = ?, status = ?, last_read_at = ?, updated_at = ?
          WHERE id = ?
        `).run(
          scrollTop,
          ratio,
          body.heading_id !== undefined ? String(body.heading_id) : (existing.last_heading_id || ''),
          lastPage,
          lastChapterIndex,
          progress,
          nextMinutes,
          nextStatus,
          nowIso,
          nowIso,
          bookId,
        );

        const book = db.prepare(`
          SELECT r.*, f.original_name AS file_name, f.category AS file_category, f.rel_path AS file_rel_path
          FROM reading r LEFT JOIN files f ON r.file_id = f.id WHERE r.id = ?
        `).get(bookId);
        return sendJson(res, 200, { book });
      }

      const bookBookmarksMatch = pathname.match(/^\/api\/books\/(\d+)\/bookmarks$/);
      if (bookBookmarksMatch && method === 'POST') {
        const bookId = Number(bookBookmarksMatch[1]);
        const existing = db.prepare('SELECT id FROM reading WHERE id = ?').get(bookId);
        if (!existing) return sendJson(res, 404, { error: '书籍不存在' });
        const body = await readJsonBody(req);
        const nowIso = new Date().toISOString();
        const ratio = Math.max(0, Math.min(1, Number(body.scroll_ratio || 0)));
        const progress = body.progress !== undefined ? Math.max(0, Math.min(100, Math.round(Number(body.progress)))) : Math.round(ratio * 100);

        const info = db.prepare(`
          INSERT INTO book_bookmarks (book_id, label, heading_title, excerpt, scroll_ratio, progress, page_num, chapter_index, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          bookId,
          String(body.label || `书签 · ${progress}%`).trim(),
          String(body.heading_title || '').trim(),
          String(body.excerpt || '').trim().slice(0, 200),
          ratio,
          progress,
          Math.max(0, Math.round(Number(body.page_num || 0))),
          Math.max(0, Math.round(Number(body.chapter_index || 0))),
          nowIso,
        );
        return sendJson(res, 201, { bookmark: db.prepare('SELECT * FROM book_bookmarks WHERE id = ?').get(info.lastInsertRowid) });
      }

      const delBookmarkMatch = pathname.match(/^\/api\/bookmarks\/(\d+)$/);
      if (delBookmarkMatch && method === 'DELETE') {
        db.prepare('DELETE FROM book_bookmarks WHERE id = ?').run(Number(delBookmarkMatch[1]));
        return sendJson(res, 200, { ok: true });
      }

      const bookNotesMatch = pathname.match(/^\/api\/books\/(\d+)\/notes$/);
      if (bookNotesMatch && method === 'POST') {
        const bookId = Number(bookNotesMatch[1]);
        const existing = db.prepare('SELECT id FROM reading WHERE id = ?').get(bookId);
        if (!existing) return sendJson(res, 404, { error: '书籍不存在' });
        const body = await readJsonBody(req);
        const quote = String(body.quote || '').trim();
        const noteText = String(body.note || '').trim();
        if (!quote && !noteText) return sendJson(res, 400, { error: '摘录或笔记内容不能同时为空' });

        const nowIso = new Date().toISOString();
        const ratio = Math.max(0, Math.min(1, Number(body.scroll_ratio || 0)));
        const progress = body.progress !== undefined ? Math.max(0, Math.min(100, Math.round(Number(body.progress)))) : Math.round(ratio * 100);

        const anchorJson = body.anchor_json
          ? (typeof body.anchor_json === 'string' ? body.anchor_json : JSON.stringify(body.anchor_json)).slice(0, 16000)
          : '';
        const tagsStr = String(body.tags || '').trim().slice(0, 200);

        const info = db.prepare(`
          INSERT INTO book_notes (book_id, quote, note, color, heading_title, scroll_ratio, progress, page_num, chapter_index, anchor_json, tags, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          bookId,
          quote.slice(0, 1200),
          noteText.slice(0, 4000),
          String(body.color || 'green'),
          String(body.heading_title || '').trim(),
          ratio,
          progress,
          Math.max(0, Math.round(Number(body.page_num || 0))),
          Math.max(0, Math.round(Number(body.chapter_index || 0))),
          anchorJson,
          tagsStr,
          nowIso,
        );
        const count = db.prepare('SELECT COUNT(*) AS cnt FROM book_notes WHERE book_id = ?').get(bookId).cnt;
        db.prepare('UPDATE reading SET excerpts = ?, updated_at = ? WHERE id = ?').run(count, nowIso, bookId);

        return sendJson(res, 201, { note: db.prepare('SELECT * FROM book_notes WHERE id = ?').get(info.lastInsertRowid), excerpts: count });
      }

      const singleBookNoteMatch = pathname.match(/^\/api\/book-notes\/(\d+)$/);
      if (singleBookNoteMatch) {
        const noteId = Number(singleBookNoteMatch[1]);
        const existing = db.prepare('SELECT * FROM book_notes WHERE id = ?').get(noteId);
        if (!existing) return sendJson(res, 404, { error: '读书笔记不存在' });

        if (method === 'PATCH') {
          const body = await readJsonBody(req);
          db.prepare('UPDATE book_notes SET quote = ?, note = ?, color = ?, tags = ? WHERE id = ?').run(
            body.quote !== undefined ? String(body.quote).trim() : existing.quote,
            body.note !== undefined ? String(body.note).trim() : existing.note,
            body.color !== undefined ? String(body.color) : existing.color,
            body.tags !== undefined ? String(body.tags).trim().slice(0, 200) : (existing.tags || ''),
            noteId,
          );
          return sendJson(res, 200, { note: db.prepare('SELECT * FROM book_notes WHERE id = ?').get(noteId) });
        }

        if (method === 'DELETE') {
          db.prepare('DELETE FROM book_notes WHERE id = ?').run(noteId);
          const count = db.prepare('SELECT COUNT(*) AS cnt FROM book_notes WHERE book_id = ?').get(existing.book_id).cnt;
          db.prepare('UPDATE reading SET excerpts = ? WHERE id = ?').run(count, existing.book_id);
          return sendJson(res, 200, { ok: true, excerpts: count });
        }
      }

      // --- Export Book Notes to Anki CSV (#24) ---
      const exportAnkiMatch = pathname.match(/^\/api\/books\/(\d+)\/export-anki$/);
      if (exportAnkiMatch && method === 'GET') {
        const bookId = Number(exportAnkiMatch[1]);
        const book = db.prepare('SELECT * FROM reading WHERE id = ?').get(bookId);
        if (!book) return sendJson(res, 404, { error: '书籍不存在' });
        const bNotes = db.prepare('SELECT * FROM book_notes WHERE book_id = ? ORDER BY scroll_ratio ASC, id ASC').all(bookId);

        const csvEscape = (val) => `"${String(val || '').replace(/"/g, '""').replace(/\r?\n/g, '<br>')}"`;
        const bookTag = `MossDesk::${String(book.title || 'Book').replace(/\s+/g, '_')}`;
        const lines = ['Front,Back,Tags'];
        for (const item of bNotes) {
          const loc = item.page_num > 0 ? `第 ${item.page_num} 页` : (item.heading_title || `${item.progress}%`);
          const front = item.quote
            ? `【${book.title} · ${loc}】\n${item.quote}`
            : `【${book.title} · ${loc}】关键笔记复习`;
          const back = item.note || item.quote || '';
          const extraTags = String(item.tags || '')
            .split(/[\s,，]+/)
            .map((t) => t.replace(/^#/, '').trim())
            .filter(Boolean)
            .join(' ');
          lines.push([csvEscape(front), csvEscape(back), csvEscape(`${bookTag} ${extraTags}`.trim())].join(','));
        }

        const csvContent = `\uFEFF${lines.join('\r\n')}`;
        res.writeHead(200, {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(`${book.title}_Anki闪卡.csv`)}`,
        });
        res.end(csvContent);
        return;
      }

      const exportBookNotesMatch = pathname.match(/^\/api\/books\/(\d+)\/export-notes$/);
      if (exportBookNotesMatch && method === 'POST') {
        const bookId = Number(exportBookNotesMatch[1]);
        const book = db.prepare('SELECT * FROM reading WHERE id = ?').get(bookId);
        if (!book) return sendJson(res, 404, { error: '书籍不存在' });
        const bNotes = db.prepare('SELECT * FROM book_notes WHERE book_id = ? ORDER BY scroll_ratio ASC, id ASC').all(bookId);
        const bMarks = db.prepare('SELECT * FROM book_bookmarks WHERE book_id = ? ORDER BY scroll_ratio ASC, id ASC').all(bookId);

        const mdParts = [
          `> 作者：${book.author || '未知'} ｜ 分类：${book.category || '书籍'} ｜ 当前进度：${book.progress}% ｜ 累计阅读：${book.minutes} 分钟`,
          '',
        ];
        if (book.notes) {
          mdParts.push('## 总评与简介', '', book.notes, '');
        }
        if (bNotes.length > 0) {
          mdParts.push(`## 划线与笔记（${bNotes.length} 条）`, '');
          for (const item of bNotes) {
            const loc = [item.page_num > 0 ? `第 ${item.page_num} 页` : item.heading_title, `${item.progress}%`].filter(Boolean).join(' · ');
            const backlink = `[📍 回跳原书：${loc}](mossdesk://book/${bookId}?ratio=${item.scroll_ratio || 0}&page=${item.page_num || 0}&chapter=${item.chapter_index || 0})`;
            const tagLine = item.tags ? ` · 标签：${item.tags}` : '';
            if (item.quote) mdParts.push(`> ${item.quote.replace(/\n/g, '\n> ')}`, '');
            if (item.note) mdParts.push(`**笔记**（${backlink}${tagLine}）：\n\n${item.note}`, '');
            else mdParts.push(`*摘录位置：${backlink}${tagLine}*`, '');
            mdParts.push('---', '');
          }
        }
        if (bMarks.length > 0) {
          mdParts.push(`## 书签定位（${bMarks.length} 处）`, '');
          for (const bm of bMarks) {
            mdParts.push(`- **${bm.label}**（${bm.heading_title ? `${bm.heading_title} · ` : ''}${bm.progress}%）${bm.excerpt ? `：${bm.excerpt}` : ''}`);
          }
          mdParts.push('');
        }

        const folder = '读书笔记';
        const title = `《${book.title}》读书笔记`;
        const content = mdParts.join('\n');
        const nowIso = new Date().toISOString();

        const existingNote = db.prepare('SELECT * FROM notes WHERE folder = ? AND title = ?').get(folder, title);
        let savedNote;
        if (existingNote) {
          const relPath = syncNoteToDisk(dataDir, folder, title, content, existingNote.rel_path);
          db.prepare('UPDATE notes SET content = ?, rel_path = ?, updated_at = ? WHERE id = ?').run(content, relPath, nowIso, existingNote.id);
          savedNote = db.prepare('SELECT * FROM notes WHERE id = ?').get(existingNote.id);
        } else {
          const relPath = syncNoteToDisk(dataDir, folder, title, content);
          const info = db.prepare('INSERT INTO notes (folder, title, content, rel_path, updated_at, created_at) VALUES (?, ?, ?, ?, ?, ?)')
            .run(folder, title, content, relPath, nowIso, nowIso);
          savedNote = db.prepare('SELECT * FROM notes WHERE id = ?').get(info.lastInsertRowid);
        }
        return sendJson(res, 200, { note: savedNote });
      }

      // --- Local File Vault ---
      if (method === 'POST' && pathname === '/api/files') {
        const buffer = await readRawBody(req, 100 * 1024 * 1024);
        const rawName = req.headers['x-filename'] ? decodeURIComponent(String(req.headers['x-filename'])) : 'upload.bin';
        const moduleName = req.headers['x-module'] ? decodeURIComponent(String(req.headers['x-module'])) : '科研';
        const category = req.headers['x-category'] ? decodeURIComponent(String(req.headers['x-category'])) : 'auto';
        const mimeType = String(req.headers['x-mime'] || req.headers['content-type'] || 'application/octet-stream');

        const saved = saveUploadedFile({
          dataDir,
          buffer,
          originalName: rawName,
          mimeType,
          category,
        });

        const info = db.prepare(`
          INSERT INTO files (original_name, stored_name, rel_path, category, module, mime_type, size_bytes, extracted_text, ai_summary, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, '', ?)
        `).run(
          saved.originalName,
          saved.storedName,
          saved.relPath,
          saved.category,
          moduleName,
          saved.mimeType,
          saved.sizeBytes,
          saved.extractedText,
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
        return sendJson(res, 201, { file, ebookMeta, storageStats: getStorageStats(dataDir) });
      }

      const fileContentMatch = pathname.match(/^\/api\/files\/(\d+)\/content$/);
      if (fileContentMatch && method === 'GET') {
        const id = Number(fileContentMatch[1]);
        const file = db.prepare('SELECT * FROM files WHERE id = ?').get(id);
        if (!file) return sendJson(res, 404, { error: '文件不存在' });
        const absPath = resolveSafeDataPath(dataDir, file.rel_path);
        if (!fs.existsSync(absPath)) return sendJson(res, 404, { error: '磁盘上的原文件已被移动或删除' });

        const download = urlObj.searchParams.get('download') === '1';
        const disp = download ? 'attachment' : 'inline';
        res.writeHead(200, {
          'Content-Type': file.mime_type || guessMimeType(file.original_name),
          'Content-Disposition': `${disp}; filename*=UTF-8''${encodeURIComponent(file.original_name)}`,
          'Content-Length': fs.statSync(absPath).size,
        });
        fs.createReadStream(absPath).pipe(res);
        return;
      }

      const fileMatch = pathname.match(/^\/api\/files\/(\d+)$/);
      if (fileMatch) {
        const id = Number(fileMatch[1]);
        const existing = db.prepare('SELECT * FROM files WHERE id = ?').get(id);
        if (!existing) return sendJson(res, 404, { error: '文件不存在' });

        if (method === 'PATCH') {
          const body = await readJsonBody(req);
          db.prepare(`
            UPDATE files SET module = ?, extracted_text = ?, ai_summary = ? WHERE id = ?
          `).run(
            body.module !== undefined ? String(body.module) : existing.module,
            body.extracted_text !== undefined ? String(body.extracted_text) : existing.extracted_text,
            body.ai_summary !== undefined ? String(body.ai_summary) : existing.ai_summary,
            id,
          );
          return sendJson(res, 200, { file: db.prepare('SELECT * FROM files WHERE id = ?').get(id) });
        }
        if (method === 'DELETE') {
          deleteStoredFile(dataDir, existing.rel_path);
          db.prepare('DELETE FROM files WHERE id = ?').run(id);
          return sendJson(res, 200, { ok: true, storageStats: getStorageStats(dataDir) });
        }
      }

      // --- Knowledge Notes (Synced to .md on disk) ---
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
        return sendJson(res, 201, { note: db.prepare('SELECT * FROM notes WHERE id = ?').get(info.lastInsertRowid) });
      }

      const noteMatch = pathname.match(/^\/api\/notes\/(\d+)$/);
      if (noteMatch) {
        const id = Number(noteMatch[1]);
        const existing = db.prepare('SELECT * FROM notes WHERE id = ?').get(id);
        if (!existing) return sendJson(res, 404, { error: '笔记不存在' });

        if (method === 'PATCH') {
          const body = await readJsonBody(req);
          const folder = body.folder !== undefined ? String(body.folder).trim() || '未分类' : existing.folder;
          const title = body.title !== undefined ? String(body.title).trim() || '未命名笔记' : existing.title;
          const content = body.content !== undefined ? String(body.content) : existing.content;
          const relPath = syncNoteToDisk(dataDir, folder, title, content, existing.rel_path);

          db.prepare(`
            UPDATE notes SET folder = ?, title = ?, content = ?, rel_path = ?, updated_at = ? WHERE id = ?
          `).run(folder, title, content, relPath, new Date().toISOString(), id);
          return sendJson(res, 200, { note: db.prepare('SELECT * FROM notes WHERE id = ?').get(id) });
        }
        if (method === 'DELETE') {
          deleteStoredFile(dataDir, existing.rel_path);
          db.prepare('DELETE FROM notes WHERE id = ?').run(id);
          return sendJson(res, 200, { ok: true });
        }
      }

      // --- Settings ---
      if (method === 'PATCH' && pathname === '/api/settings') {
        const body = await readJsonBody(req);
        const allowed = ['theme', 'quote', 'ai_base_url', 'ai_api_key', 'ai_model', 'backup_dir', 'book_categories'];
        const patch = {};
        for (const k of allowed) {
          if (body[k] !== undefined) patch[k] = String(body[k]);
        }
        setSettingsMap(db, patch);
        const settings = getSettingsMap(db);
        return sendJson(res, 200, { settings, aiConfigured: isAiConfigured(settings) });
      }

      // --- Backup & Export ---
      if (method === 'POST' && pathname === '/api/backup/snapshot') {
        const settings = getSettingsMap(db);
        const result = createBackupSnapshot(db, dbPath, dataDir, settings.backup_dir || '');
        setSettingsMap(db, { last_backup_at: result.createdAt });
        return sendJson(res, 200, {
          snapshot: result,
          settings: getSettingsMap(db),
          storageStats: getStorageStats(dataDir),
        });
      }

      if (method === 'GET' && pathname === '/api/backup/export-json') {
        const bundle = buildExportBundle(db);
        const json = JSON.stringify(bundle, null, 2);
        res.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Disposition': `attachment; filename="mossdesk_backup_${getTodayStr()}.json"`,
        });
        res.end(json);
        return;
      }

      // --- AI Endpoints ---
      if (method === 'POST' && pathname === '/api/ai/test') {
        const body = await readJsonBody(req);
        const result = await testAiConnection(body);
        return sendJson(res, 200, result);
      }

      if (method === 'POST' && pathname === '/api/ai/review') {
        const review = await generateWeeklyReview(db);
        return sendJson(res, 200, { review });
      }

      if (method === 'POST' && pathname === '/api/ai/breakdown') {
        const body = await readJsonBody(req);
        const tasks = await breakdownTasksWithAi(db, body.prompt || '请结合我本周方向目标拆解今日任务', body.due_date || getTodayStr());
        return sendJson(res, 200, { tasks });
      }

      if (method === 'POST' && pathname === '/api/ai/summarize-file') {
        const body = await readJsonBody(req);
        const file = await summarizeFileWithAi(db, dataDir, Number(body.file_id));
        return sendJson(res, 200, { file });
      }

      if (method === 'POST' && pathname === '/api/ai/chat') {
        const body = await readJsonBody(req);
        const result = await chatWithAi(db, dataDir, body.message, body.history);
        return sendJson(res, 200, result);
      }

      // --- Static Frontend ---
      if (method === 'GET' && !pathname.startsWith('/api/')) {
        return serveStatic(req, res, pathname);
      }

      return sendJson(res, 404, { error: '接口不存在' });
    } catch (err) {
      const status = err.needsConfig ? 400 : 500;
      return sendJson(res, status, { error: err.message || '服务器内部错误', needsConfig: Boolean(err.needsConfig) });
    }
  });

  return { server, db, dataDir };
}

export function startServer(preferredPort = DEFAULT_PORT) {
  return new Promise((resolve, reject) => {
    const { server, db, dataDir } = createMossServer();
    const stopNewsScheduler = process.env.MOSSDESK_DISABLE_AUTO_NEWS === '1'
      ? () => {}
      : startDailyNewsScheduler(db);
    const tryListen = (portToTry) => {
      server.once('error', (err) => {
        if (err.code === 'EADDRINUSE' && portToTry !== 0) {
          tryListen(0);
        } else {
          reject(err);
        }
      });
      server.listen(portToTry, '127.0.0.1', () => {
        const addr = server.address();
        const actualPort = typeof addr === 'object' && addr ? addr.port : portToTry;
        console.log(`MossDesk server listening on http://127.0.0.1:${actualPort}`);
        console.log(`Local data vault: ${dataDir}`);
        resolve({
          server,
          db,
          dataDir,
          port: actualPort,
          close: () =>
            new Promise((done) => {
              stopNewsScheduler();
              server.close(() => {
                try { db.close(); } catch { /* ignore */ }
                done();
              });
            }),
        });
      });
    };
    tryListen(preferredPort);
  });
}

const isDirectRun = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isDirectRun) {
  startServer(DEFAULT_PORT);
}
