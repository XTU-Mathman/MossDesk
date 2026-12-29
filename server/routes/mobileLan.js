import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import QRCode from 'qrcode';
import { getSettingsMap, getTodayStr, setSettingsMap } from '../db.js';
import { syncNoteToDisk } from '../storage.js';

/**
 * Opt-in LAN Mobile Companion PWA Server (#7.3).
 *
 * Security model:
 * - OFF by default so the primary MossDesk backend remains strictly on 127.0.0.1.
 * - When explicitly enabled, starts a dedicated lightweight HTTP listener on 0.0.0.0:<lanPort>
 *   serving ONLY `/mobile`, `/manifest.webmanifest`, `/sw.js`, `/icon.png`, and PIN/Bearer-token
 *   authenticated `/api/mobile/*` endpoints (no raw file access, no DB admin, no API key exposure).
 */

/** @type {http.Server | null} */
let lanServer = null;
let lanActivePort = 0;
/** @type {Map<string, { count: number, resetAt: number }>} */
const pinAttempts = new Map();

function getPrimaryLanIp() {
  const nets = os.networkInterfaces();
  const candidates = [];
  for (const [name, addrs] of Object.entries(nets)) {
    for (const addr of addrs || []) {
      if (addr.family !== 'IPv4' || addr.internal) continue;
      if (/virtual|vbox|vmware|hyper-v|wsl|docker/i.test(name)) {
        candidates.push({ ip: addr.address, prio: 2 });
      } else if (/^(192\.168|10\.|172\.(1[6-9]|2\d|3[01]))\./.test(addr.address)) {
        candidates.push({ ip: addr.address, prio: 0 });
      } else {
        candidates.push({ ip: addr.address, prio: 1 });
      }
    }
  }
  candidates.sort((a, b) => a.prio - b.prio);
  return candidates[0]?.ip || '127.0.0.1';
}

function generatePin() {
  return String(crypto.randomInt(100000, 1000000));
}

function generateToken() {
  return crypto.randomBytes(24).toString('hex');
}

function safeEqualStr(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length !== bufB.length || bufA.length === 0) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function ensureLanCredentials(db) {
  const settings = getSettingsMap(db);
  const patch = {};
  if (!/^\d{6}$/.test(String(settings.lan_pin || ''))) patch.lan_pin = generatePin();
  if (!settings.lan_token || String(settings.lan_token).length < 16) patch.lan_token = generateToken();
  if (!settings.lan_port) patch.lan_port = '3848';
  if (Object.keys(patch).length > 0) {
    setSettingsMap(db, patch);
    return getSettingsMap(db);
  }
  return settings;
}

function readJson(req, maxBytes = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > maxBytes) {
        reject(new Error('请求体过大'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve(text ? JSON.parse(text) : {});
      } catch {
        reject(new Error('JSON 格式错误'));
      }
    });
    req.on('error', reject);
  });
}

function jsonReply(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(JSON.stringify(data));
}

/**
 * Resolve mobile PWA assets from Vite's built `dist/` first (so `public/`
 * does not need to be duplicated inside `app.asar`), falling back to `public/`.
 * @param {string} projectRoot
 * @param {string} filename
 */
function resolveMobileAsset(projectRoot, filename) {
  const distPath = path.join(projectRoot, 'dist', filename);
  if (fs.existsSync(distPath)) return distPath;
  return path.join(projectRoot, 'public', filename);
}

function startLanListener({ db, dataDir, projectRoot, port }) {
  return new Promise((resolve, reject) => {
    if (lanServer && lanActivePort === port) return resolve(port);
    const runStart = () => {
      const srv = http.createServer(async (req, res) => {
        try {
          const urlObj = new URL(req.url || '/', 'http://127.0.0.1');
          const pathname = urlObj.pathname;
          const method = req.method || 'GET';

          if (method === 'GET' && (pathname === '/' || pathname === '/mobile')) {
            const htmlPath = resolveMobileAsset(projectRoot, 'mobile.html');
            if (!fs.existsSync(htmlPath)) return jsonReply(res, 404, { error: 'mobile.html 缺失' });
            res.writeHead(200, {
              'Content-Type': 'text/html; charset=utf-8',
              'X-Content-Type-Options': 'nosniff',
              'X-Frame-Options': 'DENY',
              'Cache-Control': 'no-cache',
            });
            fs.createReadStream(htmlPath).pipe(res);
            return;
          }

          if (method === 'GET' && pathname === '/manifest.webmanifest') {
            const p = resolveMobileAsset(projectRoot, 'manifest.webmanifest');
            if (!fs.existsSync(p)) return jsonReply(res, 404, { error: 'manifest missing' });
            res.writeHead(200, { 'Content-Type': 'application/manifest+json; charset=utf-8' });
            fs.createReadStream(p).pipe(res);
            return;
          }

          if (method === 'GET' && pathname === '/sw.js') {
            const p = resolveMobileAsset(projectRoot, 'sw.js');
            if (!fs.existsSync(p)) return jsonReply(res, 404, { error: 'sw missing' });
            res.writeHead(200, {
              'Content-Type': 'application/javascript; charset=utf-8',
              'Service-Worker-Allowed': '/',
            });
            fs.createReadStream(p).pipe(res);
            return;
          }

          if (method === 'GET' && pathname === '/icon.png') {
            const p = path.join(projectRoot, 'build', 'icon.png');
            if (!fs.existsSync(p)) return jsonReply(res, 404, { error: 'icon missing' });
            res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=86400' });
            fs.createReadStream(p).pipe(res);
            return;
          }

          if (method === 'POST' && pathname === '/api/mobile/pair') {
            const ip = req.socket?.remoteAddress || 'unknown';
            const now = Date.now();
            const rec = pinAttempts.get(ip);
            if (rec && rec.resetAt > now && rec.count >= 6) {
              return jsonReply(res, 429, { error: '配对失败次数过多，请 1 分钟后重试' });
            }
            const body = await readJson(req);
            const settings = ensureLanCredentials(db);
            if (!safeEqualStr(String(body.pin || '').trim(), settings.lan_pin)) {
              const next = rec && rec.resetAt > now ? { count: rec.count + 1, resetAt: rec.resetAt } : { count: 1, resetAt: now + 60_000 };
              pinAttempts.set(ip, next);
              return jsonReply(res, 401, { error: '配对码不正确' });
            }
            pinAttempts.delete(ip);
            return jsonReply(res, 200, { token: settings.lan_token });
          }

          // Protected mobile endpoints
          if (pathname.startsWith('/api/mobile/')) {
            const auth = String(req.headers.authorization || '');
            const bearer = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
            const settings = ensureLanCredentials(db);
            if (!safeEqualStr(bearer, settings.lan_token)) {
              return jsonReply(res, 401, { error: '配对已失效，请重新输入配对码' });
            }
            const today = getTodayStr();

            if (method === 'GET' && pathname === '/api/mobile/overview') {
              const tasks = db.prepare('SELECT id, title, module, priority, due_date, done FROM tasks WHERE due_date = ? ORDER BY done ASC, priority ASC, id DESC LIMIT 50').all(today);
              const jsDay = new Date(`${today}T12:00:00`).getDay();
              const isoDay = jsDay === 0 ? 7 : jsDay;
              const classes = db.prepare('SELECT id, title, teacher, location, start_period, end_period FROM timetable_entries WHERE day_of_week = ? ORDER BY start_period ASC').all(isoDay);
              const focusRow = db.prepare('SELECT COALESCE(SUM(duration_min), 0) AS mins FROM focus_sessions WHERE focus_date = ?').get(today);
              const recentNotes = db.prepare('SELECT id, folder, title, updated_at FROM notes ORDER BY updated_at DESC LIMIT 8').all();
              return jsonReply(res, 200, {
                today,
                tasks,
                classes,
                focusMinutesToday: Number(focusRow?.mins || 0),
                recentNotes,
              });
            }

            if (method === 'POST' && pathname === '/api/mobile/tasks') {
              const body = await readJson(req);
              const title = String(body.title || '').trim().slice(0, 120);
              if (!title) return jsonReply(res, 400, { error: '任务标题不能为空' });
              const mod = ['study', 'lang', 'work', 'other'].includes(body.module) ? body.module : 'study';
              const prio = ['P0', 'P1', 'P2'].includes(body.priority) ? body.priority : 'P1';
              const nowIso = new Date().toISOString();
              const info = db.prepare('INSERT INTO tasks (title, module, priority, due_date, done, created_at) VALUES (?, ?, ?, ?, 0, ?)').run(title, mod, prio, today, nowIso);
              return jsonReply(res, 201, { id: Number(info.lastInsertRowid), title, module: mod, priority: prio, due_date: today, done: 0 });
            }

            const toggleMatch = pathname.match(/^\/api\/mobile\/tasks\/(\d+)\/toggle$/);
            if (toggleMatch && method === 'PATCH') {
              const id = Number(toggleMatch[1]);
              const row = db.prepare('SELECT id, done FROM tasks WHERE id = ?').get(id);
              if (!row) return jsonReply(res, 404, { error: '任务不存在' });
              const nextDone = row.done ? 0 : 1;
              db.prepare('UPDATE tasks SET done = ?, done_at = ? WHERE id = ?').run(nextDone, nextDone ? new Date().toISOString() : null, id);
              return jsonReply(res, 200, { id, done: nextDone });
            }

            if (method === 'POST' && pathname === '/api/mobile/notes') {
              const body = await readJson(req);
              const content = String(body.content || '').trim();
              if (!content) return jsonReply(res, 400, { error: '闪念内容不能为空' });
              const stamp = new Date().toTimeString().slice(0, 5).replace(':', '');
              const title = String(body.title || `手机闪念_${today}_${stamp}`).trim().slice(0, 80);
              const folder = '手机闪念';
              const nowIso = new Date().toISOString();
              const relPath = syncNoteToDisk(dataDir, folder, title, content);
              const info = db.prepare('INSERT INTO notes (folder, title, content, rel_path, updated_at, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(folder, title, content, relPath, nowIso, nowIso);
              return jsonReply(res, 201, { id: Number(info.lastInsertRowid), title, folder, rel_path: relPath });
            }

            return jsonReply(res, 404, { error: '接口不存在' });
          }

          return jsonReply(res, 404, { error: 'Not Found' });
        } catch (err) {
          return jsonReply(res, 500, { error: err?.message || 'LAN server error' });
        }
      });

      srv.on('error', reject);
      srv.listen(port, '0.0.0.0', () => {
        lanServer = srv;
        const addr = srv.address();
        lanActivePort = typeof addr === 'object' && addr ? addr.port : port;
        resolve(lanActivePort);
      });
    };

    if (lanServer) {
      lanServer.close(() => {
        lanServer = null;
        lanActivePort = 0;
        runStart();
      });
    } else {
      runStart();
    }
  });
}

export function stopLanListener() {
  return /** @type {Promise<void>} */ (new Promise((resolve) => {
    if (!lanServer) return resolve();
    lanServer.close(() => {
      lanServer = null;
      lanActivePort = 0;
      resolve();
    });
  }));
}

async function buildLanStatus(db) {
  const settings = ensureLanCredentials(db);
  const ip = getPrimaryLanIp();
  const port = lanActivePort || Number(settings.lan_port || 3848);
  const url = `http://${ip}:${port}/mobile`;
  let qrSvg = '';
  try {
    qrSvg = await QRCode.toString(url, { type: 'svg', margin: 1, width: 168 });
  } catch { /* ignore */ }
  return {
    enabled: settings.lan_enabled === '1',
    running: Boolean(lanServer),
    ip,
    port,
    url,
    pin: settings.lan_pin,
    qrSvg,
  };
}

export async function handleMobileLanRoutes({ req, res, pathname, method, db, dataDir, projectRoot, sendJson, readJsonBody }) {
  if (!pathname.startsWith('/api/mobile-lan/')) return false;

  if (method === 'GET' && pathname === '/api/mobile-lan/status') {
    return sendJson(res, 200, await buildLanStatus(db)), true;
  }

  if (method === 'POST' && pathname === '/api/mobile-lan/toggle') {
    const body = await readJsonBody(req);
    const enabled = Boolean(body.enabled);
    const settings = ensureLanCredentials(db);
    const targetPort = Math.max(1024, Math.min(65535, Number(body.port || settings.lan_port || 3848)));
    if (enabled) {
      await startLanListener({ db, dataDir, projectRoot, port: targetPort });
      setSettingsMap(db, { lan_enabled: '1', lan_port: String(lanActivePort || targetPort) });
    } else {
      await stopLanListener();
      setSettingsMap(db, { lan_enabled: '0' });
    }
    return sendJson(res, 200, await buildLanStatus(db)), true;
  }

  if (method === 'POST' && pathname === '/api/mobile-lan/regenerate') {
    setSettingsMap(db, { lan_pin: generatePin(), lan_token: generateToken() });
    pinAttempts.clear();
    return sendJson(res, 200, await buildLanStatus(db)), true;
  }

  return false;
}
