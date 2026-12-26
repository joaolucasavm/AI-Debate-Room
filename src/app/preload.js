const { contextBridge, ipcRenderer } = require('electron');

const calls = ['boot', 'status', 'models', 'test', 'saveSettings', 'setKey', 'clearKey', 'acceptGemini', 'pickFolder', 'pickFiles',
  'start', 'open', 'sessions', 'intervene', 'pause', 'stop', 'resume', 'copyVerdict', 'saveVerdict', 'files', 'openResult', 'saveFile', 'saveAllFiles', 'openPrompts', 'restorePrompts'];

contextBridge.exposeInMainWorld('court', {
  ...Object.fromEntries(calls.map((name) => [name, (...args) => ipcRenderer.invoke(`court:${name}`, ...args)])),
  onEvent: (listener) => { ipcRenderer.on('court:event', (_e, event) => listener(event)); },
});
