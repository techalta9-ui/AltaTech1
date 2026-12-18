// ქლაუდიდან version.json-ის წაკითხვა და ვიდეოს ჩამოტვირთვა ლოკალურ ქეშში.
const { app, net } = require('electron');
const fs = require('fs');
const path = require('path');
const { Readable } = require('stream');
const { pipeline } = require('stream/promises');
const cfg = require('./config');

const dataDir = () => path.join(app.getPath('userData'), 'media');
const stateFile = () => path.join(dataDir(), 'state.json');

function readState() {
  try {
    const s = JSON.parse(fs.readFileSync(stateFile(), 'utf8'));
    if (s.file && fs.existsSync(s.file) && fs.statSync(s.file).size > 0) return s;
  } catch (_) {}
  return null;
}

function writeState(s) {
  fs.mkdirSync(dataDir(), { recursive: true });
  const tmp = stateFile() + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(s, null, 2));
  fs.renameSync(tmp, stateFile());
}

// version.json-ის ველების ნორმალიზება (რამდენიმე სახელსაც ვიღებთ)
function normalize(remote) {
  // videoUrl არასავალდებულოა: თუ არ არის, ვიღებთ ბოლო Release-ის video.mp4-ს
  const videoUrl = remote.videoUrl || remote.video_url || remote.video || remote.url || null;
  return {
    videoUrl,
    exitCombo: remote.exitCombo || remote.exit_combo || null,
    checkIntervalMinutes: Number(remote.checkIntervalMinutes || remote.check_interval_minutes) || null
  };
}

async function fetchRemoteConfig() {
  // ?t= — GitHub raw-ის ქეშის გვერდის ავლით
  const res = await net.fetch(`${cfg.VERSION_URL}?t=${Date.now()}`, { cache: 'no-store' });
  // version.json ჯერ არ არის რეპოში (404) → ვიყენებთ ნაგულისხმევ ვიდეოს
  if (res.status === 404) return normalize({});
  if (!res.ok) throw new Error(`version.json HTTP ${res.status}`);
  return normalize(await res.json());
}

/**
 * ფაილის "ვინაობის" დადგენა ჩამოტვირთვის გარეშე: GitHub-ის redirect-ების ჯაჭვს მივყვებით
 * (HEAD მოთხოვნით) საბოლოო საცავამდე. GitHub ყოველ ატვირთულ ფაილს უნიკალურ მისამართს აძლევს,
 * ამიტომ ახალი ვიდეოს ატვირთვისას (თუნდაც იმავე სახელით) ეს მისამართი იცვლება.
 * აბრუნებს სტრიქონს ან null-ს, თუ ფაილი არ არსებობს (404).
 */
function headOnce(url) {
  // Electron-ის net — იყენებს სისტემის პროქსისაც; redirect-ებს ხელით ვამუშავებთ
  return new Promise((resolve, reject) => {
    const req = net.request({ url, method: 'HEAD', redirect: 'manual', cache: 'no-store' });
    const timer = setTimeout(() => { req.abort(); reject(new Error('HEAD timeout')); }, 20000);
    req.on('redirect', (status, _m, redirectUrl) => {
      clearTimeout(timer); req.abort(); resolve({ status, location: redirectUrl, headers: {} });
    });
    req.on('response', (res) => {
      clearTimeout(timer);
      const h = res.headers;
      resolve({ status: res.statusCode, headers: h });
      res.on('data', () => {}); res.on('error', () => {});
    });
    req.on('error', (e) => { clearTimeout(timer); reject(e); });
    req.end();
  });
}

async function resolveAssetKey(url) {
  let cur = new URL(url);
  for (let i = 0; i < 8; i++) {
    const r = await headOnce(cur.href);
    if (r.status >= 300 && r.status < 400 && r.location) {
      const next = new URL(r.location, cur);
      // github.com-ს გარეთ გასვლა = კონკრეტული ფაილის საცავი; query (ვადიანი ხელმოწერა) არ გვჭირდება
      if (next.hostname !== 'github.com') return next.origin + next.pathname;
      cur = next;
      continue;
    }
    if (r.status === 404) return null;
    if (r.status < 200 || r.status >= 300) throw new Error(`HEAD ${cur} HTTP ${r.status}`);
    const g = (k) => [].concat(r.headers[k] || '')[0];
    return [cur.href, g('etag'), g('last-modified'), g('content-length')].join('|');
  }
  throw new Error('too many redirects');
}

async function downloadVideo(url, version) {
  fs.mkdirSync(dataDir(), { recursive: true });
  const ext = (path.extname(new URL(url).pathname) || '.mp4').slice(0, 6);
  const safeVer = require('crypto').createHash('sha1').update(version).digest('hex').slice(0, 12);
  const finalPath = path.join(dataDir(), `video-${safeVer}${ext}`);
  const tmpPath = finalPath + '.part';

  const res = await net.fetch(url); // GitHub releases-ის redirect-ს თავად მიჰყვება
  if (!res.ok || !res.body) throw new Error(`video HTTP ${res.status}`);
  await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(tmpPath));

  const expected = Number(res.headers.get('content-length') || 0);
  const got = fs.statSync(tmpPath).size;
  if (got === 0 || (expected && got !== expected)) {
    fs.rmSync(tmpPath, { force: true });
    throw new Error(`incomplete download ${got}/${expected}`);
  }
  fs.renameSync(tmpPath, finalPath); // ატომური ჩანაცვლება — ფლეერი ნახევრად ჩამოტვირთულ ფაილს ვერ დაინახავს
  return finalPath;
}

// ძველი ვიდეოების წაშლა (მიმდინარის გარდა)
function cleanup(keepPath) {
  try {
    for (const f of fs.readdirSync(dataDir())) {
      const p = path.join(dataDir(), f);
      if (f.startsWith('video-') && p !== keepPath) fs.rmSync(p, { force: true });
    }
  } catch (_) {}
}

// ---------- GitHub API: ბოლო Release-ის ვიდეო ----------
// ETag-ით ვინახავთ პასუხს: 304 პასუხი GitHub-ის 60/სთ ლიმიტში არ ითვლება,
// ამიტომ ერთ IP-ზე ბევრი მოწყობილობაც პრობლემას არ ქმნის.
const apiCacheFile = () => path.join(dataDir(), 'api-cache.json');
function readApiCache() { try { return JSON.parse(fs.readFileSync(apiCacheFile(), 'utf8')); } catch (_) { return {}; } }
function writeApiCache(c) { fs.mkdirSync(dataDir(), { recursive: true }); fs.writeFileSync(apiCacheFile(), JSON.stringify(c, null, 2)); }

function pickVideoAsset(assets) {
  const mp4 = (assets || []).filter((a) => /\.mp4$/i.test(a.name) && a.state !== 'starter');
  if (!mp4.length) return null;
  // ჯერ video.mp4, თუ არა — ყველაზე ბოლოს ატვირთული .mp4
  return mp4.find((a) => a.name.toLowerCase() === 'video.mp4') ||
    mp4.sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at))[0];
}

/** აბრუნებს { url, key } ან null (Release/ვიდეო არ არის). შეცდომა — API მიუწვდომელია/ლიმიტი. */
async function latestFromApi() {
  const cache = readApiCache();
  const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'AltaKiosk' };
  if (cache.etag && cache.asset) headers['If-None-Match'] = cache.etag;
  const res = await net.fetch(cfg.RELEASES_API_URL, { headers, cache: 'no-store' });

  let asset;
  if (res.status === 304 && cache.asset) {
    asset = cache.asset;
  } else if (res.status === 404) {
    return null;                                   // Release ჯერ არ არის
  } else if (res.ok) {
    const rel = await res.json();
    const a = pickVideoAsset(rel.assets);
    if (!a) { writeApiCache({}); return null; }
    asset = { id: a.id, name: a.name, updated_at: a.updated_at, url: a.browser_download_url };
    writeApiCache({ etag: res.headers.get('etag'), asset, keys: cache.keys || {} });
  } else {
    throw new Error(`GitHub API HTTP ${res.status}`); // 403/429 = ლიმიტი
  }

  // ფაილის უნიკალური გასაღები (ერთხელ ვადგენთ თითოეულ ასეტზე და ვიმახსოვრებთ)
  const c = readApiCache();
  c.keys = c.keys || {};
  const id = `${asset.id}:${asset.updated_at}`;
  if (!c.keys[id]) {
    c.keys = { [id]: (await resolveAssetKey(asset.url)) || `api:${id}` };
    writeApiCache(c);
  }
  return { url: asset.url, key: c.keys[id] };
}

/**
 * ერთი შემოწმების ციკლი. აბრუნებს { state, remote, changed }.
 * რიგი: version.json-ის videoUrl → GitHub API (ბოლო Release-ის video.mp4 ან სხვა .mp4)
 *       → (API მიუწვდომელია და ვიდეო არ გვაქვს) releases/latest/download/video.mp4 → v1 ვიდეო
 */
async function checkOnce() {
  const local = readState();
  const remote = await fetchRemoteConfig().catch(() => normalize({})); // version.json არასავალდებულოა

  let found = null;
  if (remote.videoUrl) {
    const key = await resolveAssetKey(remote.videoUrl);
    if (key) found = { url: remote.videoUrl, key };
  }
  if (!found) {
    try {
      found = await latestFromApi();
    } catch (e) {
      // API ლიმიტი/შეცდომა: თუ ვიდეო უკვე გვაქვს — ამ ციკლს გამოვტოვებთ
      if (local) return { state: local, remote, changed: false };
      console.error('[update] API:', e.message);
    }
  }
  if (!found) {
    for (const u of [cfg.LATEST_VIDEO_URL, cfg.DEFAULT_VIDEO_URL]) {
      const key = await resolveAssetKey(u);
      if (key) { found = { url: u, key }; break; }
    }
  }
  if (!found) throw new Error('video not found on GitHub');

  if (local && local.version === found.key) {
    return { state: local, remote, changed: false };
  }
  const file = await downloadVideo(found.url, found.key);
  const state = { version: found.key, videoUrl: found.url, file, updatedAt: new Date().toISOString() };
  writeState(state);
  cleanup(file);
  return { state, remote, changed: true };
}

module.exports = { readState, checkOnce };
