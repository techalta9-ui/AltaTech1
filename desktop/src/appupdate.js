// აპლიკაციის ჩუმი ონლაინ განახლება (electron-updater).
// წყარო: GitHub Release "app-latest" (prerelease — რომ ვიდეოს "Latest" Release-ს არ შეეხოს).
// Windows (.exe / NSIS) და Linux (.AppImage). .deb-ით დაყენებული ვერსია ავტომატურად არ ახლდება.
const { app } = require('electron');

let started = false;

/**
 * @param {object} opts
 * @param {() => void} opts.beforeInstall  — კიოსკის ბლოკის მოხსნა, რომ ინსტალატორმა აპი დახუროს
 * @param {(msg: string) => void} [opts.log]
 */
function startAppUpdates({ beforeInstall, log = () => {} }) {
  if (started || !app.isPackaged) return;
  if (process.platform === 'linux' && !process.env.APPIMAGE) return; // .deb — არ ახლდება
  started = true;

  let autoUpdater;
  try {
    ({ autoUpdater } = require('electron-updater'));
  } catch (e) {
    log(`electron-updater unavailable: ${e.message}`);
    return;
  }

  autoUpdater.autoDownload = true;              // ფონურად, დათანხმების გარეშე
  autoUpdater.autoInstallOnAppQuit = false;     // ვაყენებთ თავად, ჩამოტვირთვისთანავე
  autoUpdater.allowPrerelease = true;
  autoUpdater.logger = null;

  autoUpdater.on('error', (e) => log(`update error: ${e && e.message}`));          // ინტერნეტის არქონა — ჩუმად
  autoUpdater.on('update-available', (i) => log(`update available: ${i.version}`));
  autoUpdater.on('update-downloaded', (i) => {
    log(`update downloaded: ${i.version} — installing`);
    try { beforeInstall(); } catch (_) {}
    // isSilent=true, isForceRunAfter=true → ინსტალაციის შემდეგ აპი თავად ეშვება და რეკლამა გრძელდება
    setTimeout(() => autoUpdater.quitAndInstall(true, true), 500);
  });

  const check = () => autoUpdater.checkForUpdates().catch((e) => log(`check failed: ${e && e.message}`));
  setTimeout(check, 60_000);                    // გაშვებიდან 1 წუთში
  setInterval(check, 60 * 60_000);              // შემდეგ — საათში ერთხელ
  return { checkNow: check };
}

module.exports = { startAppUpdates };
