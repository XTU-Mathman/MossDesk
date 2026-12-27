const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('mossDesktop', {
  isDesktop: true,
  minimize: () => ipcRenderer.invoke('window:minimize'),
  toggleMaximize: () => ipcRenderer.invoke('window:toggle-maximize'),
  close: () => ipcRenderer.invoke('window:close'),
  isMaximized: () => ipcRenderer.invoke('window:is-maximized'),
  setAlwaysOnTop: (flag) => ipcRenderer.invoke('window:set-always-on-top', flag),
  onMaximizeChange: (callback) => {
    const handler = (_event, val) => callback(val);
    ipcRenderer.on('window:maximized-changed', handler);
    return () => ipcRenderer.removeListener('window:maximized-changed', handler);
  },
  pickFolder: () => ipcRenderer.invoke('dialog:pick-folder'),
  pickCourseFolder: () => ipcRenderer.invoke('dialog:pick-course-folder'),
  openPath: (targetPath) => ipcRenderer.invoke('shell:open-path', targetPath),
  revealInFolder: (relPath) => ipcRenderer.invoke('shell:reveal-file', relPath),
  openRelFile: (relPath) => ipcRenderer.invoke('shell:open-rel-file', relPath),
  captureRect: (rect) => ipcRenderer.invoke('desktop:capture-rect', rect),
  setTaskbarProgress: (pct) => ipcRenderer.invoke('focus:taskbar-progress', pct),
  notifyDesktop: (title, body) => ipcRenderer.invoke('focus:notify', { title, body }),
  notify: (title, body) => ipcRenderer.invoke('focus:notify', { title, body }),
  openMiniFocus: (state) => ipcRenderer.invoke('focus:mini-open', state),
  updateMiniFocus: (state) => ipcRenderer.invoke('focus:mini-update', state),
  closeMiniFocus: () => ipcRenderer.invoke('focus:mini-close'),
  onMiniFocusAction: (callback) => {
    const handler = (_event, action) => callback(action);
    ipcRenderer.on('focus:mini-action', handler);
    return () => ipcRenderer.removeListener('focus:mini-action', handler);
  },
  checkForUpdate: () => ipcRenderer.invoke('updater:check'),
  downloadUpdate: () => ipcRenderer.invoke('updater:download'),
  installUpdate: () => ipcRenderer.invoke('updater:install'),
  onUpdaterEvent: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('updater:event', handler);
    return () => ipcRenderer.removeListener('updater:event', handler);
  },
});
