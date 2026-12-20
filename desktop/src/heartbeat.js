// მოწყობილობის სტატუსის გაგზავნა Firebase Realtime Database-ში (REST, 90 წამში ერთხელ).
// ინტერნეტის არქონისას — ჩუმად გამოტოვება, ფლეერზე გავლენის გარეშე.
const { app, net } = require('electron');
const os = require('os');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const cfg = require('./config');

function deviceId() {
  const file = path.join(app.getPath('userData'), 'device-id');
  try {
    const id = fs.readFileSync(file, 'utf8').trim();
    if (id) return id;
  } catch (_) {}
  const id = `${process.platform === 'win32' ? 'win' : 'linux'}-${crypto.randomBytes(6).toString('hex')}`;
  try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, id); } catch (_) {}
  return id;
}

/**
 * @param {() => {playing: boolean, video: string|null}} getStatus
 */
function startHeartbeat(getStatus) {
  if (!cfg.FIREBASE_URL) return;
  const id = deviceId();
  const platform = process.platform === 'win32' ? 'Windows' : 'Linux';

  const send = async () => {
    try {
      const s = getStatus();
      const body = {
        id,
        name: os.hostname(),
        platform,
        online: true,
        playing: !!s.playing, command:s.command, seconds:s.seconds, loops:s.loops,
        video: s.video || null,
        appVersion: app.getVersion(),
        lastSeen: { '.sv': 'timestamp' }          // სერვერის დრო — მოწყობილობის საათზე დამოუკიდებლად
      };
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 15_000);
      await net.fetch(`${cfg.FIREBASE_URL}/devices/${encodeURIComponent(id)}.json`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: ctrl.signal
      }).catch(() => {});
      clearTimeout(t);
    } catch (_) { /* ჩუმად */ }
  };

  setTimeout(send, 10_000);
  setInterval(send, cfg.HEARTBEAT_SECONDS * 1000);
  return { sendNow: send };
}

module.exports = { startHeartbeat, deviceId };
