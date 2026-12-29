import http from 'node:http';
import crypto from 'node:crypto';
import JSZip from 'jszip';
import { computeEnglishSkills, buildSprintTasks } from './englishSkills.js';
import { parseOfficeFilePreview } from './officePreview.js';
import { initLogger, writeLog } from './logger.js';
import { migratePlaintextSecrets, sanitizeSettingsForClient } from './secrets.js';
import { handleSystemRoutes, pruneOldSnapshots } from './routes/system.js';
import { handleTimetableRoutes } from './routes/timetable.js';
import { handleAutomationRoutes } from './routes/automation.js';
import { handleTimelineRoutes } from './routes/timeline.js';
import { handleAnnotationRoutes } from './routes/annotations.js';
import { handleWebClipperRoutes } from './routes/webClipper.js';
import { handleSemanticSearchRoutes } from './routes/semanticSearch.js';
import { handleAchievementsRoutes } from './routes/achievements.js';
import { handleTagRoutes } from './routes/tags.js';
import { handleLiteratureRoutes } from './routes/literature.js';
import { handleMistakeRoutes } from './routes/mistakes.js';
import { handleHealthTrashRoutes } from './routes/healthTrash.js';
import { handleTaskGoalRoutes } from './routes/tasksGoals.js';
import { handleNotesRoutes } from './routes/notes.js';
import { handleSettingsBackupRoutes } from './routes/settingsBackup.js';
import { handleAiTranslateRoutes } from './routes/aiTranslate.js';
import { handleAiAgentRoutes } from './routes/aiAgent.js';
import { handleMobileLanRoutes, stopLanListener } from './routes/mobileLan.js';
import { handleBooksRoutes } from './routes/books.js';
import { handleCoursesRoutes } from './routes/courses.js';
import { handleFilesRoutes } from './routes/files.js';
import { handleEnglishRoutes } from './routes/english.js';
import { handleFocusRoutes } from './routes/focus.js';
import { parseZipPreview } from './routes/zipPreview.js';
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
  chatFileWithAi,
  chatWithAi,
  chatWithBookAi,
  chatWithCourseAi,
  classifyFileWithAi,
  extractFileToKnowledgeNote,
  generateBookStudyCard,
  generateWeeklyReview,
  isAiConfigured,
  parseSubtitleText,
  runCourseAiTool,
  runEnglishAi,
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
  decodeTextBuffer,
  extractEpubCoverBuffer,
  getEpubChapterContent,
  parseEpubBook,
  parseTxtBook,
} from './ebook.js';
import {
  SEED_CONFUSABLE_GROUPS,
  SEED_LISTENING,
  SEED_READING,
  SEED_SPEAKING_CARDS,
  SEED_WRITING_PROMPTS,
} from './englishSeed.js';
import { getPastPaperById, getPastPaperSummaries } from './englishPastPapers.js';

const DEFAULT_PORT = Number(process.env.MOSSDESK_PORT || 3847);
const DIST_DIR = path.join(PROJECT_ROOT, 'dist');

export function createMossServer() {
  const { db, dbPath, dataDir } = initDatabase();
  initLogger(dataDir);
  const migratedCount = migratePlaintextSecrets(db);
  if (migratedCount > 0) {
    writeLog('info', 'Migrated plaintext secrets to OS safeStorage', `count=${migratedCount}`);
  }
  writeLog('info', 'MossDesk server initialized', `dataDir=${dataDir}`);

  // #14 Automatic Daily Snapshot on first startup each day + 14-snapshot rolling retention
  if (process.env.MOSSDESK_DISABLE_AUTO_NEWS !== '1') {
    try {
      const settings = getSettingsMap(db);
      const today = getTodayStr();
      const lastSnapDate = String(settings.last_backup_at || '').slice(0, 10);
      if (lastSnapDate !== today) {
        const snap = createBackupSnapshot(db, dbPath, dataDir, settings.backup_dir || '');
        setSettingsMap(db, { last_backup_at: snap.createdAt });
        pruneOldSnapshots(dataDir, 14);
        writeLog('info', 'Auto daily snapshot created', snap.createdAt);
      }
    } catch (err) {
      writeLog('warn', 'Auto daily snapshot skipped', err.message);
    }
  }

  function sendJson(res, statusCode, payload) {
    const body = JSON.stringify(payload);
    res.writeHead(statusCode, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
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

  function computeTaskStreak(datesArr = [], todayStr = getTodayStr()) {
    const set = new Set((datesArr || []).filter(Boolean));
    if (!set.size) return 0;
    let streak = 0;
    for (let offset = 0; offset < 365; offset++) {
      const dt = new Date(Date.now() - offset * 86400000);
      const ds = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
      if (set.has(ds)) streak += 1;
      else if (offset > 0) break;
    }
    return streak;
  }

  function getBootstrapPayload(urlObj) {
    const today = getTodayStr();
    const year = Number(urlObj.searchParams.get('year') || today.slice(0, 4));
    const month = Number(urlObj.searchParams.get('month') || today.slice(5, 7));

    // Auto-reset recurring tasks on a new day & keep due_date synced to today
    db.prepare(`
      UPDATE tasks
      SET done = 0, due_date = ?
      WHERE (is_daily = 1 OR (recurrence_type IS NOT NULL AND recurrence_type != '' AND recurrence_type != 'none'))
        AND done = 1 AND COALESCE(last_done_date, '') != ?
    `).run(today, today);
    db.prepare(`
      UPDATE tasks
      SET due_date = ?
      WHERE (is_daily = 1 OR (recurrence_type IS NOT NULL AND recurrence_type != '' AND recurrence_type != 'none'))
        AND done = 0 AND due_date < ?
    `).run(today, today);

    const tasks = db.prepare(`
      SELECT t.*, f.original_name AS file_name, ts.name AS task_set_name, ts.icon AS task_set_icon
      FROM tasks t
      LEFT JOIN files f ON t.file_id = f.id
      LEFT JOIN task_sets ts ON t.task_set_id = ts.id
      ORDER BY t.done ASC, t.sort_order ASC, t.is_daily DESC, t.due_date DESC, t.id DESC
    `).all();
    const taskSets = db.prepare('SELECT * FROM task_sets ORDER BY is_archived ASC, module ASC, id ASC').all();
    const taskSetTemplates = db.prepare('SELECT * FROM task_set_templates ORDER BY id DESC').all();
    const goalSnapshots = db.prepare('SELECT * FROM goal_snapshots ORDER BY id DESC LIMIT 24').all();
    const goals = db.prepare('SELECT * FROM goals ORDER BY id ASC').all();
    const books = db.prepare(`
      SELECT r.*, f.original_name AS file_name, f.category AS file_category, f.rel_path AS file_rel_path
      FROM reading r
      LEFT JOIN files f ON r.file_id = f.id
      ORDER BY r.is_pinned DESC, r.is_current DESC, CASE r.status WHEN 'reading' THEN 0 WHEN 'want' THEN 1 ELSE 2 END, r.updated_at DESC, r.id DESC
    `).all();
    const reading = books.find((b) => b.is_current === 1) || books[0] || null;
    const courses = db.prepare(`
      SELECT c.*, f.original_name AS file_name, f.category AS file_category, f.rel_path AS file_rel_path,
             (SELECT COUNT(*) FROM course_episodes ce WHERE ce.course_id = c.id) AS episode_count,
             (SELECT COUNT(*) FROM course_notes cn WHERE cn.course_id = c.id) AS note_count
      FROM courses c
      LEFT JOIN files f ON c.file_id = f.id
      ORDER BY c.is_pinned DESC, CASE c.status WHEN 'learning' THEN 0 WHEN 'want' THEN 1 ELSE 2 END, c.updated_at DESC, c.id DESC
    `).all();
    const files = db.prepare(`
      SELECT id, original_name, stored_name, rel_path, category, module, mime_type, size_bytes,
             substr(COALESCE(extracted_text, ''), 1, 6000) AS extracted_text,
             ai_summary, folder_id, tags_json, is_starred, notes, deleted_at, sha256, last_opened_at, created_at
      FROM files
      WHERE COALESCE(deleted_at, '') = ''
      ORDER BY is_starred DESC, id DESC
    `).all();
    const trashedFiles = db.prepare(`
      SELECT id, original_name, stored_name, rel_path, category, module, mime_type, size_bytes,
             '' AS extracted_text,
             ai_summary, folder_id, tags_json, is_starred, notes, deleted_at, sha256, last_opened_at, created_at
      FROM files
      WHERE COALESCE(deleted_at, '') != ''
      ORDER BY deleted_at DESC, id DESC
    `).all();
    const fileFolders = db.prepare('SELECT * FROM file_folders ORDER BY id ASC').all();
    const notes = db.prepare('SELECT * FROM notes ORDER BY updated_at DESC, id DESC').all();
    const latestReview = db.prepare('SELECT * FROM ai_reviews ORDER BY id DESC LIMIT 1').get() || null;
    const settings = getSettingsMap(db);

    // 7-day daily study time breakdown (Focus + Courses + English)
    const weekdaysCn = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    const baseDateObj = new Date(`${today}T12:00:00`);
    const last7Dates = [];
    for (let i = 6; i >= 0; i--) {
      const dt = new Date(baseDateObj.getTime() - i * 86400000);
      const dStr = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
      last7Dates.push({
        date: dStr,
        shortDate: dStr.slice(5),
        weekday: weekdaysCn[dt.getDay()],
        isToday: dStr === today,
      });
    }
    const since7 = last7Dates[0].date;
    const focusMap = new Map(
      db.prepare(`
        SELECT focus_date AS d, COALESCE(SUM(duration_min), 0) AS mins
        FROM focus_sessions
        WHERE focus_date >= ? AND status = 'done'
        GROUP BY focus_date
      `).all(since7).map((r) => [r.d, Number(r.mins || 0)]),
    );
    const courseMap = new Map(
      db.prepare(`
        SELECT study_date AS d, COALESCE(SUM(minutes), 0) AS mins
        FROM course_study_logs
        WHERE study_date >= ?
        GROUP BY study_date
      `).all(since7).map((r) => [r.d, Number(r.mins || 0)]),
    );
    const englishMap = new Map(
      db.prepare(`
        SELECT study_date AS d, COALESCE(SUM(minutes), 0) AS mins
        FROM english_study_logs
        WHERE study_date >= ?
        GROUP BY study_date
      `).all(since7).map((r) => [r.d, Number(r.mins || 0)]),
    );
    const weeklyStudyTrend = last7Dates.map((d) => {
      const focusMinutes = focusMap.get(d.date) || 0;
      const courseMinutes = courseMap.get(d.date) || 0;
      const englishMinutes = englishMap.get(d.date) || 0;
      return {
        ...d,
        focusMinutes,
        courseMinutes,
        englishMinutes,
        totalMinutes: focusMinutes + courseMinutes + englishMinutes,
      };
    });

    // 7-day study/focus breakdown by category/tag for Pie Chart
    const breakdownMap = new Map();
    const focusTagRows = db.prepare(`
      SELECT COALESCE(NULLIF(TRIM(tag), ''), '专注') AS label, COALESCE(SUM(duration_min), 0) AS mins
      FROM focus_sessions
      WHERE focus_date >= ? AND status = 'done'
      GROUP BY label
    `).all(since7);
    for (const r of focusTagRows) {
      const m = Number(r.mins || 0);
      if (m > 0) breakdownMap.set(r.label, (breakdownMap.get(r.label) || 0) + m);
    }
    const courseTotal7 = Array.from(courseMap.values()).reduce((a, b) => a + b, 0);
    if (courseTotal7 > 0) breakdownMap.set('在线课程', (breakdownMap.get('在线课程') || 0) + courseTotal7);
    const englishTotal7 = Array.from(englishMap.values()).reduce((a, b) => a + b, 0);
    if (englishTotal7 > 0) breakdownMap.set('英语学习', (breakdownMap.get('英语学习') || 0) + englishTotal7);

    const totalBreakdownMin = Array.from(breakdownMap.values()).reduce((a, b) => a + b, 0);
    const weeklyStudyBreakdown = Array.from(breakdownMap.entries())
      .map(([label, minutes]) => ({
        label,
        minutes,
        pct: totalBreakdownMin > 0 ? Math.round((minutes / totalBreakdownMin) * 100) : 0,
      }))
      .sort((a, b) => b.minutes - a.minutes);

    return {
      today,
      tasks,
      taskSets,
      taskSetTemplates,
      goalSnapshots,
      goals,
      reading,
      books,
      courses,
      files,
      trashedFiles,
      fileFolders,
      timetableEntries: db.prepare('SELECT * FROM timetable_entries ORDER BY day_of_week ASC, start_period ASC, id ASC').all(),
      notes,
      latestReview,
      settings: sanitizeSettingsForClient(settings),
      aiConfigured: isAiConfigured(settings),
      recordedDays: getRecordedDays(db),
      heatmap: { year, month, days: getMonthHeatmap(db, year, month) },
      weeklyStudyTrend,
      weeklyStudyBreakdown,
      storageStats: getStorageStats(dataDir),
      dailyNews: getDailyNewsPayload(db, today),
    };
  }

  function serveStatic(req, res, pathname) {
    if (!fs.existsSync(DIST_DIR)) {
      res.writeHead(200, {
        'Content-Type': 'text/plain; charset=utf-8',
        'X-Content-Type-Options': 'nosniff',
      });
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
    const headers = {
      'Content-Type': mime,
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
    };
    if (String(mime).startsWith('text/html')) {
      headers['X-Frame-Options'] = 'SAMEORIGIN';
      headers['Content-Security-Policy'] = [
        "default-src 'self'",
        "script-src 'self'",
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob: https: http:",
        "font-src 'self' data:",
        "media-src 'self' blob: https: http:",
        "connect-src 'self' http://127.0.0.1:* http://localhost:* https:",
        "worker-src 'self' blob:",
        "frame-src 'self' blob: data: https://player.bilibili.com https://www.bilibili.com",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
      ].join('; ');
    }
    res.writeHead(200, headers);
    fs.createReadStream(target).pipe(res);
  }

  const server = http.createServer(async (req, res) => {
    const urlObj = new URL(req.url || '/', 'http://127.0.0.1');
    const pathname = urlObj.pathname;
    const method = req.method || 'GET';

    try {
      // --- System Routes (#4 Update Check & #12 Diagnostic Logs) ---
      if (await handleSystemRoutes({ req, res, pathname, method, projectRoot: PROJECT_ROOT, dataDir, sendJson })) {
        return;
      }

      // --- Timetable Routes (#10) & Local Automation Workflow Routes (#25) ---
      if (await handleTimetableRoutes({ req, res, pathname, method, db, sendJson, readJsonBody })) {
        return;
      }
      if (await handleAutomationRoutes({ req, res, pathname, method, db, dbPath, dataDir, sendJson, readJsonBody })) {
        return;
      }
      if (await handleTimelineRoutes({ req, res, pathname, method, url: urlObj, db, dataDir, sendJson, readJsonBody })) {
        return;
      }
      if (await handleAnnotationRoutes({ req, res, pathname, method, db, dataDir, sendJson, readJsonBody })) {
        return;
      }
      if (await handleWebClipperRoutes({ req, res, pathname, method, db, dataDir, sendJson, readJsonBody })) {
        return;
      }
      if (await handleSemanticSearchRoutes({ req, res, pathname, method, db, dataDir, sendJson, readJsonBody })) {
        return;
      }
      if (await handleAiAgentRoutes({ req, res, pathname, method, db, dataDir, sendJson, readJsonBody })) {
        return;
      }
      if (await handleMobileLanRoutes({ req, res, pathname, method, db, dataDir, projectRoot: PROJECT_ROOT, sendJson, readJsonBody })) {
        return;
      }
      if (await handleAchievementsRoutes({ res, pathname, method, url: urlObj, db, sendJson })) {
        return;
      }
      if (await handleTagRoutes({ res, pathname, method, url: urlObj, db, sendJson })) {
        return;
      }
      if (await handleLiteratureRoutes({ req, res, pathname, method, url: urlObj, db, sendJson, readJsonBody })) {
        return;
      }
      if (await handleMistakeRoutes({ req, res, pathname, method, url: urlObj, db, sendJson, readJsonBody })) {
        return;
      }
      if (await handleHealthTrashRoutes({ req, res, pathname, method, db, dbPath, dataDir, sendJson, readJsonBody })) {
        return;
      }
      if (await handleTaskGoalRoutes({ req, res, pathname, method, db, sendJson, readJsonBody, computeTaskStreak })) {
        return;
      }
      if (await handleNotesRoutes({ req, res, pathname, method, db, dataDir, sendJson, readJsonBody })) {
        return;
      }
      if (await handleSettingsBackupRoutes({ req, res, pathname, method, db, dbPath, dataDir, sendJson, readJsonBody, readRawBody })) {
        return;
      }
      if (await handleAiTranslateRoutes({ req, res, pathname, method, db, dataDir, sendJson, readJsonBody })) {
        return;
      }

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

      if (await handleBooksRoutes({ req, res, urlObj, pathname, method, db, dataDir, sendJson, readJsonBody, readRawBody })) {
        return;
      }
      if (await handleCoursesRoutes({ req, res, urlObj, pathname, method, db, dataDir, sendJson, readJsonBody })) {
        return;
      }
      if (await handleFilesRoutes({ req, res, urlObj, pathname, method, db, dataDir, sendJson, readJsonBody, readRawBody })) {
        return;
      }
      if (await handleEnglishRoutes({ req, res, urlObj, pathname, method, db, dataDir, sendJson, readJsonBody })) {
        return;
      }
      if (await handleFocusRoutes({ req, res, urlObj, pathname, method, db, dataDir, sendJson, readJsonBody })) {
        return;
      }

      // --- Static Frontend ---
      if (method === 'GET' && !pathname.startsWith('/api/')) {
        return serveStatic(req, res, pathname);
      }

      return sendJson(res, 404, { error: '接口不存在' });
    } catch (err) {
      writeLog('error', `${method} ${pathname}`, err.stack || err.message);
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
              stopLanListener().catch(() => {}).finally(() => {
                server.close(() => {
                  try { db.close(); } catch { /* ignore */ }
                  done();
                });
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
