import fs from 'node:fs';
import path from 'node:path';
import { readRecentLogs, writeLog } from '../logger.js';

const REPO_API = 'https://api.github.com/repos/XTU-Mathman/MossDesk/releases/latest';

function compareSemver(a = '0.0.0', b = '0.0.0') {
  const pa = String(a).replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b).replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  }
  return 0;
}

export function getAppVersion(projectRoot) {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(projectRoot, 'package.json'), 'utf8'));
    return String(pkg.version || '0.7.1');
  } catch {
    return '0.7.1';
  }
}

export function pruneOldSnapshots(dataDir, keepCount = 14) {
  try {
    const snapDir = path.join(dataDir, 'backups');
    if (!fs.existsSync(snapDir)) return 0;
    const entries = fs.readdirSync(snapDir)
      .map((name) => {
        const full = path.join(snapDir, name);
        const st = fs.statSync(full);
        return { name, full, mtimeMs: st.mtimeMs };
      })
      .sort((a, b) => b.mtimeMs - a.mtimeMs);
    let removed = 0;
    for (const old of entries.slice(keepCount)) {
      try {
        fs.rmSync(old.full, { recursive: true, force: true });
        removed++;
      } catch { /* ignore */ }
    }
    return removed;
  } catch {
    return 0;
  }
}

export async function handleSystemRoutes({ req, res, pathname, method, projectRoot, dataDir, sendJson }) {
  // #4 In-App GitHub Release Update Checker
  if (method === 'GET' && pathname === '/api/system/check-update') {
    const currentVersion = getAppVersion(projectRoot);
    try {
      const upstream = await fetch(REPO_API, {
        headers: { 'User-Agent': 'MossDesk-Desktop', Accept: 'application/vnd.github+json' },
        signal: AbortSignal.timeout(6000),
      });
      if (!upstream.ok) {
        return sendJson(res, 200, {
          currentVersion,
          latestVersion: currentVersion,
          hasUpdate: false,
          offline: true,
          releaseUrl: 'https://github.com/XTU-Mathman/MossDesk/releases',
        });
      }
      const data = await upstream.json();
      const latestVersion = String(data.tag_name || currentVersion).replace(/^v/i, '');
      const hasUpdate = compareSemver(latestVersion, currentVersion) > 0;
      return sendJson(res, 200, {
        currentVersion,
        latestVersion,
        hasUpdate,
        releaseName: data.name || `v${latestVersion}`,
        releaseNotes: String(data.body || '').slice(0, 1800),
        publishedAt: data.published_at || '',
        releaseUrl: data.html_url || 'https://github.com/XTU-Mathman/MossDesk/releases',
      });
    } catch (err) {
      writeLog('warn', 'Update check failed', err.message);
      return sendJson(res, 200, {
        currentVersion,
        latestVersion: currentVersion,
        hasUpdate: false,
        offline: true,
        releaseUrl: 'https://github.com/XTU-Mathman/MossDesk/releases',
      });
    }
  }

  // #12 Diagnostic Logs Export
  if (method === 'GET' && pathname === '/api/system/logs') {
    const logs = readRecentLogs(96 * 1024);
    const header = [
      `MossDesk Diagnostic Report`,
      `Version: v${getAppVersion(projectRoot)}`,
      `Node: ${process.version}`,
      `Platform: ${process.platform} (${process.arch})`,
      `DataDir: ${dataDir}`,
      `GeneratedAt: ${new Date().toISOString()}`,
      `----------------------------------------`,
      '',
    ].join('\n');
    res.writeHead(200, {
      'Content-Type': 'text/plain; charset=utf-8',
      'Content-Disposition': `attachment; filename="mossdesk_diagnostic_${new Date().toISOString().slice(0, 10)}.log"`,
    });
    res.end(header + logs);
    return true;
  }

  return false;
}
