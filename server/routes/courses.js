import fs from 'node:fs';
import path from 'node:path';
import { getSettingsMap, getTodayStr } from '../db.js';
import { guessMimeType, resolveSafeDataPath, syncNoteToDisk } from '../storage.js';
import { chatWithCourseAi, isAiConfigured, parseSubtitleText, runCourseAiTool } from '../ai.js';

/**
 * Online Courses, Episodes, Video Streaming, Notes, AI Suite & Mistakes routes (#4.A).
 */
export async function handleCoursesRoutes({ req, res, urlObj, pathname, method, db, dataDir, sendJson, readJsonBody }) {
      // --- Online Courses (Local Video + Bilibili / YouTube / Web URLs) ---
      if (method === 'POST' && pathname === '/api/courses/parse-url') {
        const body = await readJsonBody(req);
        let rawUrl = String(body.url || '').trim();
        if (!rawUrl) return sendJson(res, 400, { error: '请粘贴课程网址或 B站视频链接' }), true;
        // Extract URL if user pasted a Bilibili share text like "【xxx】 https://b23.tv/xxx"
        const urlInText = rawUrl.match(/https?:\/\/[^\s]+/i);
        if (urlInText) rawUrl = urlInText[0];
        if (!/^https?:\/\//i.test(rawUrl)) {
          if (/^BV[0-9A-Za-z]{8,14}$/i.test(rawUrl)) {
            rawUrl = `https://www.bilibili.com/video/${rawUrl}`;
          } else {
            rawUrl = `https://${rawUrl}`;
          }
        }

        // Resolve b23.tv short links if reachable
        if (/b23\.tv\//i.test(rawUrl)) {
          try {
            const headRes = await fetch(rawUrl, { method: 'HEAD', redirect: 'follow', signal: AbortSignal.timeout(6000) });
            if (headRes.url) rawUrl = headRes.url;
          } catch {
            // keep original url
          }
        }

        // 1. Bilibili detection
        const bvMatch = rawUrl.match(/(BV[0-9A-Za-z]{8,14})/i);
        if (bvMatch || /bilibili\.com/i.test(rawUrl)) {
          const bvid = bvMatch ? bvMatch[1] : '';
          let pageNum = 1;
          try {
            const u = new URL(rawUrl);
            pageNum = Math.max(1, Number(u.searchParams.get('p') || 1));
          } catch { /* ignore */ }

          let title = bvid ? `B站课程 (${bvid})` : 'B站在线课程';
          let instructor = '';
          let coverImage = '';
          let pages = [];

          if (bvid) {
            try {
              const apiRes = await fetch(`https://api.bilibili.com/x/web-interface/view?bvid=${encodeURIComponent(bvid)}`, {
                headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) MossDesk/0.3', Referer: 'https://www.bilibili.com/' },
                signal: AbortSignal.timeout(5500),
              });
              if (apiRes.ok) {
                const json = await apiRes.json();
                if (json?.code === 0 && json?.data) {
                  title = json.data.title || title;
                  instructor = json.data.owner?.name || '';
                  coverImage = json.data.pic ? String(json.data.pic).replace(/^http:/, 'https:') : '';
                  if (Array.isArray(json.data.pages)) {
                    pages = json.data.pages.slice(0, 120).map((p, idx) => ({
                      ep_index: p.page || idx + 1,
                      title: p.part || `P${p.page || idx + 1}`,
                      duration_sec: Number(p.duration || 0),
                    }));
                  }
                }
              }
            } catch {
              // offline or rate-limited: graceful fallback with bvid
            }
          }

          return sendJson(res, 200, {
            source_type: 'bilibili',
            platform: '哔哩哔哩',
            source_url: rawUrl,
            bvid,
            current_episode: pageNum,
            total_episodes: Math.max(1, pages.length),
            title,
            instructor,
            cover_image: coverImage,
            pages,
          }), true;
        }

        // 2. YouTube detection
        const ytMatch = rawUrl.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([0-9A-Za-z_-]{11})/i);
        if (ytMatch) {
          return sendJson(res, 200, {
            source_type: 'youtube',
            platform: 'YouTube',
            source_url: rawUrl,
            bvid: ytMatch[1],
            current_episode: 1,
            total_episodes: 1,
            title: `YouTube 课程 (${ytMatch[1]})`,
            instructor: '',
            cover_image: `https://i.ytimg.com/vi/${ytMatch[1]}/hqdefault.jpg`,
            pages: [],
          }), true;
        }

        // 3. Direct video URL (.mp4 / .webm / .mov)
        if (/\.(mp4|webm|ogg|ogv|mov|m4v)(\?|$)/i.test(rawUrl)) {
          const baseName = decodeURIComponent(rawUrl.split('?')[0].split('/').pop() || '在线视频课程').replace(/\.[^.]+$/, '');
          return sendJson(res, 200, {
            source_type: 'direct_video',
            platform: '直链视频',
            source_url: rawUrl,
            bvid: '',
            current_episode: 1,
            total_episodes: 1,
            title: baseName,
            instructor: '',
            cover_image: '',
            pages: [],
          }), true;
        }

        // 4. Generic Web Course URL (MOOC / Coursera / 学堂在线 / etc.)
        let hostName = '在线网课';
        try { hostName = new URL(rawUrl).hostname.replace(/^www\./, ''); } catch { /* ignore */ }
        return sendJson(res, 200, {
          source_type: 'web',
          platform: hostName,
          source_url: rawUrl,
          bvid: '',
          current_episode: 1,
          total_episodes: 1,
          title: `${hostName} 课程`,
          instructor: '',
          cover_image: '',
          pages: [],
        }), true;
      }

      if (method === 'POST' && pathname === '/api/courses') {
        const body = await readJsonBody(req);
        const title = String(body.title || '').trim();
        if (!title) return sendJson(res, 400, { error: '课程名称不能为空' }), true;

        const nowIso = new Date().toISOString();
        const pages = Array.isArray(body.pages) ? body.pages : [];
        const totalEps = Math.max(1, Number(body.total_episodes || pages.length || 1));

        const info = db.prepare(`
          INSERT INTO courses (
            title, instructor, platform, category, source_type, source_url, bvid, file_id,
            cover_color, cover_image, status, progress, total_minutes, last_position_sec,
            current_episode, total_episodes, notes, is_pinned, last_watched_at, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?, '', ?, ?)
        `).run(
          title,
          String(body.instructor || '').trim(),
          String(body.platform || (body.file_id ? '本地视频' : '在线网课')).trim(),
          String(body.category || '计算机与AI').trim() || '计算机与AI',
          String(body.source_type || (body.file_id ? 'local' : 'web')),
          String(body.source_url || '').trim(),
          String(body.bvid || '').trim(),
          body.file_id ? Number(body.file_id) : null,
          String(body.cover_color || 'matcha'),
          String(body.cover_image || ''),
          String(body.status || 'learning'),
          Math.max(0, Math.min(100, Number(body.progress || 0))),
          Math.max(1, Number(body.current_episode || 1)),
          totalEps,
          String(body.notes || ''),
          body.is_pinned ? 1 : 0,
          nowIso,
          nowIso,
        );
        const courseId = info.lastInsertRowid;

        // Seed episodes if provided (Bilibili multi-part pages or local video file)
        const insertEp = db.prepare(`
          INSERT INTO course_episodes (course_id, ep_index, title, source_type, source_url, file_id, duration_sec, last_position_sec, done, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, ?)
        `);
        if (pages.length > 0) {
          pages.forEach((p, idx) => {
            insertEp.run(
              courseId,
              Number(p.ep_index || idx + 1),
              String(p.title || `第 ${idx + 1} 节`),
              String(body.source_type || 'bilibili'),
              String(body.source_url || ''),
              null,
              Number(p.duration_sec || 0),
              nowIso,
            );
          });
        } else if (body.file_id) {
          insertEp.run(courseId, 1, title, 'local', '', Number(body.file_id), 0, nowIso);
        }

        const course = db.prepare(`
          SELECT c.*, f.original_name AS file_name, f.category AS file_category, f.rel_path AS file_rel_path,
                 (SELECT COUNT(*) FROM course_episodes ce WHERE ce.course_id = c.id) AS episode_count,
                 (SELECT COUNT(*) FROM course_notes cn WHERE cn.course_id = c.id) AS note_count
          FROM courses c LEFT JOIN files f ON c.file_id = f.id WHERE c.id = ?
        `).get(courseId);
        return sendJson(res, 201, { course }), true;
      }

      // Zero-copy local folder import (#21): scans local video folder & stores original disk path without duplicating files
      if (pathname === '/api/courses/import-folder' && method === 'POST') {
        const body = await readJsonBody(req);
        const folderPath = String(body.folder_path || '').trim();
        if (!folderPath || !fs.existsSync(folderPath) || !fs.statSync(folderPath).isDirectory()) {
          return sendJson(res, 400, { error: '选择的本地目录不存在或无法访问' }), true;
        }
        const videoRe = /\.(mp4|m4v|webm|mkv|mov|ogv|avi)$/i;
        const found = [];
        const scanDir = (dir, depth = 0) => {
          const entries = fs.readdirSync(dir, { withFileTypes: true });
          for (const ent of entries) {
            const full = path.join(dir, ent.name);
            if (ent.isFile() && videoRe.test(ent.name)) {
              found.push({ full, name: ent.name, rel: path.relative(folderPath, full) });
            } else if (ent.isDirectory() && depth < 1) {
              try { scanDir(full, depth + 1); } catch { /* ignore unreadable subdir */ }
            }
          }
        };
        scanDir(folderPath, 0);
        if (!found.length) {
          return sendJson(res, 400, { error: '该文件夹下未找到 MP4 / WebM / MKV / MOV 等视频文件' }), true;
        }
        found.sort((a, b) => a.rel.localeCompare(b.rel, 'zh-CN', { numeric: true, sensitivity: 'base' }));
        const nowIso = new Date().toISOString();
        const folderName = path.basename(folderPath) || '本地视频课程';
        const title = String(body.title || folderName).trim();
        const category = String(body.category || '计算机与AI').trim();
        const info = db.prepare(`
          INSERT INTO courses (title, instructor, platform, category, source_type, source_url, bvid, file_id, cover_color, cover_image, status, progress, current_episode, total_episodes, notes, is_pinned, created_at, updated_at)
          VALUES (?, '本地磁盘外链', '零拷贝外链', ?, 'local_ext', ?, '', NULL, ?, '', 'learning', 0, 1, ?, ?, 0, ?, ?)
        `).run(
          title,
          category,
          folderPath,
          String(body.cover_color || 'indigo'),
          found.length,
          `零拷贝外链导入自：${folderPath}（共 ${found.length} 个本地视频，不占双倍硬盘空间）`,
          nowIso,
          nowIso,
        );
        const courseId = info.lastInsertRowid;
        const insertEp = db.prepare(`
          INSERT INTO course_episodes (course_id, ep_index, title, source_type, source_url, file_id, external_path, duration_sec, last_position_sec, done, created_at)
          VALUES (?, ?, ?, 'local_ext', '', NULL, ?, 0, 0, 0, ?)
        `);
        found.forEach((f, idx) => {
          const epTitle = f.rel.replace(/\.[^.]+$/, '').replace(/[\\/]+/g, ' / ');
          insertEp.run(courseId, idx + 1, epTitle, f.full, nowIso);
        });
        const course = db.prepare(`
          SELECT c.*, (SELECT COUNT(*) FROM course_episodes ce WHERE ce.course_id = c.id) AS episode_count,
                 0 AS note_count
          FROM courses c WHERE c.id = ?
        `).get(courseId);
        return sendJson(res, 201, { course, count: found.length }), true;
      }

      // Zero-copy HTTP 206 Range streaming for external local video files (#21)
      const epStreamMatch = pathname.match(/^\/api\/course-episodes\/(\d+)\/stream$/);
      if (epStreamMatch && method === 'GET') {
        const epId = Number(epStreamMatch[1]);
        const ep = db.prepare('SELECT * FROM course_episodes WHERE id = ?').get(epId);
        if (!ep || !ep.external_path || !fs.existsSync(ep.external_path)) {
          return sendJson(res, 404, { error: '外链本地视频文件不存在或已被移动' }), true;
        }
        const stat = fs.statSync(ep.external_path);
        const totalSize = stat.size;
        const mime = guessMimeType(ep.external_path, 'video/mp4');
        const rangeHeader = req.headers.range;
        if (rangeHeader) {
          const m = String(rangeHeader).match(/bytes=(\d*)-(\d*)/);
          if (m) {
            const start = m[1] ? Math.min(Number(m[1]), totalSize - 1) : 0;
            const end = m[2] ? Math.min(Number(m[2]), totalSize - 1) : Math.min(start + 4 * 1024 * 1024 - 1, totalSize - 1);
            res.writeHead(206, {
              'Content-Type': mime,
              'Content-Range': `bytes ${start}-${end}/${totalSize}`,
              'Accept-Ranges': 'bytes',
              'Content-Length': String(end - start + 1),
              'Cache-Control': 'no-cache',
            });
            fs.createReadStream(ep.external_path, { start, end }).pipe(res);
            return true;
          }
        }
        res.writeHead(200, {
          'Content-Type': mime,
          'Content-Length': String(totalSize),
          'Accept-Ranges': 'bytes',
        });
        fs.createReadStream(ep.external_path).pipe(res);
        return true;
      }

      const courseDetailMatch = pathname.match(/^\/api\/courses\/(\d+)\/detail$/);
      if (courseDetailMatch && method === 'GET') {
        const courseId = Number(courseDetailMatch[1]);
        const course = db.prepare(`
          SELECT c.*, f.original_name AS file_name, f.category AS file_category, f.rel_path AS file_rel_path
          FROM courses c LEFT JOIN files f ON c.file_id = f.id WHERE c.id = ?
        `).get(courseId);
        if (!course) return sendJson(res, 404, { error: '课程不存在' }), true;
        const episodes = db.prepare(`
          SELECT ce.*, f.original_name AS file_name
          FROM course_episodes ce LEFT JOIN files f ON ce.file_id = f.id
          WHERE ce.course_id = ? ORDER BY ce.ep_index ASC, ce.id ASC
        `).all(courseId);
        const notes = db.prepare('SELECT * FROM course_notes WHERE course_id = ? ORDER BY ep_index ASC, timestamp_sec ASC, id DESC').all(courseId);
        const mistakes = db.prepare('SELECT * FROM course_mistakes WHERE course_id = ? ORDER BY mastered ASC, id DESC').all(courseId);
        const subtitles = db.prepare('SELECT id, ep_index, lang, length(cues_json) AS size_bytes, created_at FROM course_subtitles WHERE course_id = ? ORDER BY ep_index ASC').all(courseId);
        const aiMessages = db.prepare('SELECT * FROM course_ai_messages WHERE course_id = ? ORDER BY id ASC LIMIT 80').all(courseId);
        const settings = getSettingsMap(db);
        return sendJson(res, 200, {
          course,
          episodes,
          notes,
          mistakes,
          subtitles,
          aiMessages,
          aiConfigured: isAiConfigured(settings),
          aiModel: settings.ai_model || '',
        }), true;
      }

      const coursePosMatch = pathname.match(/^\/api\/courses\/(\d+)\/position$/);
      if (coursePosMatch && method === 'POST') {
        const courseId = Number(coursePosMatch[1]);
        const existing = db.prepare('SELECT * FROM courses WHERE id = ?').get(courseId);
        if (!existing) return sendJson(res, 404, { error: '课程不存在' }), true;
        const body = await readJsonBody(req);
        const nowIso = new Date().toISOString();

        const posSec = body.position_sec !== undefined ? Math.max(0, Math.round(Number(body.position_sec))) : existing.last_position_sec;
        const curEp = body.current_episode !== undefined ? Math.max(1, Math.round(Number(body.current_episode))) : existing.current_episode;
        const progress = body.progress !== undefined ? Math.max(0, Math.min(100, Math.round(Number(body.progress)))) : existing.progress;
        const deltaMin = Math.max(0, Math.min(600, Math.round(Number(body.delta_minutes || 0))));
        const nextStatus = progress >= 99 ? 'finished' : (progress > 0 || deltaMin > 0 ? 'learning' : existing.status);

        db.prepare(`
          UPDATE courses
          SET last_position_sec = ?, current_episode = ?, progress = ?, total_minutes = ?, status = ?, last_watched_at = ?, updated_at = ?
          WHERE id = ?
        `).run(posSec, curEp, progress, (existing.total_minutes || 0) + deltaMin, nextStatus, nowIso, nowIso, courseId);

        if (body.episode_id) {
          db.prepare('UPDATE course_episodes SET last_position_sec = ?, duration_sec = COALESCE(NULLIF(?, 0), duration_sec) WHERE id = ?')
            .run(posSec, Math.round(Number(body.duration_sec || 0)), Number(body.episode_id));
        }

        // Sync study minutes into monthly heatmap logs (#27)
        if (deltaMin > 0) {
          const today = getTodayStr();
          db.prepare(`
            INSERT INTO course_study_logs (study_date, course_id, minutes)
            VALUES (?, ?, ?)
            ON CONFLICT(study_date, course_id) DO UPDATE SET minutes = minutes + excluded.minutes
          `).run(today, courseId, deltaMin);
        }

        const course = db.prepare('SELECT * FROM courses WHERE id = ?').get(courseId);
        return sendJson(res, 200, { course }), true;
      }

      const courseEpsMatch = pathname.match(/^\/api\/courses\/(\d+)\/episodes$/);
      if (courseEpsMatch && method === 'POST') {
        const courseId = Number(courseEpsMatch[1]);
        const existing = db.prepare('SELECT * FROM courses WHERE id = ?').get(courseId);
        if (!existing) return sendJson(res, 404, { error: '课程不存在' }), true;
        const body = await readJsonBody(req);
        const maxEp = db.prepare('SELECT MAX(ep_index) AS m FROM course_episodes WHERE course_id = ?').get(courseId).m || 0;
        const nowIso = new Date().toISOString();
        const epTitle = String(body.title || `第 ${maxEp + 1} 节`).trim();
        const info = db.prepare(`
          INSERT INTO course_episodes (course_id, ep_index, title, source_type, source_url, file_id, duration_sec, last_position_sec, done, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, ?)
        `).run(
          courseId,
          maxEp + 1,
          epTitle,
          String(body.source_type || (body.file_id ? 'local' : existing.source_type)),
          String(body.source_url || ''),
          body.file_id ? Number(body.file_id) : null,
          Math.max(0, Math.round(Number(body.duration_sec || 0))),
          nowIso,
        );
        const totalCnt = db.prepare('SELECT COUNT(*) AS cnt FROM course_episodes WHERE course_id = ?').get(courseId).cnt;
        db.prepare('UPDATE courses SET total_episodes = ?, updated_at = ? WHERE id = ?').run(totalCnt, nowIso, courseId);
        const episode = db.prepare(`
          SELECT ce.*, f.original_name AS file_name FROM course_episodes ce LEFT JOIN files f ON ce.file_id = f.id WHERE ce.id = ?
        `).get(info.lastInsertRowid);
        return sendJson(res, 201, { episode, total_episodes: totalCnt }), true;
      }

      const singleEpMatch = pathname.match(/^\/api\/course-episodes\/(\d+)$/);
      if (singleEpMatch) {
        const epId = Number(singleEpMatch[1]);
        const ep = db.prepare('SELECT * FROM course_episodes WHERE id = ?').get(epId);
        if (!ep) return sendJson(res, 404, { error: '课程小节不存在' }), true;
        if (method === 'PATCH') {
          const body = await readJsonBody(req);
          const nextSegJson = body.segments !== undefined
            ? JSON.stringify(Array.isArray(body.segments) ? body.segments : [])
            : (body.segments_json !== undefined ? String(body.segments_json) : ep.segments_json);
          db.prepare('UPDATE course_episodes SET title = ?, done = ?, segments_json = ? WHERE id = ?').run(
            body.title !== undefined ? String(body.title).trim() || ep.title : ep.title,
            body.done !== undefined ? (body.done ? 1 : 0) : ep.done,
            nextSegJson || '',
            epId,
          );
          const allEps = db.prepare('SELECT done FROM course_episodes WHERE course_id = ?').all(ep.course_id);
          if (allEps.length > 0) {
            const doneCnt = allEps.filter((x) => x.done === 1).length;
            const pct = Math.round((doneCnt / allEps.length) * 100);
            db.prepare('UPDATE courses SET progress = ?, status = ?, updated_at = ? WHERE id = ?')
              .run(pct, pct >= 100 ? 'finished' : 'learning', new Date().toISOString(), ep.course_id);
          }
          return sendJson(res, 200, { episode: db.prepare('SELECT * FROM course_episodes WHERE id = ?').get(epId) }), true;
        }
        if (method === 'DELETE') {
          db.prepare('DELETE FROM course_episodes WHERE id = ?').run(epId);
          return sendJson(res, 200, { ok: true }), true;
        }
      }

      const courseNotesMatch = pathname.match(/^\/api\/courses\/(\d+)\/notes$/);
      if (courseNotesMatch && method === 'POST') {
        const courseId = Number(courseNotesMatch[1]);
        const existing = db.prepare('SELECT id FROM courses WHERE id = ?').get(courseId);
        if (!existing) return sendJson(res, 404, { error: '课程不存在' }), true;
        const body = await readJsonBody(req, 8 * 1024 * 1024);
        const content = String(body.content || '').trim();
        const imageData = typeof body.image_data === 'string' && body.image_data.startsWith('data:image/')
          ? body.image_data.slice(0, 4 * 1024 * 1024)
          : '';
        if (!content && !imageData) return sendJson(res, 400, { error: '笔记内容或截图不能同时为空' }), true;
        const sec = Math.max(0, Math.round(Number(body.timestamp_sec || 0)));
        const mm = String(Math.floor(sec / 60)).padStart(2, '0');
        const ss = String(sec % 60).padStart(2, '0');
        const label = String(body.timestamp_label || `${mm}:${ss}`).trim();
        const info = db.prepare(`
          INSERT INTO course_notes (course_id, episode_id, ep_index, timestamp_sec, timestamp_label, content, tag, image_data, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          courseId,
          Number(body.episode_id || 0),
          Math.max(1, Number(body.ep_index || 1)),
          sec,
          label,
          (content || '（课程画面截帧笔记）').slice(0, 4000),
          String(body.tag || '#重点').trim(),
          imageData,
          new Date().toISOString(),
        );
        return sendJson(res, 201, { note: db.prepare('SELECT * FROM course_notes WHERE id = ?').get(info.lastInsertRowid) }), true;
      }

      const courseNoteSingleMatch = pathname.match(/^\/api\/course-notes\/(\d+)$/);
      if (courseNoteSingleMatch) {
        const noteId = Number(courseNoteSingleMatch[1]);
        const existing = db.prepare('SELECT * FROM course_notes WHERE id = ?').get(noteId);
        if (!existing) return sendJson(res, 404, { error: '课程笔记不存在' }), true;
        if (method === 'PATCH') {
          const body = await readJsonBody(req);
          const nextContent = body.content !== undefined ? String(body.content).trim() : existing.content;
          if (!nextContent) return sendJson(res, 400, { error: '笔记内容不能为空' }), true;
          const nextTag = body.tag !== undefined ? String(body.tag).trim() : existing.tag;
          const nextLabel = body.timestamp_label !== undefined ? String(body.timestamp_label).trim() || existing.timestamp_label : existing.timestamp_label;
          const nextSec = body.timestamp_sec !== undefined ? Math.max(0, Math.round(Number(body.timestamp_sec))) : existing.timestamp_sec;
          db.prepare('UPDATE course_notes SET content = ?, tag = ?, timestamp_label = ?, timestamp_sec = ? WHERE id = ?')
            .run(nextContent.slice(0, 4000), nextTag, nextLabel, nextSec, noteId);
          return sendJson(res, 200, { note: db.prepare('SELECT * FROM course_notes WHERE id = ?').get(noteId) }), true;
        }
        if (method === 'DELETE') {
          db.prepare('DELETE FROM course_notes WHERE id = ?').run(noteId);
          return sendJson(res, 200, { ok: true }), true;
        }
      }

      const exportCourseNotesMatch = pathname.match(/^\/api\/courses\/(\d+)\/export-notes$/);
      if (exportCourseNotesMatch && method === 'POST') {
        const courseId = Number(exportCourseNotesMatch[1]);
        const course = db.prepare('SELECT * FROM courses WHERE id = ?').get(courseId);
        if (!course) return sendJson(res, 404, { error: '课程不存在' }), true;
        const cNotes = db.prepare('SELECT * FROM course_notes WHERE course_id = ? ORDER BY ep_index ASC, timestamp_sec ASC').all(courseId);
        const mdLines = [
          `> 平台：${course.platform} ｜ 讲师：${course.instructor || '未知'} ｜ 分类：${course.category} ｜ 学习进度：${course.progress}%`,
          course.source_url ? `> 课程链接：${course.source_url}` : '',
          `> 双向回链提示：点击下方蓝色时间戳链接，可直接拉起 MossDesk 课程并跳到对应集数与秒数。`,
          '',
          `## 时间戳课程笔记（${cNotes.length} 条）`,
          '',
          ...cNotes.flatMap((n) => {
            const link = `mossdesk://course/${courseId}?ep=${n.ep_index || 1}&sec=${n.timestamp_sec || 0}`;
            const block = [
              `### [⏱ P${n.ep_index} · ${n.timestamp_label}](${link}) ${n.tag || ''}`,
              '',
            ];
            if (n.image_data && n.image_data.startsWith('data:image/')) {
              block.push(`![课程截帧 P${n.ep_index} ${n.timestamp_label}](${n.image_data})`, '');
            }
            block.push(n.content, '');
            return block;
          }),
        ].filter((x) => x !== undefined);

        const folder = '课程笔记';
        const title = `《${course.title}》课程笔记`;
        const content = mdLines.join('\n');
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

      const courseAiMatch = pathname.match(/^\/api\/courses\/(\d+)\/ai-chat$/);
      if (courseAiMatch) {
        const courseId = Number(courseAiMatch[1]);
        if (method === 'POST') {
          const body = await readJsonBody(req);
          const result = await chatWithCourseAi(db, courseId, body);
          return sendJson(res, 200, result), true;
        }
        if (method === 'DELETE') {
          db.prepare('DELETE FROM course_ai_messages WHERE course_id = ?').run(courseId);
          return sendJson(res, 200, { ok: true }), true;
        }
      }

      // Feature 26: Generate daily study tasks on Homepage Tasks from a target finish-days countdown
      const coursePlanMatch = pathname.match(/^\/api\/courses\/(\d+)\/study-plan$/);
      if (coursePlanMatch && method === 'POST') {
        const courseId = Number(coursePlanMatch[1]);
        const course = db.prepare('SELECT * FROM courses WHERE id = ?').get(courseId);
        if (!course) return sendJson(res, 404, { error: '课程不存在' }), true;
        const body = await readJsonBody(req);
        const targetDays = Math.max(1, Math.min(60, Math.round(Number(body.target_days || 7))));
        const moduleKey = String(body.module_key || 'research');
        const eps = db.prepare('SELECT * FROM course_episodes WHERE course_id = ? AND done = 0 ORDER BY ep_index ASC').all(courseId);
        const totalRemaining = eps.length || Math.max(1, (course.total_episodes || 1) - (course.current_episode || 1) + 1);
        const perDay = Math.max(1, Math.ceil(totalRemaining / targetDays));
        const actualDays = Math.min(targetDays, Math.ceil(totalRemaining / perDay));
        const nowIso = new Date().toISOString();
        const baseDate = new Date();
        const insertTask = db.prepare(`
          INSERT INTO tasks (title, module, priority, due_date, done, done_at, notes, created_at)
          VALUES (?, ?, 'P1', ?, 0, NULL, ?, ?)
        `);
        const createdTasks = [];
        for (let d = 0; d < actualDays; d++) {
          const dt = new Date(baseDate.getTime() + d * 86400000);
          const due = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
          const slice = eps.slice(d * perDay, (d + 1) * perDay);
          const rangeLabel = slice.length
            ? (slice.length === 1 ? `P${slice[0].ep_index} ${slice[0].title}` : `P${slice[0].ep_index}-P${slice[slice.length - 1].ep_index}（共 ${slice.length} 节）`)
            : `第 ${d + 1}/${actualDays} 天学习进度`;
          const taskTitle = `🎓 看课《${course.title}》：${rangeLabel}`;
          const info = insertTask.run(taskTitle, moduleKey, due, `来自在线课程倒排结课计划（目标 ${targetDays} 天学完）`, nowIso);
          createdTasks.push(db.prepare('SELECT * FROM tasks WHERE id = ?').get(info.lastInsertRowid));
        }
        return sendJson(res, 201, { tasks: createdTasks, count: createdTasks.length, perDay }), true;
      }

      const courseAiToolMatch = pathname.match(/^\/api\/courses\/(\d+)\/ai-tool$/);
      if (courseAiToolMatch && method === 'POST') {
        const courseId = Number(courseAiToolMatch[1]);
        const body = await readJsonBody(req);
        const result = await runCourseAiTool(db, courseId, body);
        return sendJson(res, 200, result), true;
      }

      const courseSubMatch = pathname.match(/^\/api\/courses\/(\d+)\/subtitles$/);
      if (courseSubMatch && method === 'POST') {
        const courseId = Number(courseSubMatch[1]);
        const existing = db.prepare('SELECT id FROM courses WHERE id = ?').get(courseId);
        if (!existing) return sendJson(res, 404, { error: '课程不存在' }), true;
        const body = await readJsonBody(req, 12 * 1024 * 1024);
        const epIndex = Math.max(1, Number(body.ep_index || 1));
        const rawText = String(body.raw_text || '');
        const cues = Array.isArray(body.cues) && body.cues.length > 0 ? body.cues : parseSubtitleText(rawText);
        if (!cues.length && !rawText.trim()) return sendJson(res, 400, { error: '未解析到有效字幕内容（支持 .srt / .vtt / 文本）' }), true;
        const nowIso = new Date().toISOString();
        db.prepare('DELETE FROM course_subtitles WHERE course_id = ? AND ep_index = ?').run(courseId, epIndex);
        const info = db.prepare(`
          INSERT INTO course_subtitles (course_id, ep_index, lang, cues_json, raw_text, created_at)
          VALUES (?, ?, ?, ?, ?, ?)
        `).run(courseId, epIndex, String(body.lang || 'zh'), JSON.stringify(cues), rawText.slice(0, 200000), nowIso);
        return sendJson(res, 201, {
          subtitle: { id: info.lastInsertRowid, ep_index: epIndex, cue_count: cues.length },
        }), true;
      }

      const courseMistakesMatch = pathname.match(/^\/api\/courses\/(\d+)\/mistakes$/);
      if (courseMistakesMatch && method === 'POST') {
        const courseId = Number(courseMistakesMatch[1]);
        const existing = db.prepare('SELECT id FROM courses WHERE id = ?').get(courseId);
        if (!existing) return sendJson(res, 404, { error: '课程不存在' }), true;
        const body = await readJsonBody(req);
        const question = String(body.question || '').trim();
        if (!question) return sendJson(res, 400, { error: '题目不能为空' }), true;
        const info = db.prepare(`
          INSERT INTO course_mistakes (course_id, ep_index, question, options_json, answer, user_answer, explanation, mastered, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)
        `).run(
          courseId,
          Math.max(1, Number(body.ep_index || 1)),
          question,
          JSON.stringify(Array.isArray(body.options) ? body.options : []),
          String(body.answer || ''),
          String(body.user_answer || ''),
          String(body.explanation || ''),
          new Date().toISOString(),
        );
        return sendJson(res, 201, { mistake: db.prepare('SELECT * FROM course_mistakes WHERE id = ?').get(info.lastInsertRowid) }), true;
      }

      const singleMistakeMatch = pathname.match(/^\/api\/course-mistakes\/(\d+)$/);
      if (singleMistakeMatch) {
        const mId = Number(singleMistakeMatch[1]);
        const existing = db.prepare('SELECT * FROM course_mistakes WHERE id = ?').get(mId);
        if (!existing) return sendJson(res, 404, { error: '错题记录不存在' }), true;
        if (method === 'PATCH') {
          const body = await readJsonBody(req);
          db.prepare('UPDATE course_mistakes SET mastered = ? WHERE id = ?').run(body.mastered ? 1 : 0, mId);
          return sendJson(res, 200, { mistake: db.prepare('SELECT * FROM course_mistakes WHERE id = ?').get(mId) }), true;
        }
        if (method === 'DELETE') {
          db.prepare('DELETE FROM course_mistakes WHERE id = ?').run(mId);
          return sendJson(res, 200, { ok: true }), true;
        }
      }

      const singleCourseMatch = pathname.match(/^\/api\/courses\/(\d+)$/);
      if (singleCourseMatch) {
        const id = Number(singleCourseMatch[1]);
        const existing = db.prepare('SELECT * FROM courses WHERE id = ?').get(id);
        if (!existing) return sendJson(res, 404, { error: '课程不存在' }), true;
        if (method === 'PATCH') {
          const body = await readJsonBody(req);
          const nextProgress = body.progress !== undefined ? Math.max(0, Math.min(100, Number(body.progress))) : existing.progress;
          const nextStatus = body.status !== undefined ? String(body.status) : (nextProgress >= 100 ? 'finished' : existing.status);
          db.prepare(`
            UPDATE courses
            SET title = ?, instructor = ?, platform = ?, category = ?, source_url = ?, cover_color = ?, cover_image = ?,
                status = ?, progress = ?, notes = ?, is_pinned = ?, skip_intro_sec = ?, skip_outro_sec = ?, auto_next = ?, updated_at = ?
            WHERE id = ?
          `).run(
            body.title !== undefined ? String(body.title).trim() || existing.title : existing.title,
            body.instructor !== undefined ? String(body.instructor).trim() : existing.instructor,
            body.platform !== undefined ? String(body.platform).trim() : existing.platform,
            body.category !== undefined ? String(body.category).trim() : existing.category,
            body.source_url !== undefined ? String(body.source_url).trim() : existing.source_url,
            body.cover_color !== undefined ? String(body.cover_color) : existing.cover_color,
            body.cover_image !== undefined ? String(body.cover_image) : existing.cover_image,
            nextStatus,
            nextProgress,
            body.notes !== undefined ? String(body.notes) : existing.notes,
            body.is_pinned !== undefined ? (body.is_pinned ? 1 : 0) : existing.is_pinned,
            body.skip_intro_sec !== undefined ? Math.max(0, Math.min(600, Math.round(Number(body.skip_intro_sec) || 0))) : (existing.skip_intro_sec || 0),
            body.skip_outro_sec !== undefined ? Math.max(0, Math.min(600, Math.round(Number(body.skip_outro_sec) || 0))) : (existing.skip_outro_sec || 0),
            body.auto_next !== undefined ? (body.auto_next ? 1 : 0) : (existing.auto_next ?? 1),
            new Date().toISOString(),
            id,
          );
          const course = db.prepare(`
            SELECT c.*, f.original_name AS file_name, f.category AS file_category, f.rel_path AS file_rel_path,
                   (SELECT COUNT(*) FROM course_episodes ce WHERE ce.course_id = c.id) AS episode_count,
                   (SELECT COUNT(*) FROM course_notes cn WHERE cn.course_id = c.id) AS note_count
            FROM courses c LEFT JOIN files f ON c.file_id = f.id WHERE c.id = ?
          `).get(id);
          return sendJson(res, 200, { course }), true;
        }
        if (method === 'DELETE') {
          db.prepare('DELETE FROM courses WHERE id = ?').run(id);
          return sendJson(res, 200, { ok: true }), true;
        }
      }

  return false;
}
