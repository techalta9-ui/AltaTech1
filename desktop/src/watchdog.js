// გარე Watchdog — ეშვება Electron-ის ბინარით ELECTRON_RUN_AS_NODE=1 რეჟიმში.
// თუ აპლიკაცია მოკვდა (Task Manager, crash) და exit.flag არ არსებობს — თავიდან უშვებს.
const fs = require('fs');
const { spawn } = require('child_process');

const [parentPid, exitFlag, exe, argsJson] = process.argv.slice(2);
const args = JSON.parse(argsJson || '[]');

function alive(pid) {
  try { process.kill(Number(pid), 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

const timer = setInterval(() => {
  if (alive(parentPid)) return;
  clearInterval(timer);
  if (fs.existsSync(exitFlag)) process.exit(0); // საიდუმლო კომბინაციით გავიდნენ
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  setTimeout(() => {
    spawn(exe, args, { detached: true, stdio: 'ignore', env }).unref();
    process.exit(0); // ახალი ეგზემპლარი საკუთარ watchdog-ს გაუშვებს
  }, 1500);
}, 1000);
