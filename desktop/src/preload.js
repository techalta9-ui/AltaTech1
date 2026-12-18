const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('kiosk', {
  onVideo: (cb) => ipcRenderer.on('video', (_e, url) => cb(url)),
  ready: () => ipcRenderer.send('renderer-ready'),
  videoError: () => ipcRenderer.send('video-error')
});
