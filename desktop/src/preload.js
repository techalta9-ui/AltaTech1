const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('kiosk', {
  onSleep: (cb) => ipcRenderer.on("sleep", (_e, value) => cb(value)),
  onVideo: (cb) => ipcRenderer.on('video', (_e, url) => cb(url)),
  onStatus: (cb) => ipcRenderer.on('status', (_e, text) => cb(text)),
  cycle:()=>ipcRenderer.send('cycle'),
  frame:jpeg=>ipcRenderer.send('frame',jpeg),
  ready: () => ipcRenderer.send('renderer-ready'),
  videoError: () => ipcRenderer.send('video-error'),
  playing: (v) => ipcRenderer.send('playing', !!v)
});
