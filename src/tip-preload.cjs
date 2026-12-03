// The tip window can only show its text and say "open the list" or "close" — nothing else of NurimAI is reachable from it.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('tip', {
  onShow: callback => { ipcRenderer.on('tip', (_event, data) => callback(data)); },
  open: () => ipcRenderer.send('tip-open'),
  close: () => ipcRenderer.send('tip-close'),
  size: height => ipcRenderer.send('tip-size', Number(height) || 0)
});
