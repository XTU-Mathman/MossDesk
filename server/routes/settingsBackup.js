import fs from 'node:fs';
import path from 'node:path';
import { getSettingsMap, getTodayStr, setSettingsMap } from '../db.js';
import { buildExportBundle, createBackupSnapshot, getStorageStats, guessMimeType, resolveSafeDataPath } from '../storage.js';
import { isAiConfigured } from '../ai/client.js';
import { sanitizeSettingsForClient } from '../secrets.js';
import { pruneOldSnapshots } from './system.js';

/**
 * Settings, Wallpaper, and Backup/Export routes extracted from server/index.js (#4.2).
 */
export async function handleSettingsBackupRoutes({ req, res, pathname, method, db, dbPath, dataDir, sendJson, readJsonBody, readRawBody }) {
  if (method === 'PATCH' && pathname === '/api/settings') {
    const body = await readJsonBody(req);
    const allowed = [
      'theme', 'quote', 'ai_base_url', 'ai_api_key', 'ai_model', 'ai_embedding_base_url', 'ai_embedding_model', 'backup_dir',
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
      if (body[k] === undefined) continue;
      if (k === 'ai_api_key') {
        const incoming = String(body[k]).trim();
        if (incoming) patch[k] = incoming;
        continue;
      }
      patch[k] = String(body[k]);
    }
    if (body.clear_ai_api_key === true) {
      patch.ai_api_key = '';
    }
    setSettingsMap(db, patch);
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
    return sendJson(res, 200, { settings: sanitizeSettingsForClient(settings), aiConfigured: isAiConfigured(settings) }), true;
  }

  if (pathname === '/api/settings/wallpaper' && method === 'POST') {
    const rawName = decodeURIComponent(String(req.headers['x-filename'] || 'wallpaper.jpg'));
    const ext = (rawName.toLowerCase().match(/\.(png|jpg|jpeg|webp|gif)$/) || ['', 'jpg'])[1];
    const buf = await readRawBody(req, 18 * 1024 * 1024);
    if (!buf.length) return sendJson(res, 400, { error: '壁纸文件为空' }), true;
    const wpDir = path.join(dataDir, 'wallpaper');
    fs.mkdirSync(wpDir, { recursive: true });
    for (const f of fs.readdirSync(wpDir)) {
      try { fs.unlinkSync(path.join(wpDir, f)); } catch { /* ignore */ }
    }
    const relPath = `wallpaper/custom_${Date.now()}.${ext}`;
    fs.writeFileSync(path.join(dataDir, relPath), buf);
    setSettingsMap(db, { wallpaper_path: relPath, wallpaper_preset: 'custom' });
    return sendJson(res, 200, { settings: sanitizeSettingsForClient(getSettingsMap(db)), url: `/api/wallpaper?t=${Date.now()}` }), true;
  }

  if (pathname === '/api/settings/wallpaper' && method === 'DELETE') {
    setSettingsMap(db, { wallpaper_path: '', wallpaper_preset: 'none' });
    return sendJson(res, 200, { settings: sanitizeSettingsForClient(getSettingsMap(db)) }), true;
  }

  if (pathname === '/api/wallpaper' && method === 'GET') {
    const settings = getSettingsMap(db);
    const rel = settings.wallpaper_path || '';
    if (!rel) return sendJson(res, 404, { error: '未设置自定义壁纸' }), true;
    const abs = resolveSafeDataPath(dataDir, rel);
    if (!fs.existsSync(abs)) return sendJson(res, 404, { error: '壁纸文件不存在' }), true;
    res.writeHead(200, {
      'Content-Type': guessMimeType(abs, 'image/jpeg'),
      'Cache-Control': 'public, max-age=3600',
    });
    fs.createReadStream(abs).pipe(res);
    return true;
  }

  if (method === 'POST' && pathname === '/api/backup/snapshot') {
    const settings = getSettingsMap(db);
    const result = createBackupSnapshot(db, dbPath, dataDir, settings.backup_dir || '');
    pruneOldSnapshots(dataDir, 14);
    setSettingsMap(db, { last_backup_at: result.createdAt });
    return sendJson(res, 200, {
      snapshot: result,
      settings: sanitizeSettingsForClient(getSettingsMap(db)),
      storageStats: getStorageStats(dataDir),
    }), true;
  }

  if (method === 'GET' && pathname === '/api/backup/export-json') {
    const bundle = buildExportBundle(db);
    const json = JSON.stringify(bundle, null, 2);
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="mossdesk_backup_${getTodayStr()}.json"`,
    });
    res.end(json);
    return true;
  }

  return false;
}
