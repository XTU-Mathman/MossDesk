import { app, BrowserWindow, ipcMain, dialog, shell, Menu, screen, Notification, Tray, nativeImage, safeStorage } from 'electron';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setupAutoUpdater } from './updater.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');

let mainWindow = null;
let splashWindow = null;
let tray = null;
let isQuitting = false;
let miniFocusWindow = null;
let serverHandle = null;
let childBackend = null;
let activeDataDir = process.env.MOSSDESK_DATA_DIR
  || (app.isPackaged ? path.join(app.getPath('userData'), 'data') : path.join(PROJECT_ROOT, 'data'));
if (!process.env.MOSSDESK_DATA_DIR && app.isPackaged) {
  process.env.MOSSDESK_DATA_DIR = activeDataDir;
}
const APP_ICON_PATH = app.isPackaged
  ? path.join(process.resourcesPath, 'app.asar.unpacked', 'build', 'icon.png')
  : path.join(PROJECT_ROOT, 'build', 'icon.png');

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
    const secretsMod = await import('../server/secrets.js');
    secretsMod.registerSecretBackend({
      label: 'electron-safeStorage',
      isAvailable: () => {
        try { return Boolean(safeStorage?.isEncryptionAvailable?.()); } catch { return false; }
      },
      encrypt: (plain) => safeStorage.encryptString(String(plain)).toString('base64'),
      decrypt: (cipherBase64) => safeStorage.decryptString(Buffer.from(String(cipherBase64), 'base64')),
    });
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

function createSplashWindow() {
  if (process.env.MOSSDESK_SMOKE_FILE) return;
  splashWindow = new BrowserWindow({
    width: 340,
    height: 220,
    frame: false,
    transparent: false,
    resizable: false,
    alwaysOnTop: true,
    backgroundColor: '#f6f7f2',
    icon: fs.existsSync(APP_ICON_PATH) ? APP_ICON_PATH : undefined,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline';"><style>
    body{margin:0;height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;
      background:linear-gradient(135deg,#eef4e6 0%,#f8faf5 55%,#e6f0df 100%);
      font-family:"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;color:#2c3629;user-select:none;}
    .logo{width:54px;height:54px;border-radius:16px;background:linear-gradient(145deg,#5e8b49,#3e6a30);
      display:flex;align-items:center;justify-content:center;color:#fff;font-size:26px;font-weight:800;
      box-shadow:0 10px 24px -6px rgba(62,106,48,.45);}
    .title{font-size:17px;font-weight:700;letter-spacing:-.02em;}
    .sub{font-size:11px;color:#6c7968;}
    .bar{width:140px;height:4px;border-radius:99px;background:#dce6d4;overflow:hidden;margin-top:4px;}
    .fill{width:45%;height:100%;border-radius:99px;background:#5e8b49;animation:slide 1.1s ease-in-out infinite;}
    @keyframes slide{0%{transform:translateX(-100%)}100%{transform:translateX(260%)}}
  </style></head><body>
    <div class="logo">M</div>
    <div class="title">MossDesk</div>
    <div class="sub">正在唤醒本地个人 AI 工作台...</div>
    <div class="bar"><div class="fill"></div></div>
  </body></html>`;
  splashWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
}

function setupSystemTray() {
  if (process.env.MOSSDESK_SMOKE_FILE || tray) return;
  try {
    const img = fs.existsSync(APP_ICON_PATH)
      ? nativeImage.createFromPath(APP_ICON_PATH).resize({ width: 16, height: 16 })
      : nativeImage.createEmpty();
    tray = new Tray(img);
    tray.setToolTip('MossDesk · 个人 AI 工作台');
    const contextMenu = Menu.buildFromTemplate([
      {
        label: '显示 MossDesk 主窗口',
        click: () => {
          if (mainWindow) {
            mainWindow.show();
            if (mainWindow.isMinimized()) mainWindow.restore();
            mainWindow.focus();
          }
        },
      },
      {
        label: '最小化到托盘',
        click: () => mainWindow?.hide(),
      },
      { type: 'separator' },
      {
        label: '彻底退出 MossDesk',
        click: () => {
          isQuitting = true;
          app.quit();
        },
      },
    ]);
    tray.setContextMenu(contextMenu);
    tray.on('click', () => {
      if (!mainWindow) return;
      if (mainWindow.isVisible()) mainWindow.focus();
      else mainWindow.show();
    });
  } catch {
    // ignore tray setup error on unsupported environments
  }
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
    roundedCorners: true,
    icon: fs.existsSync(APP_ICON_PATH) ? APP_ICON_PATH : undefined,
    backgroundColor: '#f6f7f2',
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      webviewTag: true,
    },
  });

  // #29 Windows 11 native Mica translucency (safe fallback on older OS)
  if (process.platform === 'win32' && typeof mainWindow.setBackgroundMaterial === 'function') {
    try { mainWindow.setBackgroundMaterial('mica'); } catch { /* ignore */ }
  }

  mainWindow.once('ready-to-show', () => {
    if (splashWindow && !splashWindow.isDestroyed()) {
      splashWindow.close();
      splashWindow = null;
    }
    if (!process.env.MOSSDESK_SMOKE_FILE) {
      mainWindow?.show();
    }
  });

  // #2 Close-to-Tray (keep Pomodoro & reminders running in background)
  mainWindow.on('close', (e) => {
    if (!isQuitting && !process.env.MOSSDESK_SMOKE_FILE && tray) {
      e.preventDefault();
      mainWindow.hide();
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

  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (url.startsWith(appUrl) || url.startsWith('about:') || url.startsWith('blob:')) return;
    if (/^https?:\/\//i.test(url)) {
      event.preventDefault();
      shell.openExternal(url);
    }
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
  const base = path.resolve(activeDataDir);
  const full = path.resolve(base, relPath || '');
  if ((full.startsWith(base + path.sep) || full === base) && fs.existsSync(full)) {
    shell.showItemInFolder(full);
    return true;
  }
  await shell.openPath(base);
  return false;
});

ipcMain.handle('shell:open-rel-file', async (_event, relPath) => {
  const base = path.resolve(activeDataDir);
  const full = path.resolve(base, relPath || '');
  if (full.startsWith(base + path.sep) && fs.existsSync(full)) {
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
      preload: path.join(__dirname, 'mini-preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
  });
  const escHtml = (s) => String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline';"><style>
    body{margin:0;background:#131d17;color:#edf5ee;font-family:"Segoe UI","PingFang SC",sans-serif;border:1px solid rgba(142,192,124,.35);border-radius:14px;overflow:hidden;user-select:none;-webkit-app-region:drag}
    .wrap{display:flex;align-items:center;justify-content:space-between;padding:12px 14px;height:100%;box-sizing:border-box}
    .title{font-size:11px;color:#9eb5a1;max-width:140px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .clock{font-size:28px;font-weight:700;font-variant-numeric:tabular-nums;line-height:1.1;margin-top:2px}
    .btns{display:flex;gap:6px;-webkit-app-region:no-drag}
    button{border:none;border-radius:8px;padding:6px 10px;font-size:12px;font-weight:600;cursor:pointer}
    .toggle{background:#5e8b49;color:#fff}.close{background:rgba(255,255,255,.1);color:#ccc}
  </style></head><body><div class="wrap">
    <div><div id="t" class="title">${escHtml(state.title || '专注中')}</div><div id="c" class="clock">${escHtml(state.clock || '25:00')}</div></div>
    <div class="btns"><button id="b" class="toggle">${state.running ? '暂停' : '继续'}</button><button id="x" class="close">×</button></div>
  </div><script>
    window.miniFocus?.onState((s) => {
      if (s.title !== undefined) document.getElementById('t').textContent = s.title;
      if (s.clock !== undefined) document.getElementById('c').textContent = s.clock;
      if (s.running !== undefined) document.getElementById('b').textContent = s.running ? '暂停' : '继续';
    });
    document.getElementById('b').onclick = () => window.miniFocus?.sendAction('toggle');
    document.getElementById('x').onclick = () => window.miniFocus?.sendAction('close');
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
  if (action !== 'toggle' && action !== 'close') return;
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
  createSplashWindow();
  const appUrl = await bootBackend();
  setupSystemTray();
  createWindow(appUrl);
  setupAutoUpdater(() => mainWindow);
});

app.on('before-quit', () => {
  isQuitting = true;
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
