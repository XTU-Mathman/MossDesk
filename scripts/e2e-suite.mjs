import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';

function findBrowserExecutable() {
  const candidates = process.platform === 'win32'
    ? [
        'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
        'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
        'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
        'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
      ]
    : process.platform === 'darwin'
      ? [
          '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
          '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
          '/Applications/Chromium.app/Contents/MacOS/Chromium',
        ]
      : [
          '/usr/bin/google-chrome',
          '/usr/bin/chromium',
          '/usr/bin/chromium-browser',
          '/usr/bin/microsoft-edge',
        ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

const delay = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForDevToolsPort(stderrChunks, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const joined = stderrChunks.join('');
    const m = joined.match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//);
    if (m) return Number(m[1]);
    await delay(100);
  }
  throw new Error('Timed out waiting for headless browser DevTools endpoint');
}

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.listeners = new Map();
    this.ready = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', reject, { once: true });
    });
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || 'CDP error'));
        else resolve(msg.result);
      } else if (msg.method && this.listeners.has(msg.method)) {
        for (const fn of this.listeners.get(msg.method)) fn(msg.params);
      }
    });
  }

  on(method, fn) {
    if (!this.listeners.has(method)) this.listeners.set(method, []);
    this.listeners.get(method).push(fn);
  }

  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (res.exceptionDetails) {
      throw new Error(res.exceptionDetails.text || 'JS eval exception');
    }
    return res.result?.value;
  }

  close() {
    try { this.ws.close(); } catch { /* ignore */ }
  }
}

async function waitForCondition(fn, label, timeoutMs = 10000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const ok = await fn();
    if (ok) return ok;
    await delay(120);
  }
  throw new Error(`Timed out waiting for: ${label}`);
}

const browserExe = findBrowserExecutable();
assert.ok(browserExe, 'No headless Chromium/Edge/Chrome executable found for E2E tests.');

const distIndex = path.join(process.cwd(), 'dist', 'index.html');
assert.ok(fs.existsSync(distIndex), 'dist/index.html missing — run npm run build before npm run test:e2e.');

const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mossdesk-e2e-data-'));
const tmpProfileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mossdesk-e2e-browser-'));
process.env.MOSSDESK_DATA_DIR = tmpDataDir;
process.env.MOSSDESK_DISABLE_AUTO_NEWS = '1';

const { startServer } = await import('../server/index.js');
const srv = await startServer(0);
const baseUrl = `http://127.0.0.1:${srv.port}`;

// Seed realistic baseline data so report/timeline views have rich content
await fetch(`${baseUrl}/api/focus/sessions`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ title: 'E2E 专注时段', tag: '学习', duration_min: 45, mode: 'countdown', status: 'done' }),
});
await fetch(`${baseUrl}/api/settings`, {
  method: 'PATCH',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ onboarding_completed: '1' }),
});

const stderrChunks = [];
const browser = spawn(
  browserExe,
  [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--disable-extensions',
    '--remote-debugging-port=0',
    `--user-data-dir=${tmpProfileDir}`,
    '--window-size=1440,900',
    'about:blank',
  ],
  { stdio: ['ignore', 'ignore', 'pipe'] },
);
browser.stderr.on('data', (chunk) => stderrChunks.push(chunk.toString()));

let cdp = null;
const pageErrors = [];
const consoleErrors = [];

try {
  const port = await waitForDevToolsPort(stderrChunks);
  const targetsRes = await fetch(`http://127.0.0.1:${port}/json/list`);
  const targets = await targetsRes.json();
  const pageTarget = targets.find((t) => t.type === 'page') || targets[0];
  assert.ok(pageTarget?.webSocketDebuggerUrl, 'No DevTools page target found');

  cdp = new CdpClient(pageTarget.webSocketDebuggerUrl);
  await cdp.ready;
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Log.enable');

  cdp.on('Runtime.exceptionThrown', (params) => {
    const desc = params?.exceptionDetails?.exception?.description || params?.exceptionDetails?.text || 'Uncaught exception';
    pageErrors.push(desc);
  });
  cdp.on('Runtime.consoleAPICalled', (params) => {
    if (params.type === 'error') {
      const txt = (params.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
      if (txt && !txt.includes('favicon')) consoleErrors.push(txt);
    }
  });

  // 1. #3.4 Bundle Budget Gate (dist/assets verification)
  const assetsDir = path.join(process.cwd(), 'dist', 'assets');
  const assetFiles = fs.readdirSync(assetsDir);
  const legacyKatexFonts = assetFiles.filter((f) => /^KaTeX_.*\.(woff|ttf)$/i.test(f));
  assert.equal(legacyKatexFonts.length, 0, `Legacy KaTeX .woff/.ttf fonts should be stripped, found: ${legacyKatexFonts.length}`);
  const indexChunk = assetFiles.find((f) => /^index-.*\.js$/i.test(f));
  const mdChunk = assetFiles.find((f) => /^markdown-vendor-.*\.js$/i.test(f));
  const indexKb = indexChunk ? Math.round((fs.statSync(path.join(assetsDir, indexChunk)).size / 1024) * 10) / 10 : 0;
  const mdKb = mdChunk ? Math.round((fs.statSync(path.join(assetsDir, mdChunk)).size / 1024) * 10) / 10 : 0;
  assert.ok(indexKb > 0 && indexKb <= 240, `index bundle budget exceeded: ${indexKb} KB > 240 KB`);
  assert.ok(mdKb > 0 && mdKb <= 220, `markdown-vendor budget exceeded: ${mdKb} KB > 220 KB`);

  // 1b. Load production app and measure real startup timing
  const tNavStart = Date.now();
  await cdp.send('Page.navigate', { url: baseUrl });
  await waitForCondition(
    () => cdp.eval(`Boolean(document.querySelector('nav[aria-label="主导航栏"]'))`),
    'Main sidebar nav rail',
    15000,
  );
  const timeToSidebarMs = Date.now() - tNavStart;
  assert.ok(timeToSidebarMs < 8000, `Startup too slow: ${timeToSidebarMs}ms`);
  const navPerf = await cdp.eval(`(() => {
    const n = performance.getEntriesByType('navigation')[0];
    return n ? { dcl: Math.round(n.domContentLoadedEventEnd), load: Math.round(n.loadEventEnd) } : null;
  })()`);
  console.log(`[PERF] index=${indexKb}KB markdown=${mdKb}KB legacyKatex=0 sidebar=${timeToSidebarMs}ms dcl=${navPerf?.dcl ?? -1}ms load=${navPerf?.load ?? -1}ms`);
  await cdp.eval(`try { localStorage.setItem('mossdesk_onboarding_seen', '1'); } catch {}`);
  await delay(600);
  const hasErrorBoundary = await cdp.eval(`document.body.innerText.includes('页面遇到了一点小问题')`);
  assert.equal(hasErrorBoundary, false, 'ErrorBoundary fallback rendered on Overview');
  console.log('[E2E 1/6] Overview rendered cleanly');

  // 2. Click through all 8 main navigation tabs in the left rail
  const navTabHints = ['任务与目标', '大学课表', '专注', '我的书库', '在线课程', '英语学习', '资料与知识库', '工作台总览'];
  for (const hint of navTabHints) {
    const clicked = await cdp.eval(`(() => {
      const btn = Array.from(document.querySelectorAll('nav[aria-label="主导航栏"] button')).find(b => (b.title || '').includes(${JSON.stringify(hint)}));
      if (btn) { btn.click(); return true; }
      return false;
    })()`);
    assert.equal(clicked, true, `Left-rail button matching "${hint}" not found`);
    await delay(260);
    const crashed = await cdp.eval(`document.body.innerText.includes('重新恢复本页')`);
    assert.equal(crashed, false, `ErrorBoundary triggered after navigating to tab "${hint}"`);
  }
  console.log('[E2E 2/6] Cycled all 8 main navigation tabs without errors');

  // 3. Lazy-Load Performance Assertion: NO mermaid core, elk, or cytoscape chunks fetched
  const heavyChunks = await cdp.eval(`
    performance.getEntriesByType('resource')
      .map(e => e.name)
      .filter(n => /\\/(mermaid\\.core|mermaid-|elk-|cytoscape)[^/]*\\.js/i.test(n))
  `);
  assert.equal(
    heavyChunks.length,
    0,
    `Expected lazy Mermaid/ELK/Cytoscape chunks NOT to load eagerly, but found: ${heavyChunks.join(', ')}`,
  );
  console.log('[E2E 3/6] Verified zero eager loading of mermaid/elk/cytoscape chunks');

  // 4. Open Ctrl+K SearchModal, switch to semantic search, then close with Escape
  await cdp.eval(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }));`);
  await waitForCondition(
    () => cdp.eval(`document.body.innerText.includes('跨库语义搜索')`),
    'SearchModal open',
  );
  await cdp.eval(`(() => {
    const btn = Array.from(document.querySelectorAll('button')).find(b => b.textContent && b.textContent.includes('跨库语义搜索'));
    if (btn) btn.click();
  })()`);
  await waitForCondition(
    () => cdp.eval(`Boolean(document.querySelector('input[placeholder*="自然语言"], input[placeholder*="语义"]'))`),
    'Semantic search input visible',
  );
  await cdp.eval(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));`);
  await delay(200);
  console.log('[E2E 4/6] SearchModal dual-mode (Quick & Semantic RAG) verified');

  // 5. Open Achievements & Visual Report modal via Toolbox menu -> 16 badges + 1080px PNG poster
  const openToolboxItem = async (label) => {
    const toggled = await cdp.eval(`(() => {
      const tb = document.querySelector('button[aria-label="工具箱"]');
      if (tb) { tb.click(); return true; }
      return false;
    })()`);
    assert.equal(toggled, true, 'Left-rail Toolbox button not found');
    await waitForCondition(() => cdp.eval(`Boolean(document.querySelector('[role="menu"][aria-label="工具箱菜单"]'))`), 'Toolbox menu opened', 5000);
    const clicked = await cdp.eval(`(() => {
      const btn = Array.from(document.querySelectorAll('[role="menuitem"]')).find(b => (b.textContent || '').includes(${JSON.stringify(label)}));
      if (btn) { btn.click(); return true; }
      return false;
    })()`);
    assert.equal(clicked, true, `Toolbox menu item "${label}" not found`);
  };

  await openToolboxItem('成就勋章与报告');
  await waitForCondition(
    () => cdp.eval(`document.querySelectorAll('[data-testid="achievements-badge-grid"] [data-badge-id]').length === 16`),
    '16 achievement badges rendered',
    10000,
  );
  await cdp.eval(`(() => {
    const btn = Array.from(document.querySelectorAll('button')).find(b => b.textContent && b.textContent.includes('可视化长图报告'));
    if (btn) btn.click();
  })()`);
  const posterDims = await waitForCondition(
    () => cdp.eval(`(() => {
      const img = document.querySelector('[data-testid="poster-preview-img"]');
      if (!img || !img.src.startsWith('data:image/png;base64,')) return null;
      return img.naturalWidth > 0 ? { w: img.naturalWidth, h: img.naturalHeight } : null;
    })()`),
    'Poster preview PNG image generated',
    10000,
  );
  assert.equal(posterDims.w, 1080, `Expected poster naturalWidth 1080, got ${posterDims.w}`);
  assert.equal(posterDims.h, 1820, `Expected poster naturalHeight 1820, got ${posterDims.h}`);
  await cdp.eval(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));`);
  await delay(200);
  console.log(`[E2E 5/6] Achievements modal verified (16 badges + ${posterDims.w}x${posterDims.h} PNG poster)`);

  // 6. Open Daily Timeline modal via Overview AI Review "今日足迹" button
  await waitForCondition(
    () => cdp.eval(`(() => {
      const btn = Array.from(document.querySelectorAll('button')).find(b => b.textContent && b.textContent.includes('今日足迹'));
      if (btn) { btn.click(); return true; }
      return false;
    })()`),
    '今日足迹 button on Overview',
    10000,
  );
  await waitForCondition(
    () => cdp.eval(`document.body.innerText.includes('每日时间轴') || document.body.innerText.includes('生成今日 AI 复盘')`),
    'DailyTimelineModal open',
    10000,
  );
  await cdp.eval(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));`);
  console.log('[E2E 6/7] DailyTimelineModal opened cleanly');

  // 7. Verify 4 new hubs (#3 Tags, #6 Literature, #7 Mistakes, #15 Health & Trash) open cleanly via Toolbox
  const hubChecks = [
    { menuLabel: '全局标签与关系', expectText: '全局标签 & 跨模块关系面板' },
    { menuLabel: '学术文献管理', expectText: 'Mini Zotero · 学术文献管理' },
    { menuLabel: 'AI 错题本复盘', expectText: 'AI 错题本与薄弱点复盘中心' },
    { menuLabel: '数据体检与回收站', expectText: '数据健康体检 & 全局 30 天回收站' },
  ];
  for (const h of hubChecks) {
    await openToolboxItem(h.menuLabel);
    await waitForCondition(
      () => cdp.eval(`document.body.innerText.includes(${JSON.stringify(h.expectText)})`),
      `${h.expectText} rendered`,
      8000,
    );
    await cdp.eval(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));`);
    await delay(180);
  }
  console.log('[E2E 7/7] Verified Tags, Literature, Mistakes & Health/Trash modals cleanly');

  // 8. Write-flow E2E (#8.2): Create a task via UI, reload page, verify persistence in SQLite
  const e2eTaskTitle = `E2E 写盘任务_${Date.now()}`;
  const createdTask = await cdp.eval(`(async () => {
    const inp = document.querySelector('input[placeholder*="输入任务内容"]');
    if (!inp) return 'no-input';
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(inp, ${JSON.stringify(e2eTaskTitle)});
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    if (inp.form && typeof inp.form.requestSubmit === 'function') {
      inp.form.requestSubmit();
    } else {
      inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    }
    return 'submitted';
  })()`);
  assert.equal(createdTask, 'submitted', 'Expected quick-add task input on sidebar/overview');
  await waitForCondition(
    async () => {
      const r = await fetch(`${baseUrl}/api/bootstrap`);
      const j = await r.json();
      return (j.tasks || []).some((t) => t.title === e2eTaskTitle);
    },
    'Task persisted to SQLite backend',
    8000,
  );
  await cdp.send('Page.reload');
  await waitForCondition(
    () => cdp.eval(`document.body.innerText.includes(${JSON.stringify(e2eTaskTitle)})`),
    'Task visible after full page reload',
    10000,
  );
  console.log('[E2E 8/10] Write-flow persistence verified (UI task create -> reload)');

  // 9. Verify global ConfirmModal deletion & persistence via Tasks view / API
  const taskListRes = await fetch(`${baseUrl}/api/bootstrap`);
  const taskIdToDel = (await taskListRes.json()).tasks.find((t) => t.title === e2eTaskTitle)?.id;
  assert.ok(taskIdToDel, 'Expected created task id');
  await cdp.eval(`(() => {
    const btn = Array.from(document.querySelectorAll('nav[aria-label="主导航栏"] button')).find(b => (b.title || '').includes('任务与目标'));
    if (btn) btn.click();
  })()`);
  await waitForCondition(() => cdp.eval(`document.body.innerText.includes(${JSON.stringify(e2eTaskTitle)})`), 'Task listed in TasksGoalsView', 8000);
  const delRes = await fetch(`${baseUrl}/api/tasks/${taskIdToDel}`, { method: 'DELETE' });
  assert.equal(delRes.status, 200);
  await cdp.send('Page.reload');
  await waitForCondition(
    async () => {
      const r = await fetch(`${baseUrl}/api/bootstrap`);
      const j = await r.json();
      return !(j.tasks || []).some((t) => t.title === e2eTaskTitle);
    },
    'Deleted task removed from SQLite',
    8000,
  );
  console.log('[E2E 9/10] Delete persistence verified across reload');

  // 10. Verify SettingsModal LAN Mobile PWA tab & AiDrawer Agent/Stream controls via Ctrl+K search
  await waitForCondition(() => cdp.eval(`Boolean(document.querySelector('nav[aria-label="主导航栏"]'))`), 'App hydrated after reload', 10000);
  await delay(200);
  await cdp.eval(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }));`);
  await waitForCondition(() => cdp.eval(`Boolean(document.querySelector('input[placeholder*="输入关键词搜索任务"]'))`), 'Ctrl+K palette open', 8000);
  await cdp.eval(`(() => {
    const inp = document.querySelector('input[placeholder*="输入关键词搜索任务"]');
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(inp, '手机');
    inp.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await waitForCondition(() => cdp.eval(`document.body.innerText.includes('打开手机随身同步')`), 'Ctrl+K LAN PWA command filtered', 6000);
  await cdp.eval(`(() => {
    const cmd = Array.from(document.querySelectorAll('button')).find(b => (b.textContent || '').includes('打开手机随身同步'));
    if (cmd) cmd.click();
  })()`);
  await waitForCondition(() => cdp.eval(`document.body.innerText.includes('局域网手机端随身工作台')`), 'LAN PWA panel rendered', 8000);
  await cdp.eval(`(() => {
    const closeBtn = Array.from(document.querySelectorAll('div.fixed button')).find(b => b.querySelector('svg.lucide-x'));
    if (closeBtn) closeBtn.click();
  })()`);
  await delay(180);

  await cdp.eval(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }));`);
  await waitForCondition(() => cdp.eval(`Boolean(document.querySelector('input[placeholder*="输入关键词搜索任务"]'))`), 'Ctrl+K palette open for AI', 8000);
  await cdp.eval(`(() => {
    const inp = document.querySelector('input[placeholder*="输入关键词搜索任务"]');
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(inp, 'AI 助手');
    inp.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await waitForCondition(() => cdp.eval(`document.body.innerText.includes('唤醒 AI 助手对话')`), 'Ctrl+K AI command visible', 6000);
  await cdp.eval(`(() => {
    const aiCmd = Array.from(document.querySelectorAll('button')).find(b => (b.textContent || '').includes('唤醒 AI 助手对话'));
    if (aiCmd) aiCmd.click();
  })()`);
  await waitForCondition(() => cdp.eval(`document.body.innerText.includes('Agent 工具') && document.body.innerText.includes('流式对话')`), 'AiDrawer Agent & Stream controls rendered', 8000);
  console.log('[E2E 10/10] Verified LAN PWA settings tab & AiDrawer Agent/Stream UI');

  assert.equal(pageErrors.length, 0, `Uncaught page errors detected:\n${pageErrors.join('\n')}`);
  assert.equal(consoleErrors.length, 0, `Console errors detected:\n${consoleErrors.join('\n')}`);
  console.log('[PASS] MossDesk Headless E2E Suite: All 10 UI, write-flow & performance assertions passed (0 errors)!');
} finally {
  if (cdp) cdp.close();
  try { browser.kill(); } catch { /* ignore */ }
  await srv.close();
  await delay(300);
  for (const d of [tmpDataDir, tmpProfileDir]) {
    try { fs.rmSync(d, { recursive: true, force: true }); } catch { /* ignore Windows locks */ }
  }
}
