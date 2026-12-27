import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { getSettingsMap, getTodayStr } from '../db.js';
import { guessMimeType, resolveSafeDataPath, saveUploadedFile, syncNoteToDisk } from '../storage.js';
import { chatWithBookAi, generateBookStudyCard, isAiConfigured, translateWithBookAi } from '../ai.js';
import { decodeTextBuffer, extractEpubCoverBuffer, getEpubChapterContent, parseEpubBook, parseTxtBook } from '../ebook.js';

/**
 * Bookshelf, Reader, OPDS, Bookmarks, Notes & Anki export routes (#4.A).
 */
export async function handleBooksRoutes({ req, res, urlObj, pathname, method, db, dataDir, sendJson, readJsonBody, readRawBody }) {
      // --- Serve Stored Book Cover Images ---
      const coverFileMatch = pathname.match(/^\/api\/covers\/([^/]+)$/);
      if (coverFileMatch && method === 'GET') {
        const safeName = path.basename(decodeURIComponent(coverFileMatch[1]));
        const absPath = resolveSafeDataPath(dataDir, path.posix.join('files', 'covers', safeName));
        if (!fs.existsSync(absPath)) return sendJson(res, 404, { error: '封面不存在' }), true;
        res.writeHead(200, {
          'Content-Type': guessMimeType(safeName),
          'Cache-Control': 'public, max-age=86400',
        });
        fs.createReadStream(absPath).pipe(res);
        return true;
      }

      // --- OPDS Personal Library Feed Fetch & Direct Import ---
      if (method === 'POST' && pathname === '/api/books/opds-fetch') {
        const body = await readJsonBody(req);
        const feedUrl = String(body.url || '').trim();
        if (!/^https?:\/\//i.test(feedUrl)) {
          return sendJson(res, 400, { error: '请输入有效的 OPDS 订阅地址（http:// 或 https://）' }), true;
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
          return sendJson(res, 502, { error: `无法拉取 OPDS 书库：${err.message}` }), true;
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
        return sendJson(res, 200, { feedTitle, feedUrl, entries }), true;
      }

      if (method === 'POST' && pathname === '/api/books/opds-import') {
        const body = await readJsonBody(req);
        const dlUrl = String(body.downloadUrl || '').trim();
        if (!/^https?:\/\//i.test(dlUrl)) return sendJson(res, 400, { error: '无效的电子书下载链接' }), true;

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
          return sendJson(res, 502, { error: `下载电子书失败：${err.message}` }), true;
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
        return sendJson(res, 201, { book }), true;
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
        return sendJson(res, 200, { notes: rows }), true;
      }

      // --- Bookshelf / Reading CRUD ---
      if (method === 'POST' && pathname === '/api/books') {
        const body = await readJsonBody(req);
        const title = String(body.title || '').trim();
        if (!title) return sendJson(res, 400, { error: '书名不能为空' }), true;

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
        return sendJson(res, 201, { book }), true;
      }

      const readingMatch = pathname.match(/^\/api\/(?:reading|books)\/(\d+)$/);
      if (readingMatch) {
        const id = Number(readingMatch[1]);
        const existing = db.prepare('SELECT * FROM reading WHERE id = ?').get(id);
        if (!existing) return sendJson(res, 404, { error: '书籍不存在' }), true;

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
          return sendJson(res, 200, { reading: book, book }), true;
        }

        if (method === 'DELETE') {
          db.prepare('DELETE FROM reading WHERE id = ?').run(id);
          // Reassign current book if we deleted the current one
          if (existing.is_current === 1) {
            const fallback = db.prepare('SELECT id FROM reading ORDER BY updated_at DESC LIMIT 1').get();
            if (fallback) db.prepare('UPDATE reading SET is_current = 1 WHERE id = ?').run(fallback.id);
          }
          return sendJson(res, 200, { ok: true }), true;
        }
      }

      // --- Custom Book Cover Image Upload / Reset ---
      const bookCoverMatch = pathname.match(/^\/api\/books\/(\d+)\/cover$/);
      if (bookCoverMatch) {
        const bookId = Number(bookCoverMatch[1]);
        const existing = db.prepare('SELECT * FROM reading WHERE id = ?').get(bookId);
        if (!existing) return sendJson(res, 404, { error: '书籍不存在' }), true;
        if (method === 'POST') {
          const buf = await readRawBody(req, 15 * 1024 * 1024);
          if (!buf.length) return sendJson(res, 400, { error: '封面图片不能为空' }), true;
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
          return sendJson(res, 200, { book, coverImage: coverUrl }), true;
        }
        if (method === 'DELETE') {
          db.prepare("UPDATE reading SET cover_image = '', updated_at = ? WHERE id = ?").run(new Date().toISOString(), bookId);
          const book = db.prepare(`
            SELECT r.*, f.original_name AS file_name, f.category AS file_category, f.rel_path AS file_rel_path
            FROM reading r LEFT JOIN files f ON r.file_id = f.id WHERE r.id = ?
          `).get(bookId);
          return sendJson(res, 200, { book }), true;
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
        if (!book) return sendJson(res, 404, { error: '书籍不存在' }), true;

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
        }), true;
      }

      const bookStructureMatch = pathname.match(/^\/api\/books\/(\d+)\/structure$/);
      if (bookStructureMatch && method === 'GET') {
        const bookId = Number(bookStructureMatch[1]);
        const book = db.prepare(`
          SELECT r.*, f.original_name AS file_name, f.category AS file_category, f.rel_path AS file_rel_path
          FROM reading r LEFT JOIN files f ON r.file_id = f.id WHERE r.id = ?
        `).get(bookId);
        if (!book || !book.file_rel_path) return sendJson(res, 404, { error: '书籍文件不存在' }), true;
        const absPath = resolveSafeDataPath(dataDir, book.file_rel_path);
        if (!fs.existsSync(absPath)) return sendJson(res, 404, { error: '本地书籍文件丢失' }), true;

        if (/\.epub$/i.test(book.file_name || '')) {
          const parsed = await parseEpubBook(absPath);
          return sendJson(res, 200, {
            format: 'epub',
            metaTitle: parsed.metaTitle,
            metaAuthor: parsed.metaAuthor,
            totalChars: parsed.totalChars,
            chapters: parsed.chapters.map((c) => ({ index: c.index, title: c.title, charCount: c.charCount })),
          }), true;
        }
        if (/\.txt$/i.test(book.file_name || '')) {
          const parsed = parseTxtBook(absPath);
          return sendJson(res, 200, {
            format: 'txt',
            encoding: parsed.encoding,
            totalChars: parsed.totalChars,
            hasDetectedChapters: parsed.hasDetectedChapters,
            chapters: parsed.chapters.map((c) => ({ index: c.index, title: c.title, charCount: c.charCount })),
          }), true;
        }
        return sendJson(res, 200, { format: 'raw', chapters: [] }), true;
      }

      const bookChapterMatch = pathname.match(/^\/api\/books\/(\d+)\/chapter\/(\d+)$/);
      if (bookChapterMatch && method === 'GET') {
        const bookId = Number(bookChapterMatch[1]);
        const chapterIdx = Number(bookChapterMatch[2]);
        const book = db.prepare(`
          SELECT r.*, f.original_name AS file_name, f.category AS file_category, f.rel_path AS file_rel_path
          FROM reading r LEFT JOIN files f ON r.file_id = f.id WHERE r.id = ?
        `).get(bookId);
        if (!book || !book.file_rel_path) return sendJson(res, 404, { error: '书籍文件不存在' }), true;
        const absPath = resolveSafeDataPath(dataDir, book.file_rel_path);
        if (!fs.existsSync(absPath)) return sendJson(res, 404, { error: '本地书籍文件丢失' }), true;

        if (/\.epub$/i.test(book.file_name || '')) {
          const ch = await getEpubChapterContent(absPath, chapterIdx);
          return sendJson(res, 200, { format: 'epub', ...ch }), true;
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
          }), true;
        }
        return sendJson(res, 400, { error: '该文件格式不支持按章读取' }), true;
      }

      const bookAiChatMatch = pathname.match(/^\/api\/books\/(\d+)\/ai-chat$/);
      if (bookAiChatMatch) {
        const bookId = Number(bookAiChatMatch[1]);
        if (method === 'POST') {
          const body = await readJsonBody(req);
          const result = await chatWithBookAi(db, dataDir, bookId, body);
          return sendJson(res, 200, result), true;
        }
        if (method === 'DELETE') {
          db.prepare('DELETE FROM book_ai_messages WHERE book_id = ?').run(bookId);
          return sendJson(res, 200, { ok: true }), true;
        }
      }

      const bookTranslateMatch = pathname.match(/^\/api\/books\/(\d+)\/translate$/);
      if (bookTranslateMatch && method === 'POST') {
        const bookId = Number(bookTranslateMatch[1]);
        const body = await readJsonBody(req);
        const result = await translateWithBookAi(db, bookId, body);
        return sendJson(res, 200, result), true;
      }

      const bookStudyCardMatch = pathname.match(/^\/api\/books\/(\d+)\/study-card$/);
      if (bookStudyCardMatch && method === 'POST') {
        const bookId = Number(bookStudyCardMatch[1]);
        const body = await readJsonBody(req);
        const result = await generateBookStudyCard(db, dataDir, bookId, body);
        return sendJson(res, 200, result), true;
      }

      const bookPosMatch = pathname.match(/^\/api\/books\/(\d+)\/position$/);
      if (bookPosMatch && method === 'POST') {
        const bookId = Number(bookPosMatch[1]);
        const existing = db.prepare('SELECT * FROM reading WHERE id = ?').get(bookId);
        if (!existing) return sendJson(res, 404, { error: '书籍不存在' }), true;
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
        return sendJson(res, 200, { book }), true;
      }

      const bookBookmarksMatch = pathname.match(/^\/api\/books\/(\d+)\/bookmarks$/);
      if (bookBookmarksMatch && method === 'POST') {
        const bookId = Number(bookBookmarksMatch[1]);
        const existing = db.prepare('SELECT id FROM reading WHERE id = ?').get(bookId);
        if (!existing) return sendJson(res, 404, { error: '书籍不存在' }), true;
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
        return sendJson(res, 201, { bookmark: db.prepare('SELECT * FROM book_bookmarks WHERE id = ?').get(info.lastInsertRowid) }), true;
      }

      const delBookmarkMatch = pathname.match(/^\/api\/bookmarks\/(\d+)$/);
      if (delBookmarkMatch && method === 'DELETE') {
        db.prepare('DELETE FROM book_bookmarks WHERE id = ?').run(Number(delBookmarkMatch[1]));
        return sendJson(res, 200, { ok: true }), true;
      }

      const bookNotesMatch = pathname.match(/^\/api\/books\/(\d+)\/notes$/);
      if (bookNotesMatch && method === 'POST') {
        const bookId = Number(bookNotesMatch[1]);
        const existing = db.prepare('SELECT id FROM reading WHERE id = ?').get(bookId);
        if (!existing) return sendJson(res, 404, { error: '书籍不存在' }), true;
        const body = await readJsonBody(req);
        const quote = String(body.quote || '').trim();
        const noteText = String(body.note || '').trim();
        if (!quote && !noteText) return sendJson(res, 400, { error: '摘录或笔记内容不能同时为空' }), true;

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

        return sendJson(res, 201, { note: db.prepare('SELECT * FROM book_notes WHERE id = ?').get(info.lastInsertRowid), excerpts: count }), true;
      }

      const singleBookNoteMatch = pathname.match(/^\/api\/book-notes\/(\d+)$/);
      if (singleBookNoteMatch) {
        const noteId = Number(singleBookNoteMatch[1]);
        const existing = db.prepare('SELECT * FROM book_notes WHERE id = ?').get(noteId);
        if (!existing) return sendJson(res, 404, { error: '读书笔记不存在' }), true;

        if (method === 'PATCH') {
          const body = await readJsonBody(req);
          db.prepare('UPDATE book_notes SET quote = ?, note = ?, color = ?, tags = ? WHERE id = ?').run(
            body.quote !== undefined ? String(body.quote).trim() : existing.quote,
            body.note !== undefined ? String(body.note).trim() : existing.note,
            body.color !== undefined ? String(body.color) : existing.color,
            body.tags !== undefined ? String(body.tags).trim().slice(0, 200) : (existing.tags || ''),
            noteId,
          );
          return sendJson(res, 200, { note: db.prepare('SELECT * FROM book_notes WHERE id = ?').get(noteId) }), true;
        }

        if (method === 'DELETE') {
          db.prepare('DELETE FROM book_notes WHERE id = ?').run(noteId);
          const count = db.prepare('SELECT COUNT(*) AS cnt FROM book_notes WHERE book_id = ?').get(existing.book_id).cnt;
          db.prepare('UPDATE reading SET excerpts = ? WHERE id = ?').run(count, existing.book_id);
          return sendJson(res, 200, { ok: true, excerpts: count }), true;
        }
      }

      // --- Export Book Notes to Anki CSV (#24) ---
      const exportAnkiMatch = pathname.match(/^\/api\/books\/(\d+)\/export-anki$/);
      if (exportAnkiMatch && method === 'GET') {
        const bookId = Number(exportAnkiMatch[1]);
        const book = db.prepare('SELECT * FROM reading WHERE id = ?').get(bookId);
        if (!book) return sendJson(res, 404, { error: '书籍不存在' }), true;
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
        return true;
      }

      const exportBookNotesMatch = pathname.match(/^\/api\/books\/(\d+)\/export-notes$/);
      if (exportBookNotesMatch && method === 'POST') {
        const bookId = Number(exportBookNotesMatch[1]);
        const book = db.prepare('SELECT * FROM reading WHERE id = ?').get(bookId);
        if (!book) return sendJson(res, 404, { error: '书籍不存在' }), true;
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
        return sendJson(res, 200, { note: savedNote }), true;
      }

  return false;
}
