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
  captureRect: (rect) => ipcRenderer.invoke('desktop:capture-rect', rect),
});
