import fs from 'node:fs';
import path from 'node:path';
import { getSettingsMap, getTodayStr } from '../db.js';
import { syncNoteToDisk } from '../storage.js';
import { isAiConfigured, runEnglishAi } from '../ai.js';
import { computeEnglishSkills, buildSprintTasks } from '../englishSkills.js';
import { SEED_CONFUSABLE_GROUPS, SEED_LISTENING, SEED_READING, SEED_SPEAKING_CARDS, SEED_WRITING_PROMPTS } from '../englishSeed.js';
import { getPastPaperById, getPastPaperSummaries } from '../englishPastPapers.js';

/**
 * English Learning (IELTS / CET-4/6) Dashboard, Vocab, Audio, Past Papers & AI routes (#4.A).
 */
export async function handleEnglishRoutes({ req, res, urlObj, pathname, method, db, dataDir, sendJson, readJsonBody }) {
      // --- English Learning (IELTS & CET-4/6) ---
      if (pathname === '/api/english/dashboard' && method === 'GET') {
        const today = getTodayStr();
        const examParam = String(urlObj.searchParams.get('exam') || 'ALL').toUpperCase();

        let whereSql = '1=1';
        const params = [];
        if (examParam === 'HARD') {
          whereSql = 'lapses >= 2';
        } else if (examParam === 'STARRED') {
          whereSql = 'is_starred = 1';
        } else if (examParam === 'CUSTOM') {
          whereSql = "(exam = 'CUSTOM' OR exam_tags LIKE '%,CUSTOM,%')";
        } else if (['IELTS', 'CET6', 'CET4'].includes(examParam)) {
          whereSql = '(exam = ? OR exam_tags LIKE ?)';
          params.push(examParam, `%,${examParam},%`);
        }

        const vocab = db.prepare(`
          SELECT * FROM english_vocab
          WHERE ${whereSql}
          ORDER BY
            CASE WHEN next_review_date = '' OR next_review_date <= ? THEN 0 ELSE 1 END,
            CASE WHEN example != '' THEN 0 ELSE 1 END,
            id ASC
          LIMIT 100
        `).all(...params, today);

        const essays = db.prepare('SELECT * FROM english_essays ORDER BY id DESC LIMIT 40').all();
        const todayLog = db.prepare('SELECT * FROM english_study_logs WHERE study_date = ?').get(today) || {
          study_date: today,
          words_reviewed: 0,
          minutes: 0,
          listening_done: 0,
          writing_done: 0,
        };
        const settings = getSettingsMap(db);
        const total = db.prepare('SELECT COUNT(*) AS c FROM english_vocab').get().c;
        const dueToday = db.prepare("SELECT COUNT(*) AS c FROM english_vocab WHERE next_review_date = '' OR next_review_date <= ?").get(today).c;
        const mastered = db.prepare("SELECT COUNT(*) AS c FROM english_vocab WHERE status = 'mastered'").get().c;
        const hardCount = db.prepare('SELECT COUNT(*) AS c FROM english_vocab WHERE lapses >= 2').get().c;
        const starredCount = db.prepare('SELECT COUNT(*) AS c FROM english_vocab WHERE is_starred = 1').get().c;
        const countByExam = (ex) => db.prepare('SELECT COUNT(*) AS c FROM english_vocab WHERE exam = ? OR exam_tags LIKE ?').get(ex, `%,${ex},%`).c;

        const stats = {
          total,
          dueToday,
          mastered,
          hardCount,
          starredCount,
          byExam: {
            IELTS: countByExam('IELTS'),
            CET6: countByExam('CET6'),
            CET4: countByExam('CET4'),
            CUSTOM: countByExam('CUSTOM'),
          },
        };
        // Next 7-day SM-2 review forecast (#3)
        const forecast7Days = [];
        for (let d = 0; d < 7; d++) {
          const dt = new Date(Date.now() + d * 86400000);
          const ds = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
          const count = d === 0
            ? dueToday
            : db.prepare('SELECT COUNT(*) AS c FROM english_vocab WHERE next_review_date = ?').get(ds).c;
          forecast7Days.push({
            date: ds,
            label: d === 0 ? '今天' : d === 1 ? '明天' : `${dt.getMonth() + 1}/${dt.getDate()}`,
            count,
          });
        }
        return sendJson(res, 200, {
          today,
          stats,
          todayLog,
          forecast7Days,
          vocab,
          essays,
          pastPapers: getPastPaperSummaries(),
          initialPastPaper: getPastPaperById(getPastPaperSummaries()[0]?.id),
          confusableGroups: SEED_CONFUSABLE_GROUPS,
          listeningMaterials: SEED_LISTENING,
          readingMaterials: SEED_READING,
          writingPrompts: SEED_WRITING_PROMPTS,
          speakingCards: SEED_SPEAKING_CARDS,
          targetExam: settings.english_target_exam || 'IELTS',
          targetScore: settings.english_target_score || '7.0',
          examDate: settings.english_exam_date || '',
          dailyGoal: Math.max(5, Math.min(200, Number(settings.english_daily_goal || 30))),
          aiConfigured: isAiConfigured(settings),
          aiModel: settings.ai_model || '',
        }), true;
      }

      const pastPaperMatch = pathname.match(/^\/api\/english\/past-papers\/([^/]+)$/);
      if (pastPaperMatch && method === 'GET') {
        const paper = getPastPaperById(decodeURIComponent(pastPaperMatch[1]));
        if (!paper) return sendJson(res, 404, { error: '试卷不存在' }), true;
        return sendJson(res, 200, { paper }), true;
      }

      // Fast paginated search across all 6,000+ CET-4 / CET-6 / IELTS vocabulary
      if (pathname === '/api/english/vocab/search' && method === 'GET') {
        const examParam = String(urlObj.searchParams.get('exam') || 'ALL').toUpperCase();
        const q = String(urlObj.searchParams.get('q') || '').trim().toLowerCase();
        const page = Math.max(1, Number(urlObj.searchParams.get('page') || 1));
        const limit = Math.max(10, Math.min(100, Number(urlObj.searchParams.get('limit') || 50)));
        const offset = (page - 1) * limit;

        const conds = [];
        const params = [];
        if (examParam === 'HARD') conds.push('lapses >= 2');
        else if (examParam === 'STARRED') conds.push('is_starred = 1');
        else if (['IELTS', 'CET6', 'CET4', 'CUSTOM'].includes(examParam)) {
          conds.push('(exam = ? OR exam_tags LIKE ?)');
          params.push(examParam, `%,${examParam},%`);
        }
        if (q) {
          conds.push('(lower(word) LIKE ? OR lower(meaning) LIKE ? OR lower(synonyms) LIKE ?)');
          params.push(`%${q}%`, `%${q}%`, `%${q}%`);
        }
        const whereSql = conds.length ? conds.join(' AND ') : '1=1';
        const total = db.prepare(`SELECT COUNT(*) AS c FROM english_vocab WHERE ${whereSql}`).get(...params).c;
        const items = db.prepare(`SELECT * FROM english_vocab WHERE ${whereSql} ORDER BY CASE WHEN example != '' THEN 0 ELSE 1 END, word ASC LIMIT ? OFFSET ?`)
          .all(...params, limit, offset);
        return sendJson(res, 200, { items, total, page, limit }), true;
      }

      // Feature 6: Cached real human pronunciation audio (UK / US via Youdao dictionary voice, cached locally on disk)
      if (pathname === '/api/english/audio' && method === 'GET') {
        const word = String(urlObj.searchParams.get('word') || '').trim().toLowerCase().replace(/[^a-z\s'-]/g, '').slice(0, 60);
        const accentParam = String(urlObj.searchParams.get('accent') || 'uk').toLowerCase();
        if (!word) return sendJson(res, 400, { error: 'word 参数不能为空' }), true;
        const type = accentParam.includes('us') ? 2 : 1;
        const safeKey = `${type === 1 ? 'uk' : 'us'}_${word.replace(/[^a-z0-9_-]/g, '_')}.mp3`;
        const cacheDir = path.join(dataDir, 'audio_cache');
        fs.mkdirSync(cacheDir, { recursive: true });
        const cachePath = path.join(cacheDir, safeKey);
        if (fs.existsSync(cachePath) && fs.statSync(cachePath).size > 200) {
          res.writeHead(200, { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'public, max-age=31536000' });
          fs.createReadStream(cachePath).pipe(res);
          return true;
        }
        try {
          const upstream = await fetch(`https://dict.youdao.com/dictvoice?audio=${encodeURIComponent(word)}&type=${type}`, {
            headers: { 'User-Agent': 'Mozilla/5.0' },
            signal: AbortSignal.timeout(5000),
          });
          if (!upstream.ok) return sendJson(res, 502, { error: '在线发音暂时不可用' }), true;
          const buf = Buffer.from(await upstream.arrayBuffer());
          if (buf.length < 200) return sendJson(res, 502, { error: '发音音频为空' }), true;
          fs.writeFileSync(cachePath, buf);
          res.writeHead(200, { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'public, max-age=31536000' });
          res.end(buf);
          return true;
        } catch {
          return sendJson(res, 502, { error: '在线发音网络不可用' }), true;
        }
      }

      // Feature 1: Batch import external vocab list (TXT / CSV / Eudic / MaiMemo)
      if (pathname === '/api/english/vocab/import' && method === 'POST') {
        const body = await readJsonBody(req, 4 * 1024 * 1024);
        const rawText = String(body.raw_text || '').replace(/^\uFEFF/, '');
        const exam = String(body.exam || 'CUSTOM').toUpperCase();
        const topic = String(body.topic || '批量导入').trim() || '批量导入';
        const lines = rawText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
        if (!lines.length) return sendJson(res, 400, { error: '未检测到有效单词行' }), true;
        const today = getTodayStr();
        const nowIso = new Date().toISOString();
        const ins = db.prepare(`
          INSERT OR IGNORE INTO english_vocab
            (word, phonetic, pos, meaning, exam, topic, example, example_cn, synonyms, mnemonic, status, reps, interval_days, ease_factor, next_review_date, lapses, is_starred, created_at)
          VALUES (?, '', '', ?, ?, ?, '', '', '', '', 'new', 0, 0, 2.5, ?, 0, 0, ?)
        `);
        let imported = 0;
        for (const line of lines) {
          if (/^word\s*[,\t]/i.test(line) || /^front\s*,/i.test(line)) continue;
          let w = '';
          let m = '';
          if (line.includes('\t')) {
            const parts = line.split('\t');
            w = parts[0].trim();
            m = parts.slice(1).join(' ').trim();
          } else if (line.includes(',')) {
            const idx = line.indexOf(',');
            w = line.slice(0, idx).replace(/^"|"$/g, '').trim();
            m = line.slice(idx + 1).replace(/^"|"$/g, '').trim();
          } else {
            const match = line.match(/^([a-zA-Z][a-zA-Z\s'-]{0,35}?)(?:\s+[-–—:]\s+|\s+)(.+)$/);
            if (match) {
              w = match[1].trim();
              m = match[2].trim();
            } else if (/^[a-zA-Z][a-zA-Z'-]{1,35}$/.test(line)) {
              w = line;
              m = '待补充释义（可在精读或词表补充）';
            }
          }
          if (!w || !/[a-zA-Z]/.test(w)) continue;
          const r = ins.run(w.toLowerCase(), m || '生词', exam, topic, today, nowIso);
          if (r.changes > 0) imported += 1;
        }
        return sendJson(res, 201, { imported, totalLines: lines.length }), true;
      }

      if (pathname === '/api/english/vocab' && method === 'POST') {
        const body = await readJsonBody(req);
        const word = String(body.word || '').trim();
        const meaning = String(body.meaning || '').trim();
        if (!word || !meaning) return sendJson(res, 400, { error: '单词和中文释义不能为空' }), true;
        const today = getTodayStr();
        const nowIso = new Date().toISOString();
        const existing = db.prepare('SELECT * FROM english_vocab WHERE lower(word) = lower(?)').get(word);
        if (existing) {
          db.prepare(`
            UPDATE english_vocab
            SET phonetic = ?, pos = ?, meaning = ?, exam = ?, topic = ?, example = ?, example_cn = ?, synonyms = ?, mnemonic = ?
            WHERE id = ?
          `).run(
            body.phonetic !== undefined ? String(body.phonetic) : existing.phonetic,
            body.pos !== undefined ? String(body.pos) : existing.pos,
            meaning,
            String(body.exam || existing.exam || 'CUSTOM').toUpperCase(),
            String(body.topic || existing.topic || '生词本'),
            body.example !== undefined ? String(body.example) : existing.example,
            body.example_cn !== undefined ? String(body.example_cn) : existing.example_cn,
            body.synonyms !== undefined ? String(body.synonyms) : existing.synonyms,
            body.mnemonic !== undefined ? String(body.mnemonic) : existing.mnemonic,
            existing.id,
          );
          return sendJson(res, 200, { vocab: db.prepare('SELECT * FROM english_vocab WHERE id = ?').get(existing.id), updated: true }), true;
        }
        const exTag = String(body.exam || 'CUSTOM').toUpperCase();
        const info = db.prepare(`
          INSERT INTO english_vocab
            (word, phonetic, pos, meaning, exam, exam_tags, topic, example, example_cn, synonyms, mnemonic, status, reps, interval_days, ease_factor, next_review_date, lapses, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', 0, 0, 2.5, ?, 0, ?)
        `).run(
          word,
          String(body.phonetic || ''),
          String(body.pos || ''),
          meaning,
          exTag,
          `,${exTag},`,
          String(body.topic || '生词本'),
          String(body.example || ''),
          String(body.example_cn || ''),
          String(body.synonyms || ''),
          String(body.mnemonic || ''),
          today,
          nowIso,
        );
        return sendJson(res, 201, { vocab: db.prepare('SELECT * FROM english_vocab WHERE id = ?').get(info.lastInsertRowid) }), true;
      }

      if (pathname === '/api/english/vocab/export-anki' && method === 'GET') {
        const examFilter = String(urlObj.searchParams.get('exam') || '').toUpperCase();
        const rows = examFilter && examFilter !== 'ALL'
          ? db.prepare('SELECT * FROM english_vocab WHERE exam = ? ORDER BY id ASC').all(examFilter)
          : db.prepare('SELECT * FROM english_vocab ORDER BY id ASC').all();
        const esc = (s) => `"${String(s || '').replace(/"/g, '""')}"`;
        const csvLines = [
          'Front,Back,Tags',
          ...rows.map((v) => {
            const front = `${v.word} ${v.phonetic || ''}`.trim();
            const back = [
              `${v.pos || ''} ${v.meaning}`.trim(),
              v.synonyms ? `同义替换: ${v.synonyms}` : '',
              v.example ? `例句: ${v.example} (${v.example_cn || ''})` : '',
              v.mnemonic ? `助记: ${v.mnemonic}` : '',
            ].filter(Boolean).join('<br>');
            return `${esc(front)},${esc(back)},${esc(`MossDesk ${v.exam} ${v.topic || ''}`)}`;
          }),
        ];
        res.writeHead(200, {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="mossdesk_english_anki_${getTodayStr()}.csv"`,
        });
        res.end('\uFEFF' + csvLines.join('\n'));
        return true;
      }

      // SM-2 Spaced Repetition Review Endpoint
      const vocabReviewMatch = pathname.match(/^\/api\/english\/vocab\/(\d+)\/review$/);
      if (vocabReviewMatch && method === 'POST') {
        const id = Number(vocabReviewMatch[1]);
        const v = db.prepare('SELECT * FROM english_vocab WHERE id = ?').get(id);
        if (!v) return sendJson(res, 404, { error: '单词不存在' }), true;
        const body = await readJsonBody(req);
        const q = Math.max(1, Math.min(4, Number(body.quality || 3)));

        let reps = Number(v.reps || 0);
        let interval = Number(v.interval_days || 0);
        let ef = Number(v.ease_factor || 2.5);
        let lapses = Number(v.lapses || 0);
        let status = 'learning';

        if (q === 1) {
          reps = 0;
          interval = 0;
          lapses += 1;
          ef = Math.max(1.3, ef - 0.2);
          status = 'learning';
        } else if (q === 2) {
          reps = Math.max(1, reps);
          interval = Math.max(1, Math.round((interval || 1) * 1.2));
          ef = Math.max(1.3, ef - 0.1);
          status = 'learning';
        } else if (q === 3) {
          reps += 1;
          if (reps === 1) interval = 1;
          else if (reps === 2) interval = 4;
          else interval = Math.max(4, Math.round(interval * ef));
          status = interval >= 14 ? 'mastered' : 'learning';
        } else {
          reps += 2;
          interval = Math.max(14, Math.round((interval || 4) * ef * 1.3));
          ef = Math.min(3.0, ef + 0.15);
          status = 'mastered';
        }

        const nextDt = new Date(Date.now() + interval * 86400000);
        const nextReviewDate = `${nextDt.getFullYear()}-${String(nextDt.getMonth() + 1).padStart(2, '0')}-${String(nextDt.getDate()).padStart(2, '0')}`;
        db.prepare(`
          UPDATE english_vocab
          SET reps = ?, interval_days = ?, ease_factor = ?, next_review_date = ?, lapses = ?, status = ?
          WHERE id = ?
        `).run(reps, interval, Math.round(ef * 100) / 100, nextReviewDate, lapses, status, id);

        const today = getTodayStr();
        db.prepare(`
          INSERT INTO english_study_logs (study_date, words_reviewed, minutes, listening_done, writing_done)
          VALUES (?, 1, 1, 0, 0)
          ON CONFLICT(study_date) DO UPDATE SET words_reviewed = words_reviewed + 1, minutes = minutes + 1
        `).run(today);

        return sendJson(res, 200, { vocab: db.prepare('SELECT * FROM english_vocab WHERE id = ?').get(id) }), true;
      }

      const vocabSingleMatch = pathname.match(/^\/api\/english\/vocab\/(\d+)$/);
      if (vocabSingleMatch) {
        const id = Number(vocabSingleMatch[1]);
        const existing = db.prepare('SELECT * FROM english_vocab WHERE id = ?').get(id);
        if (!existing) return sendJson(res, 404, { error: '单词不存在' }), true;
        if (method === 'PATCH') {
          const body = await readJsonBody(req);
          db.prepare('UPDATE english_vocab SET is_starred = ?, meaning = ?, synonyms = ? WHERE id = ?').run(
            body.is_starred !== undefined ? (body.is_starred ? 1 : 0) : existing.is_starred,
            body.meaning !== undefined ? String(body.meaning).trim() || existing.meaning : existing.meaning,
            body.synonyms !== undefined ? String(body.synonyms) : existing.synonyms,
            id,
          );
          return sendJson(res, 200, { vocab: db.prepare('SELECT * FROM english_vocab WHERE id = ?').get(id) }), true;
        }
        if (method === 'DELETE') {
          db.prepare('DELETE FROM english_vocab WHERE id = ?').run(id);
          return sendJson(res, 200, { ok: true }), true;
        }
      }

      if (pathname === '/api/english/log' && method === 'POST') {
        const body = await readJsonBody(req);
        const today = getTodayStr();
        const addMin = Math.max(0, Math.min(180, Number(body.minutes || 5)));
        const addListen = body.listening ? 1 : 0;
        const addWrite = body.writing ? 1 : 0;
        const addRead = body.reading ? 1 : 0;
        db.prepare(`
          INSERT INTO english_study_logs (study_date, words_reviewed, minutes, listening_done, writing_done, reading_done)
          VALUES (?, 0, ?, ?, ?, ?)
          ON CONFLICT(study_date) DO UPDATE SET
            minutes = minutes + excluded.minutes,
            listening_done = listening_done + excluded.listening_done,
            writing_done = writing_done + excluded.writing_done,
            reading_done = reading_done + excluded.reading_done
        `).run(today, addMin, addListen, addWrite, addRead);
        return sendJson(res, 200, { log: db.prepare('SELECT * FROM english_study_logs WHERE study_date = ?').get(today) }), true;
      }

      if (pathname === '/api/english/skills' && method === 'GET') {
        return sendJson(res, 200, computeEnglishSkills(db)), true;
      }

      if (pathname === '/api/english/sprint-plan' && method === 'POST') {
        const body = await readJsonBody(req);
        const settings = getSettingsMap(db);
        const examDate = String(body.exam_date || settings.english_exam_date || '').slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(examDate)) return sendJson(res, 400, { error: '请先在英语页设置考试日期' }), true;
        const skills = computeEnglishSkills(db);
        const plan = buildSprintTasks({
          examDate,
          today: getTodayStr(),
          exam: String(body.exam || settings.english_target_exam || 'IELTS').toUpperCase(),
          weakest: skills.weakest,
          dailyMinutes: Number(body.daily_minutes || settings.english_daily_goal_minutes || 60),
        });
        if (!plan.length) return sendJson(res, 400, { error: '考试日期已过或就在今天，无需生成倒排计划' }), true;
        db.prepare("DELETE FROM tasks WHERE done = 0 AND notes LIKE '英语倒排冲刺%'").run();
        const nowIso = new Date().toISOString();
        const ins = db.prepare(`
          INSERT INTO tasks (title, module, priority, due_date, done, done_at, notes, created_at)
          VALUES (?, ?, ?, ?, 0, NULL, ?, ?)
        `);
        for (const item of plan) ins.run(item.title, String(body.module_key || 'reading'), item.priority, item.date, `英语倒排冲刺 · ${item.phase}`, nowIso);
        return sendJson(res, 201, { count: plan.length, examDate, weakest: skills.weakest, first: plan[0], last: plan[plan.length - 1] }), true;
      }
      if (pathname === '/api/english/corpus' && method === 'GET') {
        return sendJson(res, 200, { corpus: db.prepare('SELECT * FROM english_corpus ORDER BY id DESC LIMIT 500').all() }), true;
      }
      if (pathname === '/api/english/corpus' && method === 'POST') {
        const body = await readJsonBody(req);
        const text = String(body.text || '').trim().slice(0, 600);
        if (!text) return sendJson(res, 400, { error: '句子不能为空' }), true;
        const dup = db.prepare('SELECT id FROM english_corpus WHERE text = ?').get(text);
        if (dup) return sendJson(res, 200, { item: db.prepare('SELECT * FROM english_corpus WHERE id = ?').get(dup.id), duplicate: true }), true;
        const info = db.prepare('INSERT INTO english_corpus (text, source, tag, created_at) VALUES (?, ?, ?, ?)')
          .run(text, String(body.source || '').slice(0, 120), String(body.tag || '').slice(0, 30), new Date().toISOString());
        return sendJson(res, 200, { item: db.prepare('SELECT * FROM english_corpus WHERE id = ?').get(info.lastInsertRowid) }), true;
      }
      const corpusMatch = pathname.match(/^\/api\/english\/corpus\/(\d+)$/);
      if (corpusMatch && method === 'DELETE') {
        db.prepare('DELETE FROM english_corpus WHERE id = ?').run(Number(corpusMatch[1]));
        return sendJson(res, 200, { ok: true }), true;
      }

      if (pathname === '/api/english/ai' && method === 'POST') {
        const body = await readJsonBody(req);
        const result = await runEnglishAi(db, body);
        return sendJson(res, 200, result), true;
      }

      if (pathname === '/api/english/vocab/scan' && method === 'POST') {
        const body = await readJsonBody(req);
        const rawWords = Array.isArray(body.words) ? body.words : [];
        const unique = [...new Set(rawWords.map((w) => String(w || '').toLowerCase().replace(/[^a-z-]/g, '')).filter((w) => w.length >= 3))].slice(0, 600);
        if (!unique.length) return sendJson(res, 200, { totalUnique: 0, knownCount: 0, unmasteredCount: 0, unknownCount: 0, unknownRatePct: 0, unmasteredList: [], wordMap: {} }), true;
        const placeholders = unique.map(() => '?').join(',');
        const rows = db.prepare(`SELECT word, status, reps, meaning, phonetic, exam_tags FROM english_vocab WHERE lower(word) IN (${placeholders})`).all(...unique);
        const wordMap = {};
        for (const r of rows) wordMap[r.word.toLowerCase()] = r;
        const unmasteredList = [];
        let knownCount = 0;
        let unmasteredCount = 0;
        let unknownCount = 0;
        for (const w of unique) {
          const hit = wordMap[w];
          if (!hit) {
            unknownCount += 1;
            unmasteredList.push({ word: w, status: 'unknown', meaning: '词库未收录（可点击查词）', phonetic: '' });
          } else if (hit.status === 'mastered' || hit.reps >= 2) {
            knownCount += 1;
          } else {
            unmasteredCount += 1;
            unmasteredList.push({ word: hit.word, status: hit.status, meaning: hit.meaning, phonetic: hit.phonetic || '' });
          }
        }
        const needCount = unmasteredCount + unknownCount;
        const unknownRatePct = Math.round((needCount / unique.length) * 100);
        return sendJson(res, 200, { totalUnique: unique.length, knownCount, unmasteredCount, unknownCount, unknownRatePct, unmasteredList: unmasteredList.slice(0, 60), wordMap }), true;
      }

      if (pathname === '/api/english/sprint-booklet' && method === 'POST') {
        const settings = getSettingsMap(db);
        const exam = String(settings.english_target_exam || 'IELTS').toUpperCase();
        const score = settings.english_target_score || (exam === 'IELTS' ? '7.0' : '550');
        const examDate = settings.english_exam_date || '未设置';
        const skills = computeEnglishSkills(db);
        const hardWords = db.prepare('SELECT word, phonetic, pos, meaning, lapses FROM english_vocab WHERE lapses >= 2 ORDER BY lapses DESC, id DESC LIMIT 30').all();
        const starredWords = db.prepare('SELECT word, phonetic, pos, meaning FROM english_vocab WHERE is_starred = 1 ORDER BY id DESC LIMIT 25').all();
        const corpus = db.prepare('SELECT text, source FROM english_corpus ORDER BY id DESC LIMIT 20').all();
        const writings = db.prepare("SELECT prompt_title, score_label, feedback_md, created_at FROM english_essays WHERE kind = 'writing' ORDER BY id DESC LIMIT 5").all();
        const speakings = db.prepare("SELECT prompt_title, score_label, feedback_md, created_at FROM english_essays WHERE kind = 'speaking' ORDER BY id DESC LIMIT 3").all();

        const today = getTodayStr();
        const lines = [
          `# 🔤 ${exam} 考前专属冲刺宝典（${today}）`,
          '',
          `> 目标考试：**${exam} ${score}** ｜ 考试日期：${examDate} ｜ 当前最短板：**${skills.weakest.label}**`,
          '',
          '## 一、五维能力诊断',
          ...skills.dims.map((d) => `- **${d.label}**：${Math.round(d.norm * 100)}%（${d.detail}）`),
          '',
          `## 二、顽固难词清单（${hardWords.length} 词）`,
          ...(hardWords.length
            ? hardWords.map((w) => `- **${w.word}** ${w.phonetic || ''} \`${w.pos || ''}\` — ${w.meaning}（错 ${w.lapses} 次）`)
            : ['- 暂无顽固难词（背词时点「忘记」≥ 2 次的词会自动汇入这里）']),
          '',
          `## 三、标星重点词（${starredWords.length} 词）`,
          ...(starredWords.length
            ? starredWords.map((w) => `- **${w.word}** ${w.phonetic || ''} \`${w.pos || ''}\` — ${w.meaning}`)
            : ['- 暂无标星词']),
          '',
          `## 四、精读收藏写作语料（${corpus.length} 句）`,
          ...(corpus.length
            ? corpus.map((c, i) => `${i + 1}. ${c.text}${c.source ? ` *(${c.source})*` : ''}`)
            : ['- 暂无收藏语料，可在「真题精读」划选好句点击「⭐ 收藏选中好句」']),
          '',
          `## 五、近期作文批改与升格亮点（${writings.length} 篇）`,
          ...(writings.length
            ? writings.map((w) => `### ${w.prompt_title}（${w.score_label || '已批改'}）\n${String(w.feedback_md || '').slice(0, 700)}\n`)
            : ['- 暂无作文批改记录']),
          '',
          `## 六、近期口语模考地道表达（${speakings.length} 次）`,
          ...(speakings.length
            ? speakings.map((s) => `### ${s.prompt_title}（${s.score_label || '已点评'}）\n${String(s.feedback_md || '').slice(0, 500)}\n`)
            : ['- 暂无口语模考记录']),
        ];
        const content = lines.join('\n');
        const folder = '英语备考';
        const title = `${exam} 考前专属冲刺宝典 (${today})`;
        const nowIso = new Date().toISOString();
        const relPath = syncNoteToDisk(dataDir, folder, title, content);
        const info = db.prepare('INSERT INTO notes (folder, title, content, rel_path, updated_at, created_at) VALUES (?, ?, ?, ?, ?, ?)')
          .run(folder, title, content, relPath, nowIso, nowIso);
        return sendJson(res, 200, {
          note: db.prepare('SELECT * FROM notes WHERE id = ?').get(info.lastInsertRowid),
          stats: { hard: hardWords.length, starred: starredWords.length, corpus: corpus.length, writings: writings.length },
        }), true;
      }

      const exportEssayMatch = pathname.match(/^\/api\/english\/essays\/(\d+)\/export-kb$/);
      if (exportEssayMatch && method === 'POST') {
        const id = Number(exportEssayMatch[1]);
        const essay = db.prepare('SELECT * FROM english_essays WHERE id = ?').get(id);
        if (!essay) return sendJson(res, 404, { error: '记录不存在' }), true;
        const folder = '英语备考';
        const title = `[${essay.exam}] ${essay.prompt_title}`;
        const content = [
          `> 考试类型：${essay.exam} ｜ 预估得分：${essay.score_label || '未评分'} ｜ 字数：${essay.word_count}`,
          '',
          `## 题目`,
          essay.prompt_text || essay.prompt_title,
          '',
          `## 我的原稿`,
          essay.user_text,
          '',
          `## AI 考官精批与升格范文`,
          essay.feedback_md,
        ].join('\n');
        const nowIso = new Date().toISOString();
        const relPath = syncNoteToDisk(dataDir, folder, title, content);
        const info = db.prepare('INSERT INTO notes (folder, title, content, rel_path, updated_at, created_at) VALUES (?, ?, ?, ?, ?, ?)')
          .run(folder, title, content, relPath, nowIso, nowIso);
        return sendJson(res, 200, { note: db.prepare('SELECT * FROM notes WHERE id = ?').get(info.lastInsertRowid) }), true;
      }

  return false;
}
