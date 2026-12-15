import { app, BrowserWindow, ipcMain, dialog, shell, Menu, screen, Notification } from 'electron';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');

let mainWindow = null;
let miniFocusWindow = null;
let serverHandle = null;
let childBackend = null;
let activeDataDir = process.env.MOSSDESK_DATA_DIR || path.join(PROJECT_ROOT, 'data');

// Prevent duplicate desktop instances (bypass lock during isolated smoke tests)
if (process.env.MOSSDESK_SMOKE_FILE) {
  app.setPath('userData', path.join(path.dirname(process.env.MOSSDESK_SMOKE_FILE), 'electron-userdata'));
} else {
  const gotLock = app.requestSingleInstanceLock();
  if (!gotLock) {
    app.quit();
  }
}

async function bootBackend() {
  // Prefer running backend in-process if Electron's Node supports node:sqlite
  try {
    const mod = await import('../server/index.js');
    const handle = await mod.startServer(Number(process.env.MOSSDESK_PORT || 3847));
    serverHandle = handle;
    activeDataDir = handle.dataDir;
    return `http://127.0.0.1:${handle.port}`;
  } catch (err) {
    console.warn('In-process server fallback to Node child process:', err.message);
  }

  // Fallback: spawn system Node silently (windowsHide: true -> zero black console box)
  const port = Number(process.env.MOSSDESK_PORT || 3847);
  childBackend = spawn('node', [path.join(PROJECT_ROOT, 'server', 'index.js')], {
    cwd: PROJECT_ROOT,
    env: { ...process.env, MOSSDESK_PORT: String(port) },
    windowsHide: true,
    stdio: 'ignore',
  });

  const url = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch(`${url}/api/bootstrap`);
      if (r.ok) return url;
    } catch {
      // wait
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  return url;
}

function createWindow(appUrl) {
  Menu.setApplicationMenu(null);

  const workArea = screen.getPrimaryDisplay().workAreaSize;
  const winWidth = Math.min(1420, Math.max(1180, workArea.width - 40));
  const winHeight = Math.min(860, Math.max(740, workArea.height - 24));

  mainWindow = new BrowserWindow({
    title: 'MossDesk · 个人 AI 工作台',
    width: winWidth,
    height: winHeight,
    minWidth: 960,
    minHeight: 680,
    frame: false,
    backgroundColor: '#f6f7f2',
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
      webviewTag: true,
    },
  });

  mainWindow.once('ready-to-show', () => {
    if (!process.env.MOSSDESK_SMOKE_FILE) {
      mainWindow?.show();
    }
  });

  if (process.env.MOSSDESK_SMOKE_FILE) {
    mainWindow.webContents.once('did-finish-load', async () => {
      try {
        await new Promise((r) => setTimeout(r, 2500));
        const info = await mainWindow.webContents.executeJavaScript(`(() => {
          const mainEl = document.getElementById('mossMainCanvas');
          const beforeModal = {
            title: document.title,
            winSize: [window.innerWidth, window.innerHeight],
            clientH: mainEl ? mainEl.clientHeight : 0,
            scrollH: mainEl ? mainEl.scrollHeight : 0,
            zeroScroll: mainEl ? (mainEl.scrollHeight <= mainEl.clientHeight + 2) : false,
            isDesktop: Boolean(window.mossDesktop && window.mossDesktop.isDesktop),
            hasBrand: document.body.innerText.includes('MossDesk'),
            hasDailyNews: document.body.innerText.includes('每日要闻') && document.body.innerText.includes('中国新闻') && document.body.innerText.includes('国际新闻') && document.body.innerText.includes('AI圈新闻'),
            hasOldFocus: document.body.innerText.includes('今日焦点'),
          };
          const expandBtn = Array.from(document.querySelectorAll('button')).find((b) => b.innerText.includes('展开全部'));
          if (expandBtn) expandBtn.click();
          return { ...beforeModal, clickedExpand: Boolean(expandBtn) };
        })()`);
        await new Promise((r) => setTimeout(r, 250));
        const modalOpened = await mainWindow.webContents.executeJavaScript(`document.body.innerText.includes('每日要闻 · 完整推送')`);
        await mainWindow.webContents.executeJavaScript(`(() => {
          const closeBtns = Array.from(document.querySelectorAll('button'));
          window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
          const shelfBtn = closeBtns.find((b) => (b.innerText || '').includes('我的书库') || (b.getAttribute('title') || '').includes('我的书库'));
          if (shelfBtn) shelfBtn.click();
        })()`);
        await new Promise((r) => setTimeout(r, 300));
        const bookshelfRendered = await mainWindow.webContents.executeJavaScript(`document.body.innerText.includes('全部藏书') && document.body.innerText.includes('放入新书')`);
        let readerKatex = null;
        const openedReader = await mainWindow.webContents.executeJavaScript(`(() => {
          const btn = Array.from(document.querySelectorAll('button')).find((b) => b.innerText.trim() === '开始阅读');
          if (btn) { btn.click(); return true; }
          return false;
        })()`);
        if (openedReader) {
          await new Promise((r) => setTimeout(r, 600));
          // Click "加书签" and "笔记/书签" to test real bookmark creation & drawer inside Electron
          await mainWindow.webContents.executeJavaScript(`(() => {
            const bmBtn = Array.from(document.querySelectorAll('button')).find((b) => b.innerText.includes('加书签'));
            if (bmBtn) bmBtn.click();
          })()`);
          await new Promise((r) => setTimeout(r, 350));
          await mainWindow.webContents.executeJavaScript(`(() => {
            const aiBtn = Array.from(document.querySelectorAll('button')).find((b) => b.innerText.includes('问 AI'));
            if (aiBtn) aiBtn.click();
          })()`);
          await new Promise((r) => setTimeout(r, 250));
          readerKatex = await mainWindow.webContents.executeJavaScript(`({
            inlineCount: document.querySelectorAll('.md-reader-prose .katex').length,
            displayCount: document.querySelectorAll('.md-reader-prose .katex-display').length,
            hasToc: document.body.innerText.includes('目录大纲'),
            hasAa: document.body.innerText.includes('Aa'),
            hasAiCompanion: document.body.innerText.includes('AI 伴读') && document.body.innerText.includes('解释这段/公式') && document.body.innerText.includes('书签 (1)'),
            hasPageTurn: document.body.innerText.includes('上一页') && document.body.innerText.includes('下一页'),
          })`);
        }
        fs.writeFileSync(process.env.MOSSDESK_SMOKE_FILE, JSON.stringify({ ok: true, appUrl, info: { ...info, modalOpened, bookshelfRendered, readerKatex } }), 'utf8');
      } catch (err) {
        fs.writeFileSync(process.env.MOSSDESK_SMOKE_FILE, JSON.stringify({ ok: false, error: err.message }), 'utf8');
      } finally {
        app.quit();
      }
    });
  }

  mainWindow.on('maximize', () => {
    mainWindow?.webContents.send('window:maximized-changed', true);
  });
  mainWindow.on('unmaximize', () => {
    mainWindow?.webContents.send('window:maximized-changed', false);
  });

  // Open external links in system browser, keep app navigation inside desktop window
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url) && !url.startsWith(appUrl)) {
      shell.openExternal(url);
      return { action: 'deny' };
    }
    return { action: 'allow' };
  });

  mainWindow.loadURL(appUrl);
}

// --- Native Desktop IPC ---
ipcMain.handle('window:minimize', () => {
  mainWindow?.minimize();
});

ipcMain.handle('window:toggle-maximize', () => {
  if (!mainWindow) return false;
  if (mainWindow.isMaximized()) {
    mainWindow.unmaximize();
    return false;
  }
  mainWindow.maximize();
  return true;
});

ipcMain.handle('window:is-maximized', () => Boolean(mainWindow?.isMaximized()));

ipcMain.handle('window:set-always-on-top', (_event, flag) => {
  if (!mainWindow) return false;
  mainWindow.setAlwaysOnTop(Boolean(flag), 'floating');
  return Boolean(mainWindow.isAlwaysOnTop());
});

ipcMain.handle('window:close', () => {
  mainWindow?.close();
});

ipcMain.handle('dialog:pick-folder', async () => {
  if (!mainWindow) return null;
  const res = await dialog.showOpenDialog(mainWindow, {
    title: '选择网盘/备份同步目录（如 OneDrive、坚果云文件夹）',
    properties: ['openDirectory', 'createDirectory'],
  });
  if (res.canceled || !res.filePaths.length) return null;
  return res.filePaths[0];
});

ipcMain.handle('dialog:pick-course-folder', async () => {
  if (!mainWindow) return null;
  const res = await dialog.showOpenDialog(mainWindow, {
    title: '选择本地课程视频文件夹（零拷贝外链导入，不占双倍硬盘空间）',
    properties: ['openDirectory'],
  });
  if (res.canceled || !res.filePaths.length) return null;
  return res.filePaths[0];
});

ipcMain.handle('shell:open-path', async (_event, targetPath) => {
  const dir = targetPath && fs.existsSync(targetPath) ? targetPath : activeDataDir;
  await shell.openPath(dir);
  return true;
});

ipcMain.handle('shell:reveal-file', async (_event, relPath) => {
  const full = path.resolve(activeDataDir, relPath || '');
  if (fs.existsSync(full)) {
    shell.showItemInFolder(full);
    return true;
  }
  await shell.openPath(activeDataDir);
  return false;
});

ipcMain.handle('shell:open-rel-file', async (_event, relPath) => {
  const full = path.resolve(activeDataDir, relPath || '');
  if (full.startsWith(path.resolve(activeDataDir)) && fs.existsSync(full)) {
    await shell.openPath(full);
    return true;
  }
  return false;
});

ipcMain.handle('desktop:capture-rect', async (_event, rect) => {
  if (!mainWindow || !rect) return '';
  const safeRect = {
    x: Math.max(0, Math.round(Number(rect.x) || 0)),
    y: Math.max(0, Math.round(Number(rect.y) || 0)),
    width: Math.max(16, Math.round(Number(rect.width) || 320)),
    height: Math.max(16, Math.round(Number(rect.height) || 180)),
  };
  const img = await mainWindow.webContents.capturePage(safeRect);
  return img.toDataURL();
});

// Focus Studio (#12 Taskbar Progress + Native Notification, #7 Always-on-Top Mini Widget)
ipcMain.handle('focus:taskbar-progress', (_event, pct) => {
  if (!mainWindow || mainWindow.isDestroyed()) return false;
  const val = typeof pct === 'number' ? pct : -1;
  mainWindow.setProgressBar(val);
  return true;
});

ipcMain.handle('focus:notify', (_event, { title, body }) => {
  try {
    if (Notification.isSupported()) {
      new Notification({ title: title || 'MossDesk 番茄专注', body: body || '专注计时已完成！' }).show();
    }
  } catch { /* ignore */ }
  return true;
});

ipcMain.handle('focus:mini-open', (_event, state = {}) => {
  if (miniFocusWindow && !miniFocusWindow.isDestroyed()) {
    miniFocusWindow.show();
    miniFocusWindow.webContents.send('mini-state', state);
    return true;
  }
  const { workArea } = screen.getPrimaryDisplay();
  miniFocusWindow = new BrowserWindow({
    width: 272,
    height: 92,
    x: workArea.x + workArea.width - 292,
    y: workArea.y + workArea.height - 112,
    frame: false,
    transparent: false,
    alwaysOnTop: true,
    resizable: false,
    skipTaskbar: true,
    backgroundColor: '#131d17',
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
    },
  });
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
    body{margin:0;background:#131d17;color:#edf5ee;font-family:"Segoe UI","PingFang SC",sans-serif;border:1px solid rgba(142,192,124,.35);border-radius:14px;overflow:hidden;user-select:none;-webkit-app-region:drag}
    .wrap{display:flex;align-items:center;justify-content:space-between;padding:12px 14px;height:100%;box-sizing:border-box}
    .title{font-size:11px;color:#9eb5a1;max-width:140px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .clock{font-size:28px;font-weight:700;font-variant-numeric:tabular-nums;line-height:1.1;margin-top:2px}
    .btns{display:flex;gap:6px;-webkit-app-region:no-drag}
    button{border:none;border-radius:8px;padding:6px 10px;font-size:12px;font-weight:600;cursor:pointer}
    .toggle{background:#5e8b49;color:#fff}.close{background:rgba(255,255,255,.1);color:#ccc}
  </style></head><body><div class="wrap">
    <div><div id="t" class="title">${String(state.title || '专注中').replace(/</g, '&lt;')}</div><div id="c" class="clock">${String(state.clock || '25:00')}</div></div>
    <div class="btns"><button id="b" class="toggle">${state.running ? '暂停' : '继续'}</button><button id="x" class="close">×</button></div>
  </div><script>
    const { ipcRenderer } = require('electron');
    ipcRenderer.on('mini-state', (_e, s) => {
      if (s.title !== undefined) document.getElementById('t').textContent = s.title;
      if (s.clock !== undefined) document.getElementById('c').textContent = s.clock;
      if (s.running !== undefined) document.getElementById('b').textContent = s.running ? '暂停' : '继续';
    });
    document.getElementById('b').onclick = () => ipcRenderer.send('mini-cmd', 'toggle');
    document.getElementById('x').onclick = () => ipcRenderer.send('mini-cmd', 'close');
  </script></body></html>`;
  miniFocusWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
  miniFocusWindow.on('closed', () => { miniFocusWindow = null; });
  return true;
});

ipcMain.handle('focus:mini-update', (_event, state) => {
  if (miniFocusWindow && !miniFocusWindow.isDestroyed()) {
    miniFocusWindow.webContents.send('mini-state', state);
  }
  return true;
});

ipcMain.handle('focus:mini-close', () => {
  if (miniFocusWindow && !miniFocusWindow.isDestroyed()) {
    miniFocusWindow.close();
  }
  miniFocusWindow = null;
  return true;
});

ipcMain.on('mini-cmd', (_event, action) => {
  if (action === 'close' && miniFocusWindow && !miniFocusWindow.isDestroyed()) {
    miniFocusWindow.close();
    miniFocusWindow = null;
  }
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('focus:mini-action', action);
  }
});

// Keep embedded course <webview> navigation & popups inside the app instead of jumping to system browser
app.on('web-contents-created', (_event, contents) => {
  if (contents.getType() === 'webview') {
    contents.setWindowOpenHandler(({ url }) => {
      if (/^https?:\/\//i.test(url)) {
        contents.loadURL(url).catch(() => {});
      }
      return { action: 'deny' };
    });
    contents.on('enter-html-full-screen', () => {
      mainWindow?.setFullScreen(true);
    });
    contents.on('leave-html-full-screen', () => {
      if (mainWindow?.isFullScreen()) mainWindow.setFullScreen(false);
    });
  }
});

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

app.whenReady().then(async () => {
  const appUrl = await bootBackend();
  createWindow(appUrl);
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('will-quit', async () => {
  if (serverHandle) {
    try { await serverHandle.close(); } catch { /* ignore */ }
  }
  if (childBackend) {
    try { childBackend.kill(); } catch { /* ignore */ }
  }
});
