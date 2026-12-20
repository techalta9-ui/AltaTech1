// smartclickhub Admin — Windows (Electron). UI: web/index.html (იგივე, რაც Android Admin-ში)
const { app, BrowserWindow, shell } = require('electron');
const path = require('path');
// Keep existing device identity, sessions and cached content after the rename.
for (const previous of ['AltaKiosk Admin','SmartClick Admin']) {
  const folder = path.join(app.getPath('appData'), previous);
  if (require('fs').existsSync(folder)) {
    app.setPath('userData', folder);
    break;
  }
}

if (!app.requestSingleInstanceLock()) app.quit();

function createWindow() {
  const win = new BrowserWindow({
    width: 1000,
    height: 760,
    minWidth: 380,
    minHeight: 500,
    backgroundColor: '#0b1220',
    autoHideMenuBar: true,
    title: 'smartclickhub Admin',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // GitHub-ისა და Firebase-ის API-ები ლოკალური ფაილიდან (CORS-ის გარეშე).
      // ფანჯარა მხოლოდ ჩვენს ლოკალურ web/index.html-ს ტვირთავს — სხვა გვერდზე გადასვლა აკრძალულია.
      webSecurity: false
    }
  });
  win.setMenu(null);
  win.loadFile(path.join(__dirname, 'web', 'index.html'), { query: { version: app.getVersion() } });
  win.webContents.on('will-navigate', (e, url) => { e.preventDefault(); if (/^https:/.test(url)) shell.openExternal(url); });
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
}

app.on('second-instance', () => { const w = BrowserWindow.getAllWindows()[0]; if (w) { w.restore(); w.focus(); } });
app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());
