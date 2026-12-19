const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('kiosk', {
  onVideo: (cb) => ipcRenderer.on('video', (_e, url) => cb(url)),
  onStatus: (cb) => ipcRenderer.on('status', (_e, text) => cb(text)),
  ready: () => ipcRenderer.send('renderer-ready'),
  videoError: () => ipcRenderer.send('video-error'),
  playing: (v) => ipcRenderer.send('playing', !!v)
});
