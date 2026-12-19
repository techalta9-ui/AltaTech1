// სამუშაო გრაფიკი: 22:00-ზე (საქართველოს დროით, Asia/Tbilisi = UTC+4) კომპიუტერის სრული გათიშვა.
// დრო მოწყობილობის საათიდან არ აიღება — სერვერის HTTP `Date` ჰედერით ვასწორებთ.
// გათიშვა ხდება მხოლოდ მაშინ, როცა აპი 22:00-ის გადაკვეთას "ხედავს" (მუშაობდა 22:00-მდე):
// თუ კომპიუტერს 22:00-ის შემდეგ ხელით ჩართავენ, ის მაშინვე აღარ გაითიშება.
const { net } = require('electron');
const { execFile } = require('child_process');

const TBILISI_OFFSET_MS = 4 * 3_600_000;
const DAY_MS = 24 * 3_600_000;

let offsetMs = 0;              // სერვერის დრო − მოწყობილობის დრო
let anchor = null;             // { server, mono } — მოწყობილობის საათის ცვლილებისგან დამოუკიდებლად

async function syncTime() {
  try {
    const t0 = performance.now();
    const res = await net.fetch('https://github.com/', { method: 'HEAD', redirect: 'manual', cache: 'no-store' });
    const t1 = performance.now();
    const d = Date.parse(res.headers.get('date'));
    if (!Number.isFinite(d)) return;
    const server = d + (t1 - t0) / 2;
    anchor = { server, mono: t1 };
    offsetMs = server - Date.now();
  } catch (_) { /* ინტერნეტი არ არის — ბოლო ცნობილი */ }
}

function nowUtc() {
  if (anchor) return anchor.server + (performance.now() - anchor.mono);
  return Date.now() + offsetMs;
}

/** ms შუაღამიდან, თბილისის დროით */
function tbilisiMsOfDay(t = nowUtc()) {
  return (((t + TBILISI_OFFSET_MS) % DAY_MS) + DAY_MS) % DAY_MS;
}

function shutdownNow() {
  if (process.platform === 'win32') {
    execFile('shutdown', ['/s', '/f', '/t', '0'], { windowsHide: true }, () => {});
  } else {
    execFile('systemctl', ['poweroff'], (err) => {
      if (err) execFile('poweroff', [], (err2) => {
        if (err2) execFile('loginctl', ['poweroff'], () => {});
      });
    });
  }
}

/**
 * @param {object} o
 * @param {number} o.hour          — გათიშვის საათი (22)
 * @param {() => void} o.beforeShutdown — კიოსკის ბლოკის მოხსნა, watchdog-ის გაჩერება
 * @param {(m: string) => void} [o.log]
 */
function startShutdownSchedule({ hour = 22, beforeShutdown, log = () => {} }) {
  const target = hour * 3_600_000;
  let prev = null;
  let done = false;

  syncTime();
  setInterval(syncTime, 30 * 60_000);

  setInterval(() => {
    if (done) return;
    const cur = tbilisiMsOfDay();
    // გადაკვეთა: წინა შემოწმება < 22:00 <= ახლა (შუაღამეზე გადასვლის გათვალისწინებით)
    if (prev !== null && prev < target && cur >= target && cur - prev < 10 * 60_000) {
      done = true;
      log(`scheduled shutdown at ${hour}:00 (Asia/Tbilisi)`);
      try { beforeShutdown(); } catch (_) {}
      setTimeout(shutdownNow, 1500);
    }
    prev = cur;
  }, 20_000);
}

module.exports = { startShutdownSchedule, syncTime, nowUtc, tbilisiMsOfDay };
