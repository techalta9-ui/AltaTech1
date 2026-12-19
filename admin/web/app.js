// AltaKiosk Admin — მონიტორინგი (Firebase) + ვიდეოს ატვირთვა (GitHub API)
'use strict';

const FIREBASE = 'https://altakiosk-8c685-default-rtdb.europe-west1.firebasedatabase.app';
const REPO = 'techalta9-ui/AltaTech1';
const API = `https://api.github.com/repos/${REPO}`;
const OFFLINE_AFTER_MS = 4 * 60 * 1000;   // heartbeat ყოველ 90 წამში → 4 წუთი = offline

const $ = (id) => document.getElementById(id);

// ---------- Token-ის შენახვა (Android-ზე — SharedPreferences, სხვაგან localStorage) ----------
const store = {
  get() {
    try { if (window.AdminNative) return window.AdminNative.getToken() || ''; } catch (_) {}
    try { return localStorage.getItem('gh_token') || ''; } catch (_) { return ''; }
  },
  set(v) {
    try { if (window.AdminNative) { window.AdminNative.setToken(v); return; } } catch (_) {}
    try { if (v) localStorage.setItem('gh_token', v); else localStorage.removeItem('gh_token'); } catch (_) {}
  }
};

// ---------- ჩანართები ----------
document.querySelectorAll('nav button').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('nav button').forEach((x) => x.classList.toggle('active', x === b));
  document.querySelectorAll('section').forEach((s) => s.classList.toggle('active', s.id === b.dataset.tab));
  if (b.dataset.tab === 'upload') loadCurrentVideo();
}));

// ---------- მონიტორინგი ----------
let devices = {};
let lastOk = 0;

function ago(ts) {
  if (!ts) return '—';
  const s = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (s < 60) return `${s} წმ წინ`;
  if (s < 3600) return `${Math.round(s / 60)} წთ წინ`;
  if (s < 86400) return `${Math.round(s / 3600)} სთ წინ`;
  return new Date(ts).toLocaleString();
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function render() {
  const arr = Object.entries(devices || {}).map(([key, d]) => ({ key, ...(d || {}) }));
  arr.forEach((d) => { d.isOnline = d.online !== false && Date.now() - (d.lastSeen || 0) < OFFLINE_AFTER_MS; });
  arr.sort((a, b) => (b.isOnline - a.isOnline) || String(a.name).localeCompare(String(b.name)));

  $('sOnline').textContent = arr.filter((d) => d.isOnline).length;
  $('sOffline').textContent = arr.filter((d) => !d.isOnline).length;
  $('sPlaying').textContent = arr.filter((d) => d.isOnline && d.playing).length;

  if (!arr.length) { $('list').innerHTML = '<div class="empty">მოწყობილობები ჯერ არ ჩანს</div>'; return; }
  $('list').innerHTML = arr.map((d) => `
    <div class="dev">
      <div class="dot ${d.isOnline ? 'on' : ''}"></div>
      <div class="name">${esc(d.name || d.key)}</div>
      <div>
        <span class="tag">${esc(d.platform || '?')}</span>
        ${d.isOnline ? `<span class="tag ${d.playing ? 'play' : 'stop'}">${d.playing ? 'რეკლამა ▶' : 'დამალულია'}</span>` : ''}
      </div>
      <div class="meta">
        ${d.isOnline ? 'Online' : 'Offline'} · ბოლო აქტივობა: ${ago(d.lastSeen)}
        ${d.video ? ` · ${esc(d.video)}` : ''}${d.appVersion ? ` · v${esc(d.appVersion)}` : ''}
        ${d.isOnline ? '' : ` · <button class="del" data-key="${esc(d.key)}">სიიდან წაშლა</button>`}
      </div>
    </div>`).join('');
  $('list').querySelectorAll('.del').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('წავშალო ეს მოწყობილობა სიიდან? (თუ ისევ ჩაირთვება, თავიდან გამოჩნდება)')) return;
    await fetch(`${FIREBASE}/devices/${encodeURIComponent(b.dataset.key)}.json`, { method: 'DELETE' }).catch(() => {});
    refresh();
  }));
}

async function refresh() {
  try {
    const r = await fetch(`${FIREBASE}/devices.json`, { cache: 'no-store' });
    if (!r.ok) throw new Error(r.status === 401 ? 'Firebase: წვდომა აკრძალულია (Rules)' : `Firebase HTTP ${r.status}`);
    devices = (await r.json()) || {};
    lastOk = Date.now();
    $('live').textContent = 'Live'; $('live').className = 'tag play';
    render();
  } catch (e) {
    $('live').textContent = 'კავშირი არ არის'; $('live').className = 'tag stop';
    const msg = e instanceof TypeError ? 'Firebase-თან კავშირი ვერ დამყარდა (ინტერნეტი?)' : e.message;
    if (!lastOk) $('list').innerHTML = `<div class="empty">${esc(msg)}</div>`;
  }
}

// რეალურ დროში: Firebase-ის REST stream (SSE) → ცვლილებისას თავიდან ვკითხულობთ
let refreshTimer;
function scheduleRefresh() { clearTimeout(refreshTimer); refreshTimer = setTimeout(refresh, 300); }
function startStream() {
  try {
    const es = new EventSource(`${FIREBASE}/devices.json`);
    es.addEventListener('put', scheduleRefresh);
    es.addEventListener('patch', scheduleRefresh);
    es.onerror = () => { /* EventSource თავად ცდის თავიდან; სარეზერვოდ — polling */ };
  } catch (_) {}
}
refresh();
startStream();
setInterval(refresh, 15_000);   // სარეზერვო polling
setInterval(render, 10_000);    // „წამის წინ“ / Online-Offline განახლება

// ---------- GitHub ----------
function gh(path, opts = {}) {
  const token = store.get();
  return fetch(path.startsWith('http') ? path : `${API}${path}`, {
    ...opts,
    headers: {
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(opts.headers || {})
    }
  });
}

async function latestRelease() {
  const r = await gh('/releases/latest');
  if (r.status === 404) throw new Error('რეპოში Latest Release არ არის');
  if (r.status === 401) throw new Error('Token არასწორია ან ვადაგასულია');
  if (!r.ok) throw new Error(`GitHub HTTP ${r.status}`);
  return r.json();
}

async function loadCurrentVideo() {
  try {
    const rel = await latestRelease();
    const v = (rel.assets || []).find((a) => a.name.toLowerCase() === 'video.mp4') ||
      (rel.assets || []).filter((a) => /\.mp4$/i.test(a.name))[0];
    $('current').innerHTML = v
      ? `მიმდინარე ვიდეო: <b>${esc(v.name)}</b> · ${(v.size / 1048576).toFixed(1)} MB · ${new Date(v.updated_at).toLocaleString()} · Release ${esc(rel.tag_name)}`
      : `Release ${esc(rel.tag_name)} — ვიდეო არ არის`;
  } catch (e) {
    $('current').textContent = `მიმდინარე ვიდეო: ${e.message}`;
  }
}

$('file').addEventListener('change', () => { $('uploadBtn').disabled = !$('file').files.length; });

function setMsg(id, text, cls = '') { $(id).textContent = text; $(id).className = `msg ${cls}`; }

function uploadWithProgress(url, file, token, onProgress) {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open('POST', url);
    x.setRequestHeader('Authorization', `Bearer ${token}`);
    x.setRequestHeader('Accept', 'application/vnd.github+json');
    x.setRequestHeader('Content-Type', 'video/mp4');
    x.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(e.loaded / e.total); };
    x.onload = () => (x.status >= 200 && x.status < 300)
      ? resolve(JSON.parse(x.responseText))
      : reject(new Error(`ატვირთვა ვერ მოხერხდა (HTTP ${x.status}) ${x.responseText.slice(0, 200)}`));
    x.onerror = () => reject(new Error('ქსელის შეცდომა ატვირთვისას'));
    x.send(file);
  });
}

$('uploadBtn').addEventListener('click', async () => {
  const file = $('file').files[0];
  const token = store.get();
  if (!file) return;
  if (!token) { setMsg('upMsg', 'ჯერ ჩასვით GitHub Token „პარამეტრებში“', 'err'); return; }
  if (!/\.mp4$/i.test(file.name)) { setMsg('upMsg', 'აირჩიეთ .mp4 ფაილი', 'err'); return; }

  const btn = $('uploadBtn');
  const bar = $('prog'); const fill = bar.firstElementChild;
  btn.disabled = true; bar.style.display = 'block'; fill.style.width = '0';
  const TEMP = 'video.mp4.uploading';
  try {
    setMsg('upMsg', 'Release-ის მოძებნა…');
    const rel = await latestRelease();

    // წინა წარუმატებელი ატვირთვის ნარჩენი
    for (const a of rel.assets || []) {
      if (a.name === TEMP) await gh(`/releases/assets/${a.id}`, { method: 'DELETE' });
    }

    // 1) ახალი ფაილი დროებითი სახელით (მოწყობილობები მას ჯერ ვერ დაინახავენ)
    setMsg('upMsg', `ატვირთვა… (${(file.size / 1048576).toFixed(1)} MB)`);
    const uploadUrl = `https://uploads.github.com/repos/${REPO}/releases/${rel.id}/assets?name=${encodeURIComponent(TEMP)}`;
    const asset = await uploadWithProgress(uploadUrl, file, token, (p) => {
      fill.style.width = `${Math.round(p * 100)}%`;
      setMsg('upMsg', `ატვირთვა… ${Math.round(p * 100)}%`);
    });

    // 2) ძველი video.mp4-ის წაშლა  3) ახლის გადარქმევა video.mp4-ად
    setMsg('upMsg', 'ძველი ვიდეოს ჩანაცვლება…');
    for (const a of rel.assets || []) {
      if (a.name.toLowerCase() === 'video.mp4') {
        const d = await gh(`/releases/assets/${a.id}`, { method: 'DELETE' });
        if (!d.ok && d.status !== 404) throw new Error(`ძველი ვიდეოს წაშლა ვერ მოხერხდა (HTTP ${d.status})`);
      }
    }
    const p = await gh(`/releases/assets/${asset.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'video.mp4' })
    });
    if (!p.ok) throw new Error(`გადარქმევა ვერ მოხერხდა (HTTP ${p.status})`);

    fill.style.width = '100%';
    setMsg('upMsg', '✓ ვიდეო ჩანაცვლდა. მოწყობილობები 10 წუთში გადაერთვებიან.', 'ok');
    $('file').value = '';
    loadCurrentVideo();
  } catch (e) {
    setMsg('upMsg', e.message, 'err');
  } finally {
    btn.disabled = !$('file').files.length;
  }
});

// ---------- პარამეტრები ----------
$('token').value = store.get() ? '••••••••••••' : '';
$('token').addEventListener('focus', () => { if ($('token').value.startsWith('•')) $('token').value = ''; });

$('saveToken').addEventListener('click', async () => {
  const v = $('token').value.trim();
  if (!v || v.startsWith('•')) { setMsg('tokMsg', 'ჩასვით Token', 'err'); return; }
  store.set(v);
  setMsg('tokMsg', 'შემოწმება…');
  try {
    const r = await gh('');
    if (r.status === 401) throw new Error('Token არასწორია');
    if (!r.ok) throw new Error(`რეპოზე წვდომა არ არის (HTTP ${r.status})`);
    const repo = await r.json();
    if (repo.permissions && !repo.permissions.push) throw new Error('Token-ს ჩაწერის უფლება არ აქვს (Contents: Read and write)');
    $('token').value = '••••••••••••';
    setMsg('tokMsg', '✓ Token შენახულია და მუშაობს', 'ok');
  } catch (e) {
    setMsg('tokMsg', e.message, 'err');
  }
});

$('clearToken').addEventListener('click', () => {
  store.set(''); $('token').value = ''; setMsg('tokMsg', 'Token წაიშალა');
});
