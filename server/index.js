import http from 'node:http';
import crypto from 'node:crypto';
import JSZip from 'jszip';
import { computeEnglishSkills, buildSprintTasks } from './englishSkills.js';
import { parseOfficeFilePreview } from './officePreview.js';
import { initLogger, writeLog } from './logger.js';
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
import { handleHealthTrashRoutes, recordTrashItem } from './routes/healthTrash.js';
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
      settings,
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

      // --- Task Sets CRUD (Sub-collections per module) ---
      if (method === 'POST' && pathname === '/api/task-sets') {
        const body = await readJsonBody(req);
        const name = String(body.name || '').trim().slice(0, 32);
        if (!name) return sendJson(res, 400, { error: '任务集名称不能为空' });
        const moduleId = String(body.module || 'research').trim();
        const icon = String(body.icon || '📁').trim().slice(0, 4) || '📁';
        const color = /^#[0-9a-fA-F]{6}$/.test(String(body.color || '')) ? String(body.color) : '#5e8b49';
        const info = db.prepare('INSERT INTO task_sets (module, name, icon, color, created_at) VALUES (?, ?, ?, ?, ?)')
          .run(moduleId, name, icon, color, new Date().toISOString());
        return sendJson(res, 201, { taskSet: db.prepare('SELECT * FROM task_sets WHERE id = ?').get(info.lastInsertRowid) });
      }

      const taskSetMatch = pathname.match(/^\/api\/task-sets\/(\d+)$/);
      if (taskSetMatch) {
        const sid = Number(taskSetMatch[1]);
        const existing = db.prepare('SELECT * FROM task_sets WHERE id = ?').get(sid);
        if (!existing) return sendJson(res, 404, { error: '任务集不存在' });
        if (method === 'PATCH') {
          const body = await readJsonBody(req);
          db.prepare('UPDATE task_sets SET module = ?, name = ?, icon = ?, color = ?, is_archived = ? WHERE id = ?').run(
            body.module !== undefined ? String(body.module) : existing.module,
            body.name !== undefined ? String(body.name).trim().slice(0, 32) || existing.name : existing.name,
            body.icon !== undefined ? String(body.icon).trim().slice(0, 4) || existing.icon : existing.icon,
            /^#[0-9a-fA-F]{6}$/.test(String(body.color || '')) ? String(body.color) : existing.color,
            body.is_archived !== undefined ? (body.is_archived ? 1 : 0) : (existing.is_archived || 0),
            sid,
          );
          return sendJson(res, 200, { taskSet: db.prepare('SELECT * FROM task_sets WHERE id = ?').get(sid) });
        }
        if (method === 'DELETE') {
          db.prepare('UPDATE tasks SET task_set_id = 0 WHERE task_set_id = ?').run(sid);
          db.prepare('DELETE FROM task_sets WHERE id = ?').run(sid);
          return sendJson(res, 200, { ok: true });
        }
      }

      // #14 Save task set as reusable template
      const saveTplMatch = pathname.match(/^\/api\/task-sets\/(\d+)\/save-template$/);
      if (saveTplMatch && method === 'POST') {
        const sid = Number(saveTplMatch[1]);
        const ts = db.prepare('SELECT * FROM task_sets WHERE id = ?').get(sid);
        if (!ts) return sendJson(res, 404, { error: '任务集不存在' });
        const setTasks = db.prepare('SELECT title, priority, notes, subtasks_json, recurrence_type, recurrence_days FROM tasks WHERE task_set_id = ? ORDER BY sort_order ASC, id ASC').all(sid);
        const info = db.prepare('INSERT INTO task_set_templates (module, name, icon, color, tasks_json, created_at) VALUES (?, ?, ?, ?, ?, ?)')
          .run(ts.module, ts.name, ts.icon, ts.color, JSON.stringify(setTasks), new Date().toISOString());
        return sendJson(res, 201, { template: db.prepare('SELECT * FROM task_set_templates WHERE id = ?').get(info.lastInsertRowid) });
      }

      // #14 Apply or delete task set template
      const applyTplMatch = pathname.match(/^\/api\/task-set-templates\/(\d+)\/apply$/);
      if (applyTplMatch && method === 'POST') {
        const tid = Number(applyTplMatch[1]);
        const tpl = db.prepare('SELECT * FROM task_set_templates WHERE id = ?').get(tid);
        if (!tpl) return sendJson(res, 404, { error: '模板不存在' });
        const body = await readJsonBody(req);
        const nowIso = new Date().toISOString();
        const today = getTodayStr();
        const setName = String(body.name || tpl.name).trim().slice(0, 32) || tpl.name;
        const setInfo = db.prepare('INSERT INTO task_sets (module, name, icon, color, is_archived, created_at) VALUES (?, ?, ?, ?, 0, ?)')
          .run(tpl.module, setName, tpl.icon, tpl.color, nowIso);
        const newSetId = Number(setInfo.lastInsertRowid);
        let tplTasks = [];
        try { tplTasks = JSON.parse(tpl.tasks_json || '[]'); } catch { tplTasks = []; }
        const insTask = db.prepare(`
          INSERT INTO tasks (title, module, priority, due_date, done, file_id, notes, is_daily, last_done_date, task_set_id, subtasks_json, sort_order, remind_time, recurrence_type, recurrence_days, done_dates_json, streak, skipped_date, created_at)
          VALUES (?, ?, ?, ?, 0, NULL, ?, ?, '', ?, ?, ?, '', ?, ?, '[]', 0, '', ?)
        `);
        tplTasks.forEach((item, idx) => {
          const rec = item.recurrence_type && item.recurrence_type !== 'none' ? item.recurrence_type : 'none';
          insTask.run(
            String(item.title || '').trim() || '模板任务',
            tpl.module,
            item.priority || 'P1',
            today,
            item.notes || '',
            rec !== 'none' ? 1 : 0,
            newSetId,
            item.subtasks_json || '[]',
            idx + 1,
            rec,
            item.recurrence_days || '',
            nowIso,
          );
        });
        return sendJson(res, 201, { taskSet: db.prepare('SELECT * FROM task_sets WHERE id = ?').get(newSetId), count: tplTasks.length });
      }

      const delTplMatch = pathname.match(/^\/api\/task-set-templates\/(\d+)$/);
      if (delTplMatch && method === 'DELETE') {
        db.prepare('DELETE FROM task_set_templates WHERE id = ?').run(Number(delTplMatch[1]));
        return sendJson(res, 200, { ok: true });
      }

      // #16 Goal Weekly Snapshots
      if (pathname === '/api/goal-snapshots' && method === 'POST') {
        const body = await readJsonBody(req);
        const today = getTodayStr();
        const nowDt = new Date();
        const dow = (nowDt.getDay() + 6) % 7;
        const startDt = new Date(nowDt.getFullYear(), nowDt.getMonth(), nowDt.getDate() - dow);
        const endDt = new Date(startDt.getFullYear(), startDt.getMonth(), startDt.getDate() + 6);
        const fmt = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        const weekStart = String(body.week_start || fmt(startDt));
        const weekEnd = String(body.week_end || fmt(endDt));
        const weekLabel = String(body.week_label || `${weekStart.slice(5)} ~ ${weekEnd.slice(5)}`);
        const goalsRows = db.prepare('SELECT module, module_name, icon, week_goal, stage_goal FROM goals ORDER BY id ASC').all();
        const doneTasks = db.prepare('SELECT title, module, priority, due_date FROM tasks WHERE done = 1 AND due_date >= ? AND due_date <= ? ORDER BY id DESC')
          .all(weekStart, weekEnd);
        const info = db.prepare('INSERT INTO goal_snapshots (week_label, week_start, week_end, goals_json, completed_tasks_json, created_at) VALUES (?, ?, ?, ?, ?, ?)')
          .run(weekLabel, weekStart, weekEnd, JSON.stringify(goalsRows), JSON.stringify(doneTasks), new Date().toISOString());
        return sendJson(res, 201, { snapshot: db.prepare('SELECT * FROM goal_snapshots WHERE id = ?').get(info.lastInsertRowid) });
      }

      const delSnapMatch = pathname.match(/^\/api\/goal-snapshots\/(\d+)$/);
      if (delSnapMatch && method === 'DELETE') {
        db.prepare('DELETE FROM goal_snapshots WHERE id = ?').run(Number(delSnapMatch[1]));
        return sendJson(res, 200, { ok: true });
      }

      // --- Tasks CRUD ---
      if (method === 'POST' && pathname === '/api/tasks') {
        const body = await readJsonBody(req);
        const title = String(body.title || '').trim();
        if (!title) return sendJson(res, 400, { error: '任务内容不能为空' });

        const nowIso = new Date().toISOString();
        const recType = ['none', 'daily', 'weekdays', 'weekly', 'monthly'].includes(String(body.recurrence_type || ''))
          ? String(body.recurrence_type)
          : (body.is_daily ? 'daily' : 'none');
        const isDaily = recType !== 'none' ? 1 : 0;
        const recDays = String(body.recurrence_days || '').trim().slice(0, 32);
        const taskSetId = Number(body.task_set_id || 0);
        const remindTime = /^\d{2}:\d{2}$/.test(String(body.remind_time || '')) ? String(body.remind_time) : '';
        const subtasksJson = typeof body.subtasks_json === 'string'
          ? body.subtasks_json
          : JSON.stringify(Array.isArray(body.subtasks) ? body.subtasks : []);
        const info = db.prepare(`
          INSERT INTO tasks (title, module, priority, due_date, done, file_id, notes, is_daily, last_done_date, task_set_id, subtasks_json, sort_order, remind_time, recurrence_type, recurrence_days, done_dates_json, streak, skipped_date, created_at)
          VALUES (?, ?, ?, ?, 0, ?, ?, ?, '', ?, ?, 0, ?, ?, ?, '[]', 0, '', ?)
        `).run(
          title,
          body.module || 'temp',
          body.priority || 'P1',
          body.due_date || getTodayStr(),
          body.file_id ? Number(body.file_id) : null,
          body.notes || '',
          isDaily,
          taskSetId,
          subtasksJson,
          remindTime,
          recType,
          recDays,
          nowIso,
        );
        const task = db.prepare(`
          SELECT t.*, f.original_name AS file_name, ts.name AS task_set_name, ts.icon AS task_set_icon
          FROM tasks t
          LEFT JOIN files f ON t.file_id = f.id
          LEFT JOIN task_sets ts ON t.task_set_id = ts.id
          WHERE t.id = ?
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

      if (method === 'POST' && pathname === '/api/tasks/reorder') {
        const body = await readJsonBody(req);
        const orderedIds = Array.isArray(body.orderedIds) ? body.orderedIds.map(Number).filter(Boolean) : [];
        const stmt = db.prepare('UPDATE tasks SET sort_order = ? WHERE id = ?');
        orderedIds.forEach((tid, idx) => stmt.run(idx + 1, tid));
        return sendJson(res, 200, { ok: true });
      }

      if (method === 'POST' && pathname === '/api/tasks/batch-action') {
        const body = await readJsonBody(req);
        const ids = Array.isArray(body.ids) ? body.ids.map(Number).filter(Boolean) : [];
        const action = String(body.action || '');
        if (!ids.length) return sendJson(res, 400, { error: '未选择任务' });
        const today = getTodayStr();
        const tmrDt = new Date(Date.now() + 86400000);
        const tomorrow = `${tmrDt.getFullYear()}-${String(tmrDt.getMonth() + 1).padStart(2, '0')}-${String(tmrDt.getDate()).padStart(2, '0')}`;
        const nowIso = new Date().toISOString();

        for (const tid of ids) {
          if (action === 'done') {
            db.prepare('UPDATE tasks SET done = 1, done_at = ? WHERE id = ?').run(nowIso, tid);
          } else if (action === 'tomorrow') {
            db.prepare('UPDATE tasks SET due_date = ? WHERE id = ?').run(tomorrow, tid);
          } else if (action === 'today') {
            db.prepare('UPDATE tasks SET due_date = ? WHERE id = ?').run(today, tid);
          } else if (action === 'move_set') {
            db.prepare('UPDATE tasks SET task_set_id = ? WHERE id = ?').run(Number(body.task_set_id || 0), tid);
          } else if (action === 'move_module') {
            db.prepare('UPDATE tasks SET module = ?, task_set_id = 0 WHERE id = ?').run(String(body.module || 'temp'), tid);
          } else if (action === 'delete') {
            db.prepare('DELETE FROM tasks WHERE id = ?').run(tid);
          }
        }
        return sendJson(res, 200, { ok: true, count: ids.length });
      }

      const taskMatch = pathname.match(/^\/api\/tasks\/(\d+)$/);
      if (taskMatch) {
        const id = Number(taskMatch[1]);
        if (method === 'PATCH') {
          const body = await readJsonBody(req);
          const existing = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
          if (!existing) return sendJson(res, 404, { error: '任务不存在' });

          const today = getTodayStr();
          const doneVal = body.done !== undefined ? (body.done ? 1 : 0) : existing.done;
          let recTypeVal = existing.recurrence_type || (existing.is_daily ? 'daily' : 'none');
          if (body.recurrence_type !== undefined && ['none', 'daily', 'weekdays', 'weekly', 'monthly'].includes(String(body.recurrence_type))) {
            recTypeVal = String(body.recurrence_type);
          } else if (body.is_daily !== undefined) {
            recTypeVal = body.is_daily ? (recTypeVal === 'none' ? 'daily' : recTypeVal) : 'none';
          }
          const isDailyVal = recTypeVal !== 'none' ? 1 : 0;
          const recDaysVal = body.recurrence_days !== undefined ? String(body.recurrence_days).trim().slice(0, 32) : (existing.recurrence_days || '');
          const taskSetIdVal = body.task_set_id !== undefined ? Number(body.task_set_id || 0) : (existing.task_set_id || 0);
          const subtasksJsonVal = body.subtasks_json !== undefined
            ? String(body.subtasks_json)
            : (Array.isArray(body.subtasks) ? JSON.stringify(body.subtasks) : (existing.subtasks_json || '[]'));
          const remindTimeVal = body.remind_time !== undefined
            ? (/^\d{2}:\d{2}$/.test(String(body.remind_time)) ? String(body.remind_time) : '')
            : (existing.remind_time || '');
          const skippedDateVal = body.skipped_date !== undefined ? String(body.skipped_date).slice(0, 10) : (existing.skipped_date || '');
          const sortOrderVal = body.sort_order !== undefined ? Number(body.sort_order || 0) : (existing.sort_order || 0);

          const doneAt = doneVal === 1 ? new Date().toISOString() : null;
          const lastDoneDate = isDailyVal === 1
            ? (doneVal === 1 ? today : '')
            : (existing.last_done_date || '');
          const nextDueDate = body.due_date !== undefined
            ? body.due_date
            : (isDailyVal === 1 && doneVal === 1 ? today : existing.due_date);

          let doneDatesArr = [];
          try {
            doneDatesArr = JSON.parse(existing.done_dates_json || '[]');
            if (!Array.isArray(doneDatesArr)) doneDatesArr = [];
          } catch { doneDatesArr = []; }
          if (isDailyVal === 1 && body.done !== undefined) {
            const set = new Set(doneDatesArr);
            if (doneVal === 1) set.add(today);
            else set.delete(today);
            doneDatesArr = Array.from(set).sort().slice(-60);
          }
          const nextStreak = isDailyVal === 1 ? computeTaskStreak(doneDatesArr, today) : (existing.streak || 0);

          db.prepare(`
            UPDATE tasks
            SET title = ?, module = ?, priority = ?, due_date = ?, done = ?, done_at = ?, file_id = ?, notes = ?,
                is_daily = ?, last_done_date = ?, task_set_id = ?, subtasks_json = ?, sort_order = ?,
                remind_time = ?, recurrence_type = ?, recurrence_days = ?, done_dates_json = ?, streak = ?, skipped_date = ?
            WHERE id = ?
          `).run(
            body.title !== undefined ? String(body.title).trim() : existing.title,
            body.module !== undefined ? body.module : existing.module,
            body.priority !== undefined ? body.priority : existing.priority,
            nextDueDate,
            doneVal,
            doneAt,
            body.file_id !== undefined ? (body.file_id ? Number(body.file_id) : null) : existing.file_id,
            body.notes !== undefined ? String(body.notes) : existing.notes,
            isDailyVal,
            lastDoneDate,
            taskSetIdVal,
            subtasksJsonVal,
            sortOrderVal,
            remindTimeVal,
            recTypeVal,
            recDaysVal,
            JSON.stringify(doneDatesArr),
            nextStreak,
            skippedDateVal,
            id,
          );
          const task = db.prepare(`
            SELECT t.*, f.original_name AS file_name, ts.name AS task_set_name, ts.icon AS task_set_icon
            FROM tasks t
            LEFT JOIN files f ON t.file_id = f.id
            LEFT JOIN task_sets ts ON t.task_set_id = ts.id
            WHERE t.id = ?
          `).get(id);
          return sendJson(res, 200, { task });
        }
        if (method === 'DELETE') {
          const existing = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
          if (existing) recordTrashItem(db, { itemType: 'task', originalId: existing.id, title: existing.title, payload: existing });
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

      // --- Online Courses (Local Video + Bilibili / YouTube / Web URLs) ---
      if (method === 'POST' && pathname === '/api/courses/parse-url') {
        const body = await readJsonBody(req);
        let rawUrl = String(body.url || '').trim();
        if (!rawUrl) return sendJson(res, 400, { error: '请粘贴课程网址或 B站视频链接' });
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
          });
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
          });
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
          });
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
        });
      }

      if (method === 'POST' && pathname === '/api/courses') {
        const body = await readJsonBody(req);
        const title = String(body.title || '').trim();
        if (!title) return sendJson(res, 400, { error: '课程名称不能为空' });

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
        return sendJson(res, 201, { course });
      }

      // Zero-copy local folder import (#21): scans local video folder & stores original disk path without duplicating files
      if (pathname === '/api/courses/import-folder' && method === 'POST') {
        const body = await readJsonBody(req);
        const folderPath = String(body.folder_path || '').trim();
        if (!folderPath || !fs.existsSync(folderPath) || !fs.statSync(folderPath).isDirectory()) {
          return sendJson(res, 400, { error: '选择的本地目录不存在或无法访问' });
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
          return sendJson(res, 400, { error: '该文件夹下未找到 MP4 / WebM / MKV / MOV 等视频文件' });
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
        return sendJson(res, 201, { course, count: found.length });
      }

      // Zero-copy HTTP 206 Range streaming for external local video files (#21)
      const epStreamMatch = pathname.match(/^\/api\/course-episodes\/(\d+)\/stream$/);
      if (epStreamMatch && method === 'GET') {
        const epId = Number(epStreamMatch[1]);
        const ep = db.prepare('SELECT * FROM course_episodes WHERE id = ?').get(epId);
        if (!ep || !ep.external_path || !fs.existsSync(ep.external_path)) {
          return sendJson(res, 404, { error: '外链本地视频文件不存在或已被移动' });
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
            return;
          }
        }
        res.writeHead(200, {
          'Content-Type': mime,
          'Content-Length': String(totalSize),
          'Accept-Ranges': 'bytes',
        });
        fs.createReadStream(ep.external_path).pipe(res);
        return;
      }

      const courseDetailMatch = pathname.match(/^\/api\/courses\/(\d+)\/detail$/);
      if (courseDetailMatch && method === 'GET') {
        const courseId = Number(courseDetailMatch[1]);
        const course = db.prepare(`
          SELECT c.*, f.original_name AS file_name, f.category AS file_category, f.rel_path AS file_rel_path
          FROM courses c LEFT JOIN files f ON c.file_id = f.id WHERE c.id = ?
        `).get(courseId);
        if (!course) return sendJson(res, 404, { error: '课程不存在' });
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
        });
      }

      const coursePosMatch = pathname.match(/^\/api\/courses\/(\d+)\/position$/);
      if (coursePosMatch && method === 'POST') {
        const courseId = Number(coursePosMatch[1]);
        const existing = db.prepare('SELECT * FROM courses WHERE id = ?').get(courseId);
        if (!existing) return sendJson(res, 404, { error: '课程不存在' });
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
        return sendJson(res, 200, { course });
      }

      const courseEpsMatch = pathname.match(/^\/api\/courses\/(\d+)\/episodes$/);
      if (courseEpsMatch && method === 'POST') {
        const courseId = Number(courseEpsMatch[1]);
        const existing = db.prepare('SELECT * FROM courses WHERE id = ?').get(courseId);
        if (!existing) return sendJson(res, 404, { error: '课程不存在' });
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
        return sendJson(res, 201, { episode, total_episodes: totalCnt });
      }

      const singleEpMatch = pathname.match(/^\/api\/course-episodes\/(\d+)$/);
      if (singleEpMatch) {
        const epId = Number(singleEpMatch[1]);
        const ep = db.prepare('SELECT * FROM course_episodes WHERE id = ?').get(epId);
        if (!ep) return sendJson(res, 404, { error: '课程小节不存在' });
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
          return sendJson(res, 200, { episode: db.prepare('SELECT * FROM course_episodes WHERE id = ?').get(epId) });
        }
        if (method === 'DELETE') {
          db.prepare('DELETE FROM course_episodes WHERE id = ?').run(epId);
          return sendJson(res, 200, { ok: true });
        }
      }

      const courseNotesMatch = pathname.match(/^\/api\/courses\/(\d+)\/notes$/);
      if (courseNotesMatch && method === 'POST') {
        const courseId = Number(courseNotesMatch[1]);
        const existing = db.prepare('SELECT id FROM courses WHERE id = ?').get(courseId);
        if (!existing) return sendJson(res, 404, { error: '课程不存在' });
        const body = await readJsonBody(req, 8 * 1024 * 1024);
        const content = String(body.content || '').trim();
        const imageData = typeof body.image_data === 'string' && body.image_data.startsWith('data:image/')
          ? body.image_data.slice(0, 4 * 1024 * 1024)
          : '';
        if (!content && !imageData) return sendJson(res, 400, { error: '笔记内容或截图不能同时为空' });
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
        return sendJson(res, 201, { note: db.prepare('SELECT * FROM course_notes WHERE id = ?').get(info.lastInsertRowid) });
      }

      const courseNoteSingleMatch = pathname.match(/^\/api\/course-notes\/(\d+)$/);
      if (courseNoteSingleMatch) {
        const noteId = Number(courseNoteSingleMatch[1]);
        const existing = db.prepare('SELECT * FROM course_notes WHERE id = ?').get(noteId);
        if (!existing) return sendJson(res, 404, { error: '课程笔记不存在' });
        if (method === 'PATCH') {
          const body = await readJsonBody(req);
          const nextContent = body.content !== undefined ? String(body.content).trim() : existing.content;
          if (!nextContent) return sendJson(res, 400, { error: '笔记内容不能为空' });
          const nextTag = body.tag !== undefined ? String(body.tag).trim() : existing.tag;
          const nextLabel = body.timestamp_label !== undefined ? String(body.timestamp_label).trim() || existing.timestamp_label : existing.timestamp_label;
          const nextSec = body.timestamp_sec !== undefined ? Math.max(0, Math.round(Number(body.timestamp_sec))) : existing.timestamp_sec;
          db.prepare('UPDATE course_notes SET content = ?, tag = ?, timestamp_label = ?, timestamp_sec = ? WHERE id = ?')
            .run(nextContent.slice(0, 4000), nextTag, nextLabel, nextSec, noteId);
          return sendJson(res, 200, { note: db.prepare('SELECT * FROM course_notes WHERE id = ?').get(noteId) });
        }
        if (method === 'DELETE') {
          db.prepare('DELETE FROM course_notes WHERE id = ?').run(noteId);
          return sendJson(res, 200, { ok: true });
        }
      }

      const exportCourseNotesMatch = pathname.match(/^\/api\/courses\/(\d+)\/export-notes$/);
      if (exportCourseNotesMatch && method === 'POST') {
        const courseId = Number(exportCourseNotesMatch[1]);
        const course = db.prepare('SELECT * FROM courses WHERE id = ?').get(courseId);
        if (!course) return sendJson(res, 404, { error: '课程不存在' });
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
        return sendJson(res, 200, { note: savedNote });
      }

      const courseAiMatch = pathname.match(/^\/api\/courses\/(\d+)\/ai-chat$/);
      if (courseAiMatch) {
        const courseId = Number(courseAiMatch[1]);
        if (method === 'POST') {
          const body = await readJsonBody(req);
          const result = await chatWithCourseAi(db, courseId, body);
          return sendJson(res, 200, result);
        }
        if (method === 'DELETE') {
          db.prepare('DELETE FROM course_ai_messages WHERE course_id = ?').run(courseId);
          return sendJson(res, 200, { ok: true });
        }
      }

      // Feature 26: Generate daily study tasks on Homepage Tasks from a target finish-days countdown
      const coursePlanMatch = pathname.match(/^\/api\/courses\/(\d+)\/study-plan$/);
      if (coursePlanMatch && method === 'POST') {
        const courseId = Number(coursePlanMatch[1]);
        const course = db.prepare('SELECT * FROM courses WHERE id = ?').get(courseId);
        if (!course) return sendJson(res, 404, { error: '课程不存在' });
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
        return sendJson(res, 201, { tasks: createdTasks, count: createdTasks.length, perDay });
      }

      const courseAiToolMatch = pathname.match(/^\/api\/courses\/(\d+)\/ai-tool$/);
      if (courseAiToolMatch && method === 'POST') {
        const courseId = Number(courseAiToolMatch[1]);
        const body = await readJsonBody(req);
        const result = await runCourseAiTool(db, courseId, body);
        return sendJson(res, 200, result);
      }

      const courseSubMatch = pathname.match(/^\/api\/courses\/(\d+)\/subtitles$/);
      if (courseSubMatch && method === 'POST') {
        const courseId = Number(courseSubMatch[1]);
        const existing = db.prepare('SELECT id FROM courses WHERE id = ?').get(courseId);
        if (!existing) return sendJson(res, 404, { error: '课程不存在' });
        const body = await readJsonBody(req, 12 * 1024 * 1024);
        const epIndex = Math.max(1, Number(body.ep_index || 1));
        const rawText = String(body.raw_text || '');
        const cues = Array.isArray(body.cues) && body.cues.length > 0 ? body.cues : parseSubtitleText(rawText);
        if (!cues.length && !rawText.trim()) return sendJson(res, 400, { error: '未解析到有效字幕内容（支持 .srt / .vtt / 文本）' });
        const nowIso = new Date().toISOString();
        db.prepare('DELETE FROM course_subtitles WHERE course_id = ? AND ep_index = ?').run(courseId, epIndex);
        const info = db.prepare(`
          INSERT INTO course_subtitles (course_id, ep_index, lang, cues_json, raw_text, created_at)
          VALUES (?, ?, ?, ?, ?, ?)
        `).run(courseId, epIndex, String(body.lang || 'zh'), JSON.stringify(cues), rawText.slice(0, 200000), nowIso);
        return sendJson(res, 201, {
          subtitle: { id: info.lastInsertRowid, ep_index: epIndex, cue_count: cues.length },
        });
      }

      const courseMistakesMatch = pathname.match(/^\/api\/courses\/(\d+)\/mistakes$/);
      if (courseMistakesMatch && method === 'POST') {
        const courseId = Number(courseMistakesMatch[1]);
        const existing = db.prepare('SELECT id FROM courses WHERE id = ?').get(courseId);
        if (!existing) return sendJson(res, 404, { error: '课程不存在' });
        const body = await readJsonBody(req);
        const question = String(body.question || '').trim();
        if (!question) return sendJson(res, 400, { error: '题目不能为空' });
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
        return sendJson(res, 201, { mistake: db.prepare('SELECT * FROM course_mistakes WHERE id = ?').get(info.lastInsertRowid) });
      }

      const singleMistakeMatch = pathname.match(/^\/api\/course-mistakes\/(\d+)$/);
      if (singleMistakeMatch) {
        const mId = Number(singleMistakeMatch[1]);
        const existing = db.prepare('SELECT * FROM course_mistakes WHERE id = ?').get(mId);
        if (!existing) return sendJson(res, 404, { error: '错题记录不存在' });
        if (method === 'PATCH') {
          const body = await readJsonBody(req);
          db.prepare('UPDATE course_mistakes SET mastered = ? WHERE id = ?').run(body.mastered ? 1 : 0, mId);
          return sendJson(res, 200, { mistake: db.prepare('SELECT * FROM course_mistakes WHERE id = ?').get(mId) });
        }
        if (method === 'DELETE') {
          db.prepare('DELETE FROM course_mistakes WHERE id = ?').run(mId);
          return sendJson(res, 200, { ok: true });
        }
      }

      const singleCourseMatch = pathname.match(/^\/api\/courses\/(\d+)$/);
      if (singleCourseMatch) {
        const id = Number(singleCourseMatch[1]);
        const existing = db.prepare('SELECT * FROM courses WHERE id = ?').get(id);
        if (!existing) return sendJson(res, 404, { error: '课程不存在' });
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
          return sendJson(res, 200, { course });
        }
        if (method === 'DELETE') {
          db.prepare('DELETE FROM courses WHERE id = ?').run(id);
          return sendJson(res, 200, { ok: true });
        }
      }

      // --- File Folders CRUD (#1) ---
      if (method === 'POST' && pathname === '/api/file-folders') {
        const body = await readJsonBody(req);
        const name = String(body.name || '').trim().slice(0, 32);
        if (!name) return sendJson(res, 400, { error: '文件夹名称不能为空' });
        const icon = String(body.icon || '📁').trim().slice(0, 4) || '📁';
        const color = /^#[0-9a-fA-F]{6}$/.test(String(body.color || '')) ? String(body.color) : '#5e8b49';
        const info = db.prepare('INSERT INTO file_folders (name, icon, color, created_at) VALUES (?, ?, ?, ?)')
          .run(name, icon, color, new Date().toISOString());
        return sendJson(res, 201, { folder: db.prepare('SELECT * FROM file_folders WHERE id = ?').get(info.lastInsertRowid) });
      }

      const fileFolderMatch = pathname.match(/^\/api\/file-folders\/(\d+)$/);
      if (fileFolderMatch) {
        const fid = Number(fileFolderMatch[1]);
        const existing = db.prepare('SELECT * FROM file_folders WHERE id = ?').get(fid);
        if (!existing) return sendJson(res, 404, { error: '文件夹不存在' });
        if (method === 'PATCH') {
          const body = await readJsonBody(req);
          db.prepare('UPDATE file_folders SET name = ?, icon = ?, color = ? WHERE id = ?').run(
            body.name !== undefined ? String(body.name).trim().slice(0, 32) || existing.name : existing.name,
            body.icon !== undefined ? String(body.icon).trim().slice(0, 4) || existing.icon : existing.icon,
            /^#[0-9a-fA-F]{6}$/.test(String(body.color || '')) ? String(body.color) : existing.color,
            fid,
          );
          return sendJson(res, 200, { folder: db.prepare('SELECT * FROM file_folders WHERE id = ?').get(fid) });
        }
        if (method === 'DELETE') {
          db.prepare('UPDATE files SET folder_id = 0 WHERE folder_id = ?').run(fid);
          db.prepare('DELETE FROM file_folders WHERE id = ?').run(fid);
          return sendJson(res, 200, { ok: true });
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
        return sendJson(res, 201, { file, ebookMeta, storageStats: getStorageStats(dataDir) });
      }

      const fileContentMatch = pathname.match(/^\/api\/files\/(\d+)\/content$/);
      if (fileContentMatch && method === 'GET') {
        const id = Number(fileContentMatch[1]);
        const file = db.prepare('SELECT * FROM files WHERE id = ?').get(id);
        if (!file) return sendJson(res, 404, { error: '文件不存在' });
        const absPath = resolveSafeDataPath(dataDir, file.rel_path);
        if (!fs.existsSync(absPath)) return sendJson(res, 404, { error: '磁盘上的原文件已被移动或删除' });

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
              return;
            }
            const chunkSize = end - start + 1;
            res.writeHead(206, {
              'Content-Range': `bytes ${start}-${end}/${totalSize}`,
              'Accept-Ranges': 'bytes',
              'Content-Length': chunkSize,
              'Content-Type': mime,
            });
            fs.createReadStream(absPath, { start, end }).pipe(res);
            return;
          }
        }

        res.writeHead(200, {
          'Content-Type': mime,
          'Content-Disposition': `${disp}; filename*=UTF-8''${encodeURIComponent(file.original_name)}`,
          'Content-Length': totalSize,
          'Accept-Ranges': 'bytes',
        });
        fs.createReadStream(absPath).pipe(res);
        return;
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
        return sendJson(res, 200, { groups, wastedBytes });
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
        return sendJson(res, 200, { totalBytes, totalCount: activeFiles.length, trashBytes, trashCount: trashFiles.length, byCategory, topLargest });
      }

      // #15 Empty Recycle Bin
      if (method === 'POST' && pathname === '/api/files/empty-trash') {
        const trashed = db.prepare("SELECT * FROM files WHERE COALESCE(deleted_at, '') != ''").all();
        for (const f of trashed) {
          deleteStoredFile(dataDir, f.rel_path);
          db.prepare('DELETE FROM files WHERE id = ?').run(f.id);
        }
        return sendJson(res, 200, { ok: true, count: trashed.length, storageStats: getStorageStats(dataDir) });
      }

      // #14 Batch File Actions
      if (method === 'POST' && pathname === '/api/files/batch-action') {
        const body = await readJsonBody(req);
        const ids = Array.isArray(body.ids) ? body.ids.map(Number).filter(Boolean) : [];
        const action = String(body.action || '');
        if (!ids.length) return sendJson(res, 400, { error: '未选择文件' });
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
        return sendJson(res, 200, { ok: true, count: ids.length, storageStats: getStorageStats(dataDir) });
      }

      // #14 Batch Download ZIP
      if (method === 'POST' && pathname === '/api/files/batch-zip') {
        const body = await readJsonBody(req);
        const ids = Array.isArray(body.ids) ? body.ids.map(Number).filter(Boolean) : [];
        if (!ids.length) return sendJson(res, 400, { error: '未选择文件' });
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
        return;
      }

      // Full untruncated text preview from disk (for .md / .txt / code / LaTeX)
      const fullTextMatch = pathname.match(/^\/api\/files\/(\d+)\/text$/);
      if (fullTextMatch && method === 'GET') {
        const fid = Number(fullTextMatch[1]);
        const file = db.prepare('SELECT * FROM files WHERE id = ?').get(fid);
        if (!file) return sendJson(res, 404, { error: '文件不存在' });
        try {
          const absPath = resolveSafeDataPath(dataDir, file.rel_path);
          if (fs.existsSync(absPath)) {
            const stat = fs.statSync(absPath);
            if (stat.size <= 10 * 1024 * 1024) {
              const buf = fs.readFileSync(absPath);
              const decoded = decodeTextBuffer(buf).text || '';
              return sendJson(res, 200, { text: decoded, length: decoded.length });
            }
          }
        } catch { /* fall back to extracted_text */ }
        const fallback = String(file.extracted_text || '');
        return sendJson(res, 200, { text: fallback, length: fallback.length });
      }

      // #7 Offline Office Preview (.docx / .xlsx / .csv)
      const officePreviewMatch = pathname.match(/^\/api\/files\/(\d+)\/office-preview$/);
      if (officePreviewMatch && method === 'GET') {
        const fid = Number(officePreviewMatch[1]);
        const file = db.prepare('SELECT * FROM files WHERE id = ?').get(fid);
        if (!file) return sendJson(res, 404, { error: '文件不存在' });
        const absPath = resolveSafeDataPath(dataDir, file.rel_path);
        if (!fs.existsSync(absPath)) return sendJson(res, 404, { error: '磁盘原文件不存在' });
        try {
          const preview = await parseOfficeFilePreview(absPath, file.original_name);
          return sendJson(res, 200, { preview });
        } catch (err) {
          return sendJson(res, 400, { error: err.message || '办公文档解析失败' });
        }
      }

      // #15 Restore Soft-Deleted File
      const restoreFileMatch = pathname.match(/^\/api\/files\/(\d+)\/restore$/);
      if (restoreFileMatch && method === 'POST') {
        const fid = Number(restoreFileMatch[1]);
        db.prepare("UPDATE files SET deleted_at = '' WHERE id = ?").run(fid);
        return sendJson(res, 200, { file: db.prepare('SELECT * FROM files WHERE id = ?').get(fid) });
      }

      const fileMatch = pathname.match(/^\/api\/files\/(\d+)$/);
      if (fileMatch) {
        const id = Number(fileMatch[1]);
        const existing = db.prepare('SELECT * FROM files WHERE id = ?').get(id);
        if (!existing) return sendJson(res, 404, { error: '文件不存在' });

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
          return sendJson(res, 200, { file: db.prepare('SELECT * FROM files WHERE id = ?').get(id) });
        }
        if (method === 'DELETE') {
          const permanent = urlObj.searchParams.get('permanent') === '1';
          if (permanent || existing.deleted_at) {
            deleteStoredFile(dataDir, existing.rel_path);
            db.prepare('DELETE FROM files WHERE id = ?').run(id);
          } else {
            db.prepare('UPDATE files SET deleted_at = ? WHERE id = ?').run(new Date().toISOString(), id);
          }
          return sendJson(res, 200, { ok: true, permanent: Boolean(permanent || existing.deleted_at), storageStats: getStorageStats(dataDir) });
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
          recordTrashItem(db, { itemType: 'note', originalId: existing.id, title: existing.title, payload: existing });
          deleteStoredFile(dataDir, existing.rel_path);
          db.prepare('DELETE FROM notes WHERE id = ?').run(id);
          return sendJson(res, 200, { ok: true });
        }
      }

      // --- Settings ---
      if (method === 'PATCH' && pathname === '/api/settings') {
        const body = await readJsonBody(req);
        const allowed = [
          'theme', 'quote', 'ai_base_url', 'ai_api_key', 'ai_model', 'backup_dir',
          'book_categories', 'course_categories', 'file_groups_json',
          'english_target_exam', 'english_target_score', 'english_exam_date', 'english_daily_goal',
          'deadlines_json', 'custom_modules_json',
          'focus_weekly_goal_hours', 'focus_contract_title', 'focus_contract_target_hours', 'focus_contract_deadline',
          'wallpaper_preset', 'wallpaper_opacity', 'wallpaper_blur', 'wallpaper_path',
          'auto_day_night', 'day_theme', 'night_theme',
          'font_family', 'ui_scale', 'window_controls_style',
          'custom_accent', 'home_layout_json',
          'onboarding_completed', 'close_to_tray',
        ];
        const patch = {};
        for (const k of allowed) {
          if (body[k] !== undefined) patch[k] = String(body[k]);
        }
        setSettingsMap(db, patch);
        // #17 Sync custom core module names/icons directly into goals table
        if (patch.custom_modules_json) {
          try {
            const customList = JSON.parse(patch.custom_modules_json);
            if (Array.isArray(customList)) {
              const updGoal = db.prepare('UPDATE goals SET module_name = ?, icon = ? WHERE module = ?');
              for (const m of customList) {
                if (m?.id && m?.name) updGoal.run(String(m.name).slice(0, 16), String(m.icon || '📌').slice(0, 4), String(m.id));
              }
            }
          } catch { /* ignore */ }
        }
        const settings = getSettingsMap(db);
        return sendJson(res, 200, { settings, aiConfigured: isAiConfigured(settings) });
      }

      // Custom Wallpaper Upload / Serve / Clear (#1)
      if (pathname === '/api/settings/wallpaper' && method === 'POST') {
        const rawName = decodeURIComponent(req.headers['x-filename'] || 'wallpaper.jpg');
        const ext = (rawName.toLowerCase().match(/\.(png|jpg|jpeg|webp|gif)$/) || ['', 'jpg'])[1];
        const buf = await readRawBody(req, 18 * 1024 * 1024);
        if (!buf.length) return sendJson(res, 400, { error: '壁纸文件为空' });
        const wpDir = path.join(dataDir, 'wallpaper');
        fs.mkdirSync(wpDir, { recursive: true });
        // Clean old wallpaper files
        for (const f of fs.readdirSync(wpDir)) {
          try { fs.unlinkSync(path.join(wpDir, f)); } catch { /* ignore */ }
        }
        const relPath = `wallpaper/custom_${Date.now()}.${ext}`;
        fs.writeFileSync(path.join(dataDir, relPath), buf);
        setSettingsMap(db, { wallpaper_path: relPath, wallpaper_preset: 'custom' });
        return sendJson(res, 200, { settings: getSettingsMap(db), url: `/api/wallpaper?t=${Date.now()}` });
      }

      if (pathname === '/api/settings/wallpaper' && method === 'DELETE') {
        setSettingsMap(db, { wallpaper_path: '', wallpaper_preset: 'none' });
        return sendJson(res, 200, { settings: getSettingsMap(db) });
      }

      if (pathname === '/api/wallpaper' && method === 'GET') {
        const settings = getSettingsMap(db);
        const rel = settings.wallpaper_path || '';
        if (!rel) return sendJson(res, 404, { error: '未设置自定义壁纸' });
        const abs = resolveSafeDataPath(dataDir, rel);
        if (!fs.existsSync(abs)) return sendJson(res, 404, { error: '壁纸文件不存在' });
        res.writeHead(200, {
          'Content-Type': guessMimeType(abs, 'image/jpeg'),
          'Cache-Control': 'public, max-age=3600',
        });
        fs.createReadStream(abs).pipe(res);
        return;
      }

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
        });
      }

      const pastPaperMatch = pathname.match(/^\/api\/english\/past-papers\/([^/]+)$/);
      if (pastPaperMatch && method === 'GET') {
        const paper = getPastPaperById(decodeURIComponent(pastPaperMatch[1]));
        if (!paper) return sendJson(res, 404, { error: '试卷不存在' });
        return sendJson(res, 200, { paper });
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
        return sendJson(res, 200, { items, total, page, limit });
      }

      // Feature 6: Cached real human pronunciation audio (UK / US via Youdao dictionary voice, cached locally on disk)
      if (pathname === '/api/english/audio' && method === 'GET') {
        const word = String(urlObj.searchParams.get('word') || '').trim().toLowerCase().replace(/[^a-z\s'-]/g, '').slice(0, 60);
        const accentParam = String(urlObj.searchParams.get('accent') || 'uk').toLowerCase();
        if (!word) return sendJson(res, 400, { error: 'word 参数不能为空' });
        const type = accentParam.includes('us') ? 2 : 1;
        const safeKey = `${type === 1 ? 'uk' : 'us'}_${word.replace(/[^a-z0-9_-]/g, '_')}.mp3`;
        const cacheDir = path.join(dataDir, 'audio_cache');
        fs.mkdirSync(cacheDir, { recursive: true });
        const cachePath = path.join(cacheDir, safeKey);
        if (fs.existsSync(cachePath) && fs.statSync(cachePath).size > 200) {
          res.writeHead(200, { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'public, max-age=31536000' });
          fs.createReadStream(cachePath).pipe(res);
          return;
        }
        try {
          const upstream = await fetch(`https://dict.youdao.com/dictvoice?audio=${encodeURIComponent(word)}&type=${type}`, {
            headers: { 'User-Agent': 'Mozilla/5.0' },
            signal: AbortSignal.timeout(5000),
          });
          if (!upstream.ok) return sendJson(res, 502, { error: '在线发音暂时不可用' });
          const buf = Buffer.from(await upstream.arrayBuffer());
          if (buf.length < 200) return sendJson(res, 502, { error: '发音音频为空' });
          fs.writeFileSync(cachePath, buf);
          res.writeHead(200, { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'public, max-age=31536000' });
          res.end(buf);
          return;
        } catch {
          return sendJson(res, 502, { error: '在线发音网络不可用' });
        }
      }

      // Feature 1: Batch import external vocab list (TXT / CSV / Eudic / MaiMemo)
      if (pathname === '/api/english/vocab/import' && method === 'POST') {
        const body = await readJsonBody(req, 4 * 1024 * 1024);
        const rawText = String(body.raw_text || '').replace(/^\uFEFF/, '');
        const exam = String(body.exam || 'CUSTOM').toUpperCase();
        const topic = String(body.topic || '批量导入').trim() || '批量导入';
        const lines = rawText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
        if (!lines.length) return sendJson(res, 400, { error: '未检测到有效单词行' });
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
        return sendJson(res, 201, { imported, totalLines: lines.length });
      }

      if (pathname === '/api/english/vocab' && method === 'POST') {
        const body = await readJsonBody(req);
        const word = String(body.word || '').trim();
        const meaning = String(body.meaning || '').trim();
        if (!word || !meaning) return sendJson(res, 400, { error: '单词和中文释义不能为空' });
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
          return sendJson(res, 200, { vocab: db.prepare('SELECT * FROM english_vocab WHERE id = ?').get(existing.id), updated: true });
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
        return sendJson(res, 201, { vocab: db.prepare('SELECT * FROM english_vocab WHERE id = ?').get(info.lastInsertRowid) });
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
        return;
      }

      // SM-2 Spaced Repetition Review Endpoint
      const vocabReviewMatch = pathname.match(/^\/api\/english\/vocab\/(\d+)\/review$/);
      if (vocabReviewMatch && method === 'POST') {
        const id = Number(vocabReviewMatch[1]);
        const v = db.prepare('SELECT * FROM english_vocab WHERE id = ?').get(id);
        if (!v) return sendJson(res, 404, { error: '单词不存在' });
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

        return sendJson(res, 200, { vocab: db.prepare('SELECT * FROM english_vocab WHERE id = ?').get(id) });
      }

      const vocabSingleMatch = pathname.match(/^\/api\/english\/vocab\/(\d+)$/);
      if (vocabSingleMatch) {
        const id = Number(vocabSingleMatch[1]);
        const existing = db.prepare('SELECT * FROM english_vocab WHERE id = ?').get(id);
        if (!existing) return sendJson(res, 404, { error: '单词不存在' });
        if (method === 'PATCH') {
          const body = await readJsonBody(req);
          db.prepare('UPDATE english_vocab SET is_starred = ?, meaning = ?, synonyms = ? WHERE id = ?').run(
            body.is_starred !== undefined ? (body.is_starred ? 1 : 0) : existing.is_starred,
            body.meaning !== undefined ? String(body.meaning).trim() || existing.meaning : existing.meaning,
            body.synonyms !== undefined ? String(body.synonyms) : existing.synonyms,
            id,
          );
          return sendJson(res, 200, { vocab: db.prepare('SELECT * FROM english_vocab WHERE id = ?').get(id) });
        }
        if (method === 'DELETE') {
          db.prepare('DELETE FROM english_vocab WHERE id = ?').run(id);
          return sendJson(res, 200, { ok: true });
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
        return sendJson(res, 200, { log: db.prepare('SELECT * FROM english_study_logs WHERE study_date = ?').get(today) });
      }

      if (pathname === '/api/english/skills' && method === 'GET') {
        return sendJson(res, 200, computeEnglishSkills(db));
      }

      if (pathname === '/api/english/sprint-plan' && method === 'POST') {
        const body = await readJsonBody(req);
        const settings = getSettingsMap(db);
        const examDate = String(body.exam_date || settings.english_exam_date || '').slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(examDate)) return sendJson(res, 400, { error: '请先在英语页设置考试日期' });
        const skills = computeEnglishSkills(db);
        const plan = buildSprintTasks({
          examDate,
          today: getTodayStr(),
          exam: String(body.exam || settings.english_target_exam || 'IELTS').toUpperCase(),
          weakest: skills.weakest,
          dailyMinutes: Number(body.daily_minutes || settings.english_daily_goal_minutes || 60),
        });
        if (!plan.length) return sendJson(res, 400, { error: '考试日期已过或就在今天，无需生成倒排计划' });
        db.prepare("DELETE FROM tasks WHERE done = 0 AND notes LIKE '英语倒排冲刺%'").run();
        const nowIso = new Date().toISOString();
        const ins = db.prepare(`
          INSERT INTO tasks (title, module, priority, due_date, done, done_at, notes, created_at)
          VALUES (?, ?, ?, ?, 0, NULL, ?, ?)
        `);
        for (const item of plan) ins.run(item.title, String(body.module_key || 'reading'), item.priority, item.date, `英语倒排冲刺 · ${item.phase}`, nowIso);
        return sendJson(res, 201, { count: plan.length, examDate, weakest: skills.weakest, first: plan[0], last: plan[plan.length - 1] });
      }
      if (pathname === '/api/english/corpus' && method === 'GET') {
        return sendJson(res, 200, { corpus: db.prepare('SELECT * FROM english_corpus ORDER BY id DESC LIMIT 500').all() });
      }
      if (pathname === '/api/english/corpus' && method === 'POST') {
        const body = await readJsonBody(req);
        const text = String(body.text || '').trim().slice(0, 600);
        if (!text) return sendJson(res, 400, { error: '句子不能为空' });
        const dup = db.prepare('SELECT id FROM english_corpus WHERE text = ?').get(text);
        if (dup) return sendJson(res, 200, { item: db.prepare('SELECT * FROM english_corpus WHERE id = ?').get(dup.id), duplicate: true });
        const info = db.prepare('INSERT INTO english_corpus (text, source, tag, created_at) VALUES (?, ?, ?, ?)')
          .run(text, String(body.source || '').slice(0, 120), String(body.tag || '').slice(0, 30), new Date().toISOString());
        return sendJson(res, 200, { item: db.prepare('SELECT * FROM english_corpus WHERE id = ?').get(info.lastInsertRowid) });
      }
      const corpusMatch = pathname.match(/^\/api\/english\/corpus\/(\d+)$/);
      if (corpusMatch && method === 'DELETE') {
        db.prepare('DELETE FROM english_corpus WHERE id = ?').run(Number(corpusMatch[1]));
        return sendJson(res, 200, { ok: true });
      }

      if (pathname === '/api/english/ai' && method === 'POST') {
        const body = await readJsonBody(req);
        const result = await runEnglishAi(db, body);
        return sendJson(res, 200, result);
      }

      if (pathname === '/api/english/vocab/scan' && method === 'POST') {
        const body = await readJsonBody(req);
        const rawWords = Array.isArray(body.words) ? body.words : [];
        const unique = [...new Set(rawWords.map((w) => String(w || '').toLowerCase().replace(/[^a-z-]/g, '')).filter((w) => w.length >= 3))].slice(0, 600);
        if (!unique.length) return sendJson(res, 200, { totalUnique: 0, knownCount: 0, unmasteredCount: 0, unknownCount: 0, unknownRatePct: 0, unmasteredList: [], wordMap: {} });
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
        return sendJson(res, 200, { totalUnique: unique.length, knownCount, unmasteredCount, unknownCount, unknownRatePct, unmasteredList: unmasteredList.slice(0, 60), wordMap });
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
        });
      }

      const exportEssayMatch = pathname.match(/^\/api\/english\/essays\/(\d+)\/export-kb$/);
      if (exportEssayMatch && method === 'POST') {
        const id = Number(exportEssayMatch[1]);
        const essay = db.prepare('SELECT * FROM english_essays WHERE id = ?').get(id);
        if (!essay) return sendJson(res, 404, { error: '记录不存在' });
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
        return sendJson(res, 200, { note: db.prepare('SELECT * FROM notes WHERE id = ?').get(info.lastInsertRowid) });
      }

      // --- Focus Studio (TomatoToDo Clone) ---
      if (pathname === '/api/focus/dashboard' && method === 'GET') {
        const today = getTodayStr();
        const dateParam = String(urlObj.searchParams.get('date') || today).slice(0, 10);
        const monthParam = String(urlObj.searchParams.get('month') || dateParam.slice(0, 7)).slice(0, 7);
        const settings = getSettingsMap(db);
        const collections = db.prepare('SELECT * FROM focus_collections ORDER BY id ASC').all();
        const todos = db.prepare('SELECT * FROM focus_todos ORDER BY is_pinned DESC, sort_order ASC, id DESC').all();
        const sessions = db.prepare('SELECT * FROM focus_sessions WHERE focus_date = ? ORDER BY id DESC').all(dateParam);
        const recentSessions = db.prepare('SELECT * FROM focus_sessions ORDER BY id DESC LIMIT 120').all();
        const allSessions = db.prepare('SELECT id, todo_id, title, tag, mode, started_at, ended_at, duration_min, note, interrupt_reason, status, focus_date FROM focus_sessions ORDER BY id DESC').all();

        const todayStats = db.prepare("SELECT COUNT(*) AS count, COALESCE(SUM(duration_min), 0) AS minutes FROM focus_sessions WHERE focus_date = ?").get(dateParam);
        const totalStats = db.prepare("SELECT COUNT(*) AS count, COALESCE(SUM(duration_min), 0) AS minutes, COUNT(DISTINCT focus_date) AS days FROM focus_sessions").get();

        // 7-day focus minutes trend
        const trend7 = [];
        for (let i = 6; i >= 0; i--) {
          const dt = new Date(Date.now() - i * 86400000);
          const ds = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
          const row = db.prepare('SELECT COALESCE(SUM(duration_min), 0) AS mins, COUNT(*) AS cnt FROM focus_sessions WHERE focus_date = ?').get(ds);
          trend7.push({ date: ds, label: i === 0 ? '今天' : `${dt.getMonth() + 1}/${dt.getDate()}`, minutes: row.mins, count: row.cnt });
        }

        // Current week (Mon..Sun) goal progress (#24)
        const nowDt = new Date();
        const dayOfWeek = (nowDt.getDay() + 6) % 7; // Mon=0..Sun=6
        const weekStartDt = new Date(nowDt.getFullYear(), nowDt.getMonth(), nowDt.getDate() - dayOfWeek);
        const weekStartStr = `${weekStartDt.getFullYear()}-${String(weekStartDt.getMonth() + 1).padStart(2, '0')}-${String(weekStartDt.getDate()).padStart(2, '0')}`;
        const weekRow = db.prepare('SELECT COALESCE(SUM(duration_min), 0) AS mins, COUNT(*) AS cnt FROM focus_sessions WHERE focus_date >= ?').get(weekStartStr);
        const goalHours = Math.max(1, Math.min(120, Number(settings.focus_weekly_goal_hours || 25)));
        const goalMinutes = goalHours * 60;
        const weeklyGoal = {
          goalHours,
          goalMinutes,
          weekMinutes: weekRow.mins,
          weekCount: weekRow.cnt,
          pct: Math.min(100, Math.round((weekRow.mins / goalMinutes) * 100)),
          remainingMinutes: Math.max(0, goalMinutes - weekRow.mins),
        };

        // Tag distribution (last 30 days)
        const since30 = new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10);
        const tagRows = db.prepare(`
          SELECT tag, COALESCE(SUM(duration_min), 0) AS minutes, COUNT(*) AS count
          FROM focus_sessions WHERE focus_date >= ?
          GROUP BY tag ORDER BY minutes DESC
        `).all(since30);

        const interruptStats = db.prepare(`
          SELECT interrupt_reason AS reason, COUNT(*) AS count
          FROM focus_sessions WHERE interrupt_reason != ''
          GROUP BY interrupt_reason ORDER BY count DESC
        `).all();

        // 24-hour Golden Time Heatmap (#20)
        const hourlyMap = Array.from({ length: 24 }, (_, h) => ({ hour: h, minutes: 0, count: 0, doneCount: 0 }));
        for (const s of allSessions) {
          if (!s.started_at) continue;
          const d = new Date(s.started_at);
          if (Number.isNaN(d.getTime())) continue;
          const hr = d.getHours();
          hourlyMap[hr].minutes += Number(s.duration_min || 0);
          hourlyMap[hr].count += 1;
          if (s.status !== 'stopped') hourlyMap[hr].doneCount += 1;
        }

        // Collection dimension comparison (#23)
        const todoColMap = new Map(todos.map((t) => [t.id, t.collection_id || 0]));
        const colLookup = new Map(collections.map((c) => [c.id, c]));
        const colAgg = new Map();
        for (const s of allSessions) {
          const cid = s.todo_id > 0 ? (todoColMap.get(s.todo_id) || 0) : 0;
          const col = colLookup.get(cid);
          const key = col ? `col-${col.id}` : 'col-0';
          if (!colAgg.has(key)) {
            colAgg.set(key, {
              id: col ? col.id : 0,
              name: col ? col.name : '自由 / 未归类',
              icon: col ? col.icon : '🍅',
              color: col ? col.color : '#8b9d83',
              minutes: 0,
              count: 0,
            });
          }
          const item = colAgg.get(key);
          item.minutes += Number(s.duration_min || 0);
          item.count += 1;
        }
        const collectionDist = Array.from(colAgg.values()).sort((a, b) => b.minutes - a.minutes);

        // Monthly Calendar Heatmap & Streak Stats (#29)
        const [mY, mM] = monthParam.split('-').map(Number);
        const safeY = Number.isFinite(mY) ? mY : nowDt.getFullYear();
        const safeM = Number.isFinite(mM) && mM >= 1 && mM <= 12 ? mM : (nowDt.getMonth() + 1);
        const normMonth = `${safeY}-${String(safeM).padStart(2, '0')}`;
        const daysInMonth = new Date(safeY, safeM, 0).getDate();
        const monthRows = db.prepare(`
          SELECT focus_date AS date, COALESCE(SUM(duration_min), 0) AS minutes, COUNT(*) AS count
          FROM focus_sessions WHERE focus_date LIKE ?
          GROUP BY focus_date
        `).all(`${normMonth}-%`);
        const monthMap = new Map(monthRows.map((r) => [r.date, r]));
        const monthCalendar = [];
        let mTotal = 0;
        let mActive = 0;
        let peakDate = '';
        let peakMinutes = 0;
        for (let d = 1; d <= daysInMonth; d++) {
          const ds = `${normMonth}-${String(d).padStart(2, '0')}`;
          const hit = monthMap.get(ds);
          const mins = hit ? Number(hit.minutes || 0) : 0;
          const cnt = hit ? Number(hit.count || 0) : 0;
          if (mins > 0) {
            mTotal += mins;
            mActive += 1;
            if (mins > peakMinutes) { peakMinutes = mins; peakDate = ds; }
          }
          monthCalendar.push({ date: ds, day: d, minutes: mins, count: cnt });
        }

        // Global streaks across all focus_dates with duration > 0
        const activeDates = db.prepare('SELECT DISTINCT focus_date AS d FROM focus_sessions WHERE duration_min > 0 ORDER BY focus_date ASC').all().map((r) => r.d);
        let longestStreak = 0;
        let run = 0;
        let prevTs = null;
        for (const ds of activeDates) {
          const ts = new Date(`${ds}T00:00:00`).getTime();
          if (prevTs !== null && Math.round((ts - prevTs) / 86400000) === 1) run += 1;
          else run = 1;
          if (run > longestStreak) longestStreak = run;
          prevTs = ts;
        }
        let currentStreak = 0;
        const activeSet = new Set(activeDates);
        for (let offset = 0; offset < 365; offset++) {
          const dt = new Date(Date.now() - offset * 86400000);
          const ds = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
          if (activeSet.has(ds)) currentStreak += 1;
          else if (offset > 0) break;
        }

        // Diary wall (#22)
        const diaryEntries = db.prepare("SELECT * FROM focus_sessions WHERE note != '' ORDER BY id DESC LIMIT 60").all();

        // Milestones & Study Contract (#28)
        const totalHours = Number((totalStats.minutes / 60).toFixed(1));
        const milestoneTiers = [
          { hours: 1, title: '初露锋芒', icon: '🌱', desc: '累计专注满 1 小时' },
          { hours: 10, title: '渐入佳境', icon: '🌿', desc: '累计专注满 10 小时' },
          { hours: 25, title: '心流学者', icon: '🍃', desc: '累计专注满 25 小时' },
          { hours: 50, title: '自习室常驻', icon: '🌲', desc: '累计专注满 50 小时' },
          { hours: 100, title: '百小时大师', icon: '🏆', desc: '累计专注满 100 小时' },
          { hours: 250, title: '时间炼金术士', icon: '💎', desc: '累计专注满 250 小时' },
          { hours: 500, title: '传奇自律王', icon: '👑', desc: '累计专注满 500 小时' },
        ].map((m) => ({ ...m, unlocked: totalHours >= m.hours }));

        return sendJson(res, 200, {
          today,
          date: dateParam,
          month: normMonth,
          collections,
          todos,
          sessions,
          recentSessions,
          interruptStats,
          stats: {
            todayMinutes: todayStats.minutes,
            todayCount: todayStats.count,
            totalMinutes: totalStats.minutes,
            totalHours,
            totalCount: totalStats.count,
            activeDays: totalStats.days,
            avgDailyMinutes: totalStats.days > 0 ? Math.round(totalStats.minutes / totalStats.days) : 0,
            currentStreak,
            longestStreak,
          },
          weeklyGoal,
          trend7,
          tagDist: tagRows,
          hourlyHeatmap: hourlyMap,
          collectionDist,
          monthCalendar,
          monthStats: {
            month: normMonth,
            totalMinutes: mTotal,
            activeDays: mActive,
            avgDailyMinutes: mActive > 0 ? Math.round(mTotal / mActive) : 0,
            peakDate,
            peakMinutes,
          },
          diaryEntries,
          milestones: milestoneTiers,
          contract: {
            title: settings.focus_contract_title || '考前冲刺自习契约',
            targetHours: Math.max(1, Number(settings.focus_contract_target_hours || 100)),
            deadline: settings.focus_contract_deadline || '',
          },
        });
      }

      if (pathname === '/api/focus/collections' && method === 'POST') {
        const body = await readJsonBody(req);
        const name = String(body.name || '').trim().slice(0, 24);
        if (!name) return sendJson(res, 400, { error: '待办集名称不能为空' });
        const icon = String(body.icon || '📁').trim().slice(0, 4) || '📁';
        const color = /^#[0-9a-fA-F]{6}$/.test(String(body.color || '')) ? String(body.color) : '#5e8b49';
        const info = db.prepare('INSERT INTO focus_collections (name, icon, color, created_at) VALUES (?, ?, ?, ?)')
          .run(name, icon, color, new Date().toISOString());
        return sendJson(res, 201, { collection: db.prepare('SELECT * FROM focus_collections WHERE id = ?').get(info.lastInsertRowid) });
      }

      const focusColMatch = pathname.match(/^\/api\/focus\/collections\/(\d+)$/);
      if (focusColMatch) {
        const cid = Number(focusColMatch[1]);
        const existing = db.prepare('SELECT * FROM focus_collections WHERE id = ?').get(cid);
        if (!existing) return sendJson(res, 404, { error: '待办集不存在' });
        if (method === 'PATCH') {
          const body = await readJsonBody(req);
          db.prepare('UPDATE focus_collections SET name = ?, icon = ?, color = ? WHERE id = ?').run(
            body.name !== undefined ? String(body.name).trim().slice(0, 24) || existing.name : existing.name,
            body.icon !== undefined ? String(body.icon).trim().slice(0, 4) || existing.icon : existing.icon,
            /^#[0-9a-fA-F]{6}$/.test(String(body.color || '')) ? String(body.color) : existing.color,
            cid,
          );
          return sendJson(res, 200, { collection: db.prepare('SELECT * FROM focus_collections WHERE id = ?').get(cid) });
        }
        if (method === 'DELETE') {
          db.prepare('UPDATE focus_todos SET collection_id = 0 WHERE collection_id = ?').run(cid);
          db.prepare('DELETE FROM focus_collections WHERE id = ?').run(cid);
          return sendJson(res, 200, { ok: true });
        }
      }

      if (pathname === '/api/focus/todos' && method === 'POST') {
        const body = await readJsonBody(req);
        const title = String(body.title || '').trim();
        if (!title) return sendJson(res, 400, { error: '专注待办名称不能为空' });
        const mode = body.mode === 'countup' ? 'countup' : 'countdown';
        const durationMin = mode === 'countup' ? 0 : Math.max(1, Math.min(180, Number(body.duration_min || 25)));
        const tag = String(body.tag || '学习').trim().slice(0, 16) || '学习';
        const collectionId = Math.max(0, Number(body.collection_id || 0));
        const targetCount = Math.max(1, Math.min(20, Number(body.target_count || 1)));
        const isHabit = body.is_habit ? 1 : 0;
        const nowIso = new Date().toISOString();
        const info = db.prepare(`
          INSERT INTO focus_todos (collection_id, title, tag, duration_min, mode, target_count, completed_count, total_minutes, is_habit, created_at)
          VALUES (?, ?, ?, ?, ?, ?, 0, 0, ?, ?)
        `).run(collectionId, title, tag, durationMin, mode, targetCount, isHabit, nowIso);
        return sendJson(res, 201, { todo: db.prepare('SELECT * FROM focus_todos WHERE id = ?').get(info.lastInsertRowid) });
      }

      if (pathname === '/api/focus/todos/reorder' && method === 'POST') {
        const body = await readJsonBody(req);
        const ids = Array.isArray(body.orderedIds) ? body.orderedIds.map(Number).filter(Boolean) : [];
        const stmt = db.prepare('UPDATE focus_todos SET sort_order = ? WHERE id = ?');
        ids.forEach((id, idx) => stmt.run(idx + 1, id));
        return sendJson(res, 200, { ok: true });
      }

      const focusCheckinMatch = pathname.match(/^\/api\/focus\/todos\/(\d+)\/checkin$/);
      if (focusCheckinMatch && method === 'POST') {
        const id = Number(focusCheckinMatch[1]);
        const td = db.prepare('SELECT * FROM focus_todos WHERE id = ?').get(id);
        if (!td) return sendJson(res, 404, { error: '习惯不存在' });
        const today = getTodayStr();
        if (td.last_checkin_date === today) {
          return sendJson(res, 200, { todo: td, alreadyChecked: true });
        }
        const yest = new Date(Date.now() - 86400000);
        const yestStr = `${yest.getFullYear()}-${String(yest.getMonth() + 1).padStart(2, '0')}-${String(yest.getDate()).padStart(2, '0')}`;
        const nextStreak = td.last_checkin_date === yestStr ? (td.streak || 0) + 1 : 1;
        db.prepare('UPDATE focus_todos SET streak = ?, last_checkin_date = ?, completed_count = completed_count + 1 WHERE id = ?')
          .run(nextStreak, today, id);
        return sendJson(res, 200, { todo: db.prepare('SELECT * FROM focus_todos WHERE id = ?').get(id) });
      }

      const focusTodoMatch = pathname.match(/^\/api\/focus\/todos\/(\d+)$/);
      if (focusTodoMatch) {
        const id = Number(focusTodoMatch[1]);
        const existing = db.prepare('SELECT * FROM focus_todos WHERE id = ?').get(id);
        if (!existing) return sendJson(res, 404, { error: '专注待办不存在' });
        if (method === 'PATCH') {
          const body = await readJsonBody(req);
          db.prepare('UPDATE focus_todos SET title = ?, tag = ?, duration_min = ?, mode = ?, is_habit = ?, is_pinned = ? WHERE id = ?').run(
            body.title !== undefined ? String(body.title).trim() || existing.title : existing.title,
            body.tag !== undefined ? String(body.tag).trim() || existing.tag : existing.tag,
            body.duration_min !== undefined ? Number(body.duration_min) : existing.duration_min,
            body.mode !== undefined ? String(body.mode) : existing.mode,
            body.is_habit !== undefined ? (body.is_habit ? 1 : 0) : existing.is_habit,
            body.is_pinned !== undefined ? (body.is_pinned ? 1 : 0) : existing.is_pinned,
            id,
          );
          return sendJson(res, 200, { todo: db.prepare('SELECT * FROM focus_todos WHERE id = ?').get(id) });
        }
        if (method === 'DELETE') {
          db.prepare('DELETE FROM focus_todos WHERE id = ?').run(id);
          return sendJson(res, 200, { ok: true });
        }
      }

      if (pathname === '/api/focus/sessions' && method === 'POST') {
        const body = await readJsonBody(req);
        const todoId = Number(body.todo_id || 0);
        const title = String(body.title || '专注时刻').trim();
        const tag = String(body.tag || '学习').trim().slice(0, 16) || '学习';
        const mode = body.mode === 'countup' ? 'countup' : 'countdown';
        const status = body.status === 'stopped' ? 'stopped' : 'done';
        const durationMin = status === 'stopped'
          ? Math.max(0, Math.min(360, Math.round(Number(body.duration_min || 0))))
          : Math.max(1, Math.min(360, Math.round(Number(body.duration_min || 1))));
        const nowIso = new Date().toISOString();
        const endedAt = String(body.ended_at || nowIso);
        const startedAt = String(body.started_at || new Date(Date.now() - durationMin * 60000).toISOString());
        const focusDate = String(body.focus_date || getTodayStr()).slice(0, 10);
        const note = String(body.note || '').trim().slice(0, 300);
        const interruptReason = String(body.interrupt_reason || '').trim().slice(0, 40);

        const info = db.prepare(`
          INSERT INTO focus_sessions (todo_id, title, tag, mode, started_at, ended_at, duration_min, note, interrupt_reason, status, focus_date)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(todoId, title, tag, mode, startedAt, endedAt, durationMin, note, interruptReason, status, focusDate);

        if (todoId > 0 && status === 'done') {
          db.prepare('UPDATE focus_todos SET completed_count = completed_count + 1, total_minutes = total_minutes + ? WHERE id = ?').run(durationMin, todoId);
        }
        return sendJson(res, 201, { session: db.prepare('SELECT * FROM focus_sessions WHERE id = ?').get(info.lastInsertRowid) });
      }

      const focusSessMatch = pathname.match(/^\/api\/focus\/sessions\/(\d+)$/);
      if (focusSessMatch) {
        const sid = Number(focusSessMatch[1]);
        const existing = db.prepare('SELECT * FROM focus_sessions WHERE id = ?').get(sid);
        if (!existing) return sendJson(res, 404, { error: '专注记录不存在' });
        if (method === 'PATCH') {
          const body = await readJsonBody(req);
          const nextDuration = body.duration_min !== undefined
            ? Math.max(1, Math.min(360, Math.round(Number(body.duration_min))))
            : existing.duration_min;
          const nextTitle = body.title !== undefined ? String(body.title).trim().slice(0, 80) || existing.title : existing.title;
          const nextTag = body.tag !== undefined ? String(body.tag).trim().slice(0, 24) || existing.tag : existing.tag;
          const nextNote = body.note !== undefined ? String(body.note).trim().slice(0, 300) : existing.note;
          const nextDate = body.focus_date !== undefined ? String(body.focus_date).slice(0, 10) : existing.focus_date;
          const nextStarted = body.started_at !== undefined ? String(body.started_at) : existing.started_at;
          db.prepare('UPDATE focus_sessions SET title = ?, tag = ?, duration_min = ?, note = ?, focus_date = ?, started_at = ? WHERE id = ?')
            .run(nextTitle, nextTag, nextDuration, nextNote, nextDate, nextStarted, sid);
          if (existing.todo_id > 0 && existing.status === 'done' && nextDuration !== existing.duration_min) {
            db.prepare('UPDATE focus_todos SET total_minutes = MAX(0, total_minutes + ?) WHERE id = ?')
              .run(nextDuration - existing.duration_min, existing.todo_id);
          }
          return sendJson(res, 200, { session: db.prepare('SELECT * FROM focus_sessions WHERE id = ?').get(sid) });
        }
        if (method === 'DELETE') {
          if (existing.todo_id > 0 && existing.status === 'done') {
            db.prepare('UPDATE focus_todos SET completed_count = MAX(0, completed_count - 1), total_minutes = MAX(0, total_minutes - ?) WHERE id = ?')
              .run(existing.duration_min, existing.todo_id);
          }
          db.prepare('DELETE FROM focus_sessions WHERE id = ?').run(sid);
          return sendJson(res, 200, { ok: true });
        }
      }

      if (pathname === '/api/focus/ai-coach' && method === 'POST') {
        const settings = getSettingsMap(db);
        const since14 = new Date(Date.now() - 13 * 86400000).toISOString().slice(0, 10);
        const recent = db.prepare('SELECT * FROM focus_sessions WHERE focus_date >= ? ORDER BY id DESC').all(since14);
        const interrupts = db.prepare("SELECT interrupt_reason AS reason, COUNT(*) AS cnt FROM focus_sessions WHERE interrupt_reason != '' GROUP BY interrupt_reason ORDER BY cnt DESC").all();
        const totalMin14 = recent.reduce((acc, s) => acc + Number(s.duration_min || 0), 0);
        const byTag = {};
        const byHour = Array(24).fill(0);
        for (const s of recent) {
          byTag[s.tag || '专注'] = (byTag[s.tag || '专注'] || 0) + Number(s.duration_min || 0);
          const hr = new Date(s.started_at || Date.now()).getHours();
          if (Number.isFinite(hr)) byHour[hr] += Number(s.duration_min || 0);
        }
        const bestHour = byHour.indexOf(Math.max(...byHour));
        const topTags = Object.entries(byTag).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => `${k}(${v}m)`).join('、') || '暂无';
        const topInt = interrupts.slice(0, 3).map((x) => `${x.reason}(${x.cnt}次)`).join('、') || '无中断记录';
        const recentNotes = recent.filter((s) => s.note).slice(0, 6).map((s) => `[${s.focus_date}] ${s.title}: ${s.note}`).join('\n') || '暂无心得';

        if (isAiConfigured(settings)) {
          try {
            const prompt = [
              '请作为用户的「专注复盘教练」，基于最近14天番茄ToDo专注数据进行诊断与下周排期建议（用中文，条理清晰，带可执行动作）：',
              `- 近14天总专注：${totalMin14} 分钟（共 ${recent.length} 条记录）`,
              `- 黄金高效时段：${String(bestHour).padStart(2, '0')}:00 附近`,
              `- 主要投入标签：${topTags}`,
              `- 主要中断原因：${topInt}`,
              `- 近期心得：\n${recentNotes}`,
            ].join('\n');
            const out = await chatWithAi(db, dataDir, prompt, []);
            return sendJson(res, 200, { coachReport: out.reply, aiMode: 'ai' });
          } catch (err) {
            // fallback to local summary below
          }
        }
        const localReport = [
          `### 📊 近 14 天专注复盘诊断（本地智能分析）`,
          `- **累计投入**：近 14 天共专注 **${totalMin14} 分钟**（约 ${(totalMin14 / 60).toFixed(1)} 小时），完成 **${recent.length}** 次记录。`,
          `- **黄金心流时段**：你的专注峰值出现在 **${String(bestHour).padStart(2, '0')}:00 - ${String((bestHour + 1) % 24).padStart(2, '0')}:00**，建议把最难的核心任务排在这个时间窗口。`,
          `- **投入分布**：主力方向为 ${topTags}。`,
          `- **干扰源诊断**：${topInt === '无中断记录' ? '抗干扰表现优秀，保持全屏学霸模式与白噪音即可。' : `高频干扰为「${topInt}」，建议开启全屏学霸模式并提前静音手机。`}`,
          `- **下周排期建议**：每天保底安排 2 个 25m 番茄启动，再逐步拉长到 45m 深度块；结束时记得写一句复盘心得，便于周末回顾。`,
        ].join('\n');
        return sendJson(res, 200, { coachReport: localReport, aiMode: 'local' });
      }

      // --- Backup & Export ---
      if (method === 'POST' && pathname === '/api/backup/snapshot') {
        const settings = getSettingsMap(db);
        const result = createBackupSnapshot(db, dbPath, dataDir, settings.backup_dir || '');
        pruneOldSnapshots(dataDir, 14);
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

      // File Vault AI Suite (#20 Chat with File, #21 Auto-Tag & Classify, #23 Extract to Knowledge Note)
      const fileAiChatMatch = pathname.match(/^\/api\/files\/(\d+)\/ai-chat$/);
      if (fileAiChatMatch) {
        const fileId = Number(fileAiChatMatch[1]);
        const f = db.prepare('SELECT id FROM files WHERE id = ?').get(fileId);
        if (!f) return sendJson(res, 404, { error: '文件不存在' });
        if (method === 'GET') {
          const messages = db.prepare('SELECT * FROM file_ai_messages WHERE file_id = ? ORDER BY id ASC LIMIT 80').all(fileId);
          const settings = getSettingsMap(db);
          return sendJson(res, 200, {
            messages,
            aiConfigured: isAiConfigured(settings),
            aiModel: settings.ai_model || '',
          });
        }
        if (method === 'POST') {
          const body = await readJsonBody(req);
          const result = await chatFileWithAi(db, dataDir, fileId, body.message);
          return sendJson(res, 200, result);
        }
        if (method === 'DELETE') {
          db.prepare('DELETE FROM file_ai_messages WHERE file_id = ?').run(fileId);
          return sendJson(res, 200, { ok: true });
        }
      }

      const fileAiClassifyMatch = pathname.match(/^\/api\/files\/(\d+)\/ai-classify$/);
      if (fileAiClassifyMatch && method === 'POST') {
        const fileId = Number(fileAiClassifyMatch[1]);
        const body = await readJsonBody(req);
        const apply = body.apply !== false;
        const result = await classifyFileWithAi(db, dataDir, fileId, apply);
        return sendJson(res, 200, result);
      }

      const fileAiToNoteMatch = pathname.match(/^\/api\/files\/(\d+)\/ai-to-note$/);
      if (fileAiToNoteMatch && method === 'POST') {
        const fileId = Number(fileAiToNoteMatch[1]);
        const result = await extractFileToKnowledgeNote(db, dataDir, fileId, syncNoteToDisk);
        return sendJson(res, 200, result);
      }

      // #22 (.zip) Archive Content Preview
      const zipPreviewMatch = pathname.match(/^\/api\/files\/(\d+)\/zip-preview$/);
      if (zipPreviewMatch && method === 'GET') {
        const id = Number(zipPreviewMatch[1]);
        const file = db.prepare('SELECT * FROM files WHERE id = ?').get(id);
        if (!file) return sendJson(res, 404, { error: '文件不存在' });
        const abs = resolveSafeDataPath(dataDir, file.rel_path);
        if (!fs.existsSync(abs)) return sendJson(res, 404, { error: '磁盘文件不存在' });
        const preview = await parseZipPreview(abs);
        return sendJson(res, 200, { preview });
      }

      if (method === 'POST' && pathname === '/api/ai/chat') {
        const body = await readJsonBody(req);
        const result = await chatWithAi(db, dataDir, body.message, body.history, body.sources);
        return sendJson(res, 200, result);
      }

      // Multi-language Translator (zh-CN / en / de / zh-TW) + AI Polish
      if (method === 'POST' && pathname === '/api/translate') {
        const body = await readJsonBody(req);
        const text = String(body.text || '').trim().slice(0, 6000);
        if (!text) return sendJson(res, 400, { error: '请输入需要翻译或润色的文本' });

        const LANG_NAMES = {
          'zh-CN': '简体中文',
          'zh-TW': '繁体中文（台湾/香港标准繁體）',
          en: '英文',
          de: '德语',
        };

        let sourceLang = String(body.sourceLang || '').trim();
        let targetLang = String(body.targetLang || '').trim();

        // Backward compatibility with QuickTranslateCard ({ text, direction })
        if (!targetLang) {
          let dir = String(body.direction || 'auto');
          if (dir !== 'en2zh' && dir !== 'zh2en') {
            const zhCount = (text.match(/[\u4e00-\u9fa5]/g) || []).length;
            const enCount = (text.match(/[a-zA-Z]/g) || []).length;
            dir = zhCount >= enCount && zhCount > 0 ? 'zh2en' : 'en2zh';
          }
          sourceLang = dir === 'zh2en' ? 'zh-CN' : 'en';
          targetLang = dir === 'zh2en' ? 'en' : 'zh-CN';
        }

        if (!sourceLang || sourceLang === 'auto') {
          const zhCount = (text.match(/[\u4e00-\u9fa5]/g) || []).length;
          const deHints = (text.match(/[äöüßÄÖÜ]|\b(und|der|die|das|nicht|ist|mit|für|auf|eine|ein)\b/gi) || []).length;
          if (zhCount > 0 && zhCount >= (text.match(/[a-zA-Z]/g) || []).length) {
            sourceLang = 'zh-CN';
          } else if (deHints >= 2) {
            sourceLang = 'de';
          } else {
            sourceLang = 'en';
          }
        }
        if (!LANG_NAMES[targetLang]) targetLang = sourceLang === 'en' ? 'zh-CN' : 'en';

        const polish = Boolean(body.polish);
        const polishStyle = String(body.polishStyle || 'academic');
        const stylePromptMap = {
          academic: '学术论文 / 雅思 8.0+ 高分风格（用词精准、句式地道高级、逻辑严密）',
          business: '商务正式专业风格（礼貌得体、简洁清晰、符合职场规范）',
          natural: '母语者地道自然风格（流畅生动、去翻译腔）',
          concise: '精炼简洁风格（去除冗余、直击重点）',
        };

        const settings = getSettingsMap(db);
        const detectedDir = `${sourceLang}->${targetLang}`;

        // AI Polish mode requires AI configuration
        if (polish) {
          if (!isAiConfigured(settings)) {
            return sendJson(res, 400, {
              error: 'AI 润色需要配置大模型接口，请点击右上角「设置」填写 API Key（支持 DeepSeek / 通义千问 / Gemini / Ollama）。',
              needsConfig: true,
            });
          }
          const { callChatCompletions } = await import('./ai.js');
          const styleDesc = stylePromptMap[polishStyle] || stylePromptMap.academic;
          const targetName = LANG_NAMES[targetLang] || '英文';
          const raw = await callChatCompletions({
            baseUrl: settings.ai_base_url,
            apiKey: settings.ai_api_key,
            model: settings.ai_model,
            messages: [
              {
                role: 'system',
                content: `你是资深多语种翻译与母语级润色专家。请将用户输入翻译并深度润色为「${targetName}」，风格要求：${styleDesc}。请严格按以下 JSON 格式输出：{"polished":"润色后的最终译文","notes":["修改亮点1（简短中文）","修改亮点2（简短中文）"]}`,
              },
              { role: 'user', content: text },
            ],
            temperature: 0.35,
            maxTokens: 1400,
          });
          let polished = raw;
          let notes = [];
          try {
            const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/```$/i, '').trim();
            const parsed = JSON.parse(cleaned);
            if (parsed.polished) polished = String(parsed.polished).trim();
            if (Array.isArray(parsed.notes)) notes = parsed.notes.map(String).filter(Boolean).slice(0, 5);
          } catch { /* use raw */ }
          return sendJson(res, 200, { translated: polished, notes, detectedDir, sourceLang, targetLang, engine: 'ai-polish' });
        }

        // 1. Standard translation via AI if configured
        if (isAiConfigured(settings)) {
          try {
            const { callChatCompletions } = await import('./ai.js');
            const targetName = LANG_NAMES[targetLang];
            const translated = await callChatCompletions({
              baseUrl: settings.ai_base_url,
              apiKey: settings.ai_api_key,
              model: settings.ai_model,
              messages: [
                { role: 'system', content: `你是专业多语种翻译助手（支持简体中文、繁体中文、英文、德语）。请将用户输入准确自然地翻译为${targetName}，只输出译文本身，不要任何解释或多余符号。` },
                { role: 'user', content: text },
              ],
              temperature: 0.2,
              maxTokens: 1200,
            });
            return sendJson(res, 200, { translated, detectedDir, sourceLang, targetLang, engine: 'ai' });
          } catch {
            // fallback to online/local below
          }
        }

        // 2. Local SQLite dictionary instant lookup for single English word -> zh-CN
        if (sourceLang === 'en' && targetLang === 'zh-CN' && /^[a-zA-Z][a-zA-Z'-]{0,35}$/.test(text)) {
          const row = db.prepare('SELECT word, phonetic, pos, meaning FROM english_vocab WHERE lower(word) = lower(?) LIMIT 1').get(text);
          if (row && row.meaning) {
            const formatted = `${row.phonetic ? `${row.phonetic} ` : ''}${row.pos ? `${row.pos} ` : ''}${row.meaning}`.trim();
            return sendJson(res, 200, { translated: formatted, detectedDir, sourceLang, targetLang, engine: 'dict' });
          }
        }

        // 3. Mainland-China friendly online translation: Youdao -> MyMemory -> Google gtx
        const youdaoPairMap = {
          'zh-CN->en': 'ZH_CN2EN',
          'zh-TW->en': 'ZH_CN2EN',
          'en->zh-CN': 'EN2ZH_CN',
          'zh-CN->de': 'ZH_CN2DE',
          'zh-TW->de': 'ZH_CN2DE',
          'de->zh-CN': 'DE2ZH_CN',
        };
        const ydType = youdaoPairMap[`${sourceLang}->${targetLang}`];
        if (ydType) {
          try {
            const ydUrl = `https://fanyi.youdao.com/translate?&doctype=json&type=${ydType}&i=${encodeURIComponent(text)}`;
            const ydRes = await fetch(ydUrl, {
              headers: { 'User-Agent': 'Mozilla/5.0' },
              signal: AbortSignal.timeout(5000),
            });
            if (ydRes.ok) {
              const ydData = await ydRes.json();
              const translated = Array.isArray(ydData?.translateResult)
                ? ydData.translateResult.map((row) => (Array.isArray(row) ? row.map((s) => s?.tgt || '').join('') : '')).join('\n').trim()
                : '';
              if (translated) return sendJson(res, 200, { translated, detectedDir, sourceLang, targetLang, engine: 'online' });
            }
          } catch {
            // try next engine
          }
        }

        // MyMemory supports all pairs (zh-CN, zh-TW, en, de) including en<->de and zh-CN<->zh-TW
        try {
          const mUrl = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text.slice(0, 500))}&langpair=${encodeURIComponent(sourceLang)}|${encodeURIComponent(targetLang)}`;
          const mRes = await fetch(mUrl, {
            headers: { 'User-Agent': 'Mozilla/5.0' },
            signal: AbortSignal.timeout(6000),
          });
          if (mRes.ok) {
            const mData = await mRes.json();
            const translated = String(mData?.responseData?.translatedText || '').trim();
            if (translated && !/^INVALID LANGUAGE PAIR/i.test(translated)) {
              return sendJson(res, 200, { translated, detectedDir, sourceLang, targetLang, engine: 'online' });
            }
          }
        } catch {
          // try Google gtx fallback
        }

        try {
          const gUrl = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(sourceLang)}&tl=${encodeURIComponent(targetLang)}&dt=t&q=${encodeURIComponent(text)}`;
          const gRes = await fetch(gUrl, { signal: AbortSignal.timeout(4000) });
          if (gRes.ok) {
            const gData = await gRes.json();
            const translated = Array.isArray(gData?.[0]) ? gData[0].map((seg) => seg?.[0] || '').join('').trim() : '';
            if (translated) return sendJson(res, 200, { translated, detectedDir, sourceLang, targetLang, engine: 'online' });
          }
        } catch {
          // fallback to local reverse dict below
        }

        // 4. Offline Chinese -> English reverse dictionary match
        if (sourceLang === 'zh-CN' && targetLang === 'en' && text.length <= 12) {
          const rows = db.prepare('SELECT word, meaning FROM english_vocab WHERE meaning LIKE ? LIMIT 4').all(`%${text}%`);
          if (rows.length > 0) {
            const formatted = rows.map((r) => `${r.word} (${r.meaning.slice(0, 24)})`).join('；');
            return sendJson(res, 200, { translated: formatted, detectedDir, sourceLang, targetLang, engine: 'dict' });
          }
        }

        return sendJson(res, 503, { error: '当前在线翻译服务暂不可用，请检查网络或在右上角「设置」配置 AI 接口' });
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
