// smartclickhub — Electron მთავარი პროცესი (Windows / Linux)
const { app, BrowserWindow, globalShortcut, powerSaveBlocker, powerMonitor, ipcMain, screen } = require('electron');
const path = require('path');
// Keep existing device identity, sessions and cached content after the rename.
for (const previous of ['AltaKiosk','SmartClick']) {
  const folder = path.join(app.getPath('appData'), previous);
  if (require('fs').existsSync(folder)) {
    app.setPath('userData', folder);
    break;
  }
}
const fs = require('fs');
const { spawn } = require('child_process');
const { pathToFileURL } = require('url');
const cfg = require('./config');
const updater = require('./updater');
const combo = require('./combo');
const { startAppUpdates } = require('./appupdate');
const { startHeartbeat } = require('./heartbeat');
const { startSchedule } = require('./schedule');

const DEV = process.env.KIOSK_DEV === '1';            // npm run dev — ბლოკის გარეშე, სატესტოდ
const IS_WIN = process.platform === 'win32';
const IS_LINUX = process.platform === 'linux';

let mainWindow = null;
let allowQuit = false;           // true მხოლოდ საიდუმლო კომბინაციის შემდეგ
let currentVideoUrl = null;
let exitCombo = combo.parse(cfg.DEFAULT_EXIT_COMBO);
const updateCombo = combo.parse(cfg.UPDATE_COMBO);   // Ctrl+Shift+Alt+U — ქლაუდის ხელით შემოწმება
let checking = false;
let videoPlaying = false;            // renderer-ი გვატყობინებს (Heartbeat-ისთვის)
let winHook = null;
let checkTimer = null;
let checkIntervalMs = cfg.CHECK_INTERVAL_MINUTES * 60_000;

const unpacked = (p) => p.replace(`app.asar${path.sep}`, `app.asar.unpacked${path.sep}`);
const exitFlagPath = () => path.join(app.getPath('userData'), 'exit.flag');

// ---------- ერთი ასლი ----------
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => bringToFront());
}

// GPU/ავტოპლეის პარამეტრები ფლეერისთვის
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('disable-pinch');
app.commandLine.appendSwitch('overscroll-history-navigation', '0');

// ---------- ფანჯარა ----------
function createWindow() {
  const { bounds } = screen.getPrimaryDisplay();
  mainWindow = new BrowserWindow({
    x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height,
    backgroundColor: '#000000',
    show: false,
    frame: false,
    kiosk: !DEV,
    fullscreen: !DEV,
    alwaysOnTop: !DEV,
    skipTaskbar: !DEV,
    resizable: DEV,
    movable: DEV,
    minimizable: false,
    maximizable: false,
    closable: DEV,
    focusable: true,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      devTools: DEV,
      spellcheck: false,
      backgroundThrottling: false
    }
  });

  if (!DEV) mainWindow.setAlwaysOnTop(true, 'screen-saver');
  mainWindow.setMenu(null);
  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    bringToFront();
    if (currentVideoUrl) mainWindow.webContents.send('video', currentVideoUrl);
  });
  mainWindow.webContents.on('did-finish-load', () => {
    if (currentVideoUrl) mainWindow.webContents.send('video', currentVideoUrl);
  });

  // ყველა კლავიში იბლოკება ფანჯრის შიგნით, გარდა საიდუმლო კომბინაციისა
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && combo.matchesInput(exitCombo, input)) {
      event.preventDefault();
      secretExit();
      return;
    }
    if (input.type === 'keyDown' && combo.matchesInput(updateCombo, input)) {
      event.preventDefault();
      manualCheck();
      return;
    }
    if (!DEV) event.preventDefault();
  });

  // ნავიგაციის / ახალი ფანჯრების აკრძალვა
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (e) => e.preventDefault());
  mainWindow.webContents.on('context-menu', (e) => e.preventDefault());

  // Linux (და Windows): ფოკუსის დაბრუნების ლუპი
  mainWindow.on('blur', () => { if (!DEV && !allowQuit) setImmediate(bringToFront); });
  mainWindow.on('minimize', () => { if (!DEV) mainWindow.restore(); });
  mainWindow.on('leave-full-screen', () => { if (!DEV) mainWindow.setFullScreen(true); });

  // Watchdog (შიდა): დახურვის მცდელობა იბლოკება; თუ მაინც დაიხურა — თავიდან იხსნება
  mainWindow.on('close', (e) => { if (!allowQuit && !DEV) e.preventDefault(); });
  mainWindow.on('closed', () => {
    mainWindow = null;
    if (!allowQuit) setTimeout(createWindow, 300);
  });
  mainWindow.webContents.on('render-process-gone', () => {
    if (!allowQuit) setTimeout(() => mainWindow && mainWindow.reload(), 500);
  });
  mainWindow.on('unresponsive', () => { if (!allowQuit) mainWindow.reload(); });

  // სისტემის გამორთვა/რესტარტი არ უნდა შეფერხდეს
  mainWindow.on('session-end', allowSystemShutdown);
}

function allowSystemShutdown() {
  allowQuit = true;
  try { fs.writeFileSync(exitFlagPath(), 'shutdown'); } catch (_) {}
  stopWinHook();
}

function bringToFront() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  if (!DEV) {
    mainWindow.setAlwaysOnTop(true, 'screen-saver');
    if (!mainWindow.isFullScreen()) mainWindow.setFullScreen(true);
    mainWindow.setKiosk(true);
  }
  mainWindow.show();
  mainWindow.moveTop();
  mainWindow.focus();
  mainWindow.webContents.focus();
}

// ---------- სისტემური ღილაკები ----------
// globalShortcut-ით ვყლაპავთ იმას, რისი დარეგისტრირებაც OS-ს შეუძლია.
// (Windows-ზე Win/Alt+Tab/Ctrl+Shift+Esc-ს ჭერს Low-Level Hook — იხ. win/kiosk-hook.ps1)
const SWALLOW = [
  'Alt+Tab', 'Alt+Shift+Tab', 'Alt+Escape', 'Alt+F4', 'Super+Tab', 'Super+D', 'Super+E', 'Super+L',
  'Super+R', 'Super+A', 'Super+S', 'Super+Space', 'Control+Escape', 'Control+Shift+Escape',
  'Control+W', 'Control+Q', 'Control+R', 'Control+Shift+R', 'Control+Shift+I', 'Control+Alt+T',
  'Escape', 'F11', 'F5', 'F12', 'Space', 'Super+Up', 'Super+Down', 'Super+Left', 'Super+Right'
];

function registerShortcuts() {
  globalShortcut.unregisterAll();
  // საიდუმლო კომბინაცია მუშაობს მაშინაც, თუ ფანჯარას ფოკუსი წაერთვა
  try { globalShortcut.register(exitCombo.accelerator, secretExit); } catch (_) {}
  if (updateCombo.accelerator !== exitCombo.accelerator) {
    try { globalShortcut.register(updateCombo.accelerator, manualCheck); } catch (_) {}
  }
  if (DEV) return;
  for (const acc of SWALLOW) {
    if (acc === exitCombo.accelerator || acc === updateCombo.accelerator) continue;
    try { globalShortcut.register(acc, () => bringToFront()); } catch (_) { /* ზოგიერთს OS არ გვაძლევს */ }
  }
}

// ---------- Windows: Low-Level Keyboard Hook + Taskbar-ის დამალვა ----------
function startWinHook() {
  if (!IS_WIN || DEV) return;
  stopWinHook();
  const script = unpacked(path.join(__dirname, 'win', 'kiosk-hook.ps1'));
  const args = [
    '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden',
    '-File', script,
    '-ParentPid', String(process.pid),
    '-ComboCtrl', exitCombo.ctrl ? '1' : '0',
    '-ComboShift', exitCombo.shift ? '1' : '0',
    '-ComboAlt', exitCombo.alt ? '1' : '0',
    '-ComboVk', String(exitCombo.vk),
    '-UpdCtrl', updateCombo.ctrl ? '1' : '0',
    '-UpdShift', updateCombo.shift ? '1' : '0',
    '-UpdAlt', updateCombo.alt ? '1' : '0',
    '-UpdVk', String(updateCombo.vk)
  ];
  winHook = spawn('powershell.exe', args, { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
  winHook.stdout.on('data', (buf) => {
    const s = buf.toString();
    if (s.includes('EXIT')) secretExit();
    else if (s.includes('CHECK')) manualCheck();
  });
  winHook.stderr.on('data', (b) => console.error('[hook]', b.toString()));
  winHook.on('exit', () => {
    winHook = null;
    if (!allowQuit) setTimeout(startWinHook, 1000); // hook-ის watchdog
  });
}

function stopWinHook() {
  if (!winHook) return;
  const p = winHook;
  winHook = null;
  try { p.stdin.write('QUIT\n'); } catch (_) {}   // hook თავად აღადგენს Taskbar-ს
  setTimeout(() => { try { p.kill(); } catch (_) {} }, 1500);
}

function restoreTaskbarSync() {
  if (!IS_WIN) return;
  try {
    require('child_process').spawnSync('powershell.exe', [
      '-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden',
      '-File', unpacked(path.join(__dirname, 'win', 'restore-taskbar.ps1'))
    ], { windowsHide: true, timeout: 8000 });
  } catch (_) {}
}

// ---------- გარე Watchdog (პროცესის ძალით გათიშვის შემთხვევაში) ----------
function startExternalWatchdog() {
  if (DEV) return;
  const script = unpacked(path.join(__dirname, 'watchdog.js'));
  const relaunchExe = process.env.APPIMAGE || process.execPath;
  const relaunchArgs = app.isPackaged ? [] : [path.resolve(__dirname, '..')];
  const child = spawn(process.execPath, [
    script,
    String(process.pid),
    exitFlagPath(),
    relaunchExe,
    JSON.stringify(relaunchArgs)
  ], {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }
  });
  child.unref();
}

// ---------- საიდუმლო გასასვლელი ----------
function secretExit() {
  if (allowQuit) return;
  allowQuit = true;
  try { fs.writeFileSync(exitFlagPath(), String(Date.now())); } catch (_) {}
  globalShortcut.unregisterAll();
  stopWinHook();
  restoreTaskbarSync();
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setKiosk(false);
    mainWindow.setAlwaysOnTop(false);
    mainWindow.setClosable(true);
    mainWindow.destroy();
  }
  setTimeout(() => app.exit(0), 300);
}

// ---------- აპის განახლების დაყენებამდე ----------
// ინსტალატორმა აპი უნდა დახუროს: ბლოკს ვხსნით, watchdog-ს ვაჩერებთ (exit.flag);
// NSIS / AppImage ინსტალაციის შემდეგ აპს თავად უშვებს და რეკლამა ეგრევე გრძელდება.
function prepareForUpdate() {
  allowQuit = true;
  try { fs.writeFileSync(exitFlagPath(), 'update'); } catch (_) {}
  globalShortcut.unregisterAll();
  stopWinHook();
}

// ---------- ავტო-გაშვება სისტემის ჩართვისას ----------
function setupAutostart() {
  if (!app.isPackaged || DEV) return;
  if (IS_WIN) {
    app.setLoginItemSettings({ openAtLogin: true, path: process.execPath });
  } else if (IS_LINUX) {
    try {
      const dir = path.join(app.getPath('home'), '.config', 'autostart');
      fs.mkdirSync(dir, { recursive: true });
      const exe = process.env.APPIMAGE || process.execPath;
      fs.writeFileSync(path.join(dir, 'altakiosk.desktop'),
        `[Desktop Entry]\nType=Application\nName=smartclickhub\nExec="${exe}"\nX-GNOME-Autostart-enabled=true\nX-GNOME-Autostart-Delay=3\nNoDisplay=false\n`);
    } catch (e) { console.error('autostart', e); }
  }
}

// ---------- ვიდეოს განახლება ქლაუდიდან ----------
function showVideo(filePath) {
  // ?v= — რომ <video> ახალ ფაილზე აუცილებლად გადაერთოს
  currentVideoUrl = `${pathToFileURL(filePath).href}?v=${fs.statSync(filePath).mtimeMs}`;
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('video', currentVideoUrl);
}

function scheduleCheck(ms) {
  clearTimeout(checkTimer);
  checkTimer = setTimeout(runCheck, ms);
}

function notify(text) {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('status', text);
}

// Ctrl+Shift+Alt+U — დაუყოვნებლივ შემოწმება
function manualCheck() {
  if (allowQuit) return;
  notify('ქლაუდის შემოწმება…');
  clearTimeout(checkTimer);
  runCheck(true);
}

async function runCheck(manual = false) {
  if (checking) return;
  checking = true;
  try {
    const { state, remote, changed } = await updater.checkOnce();
    if (changed || !currentVideoUrl) showVideo(state.file);
    if (manual) notify(changed ? 'ახალი ვიდეო ჩაიტვირთა ✓' : 'ვიდეო უკვე ბოლო ვერსიაა ✓');

    if (remote.exitCombo) {
      const parsed = combo.parse(remote.exitCombo);
      if (parsed && parsed.accelerator !== exitCombo.accelerator) {
        exitCombo = parsed;
        registerShortcuts();
        startWinHook();
      }
    }
    if (remote.checkIntervalMinutes) checkIntervalMs = Math.max(1, remote.checkIntervalMinutes) * 60_000;
    scheduleCheck(checkIntervalMs);
  } catch (e) {
    console.error('[update]', e.message);
    if (manual) notify('ქლაუდთან კავშირი ვერ დამყარდა');
    // ვიდეო ჯერ არ გვაქვს → ხშირად ვცდით; თუ გვაქვს → ჩვეულებრივ ინტერვალში
    scheduleCheck(currentVideoUrl ? checkIntervalMs : 30_000);
  } finally {
    checking = false;
  }
}

// ---------- გაშვება ----------
app.whenReady().then(() => {
  try { fs.rmSync(exitFlagPath(), { force: true }); } catch (_) {}

  if (DEV) powerSaveBlocker.start('prevent-display-sleep');
  powerMonitor.on('shutdown', allowSystemShutdown);
  const local = updater.readState();
  if (local) currentVideoUrl = `${pathToFileURL(local.file).href}?v=${fs.statSync(local.file).mtimeMs}`;

  createWindow();
  registerShortcuts();
  startWinHook();
  startExternalWatchdog();
  setupAutostart();

  // Linux-ზე (და სარეზერვოდ Windows-ზეც) — ფოკუსის პერიოდული დაბრუნება
  if (!DEV) setInterval(() => {
    if (!allowQuit && mainWindow && !mainWindow.isDestroyed() && !mainWindow.isFocused()) bringToFront();
  }, 1000);

  runCheck();

  // აპის ონლაინ განახლება + სტატუსი Firebase-ში
  if (!DEV) startAppUpdates({ beforeInstall: prepareForUpdate, log: (m) => console.log('[app-update]', m) });
  let command=0, heartbeat;
  const statsFile=path.join(app.getPath('userData'),'plays.json');
  let stats={seconds:0,loops:0};
  try { stats=JSON.parse(fs.readFileSync(statsFile,'utf8')); } catch {}
  setInterval(()=>{
    if (!sleeping && videoPlaying) stats.seconds++;
  },1000);
  function persist(){try{fs.writeFileSync(statsFile,JSON.stringify(stats));}catch{}}
  setInterval(persist,15000);
  app.on('will-quit',persist);
  ipcMain.on('cycle',()=>{ if (!sleeping) stats.loops++; });
  ipcMain.on('frame',(_e,jpeg)=>{
    if(sleeping || typeof jpeg!=='string' || jpeg.length>60000 || !/^[a-zA-Z0-9+/=]+$/.test(jpeg))return;
    require('electron').net.fetch(cfg.FIREBASE_URL+'/frames/'+encodeURIComponent(require('./heartbeat').deviceId())+'.json',{
      method:'PUT',body:JSON.stringify({at:{'.sv':'timestamp'},jpeg}),signal:AbortSignal.timeout(8000)
    }).catch(()=>{});
  });
  if (!DEV) startSchedule((sleep,stamp) => {
    command=stamp;
    setTimeout(()=>heartbeat?.sendNow(),500);
    sleeping = sleep;
    if (blocker != null) powerSaveBlocker.stop(blocker);
    blocker = powerSaveBlocker.start(sleep ? 'prevent-app-suspension' : 'prevent-display-sleep');
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('sleep', sleep);
    if (!sleep && !allowQuit) bringToFront();
  });
  heartbeat=startHeartbeat(() => {
    const st = updater.readState();
    let video = null;
    try { if (st) video = decodeURIComponent(new URL(st.videoUrl).pathname.split('/').pop()); } catch (_) {}
    return { ...stats, command, playing: !sleeping && videoPlaying && !!mainWindow && !mainWindow.isDestroyed(), video };
  });
});

let sleeping = false, blocker;
ipcMain.on('renderer-ready', () => {
  mainWindow?.webContents.send('sleep', sleeping);
  if (currentVideoUrl) mainWindow?.webContents.send('video', currentVideoUrl); });
ipcMain.on('video-error', () => { videoPlaying = false; scheduleCheck(5_000); });
ipcMain.on('playing', (_e, v) => { videoPlaying = !!v; });

app.on('window-all-closed', () => {
  if (allowQuit) app.exit(0);
  else if (!mainWindow) createWindow();
});
app.on('before-quit', (e) => { if (!allowQuit && !DEV) e.preventDefault(); });
app.on('will-quit', () => { globalShortcut.unregisterAll(); });
