const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const defaults = { wake: '10:00', sleep: '22:00' };
const clock = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
function valid(s) {
  return s && clock.test(s.wake) && clock.test(s.sleep) && s.sleep !== s.wake;
}
function asleep({ wake, sleep }, utc = Date.now()) {
  const t = new Date(utc + 14400000).toISOString().slice(11, 16);
  return wake < sleep ? t < wake || t >= sleep : t >= sleep && t < wake;
}

function activeRequest(stamp, now = Date.now()) {
  return Number.isSafeInteger(stamp) && stamp <= now + 30000 && now < stamp + 900000;
}
function shouldSleep(hours, request, now = Date.now()) {
  const stop = request < 0;
  const edge = (stop ? hours.wake : hours.sleep).split(':').map(Number);
  const since = (now + 14400000 + 86400000 - (edge[0]*60 + edge[1])*60000) % 86400000;
  const age = now - Math.abs(request);
  if (age >= -30000 && age <= since && (stop || activeRequest(request, now))) return stop;
  return asleep(hours, now);
}
function startSchedule(onChange) {
  const { app, powerMonitor, net } = require('electron');
  const { deviceId } = require('./heartbeat');
  const url = require('./config').FIREBASE_URL + '/schedules/' + encodeURIComponent(deviceId()) + '.json';
  const file = path.join(app.getPath('userData'), 'schedule.json');
  let requestedAt = 0, offset = 0;
  const state = file + '.command';
  try {
    const saved = JSON.parse(fs.readFileSync(state,'utf8'));
    if (Number.isSafeInteger(saved)) requestedAt = saved;
  } catch {}
  let hours = defaults, last, registered, pending = false;
  try {
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (valid(saved)) hours = saved;
  } catch {}
  function register() {
    if (process.platform !== 'win32' || pending || registered === hours.wake) return;
    const wake = hours.wake;
    pending = true;
    const script = path.join(__dirname, 'win', 'wake.ps1').replace('app.asar\\', 'app.asar.unpacked\\');
    execFile('powershell.exe', ['-NoProfile','-NonInteractive','-File',script,wake,process.execPath],
      { windowsHide: true, timeout: 30000 }, (error, stdout, stderr) => {
        pending = false;
        if (error) console.warn('Wake task', stderr || error.message);
        else registered = wake;
      });
  }
  function tick(force = false) {
    const next = shouldSleep(hours, requestedAt, Date.now()+offset);
    if (force || next !== last) onChange(next,requestedAt);
    last = next;
  }
  function apply(value) {
    if (value === null) value = defaults;
    if (!valid(value)) return;
    hours = { wake: value.wake, sleep: value.sleep };
    try { fs.writeFileSync(file, JSON.stringify(hours)); } catch (e) { console.warn(e.message); }
    register();
    tick();
  }
  function watch(endpoint, handle) {
    let controller, retry;
    async function stream() {
      clearTimeout(retry);
      controller?.abort();
      const active = controller = new AbortController();
      let timer;
      function reset() {
        clearTimeout(timer);
        timer = setTimeout(() => active.abort(), 90000);
      }
      try {
        reset();
        const res = await net.fetch(endpoint, { headers: { Accept: 'text/event-stream' }, signal: active.signal });
        if (!res.ok) throw Error('Schedule HTTP ' + res.status);
        let buffer = '';
        const decoder = new TextDecoder();
        const reader = res.body.getReader();
        while (controller === active) {
          const { done, value } = await reader.read();
          if (done || active.signal.aborted) break;
          reset();
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop();
          for (const line of lines) {
            if (!line.startsWith('data:')) continue;
            const msg = JSON.parse(line.slice(5));
            if (msg && msg.path !== '/') throw Error('Reload full snapshot');
            if (msg) handle(msg.data);
          }
        }
      } catch (e) { console.warn(e.message); }
      finally {
        clearTimeout(timer);
        active.abort();
        if (controller === active) retry = setTimeout(stream, 5000);
      }
    }
    stream();
    powerMonitor.on('resume', stream);
  }
  tick();
  register();
  function command(value) {
    const stamp = value?.stop ? -value.stop : value;
    if (!Number.isSafeInteger(stamp) || Math.abs(stamp) <= Math.abs(requestedAt)) return;
    requestedAt = stamp;
    try { fs.writeFileSync(state,JSON.stringify(stamp)); } catch {}
    tick(true);
  }
  async function sync() {
    const start = Date.now();
    const snapshot = hours;
    try {
      const r = await net.fetch(url+'?ts='+start,{cache:'no-store',signal:AbortSignal.timeout(8000)});
      const end = Date.now(), date = Date.parse(r.headers.get('Date'));
      if (!r.ok) return;
      if (Number.isFinite(date) && end-start < 5000) offset = date+500-Math.round((start+end)/2);
      const data = await r.json();
      if (snapshot === hours && (data?.wake !== hours.wake || data?.sleep !== hours.sleep)) apply(data);
      tick();
    } catch {}
  }
  watch(url, apply);
  const commandURL=url.replace('/schedules/', '/playRequests/');
  watch(commandURL, command);
  async function pollCommand() {
    try {
      const r=await net.fetch(commandURL,{cache:'no-store',signal:AbortSignal.timeout(8000)});
      if(r.ok) command(await r.json());
    } catch {}
  }
  setInterval(pollCommand,15000);
  powerMonitor.on('resume',pollCommand);
  sync();
  setInterval(sync,60000);
  powerMonitor.on('resume',sync);
  setInterval(tick, 1000);
  setInterval(register, 300000);
  powerMonitor.on('resume', () => tick(true));
}
module.exports = { shouldSleep, valid, asleep, activeRequest, startSchedule };
