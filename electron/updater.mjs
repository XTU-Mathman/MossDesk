import { app, ipcMain } from 'electron';
import electronUpdaterPkg from 'electron-updater';

const { autoUpdater } = electronUpdaterPkg;

/**
 * Safe electron-updater integration for packaged MossDesk builds (#9.2).
 * In unpackaged/dev runs, gracefully reports `packaged: false` without failing.
 *
 * @param {() => import('electron').BrowserWindow | null} getMainWindow
 */
export function setupAutoUpdater(getMainWindow) {
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;

  const send = (payload) => {
    const win = getMainWindow();
    if (win && !win.isDestroyed()) {
      win.webContents.send('updater:event', payload);
    }
  };

  autoUpdater.on('checking-for-update', () => send({ status: 'checking' }));
  autoUpdater.on('update-available', (info) => send({
    status: 'available',
    version: info?.version || '',
    releaseNotes: typeof info?.releaseNotes === 'string' ? info.releaseNotes : '',
  }));
  autoUpdater.on('update-not-available', (info) => send({
    status: 'up-to-date',
    version: info?.version || app.getVersion(),
  }));
  autoUpdater.on('download-progress', (prog) => send({
    status: 'downloading',
    percent: Math.round(Number(prog?.percent || 0)),
    bytesPerSecond: Number(prog?.bytesPerSecond || 0),
  }));
  autoUpdater.on('update-downloaded', (info) => send({
    status: 'downloaded',
    version: info?.version || '',
  }));
  autoUpdater.on('error', (err) => send({
    status: 'error',
    error: err?.message || '检查更新失败',
  }));

  ipcMain.handle('updater:check', async () => {
    if (!app.isPackaged) {
      return { ok: false, packaged: false, currentVersion: app.getVersion(), message: '开发模式下请通过 GitHub Releases 手动检查更新' };
    }
    try {
      const res = await autoUpdater.checkForUpdates();
      const latest = res?.updateInfo?.version || app.getVersion();
      return {
        ok: true,
        packaged: true,
        currentVersion: app.getVersion(),
        latestVersion: latest,
        hasUpdate: latest !== app.getVersion(),
      };
    } catch (err) {
      return { ok: false, packaged: true, currentVersion: app.getVersion(), error: err?.message || '检查更新失败' };
    }
  });

  ipcMain.handle('updater:download', async () => {
    if (!app.isPackaged) return { ok: false, error: '开发模式不支持安装包自动下载' };
    try {
      await autoUpdater.downloadUpdate();
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err?.message || '下载更新失败' };
    }
  });

  ipcMain.handle('updater:install', () => {
    if (!app.isPackaged) return { ok: false };
    autoUpdater.quitAndInstall(false, true);
    return { ok: true };
  });
}
