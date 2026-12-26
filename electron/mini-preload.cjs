const { contextBridge, ipcRenderer } = require('electron');

const ALLOWED_ACTIONS = new Set(['toggle', 'close']);

contextBridge.exposeInMainWorld('miniFocus', {
  onState: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const handler = (_event, state) => {
      if (state && typeof state === 'object') {
        callback({
          title: state.title !== undefined ? String(state.title) : undefined,
          clock: state.clock !== undefined ? String(state.clock) : undefined,
          running: state.running !== undefined ? Boolean(state.running) : undefined,
        });
      }
    };
    ipcRenderer.on('mini-state', handler);
    return () => ipcRenderer.removeListener('mini-state', handler);
  },
  sendAction: (action) => {
    if (ALLOWED_ACTIONS.has(action)) {
      ipcRenderer.send('mini-cmd', action);
    }
  },
});
