// smartclickhub Admin — მონიტორინგი (Firebase) + ვიდეოს ატვირთვა (GitHub API)
'use strict';

const FIREBASE = 'https://altakiosk-8c685-default-rtdb.europe-west1.firebasedatabase.app';
const REPO = 'techalta9-ui/AltaTech1';
const API = `https://api.github.com/repos/${REPO}`;
const OFFLINE_AFTER_MS = 4 * 60 * 1000;   // heartbeat ყოველ 90 წამში → 4 წუთი = offline

const $ = (id) => document.getElementById(id);

localStorage.removeItem('gh_token');

// ---------- ჩანართები ----------
document.querySelectorAll('nav button').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('nav button').forEach((x) => x.classList.toggle('active', x === b));
  document.querySelectorAll('section').forEach((s) => s.classList.toggle('active', s.id === b.dataset.tab));
  if (b.dataset.tab === 'upload') loadCurrentVideo();
}));

// ---------- მონიტორინგი ----------
let devices = {};
let selected = null, session = null, stream, expiryTimer;
function authorized(url) {
  if (!session || Date.now() >= session.until) throw Error(t('სესია დასრულდა'));
  return url + '?auth=' + encodeURIComponent(session.token);
}
function logout(message = '') {
  stream?.close();
  clearTimeout(expiryTimer);
  session = null;
  activeKey=null; branches={}; prior.clear(); notice=null;
  $('roles').hidden=$('details').hidden=$('receipt').hidden=$('alerts').hidden=true;
  $('members').replaceChildren(); $('shot').removeAttribute('src');
  $('branch').value=''; $('newPass').value=''; $('newEmail').value='';
  clips=[]; drawClips();
  devices = {};
  lastOk = 0;
  closeHours();
  $('workspace').hidden = true;
  $('signIn').hidden = false;
  $('live').hidden = true;
  $('account').textContent = $('list').textContent = '';
  $('roleStatus').textContent=$('shopStatus').textContent=$('upMsg').textContent='';
  $('file').value = '';
  $('authMsg').textContent = message;
}
$('logout').onclick = () => { logout(); location.reload(); };
$('apiKey').value = localStorage.getItem('firebaseWebKey') || '';
$('project').open = !$('apiKey').value;
$('signIn').onsubmit = async e => {
  e.preventDefault();
  $('enter').disabled = true;
  $('authMsg').textContent = t('შემოწმება…');
  try {
    const key = $('apiKey').value.trim();
    const email = $('email').value.trim();
    const password = $('pass').value;
    $('pass').value = '';
    if (!key) { $('project').open = true; throw Error(t('შეიყვანე Web API Key')); }
    const response = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=' + encodeURIComponent(key), {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, returnSecureToken: true })
    });
    if (!response.ok) throw Error(t('შეამოწმე ელფოსტა, პაროლი და Web API Key'));
    const { idToken, localId, expiresIn } = await response.json();
    if (!idToken || !localId || !(Number(expiresIn) > 60)) throw Error(t('შესვლა ვერ მოხერხდა'));
    const permission = await fetch(FIREBASE + '/scheduleAdmins/' + encodeURIComponent(localId) + '.json?auth=' + encodeURIComponent(idToken), { cache:'no-store' });
    if (!permission.ok || await permission.json() !== true) throw Error(t('ამ ანგარიშს მართვის უფლება არ აქვს'));
    localStorage.setItem('firebaseWebKey',key);
    session = { uid:localId, token: idToken, until: Date.now() + (Number(expiresIn) - 60) * 1000 };
    expiryTimer = setTimeout(() => logout(t('სესია დასრულდა')), session.until - Date.now());
    $('account').textContent = email;
    $('signIn').hidden = true;
    $('workspace').hidden = false;
    $('live').hidden = false;
    $('authMsg').textContent = '';

    document.querySelector('[data-tab="devices"]').click();
    refresh();
    startStream();
    loadRoles();
  } catch (err) { logout(err instanceof TypeError ? t('კავშირი არ არის') : err.message); }
  finally { $('enter').disabled = false; }
};
let lastOk = 0;

function ago(ts) {
  if (!ts) return '—';
  const s = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (s < 60) return `${s} ${t('წმ წინ')}`;
  if (s < 3600) return `${Math.round(s / 60)} ${t('წთ წინ')}`;
  if (s < 86400) return `${Math.round(s / 3600)} ${t('სთ წინ')}`;
  return new Date(ts).toLocaleString();
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function filteredDevices() {
  return Object.entries(devices || {}).map(([key, d]) => ({ ...(d || {}), key }))
    .filter(d=>!$('branch').value || (branches[d.key]||'')===JSON.parse($('branch').value))
    .filter(d => !$('platform').value || d.platform === $('platform').value);
}
function render() {
  updateNotices();
  const arr = filteredDevices();
  $('total').textContent = arr.length;
  $('groupPlay').disabled = $('groupStop').disabled = $('groupHours').disabled = !arr.length;
  const group = groupLabel();
  $('groupPlay').textContent = t('▶ გაშვება') + ' · ' + group + ' (' + arr.length + ')';
  $('groupStop').textContent = t('■ შეჩერება') + ' · ' + group + ' (' + arr.length + ')';
  $('groupHours').textContent = ($('platform').value ? t('ჯგუფის განრიგი') : t('ყველას განრიგი')) + ' · ' + arr.length;
  arr.forEach((d) => { d.isOnline = d.online !== false && Date.now() - (d.lastSeen || 0) < OFFLINE_AFTER_MS; });
  arr.sort((a, b) => (b.isOnline - a.isOnline) || String(a.name).localeCompare(String(b.name)));

  $('sOnline').textContent = arr.filter((d) => d.isOnline).length;
  $('sOffline').textContent = arr.filter((d) => !d.isOnline).length;
  $('sPlaying').textContent = arr.filter((d) => d.isOnline && d.playing).length;

  if (!arr.length) { $('list').innerHTML = `<div class="empty">${t('მოწყობილობები ჯერ არ ჩანს')}</div>`; return; }
  $('list').innerHTML = arr.map((d) => `
    <div class="dev">
      <div class="symbol ${d.isOnline ? 'on' : ''}" aria-hidden="true">
        <svg viewBox="0 0 24 24">${d.platform === 'Android' ? '<rect x="6" y="2" width="12" height="20" rx="3"/><path d="M11 18h2"/>' : '<rect x="2" y="4" width="20" height="13" rx="2"/><path d="M12 17v4m-5 0h10"/>'}</svg>
      </div>
      <div class="name">${esc(d.name || d.key)}</div>
      <div class="badges">
        ${branches[d.key]?'<span class="tag">'+esc(branches[d.key])+'</span>':''}
        <span class="tag">${esc(d.platform || '?')}</span>
        ${d.isOnline ? `<span class="tag ${d.playing ? 'play' : 'stop'}">${d.playing ? t('რეკლამა ▶') : t('დამალულია')}</span>` : ''}
      </div>
      <div class="meta">
        ${d.isOnline ? t('ონლაინ') : t('ოფლაინ')} · ${t('ბოლო აქტივობა')}: ${ago(d.lastSeen)}
        ${d.video ? ` · ${esc(d.video)}` : ''}${d.appVersion ? ` · v${esc(d.appVersion)}` : ''}
        ${d.isOnline ? '' : ` · <button class="del" data-key="${esc(d.key)}">${t('სიიდან წაშლა')}</button>`}
      </div>
      <div class="actions">
        <button class="inspect" data-id="${esc(d.key)}">${t('კადრი და მონაცემები')}</button>
        <button class="editHours" data-id="${esc(d.key)}">${t('განრიგი')}</button>
        <button class="sendStop" data-id="${esc(d.key)}">${t('■ შეჩერება')}</button>
        <button class="sendPlay" data-id="${esc(d.key)}">${t('▶ გაშვება')}</button>
      </div>
    </div>`).join('');
  $('list').querySelectorAll('.del').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm(t('წავშალო ეს მოწყობილობა სიიდან? (თუ ისევ ჩაირთვება, თავიდან გამოჩნდება)'))) return;
    await fetch(authorized(`${FIREBASE}/devices/${encodeURIComponent(b.dataset.key)}.json`), { method: 'DELETE' }).catch(() => {});
    refresh();
  }));
}

async function refresh() {
  if (!session) return;
  const currentSession = session;
  try {
    const r = await fetch(authorized(`${FIREBASE}/devices.json`), { cache: 'no-store' });
    if (session !== currentSession) return;
    if ([401,403].includes(r.status)) return logout(t('სესია დასრულდა'));
    if (!r.ok) throw new Error(r.status === 401 ? t('Firebase: წვდომა აკრძალულია (Rules)') : `Firebase HTTP ${r.status}`);
    const data = await r.json();
    if (session !== currentSession) return;
    devices = data || {};
    loadBranches();
    if(activeKey)updateDetails();
    lastOk = Date.now();
    $('live').textContent = 'Live'; $('live').className = 'tag play';
    render();
  } catch (e) {
    $('live').textContent = t('კავშირი არ არის'); $('live').className = 'tag stop';
    const msg = e instanceof TypeError ? t('Firebase-თან კავშირი ვერ დამყარდა (ინტერნეტი?)') : e.message;
    if (!lastOk) $('list').innerHTML = `<div class="empty">${esc(msg)}</div>`;
  }
}

// რეალურ დროში: Firebase-ის REST stream (SSE) → ცვლილებისას თავიდან ვკითხულობთ
let refreshTimer;
function scheduleRefresh() { clearTimeout(refreshTimer); refreshTimer = setTimeout(refresh, 300); }
function startStream() {
  try {
    const es = stream = new EventSource(authorized(`${FIREBASE}/devices.json`));
    es.addEventListener('put', scheduleRefresh);
    es.addEventListener('patch', scheduleRefresh);
    es.onerror = () => { /* EventSource თავად ცდის თავიდან; სარეზერვოდ — polling */ };
  } catch (_) {}
}
setInterval(refresh, 15_000);   // სარეზერვო polling
setInterval(() => { if (session) render(); }, 10_000);    // „წამის წინ“ / Online-Offline განახლება

// ---------- GitHub ----------
async function latestRelease() {
  const r = await fetch(API+'/releases/latest',{cache:'no-store'});
  if (r.status === 404) throw new Error(t('რეპოში Latest Release არ არის'));

  if (!r.ok) throw new Error(`GitHub HTTP ${r.status}`);
  return r.json();
}

async function loadCurrentVideo() {
  try {
    const rel = await latestRelease();
    const v = (rel.assets || []).find((a) => a.name.toLowerCase() === 'video.mp4') ||
      (rel.assets || []).filter((a) => /\.mp4$/i.test(a.name))[0];
    $('current').innerHTML = v
      ? `${t('მიმდინარე ვიდეო')}: <b>${esc(v.name)}</b> · ${(v.size / 1048576).toFixed(1)} MB · ${new Date(v.updated_at).toLocaleString()} · Release ${esc(rel.tag_name)}`
      : `Release ${esc(rel.tag_name)} — ${t('ვიდეო არ არის')}`;
  } catch (e) {
    $('current').textContent = `${t('მიმდინარე ვიდეო')}: ${e.message}`;
  }
}

let clips=[];
function drawClips(){
  $('playlist').replaceChildren();
  clips.forEach((clip,i)=>{
    const row=document.createElement('div');
    const label=document.createElement('span');
    label.textContent=(i+1)+'. '+clip.name;
    row.append(label);
    for(const [symbol,action] of [['↑',()=>{if(i)clips.splice(i-1,0,...clips.splice(i,1));}],['↓',()=>{if(i+1<clips.length)clips.splice(i+1,0,...clips.splice(i,1));}],['×',()=>clips.splice(i,1)]]){
      const b=document.createElement('button');b.textContent=symbol;
      b.onclick=()=>{if(!busy){action();drawClips();}}; row.append(b);
    }
    $('playlist').append(row);
  });
  $('uploadBtn').disabled=busy || !clips.length;
}
$('file').onchange=()=>{clips.push(...Array.from($('file').files));$('file').value='';drawClips();};

function setMsg(id, text, cls = '') { $(id).textContent = text; $(id).className = `msg ${cls}`; }

const msg = (ka,en) => document.documentElement.lang === 'en' ? en : ka;
const chunkSize = 1024 * 1024;
async function videoDB(path, value) {
  const read = value === undefined;
  const url = authorized(FIREBASE + '/videoQueue/' + path + '.json');
  const r = await fetch(url + (read ? '' : '&print=silent'), read ?
    {cache:'no-store'} : {method:'PUT', body:JSON.stringify(value)});
  if (!r.ok) throw Error('HTTP ' + r.status);
  if (read) return r.json();
}
let busy = false;
async function showQueue() {
  if (!session || busy || !$('upload').classList.contains('active')) return;
  try {
    const job = await videoDB('job');
    if (!session || busy || !job) return;
    const pending = ['writing','queued'].includes(job.state);
    $('uploadBtn').disabled = pending || !clips.length;
    const labels = {
      writing: msg('ვიდეო იტვირთება. შეწყვეტილი ატვირთვა 1 საათში გაუქმდება.','Uploading. Interrupted uploads expire after one hour.'),
      queued: msg('რიგშია. გამოქვეყნებას შეიძლება რამდენიმე წუთზე მეტი დასჭირდეს.','Queued. Publishing may take several minutes or longer.'),
      done: msg('ვიდეო გამოქვეყნდა','Video published'),
      error: msg('ატვირთვა ვერ დასრულდა. სცადე თავიდან.','Upload failed. Please retry.')
    };
    if (job.state === 'done' && !$('current').dataset[job.state]) {
      $('current').dataset.done = '1';
      loadCurrentVideo();
    }
    if (pending) delete $('current').dataset.done;
    setMsg('queueState', labels[job.state] + ' · ' + new Date(job.at).toLocaleString(), pending?'':job.state==='done'?'ok':'err');
  } catch { setMsg('queueState',msg('რიგი ვერ შემოწმდა','Cannot check queue'),'err'); }
}
const queueState = document.createElement('div');
queueState.id = 'queueState';
$('upMsg').after(queueState);
document.querySelector('[data-tab="upload"]').addEventListener('click',showQueue);
setInterval(showQueue,15000);
$('uploadBtn').onclick = async () => {
  if (!session || !clips.length || busy) return;
  const items=clips.slice();
  const file=items.length===1?items[0]:new Blob(items,{type:'video/mp4'});
  if(items.length>10 || file.size>200*chunkSize || items.some(item=>item.size<12 || !/\.mp4$/i.test(item.name))) {
    return setMsg('upMsg',t('ფლეილისტი · 1–10 MP4 · ჯამში 200 MB'),'err');
  }
  const job = {id:Array.from(crypto.getRandomValues(new Uint8Array(18)), b=>b.toString(16).padStart(2,'0')).join(''),uid:session.uid,size:file.size,state:'writing',at:{'.sv':'timestamp'}};
  if(items.length>1)job.sizes=JSON.stringify(items.map(item=>item.size));
  busy = true;
  $('uploadBtn').disabled = $('file').disabled = true;
  const bar = $('prog');
  bar.style.display = 'block';
  bar.firstElementChild.style.width = '0';
  setMsg('upMsg',t('ატვირთვა…'));
  try {
    for(const item of items)if(await item.slice(4,8).text()!=='ftyp')throw Error('MP4');
    await videoDB('job', job);
    queueState.textContent = '';
    for (let i=0; i*chunkSize<file.size; i++) {
      const data = await new Promise((resolve,reject)=>{
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result.split(',')[1]);
        reader.onerror = reject;
        reader.readAsDataURL(file.slice(i*chunkSize,(i+1)*chunkSize));
      });
      await videoDB('parts/'+job.id+'/'+i,data);
      bar.firstElementChild.style.width = Math.min(100,(i+1)*chunkSize/file.size*100)+'%';
    }
    await videoDB('job',{...job,state:'queued'});
    $('file').value = ''; clips=[]; drawClips();
    setMsg('upMsg','');
  } catch {
    setMsg('upMsg',msg('ატვირთვა ვერ დადასტურდა. შეამოწმე კავშირი და რიგი.','Upload unconfirmed. Check network and queue.'),'err');
  } finally {
    busy = false;
    $('file').disabled = false;
    bar.style.display = 'none';
    $('uploadBtn').disabled = !clips.length;
    showQueue();
  }
};

// The editor lives outside the heartbeat list so a refresh cannot discard edits.
const scheduleUrl = key => FIREBASE + '/schedules/' + encodeURIComponent(key) + '.json';
function closeHours() {
  selected = null;
  $('pass').value = '';
  $('editor').hidden = true;
}
$('platform').onchange = () => { closeHours(); render(); };
$('closeHours').onclick = closeHours;
function openEditor(ids, title, bulk, play = false) {
  const target = selected = { ids, bulk, play };
  document.querySelector('.times').hidden = play;
  $('wake').disabled = $('sleep').disabled = play;
  $('target').textContent = title;
  $('editor').hidden = false;
  $('saveHours').disabled = !bulk;
  $('confirmRow').hidden = !bulk;
  $('confirmGroup').checked = false;
  $('confirmGroup').required = bulk;
  $('confirmation').textContent = t('ვადასტურებ განრიგების შეცვლას (') + ids.length + ')';
  $('scope').textContent = bulk ? t('თბილისის დრო · ცვლილება შეეხება სიაში ახლა მყოფ მოწყობილობებს, მათ შორის ოფლაინ მყოფებსაც.') : t('თბილისის დრო');
  $('wake').value = bulk ? '10:00' : '';
  $('sleep').value = bulk ? '22:00' : '';
  $('hoursMsg').textContent = bulk ? '' : t('იტვირთება…');
  $('saveHours').textContent = bulk ? t('გამოყენება (') + ids.length + ')' : t('შენახვა');
  if (play) {
    $('scope').textContent = play === 'stop' ? t('შეჩერდება შემდეგ გეგმურ გაღვიძებამდე ან ხელით გაშვებამდე. საჭიროა კიოსკი 1.0.12 ან ახალი.') : t('ძილის დროს გაშვება მოქმედებს 15 წუთამდე. გეგმურ დაძინებას არ გადასწევს განახლებულ კიოსკზე.');
    $('confirmation').textContent = t('ვადასტურებ ბრძანებას ჯგუფისთვის') + ' ('+ids.length+')';
    $('saveHours').textContent = play === 'stop' ? t('■ შეჩერება') : t('▶ რეკლამის გაშვება');
    $('saveHours').disabled = false;
    $('hoursMsg').textContent = '';
  }
  $('editor').scrollIntoView({ block: 'center' });
  return target;
}
function groupEditor(mode = false) {
  const ids = filteredDevices().map(d => d.key);
  if (ids.length) openEditor(ids, groupLabel() + ' · ' + ids.length, true, mode);
}
$('groupHours').onclick = () => groupEditor();
$('groupPlay').onclick = () => groupEditor('play');
$('groupStop').onclick = () => groupEditor('stop');
$('list').addEventListener('click', async event => {
  const key = event.target.dataset.id;
  if (!key || !Object.prototype.hasOwnProperty.call(devices, key)) return;
  if(event.target.matches('.inspect')){openDetails(key);return;}
  if(event.target.matches('.sendStop')){
    closeHours();
    await sendCommand([key], 'stop');
    return;
  }
  if (event.target.matches('.sendPlay')) {
    openEditor([key], devices[key].name || key, false, event.target.matches('.sendStop') ? 'stop' : 'play');
    return;
  }
  const target = openEditor([key], devices[key].name || key, false);
  try {
    const response = await fetch(scheduleUrl(key), { cache: 'no-store' });
    if (!response.ok) throw Error('Firebase Rules · HTTP ' + response.status);
    const data = await response.json();
    if (selected !== target) return;
    $('wake').value = data?.wake || '10:00';
    $('sleep').value = data?.sleep || '22:00';
    $('saveHours').disabled = false;
    $('hoursMsg').textContent = '';
  } catch (e) { if (selected === target) $('hoursMsg').textContent = e.message; }
});
$('editor').onsubmit = async event => {
  event.preventDefault();
  const target = selected;
  if (!target || $('saveHours').disabled) return;
  const { ids, bulk, play } = target;
  const wake = $('wake').value, sleep = $('sleep').value;
  if (!play && (!wake || !sleep || wake === sleep)) { $('hoursMsg').textContent = t('აირჩიეთ განსხვავებული დროები'); return; }
  if (bulk && !$('confirmGroup').checked) return;
  $('saveHours').disabled = true;
  $('hoursMsg').textContent = t('ინახება…');
  try {
    if (!session) return;
    if (selected !== target) return;
    if(play){
      await sendCommand(ids,play,bulk);
      if(selected===target)closeHours();
      return;
    }
    const hours = { wake, sleep };
    const endpoint = bulk ? FIREBASE+'/schedules.json' : scheduleUrl(ids[0]);
    const payload = bulk ? Object.fromEntries(ids.map(id => [id, hours])) : hours;
    const res = await fetch(authorized(endpoint), {
      method: bulk ? 'PATCH' : 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
    });
    if (!res.ok) throw Error(t('შენახვა ვერ მოხერხდა · HTTP ') + res.status);
    if (selected === target) {
      $('confirmGroup').checked = false;
      $('hoursMsg').textContent = t('შენახულია · ') + ids.length + t(' მოწყობილობა · ') + wake + ' – ' + sleep;
    }
  } catch (e) {
    if (selected === target) $('hoursMsg').textContent = e.message;
  } finally { if (selected === target) $('saveHours').disabled = false; }
};

let branches={},activeKey=null,notice=null,prior=new Map(),branchLoading=false;
const online=d=>d && d.online!==false && Date.now()-Number(d.lastSeen||0)<OFFLINE_AFTER_MS;
async function adminDB(path,value,method='PUT'){
  const write=value!==undefined;
  const r=await fetch(authorized(FIREBASE+'/'+path+'.json'),write?
    {method,headers:{'Content-Type':'application/json'},body:JSON.stringify(value)}:{cache:'no-store'});
  if(!r.ok)throw Error('Firebase HTTP '+r.status);
  return r.json();
}
function groupLabel(){
  const shop=$('branch').value;
  return [shop?(JSON.parse(shop)||t('ფილიალის გარეშე')):'',$('platform').value].filter(Boolean).join(' · ') || t('ყველა მოწყობილობა');
}
function setBranches(data){
  branches=data||{};
  const select=$('branch'), last=select.value;
  const options=[...new Set(Object.values(branches).filter(x=>typeof x==='string' && x.length))].sort();
  select.replaceChildren(new Option(t('ყველა'),''),new Option(t('ფილიალის გარეშე'),'""'),...options.map(x=>new Option(x,JSON.stringify(x))));
  select.value=last;
  if(select.selectedIndex<0){select.value='';closeHours();}
}
async function loadBranches(){
  if(branchLoading)return;
  const owner=session;
  branchLoading=true;
  try{
    const data=await adminDB('branches');
    if(owner && owner===session){setBranches(data);render();}
  }catch{}finally{branchLoading=false;}
}
$('branch').onchange=()=>{closeHours();render();};
$('saveShop').onclick=async()=>{
  const id=activeKey;
  if(!id)return;
  try{
    const name=$('shop').value.trim();
    await adminDB('branches/'+encodeURIComponent(id),name||null);
    if(activeKey===id)$('shopStatus').textContent=t('შენახულია');
    closeHours();await loadBranches();
  }catch(e){$('shopStatus').textContent=e.message;}
};
function openDetails(key){
  activeKey=key;
  $('shot').hidden=true;
  $('shop').value=branches[key]||'';
  $('shopStatus').textContent='';
  $('details').hidden=false;
  $('details').scrollIntoView({block:'center'});
  updateDetails();
}
$('hideDetails').onclick=()=>{activeKey=null;$('details').hidden=true;$('shot').removeAttribute('src');};
async function updateDetails(){
  const id=activeKey,d=devices[id];
  if(!d)return $('hideDetails').click();
  $('screenName').textContent=d.name||id;
  $('totals').textContent=d.seconds==null?t('საჭიროა განახლება'):
    Number(d.loops||0)+' '+t('სრული ციკლი')+' · '+(Number(d.seconds)/3600).toFixed(2)+' '+t('საათი')+' · '+Math.floor(Number(d.seconds)/60)+' min';
  $('frameInfo').textContent=t('კადრი ჯერ არ არის');
  try{
    const frame=await adminDB('frames/'+encodeURIComponent(id));
    if(id!==activeKey)return;
    if(!frame || !/^[A-Za-z0-9+/=]{1,60000}$/.test(frame.jpeg||'')){$('shot').hidden=true;return;}
    $('shot').src='data:image/jpeg;base64,'+frame.jpeg;
    $('shot').hidden=false;
    $('frameInfo').textContent=[online(d)?d.playing?t('რეკლამა ▶'):t('დამალულია'):t('ოფლაინ'),t('ბოლო კადრი'),ago(frame.at),d.video||''].join(' · ');
  }catch{if(id===activeKey)$('shot').hidden=true;}
}
function notificationLabel(){
  $('notify').textContent=t(localStorage.getItem('alerts')==='1'?'შეტყობინებების გამორთვა':'შეტყობინებების ჩართვა');
}
notificationLabel();
$('notify').onclick=async()=>{
  if(localStorage.getItem('alerts')==='1') localStorage.removeItem('alerts');
  else {
    try{
      if(!window.Notification || await Notification.requestPermission()!=='granted')throw Error();
      localStorage.setItem('alerts','1');
    } catch {alert(msg('სისტემური შეტყობინება მიუწვდომელია. გაფრთხილება პანელში გამოჩნდება.','System alerts unavailable. See warnings in the dashboard.'));}
  }
  notificationLabel();
};
function updateNotices(){
  const down=[];
  for(const [id,d] of Object.entries(devices)){
    const up=!!online(d);
    if(!up){
      down.push(String(d.name||id));
      if(prior.get(id) && localStorage.getItem('alerts')==='1'){
        try{new Notification('smartclickhub · '+t('კავშირი გაწყდა'),{body:String(d.name||id),tag:id});}catch{}
      }
    }
    prior.set(id,up);
  }
  $('alerts').hidden=!down.length;
  $('alerts').textContent=t('ოფლაინ')+' · '+down.length+' — '+down.slice(0,5).join(', ')+(down.length>5?'…':'');
  if(notice?.stamps){
    const {ids,stamps,mode}=notice;
    const ack=ids.filter(id=>Number(devices[id]?.command)===stamps[id] && stamps[id]);
    const applied=ack.filter(id=>online(devices[id]) && devices[id].playing===(mode==='play'));
    const old=ids.filter(id=>devices[id]?.appVersion && /^1\.0\.([0-9]|1[012])$/.test(devices[id].appVersion));
    $('receipt').textContent=[t(mode==='stop'?'შეჩერება':'გაშვება'),t('მიღებულია')+' '+ack.length+'/'+ids.length,
      msg('სტატუსი ემთხვევა','Status matches')+' '+applied.length+'/'+ids.length,
      old.length?t('საჭიროა განახლება')+' '+old.length:'',ack.length<ids.length?t('პასუხის მოლოდინი'):''].filter(Boolean).join(' · ');
  }
}
async function sendCommand(ids,mode,bulk=false){
  const request=notice={ids,mode};
  $('receipt').hidden=false;
  $('receipt').textContent=t('ინახება…');
  const stamp={'.sv':'timestamp'};
  const value=mode==='stop'?{stop:stamp}:stamp;
  const patch=bulk?Object.fromEntries(ids.map(id=>[id,value])):value;
  try{
    const result=await adminDB(bulk?'playRequests':'playRequests/'+encodeURIComponent(ids[0]),patch,bulk?'PATCH':'PUT');
    if(notice!==request)return;
    request.stamps=Object.fromEntries(ids.map(id=>{
      const ack=bulk?result?.[id]:result;
      return [id,mode==='stop'?-Number(ack?.stop):Number(ack)];
    }));
    updateNotices();
    setTimeout(()=>{if(session && notice===request)refresh();},1500);
  }catch(e){if(request===notice)$('receipt').textContent=t('შენახვა ვერ მოხერხდა · HTTP ')+e.message;}
}
async function loadRoles(){
  const owner=session;
  $('roles').hidden=true;
  try{
    if(await adminDB('owners/'+encodeURIComponent(owner.uid))!==true || session!==owner)return;
    const [roles,names]=await Promise.all([adminDB('scheduleAdmins'),adminDB('adminNames')]);
    if(session!==owner)return;
    $('roles').hidden=false;
    $('members').replaceChildren();
    for(const [uid,enabled] of Object.entries(roles||{})){
      if(!enabled || uid===owner.uid)continue;
      const row=document.createElement('div'),label=document.createElement('span'),remove=document.createElement('button');
      label.textContent=names?.[uid]||uid;
      remove.textContent=t('წვდომის გაუქმება');
      remove.onclick=async()=>{
        if(!confirm(remove.textContent+' · '+label.textContent+'?'))return;
        try{
          await adminDB('',{['scheduleAdmins/'+uid]:null,['adminNames/'+uid]:null},'PATCH');
          await loadRoles();
        }catch(e){$('roleStatus').textContent=e.message;}
      };
      row.append(label,remove);$('members').append(row);
    }
  }catch(e){$('roleStatus').textContent=e.message;}
}
$('invite').onsubmit=async e=>{
  e.preventDefault();
  const owner=session;
  const email=$('newEmail').value.trim(),password=$('newPass').value;
  $('newPass').value='';
  $('addUser').disabled=true;
  $('roleStatus').textContent=t('ინახება…');
  try{
    if(!owner || await adminDB('owners/'+encodeURIComponent(owner.uid))!==true)throw Error('Access denied');
    const r=await fetch('https://identitytoolkit.googleapis.com/v1/accounts:signUp?key='+encodeURIComponent(localStorage.getItem('firebaseWebKey')),
      {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password,returnSecureToken:true})});
    const data=await r.json();
    if(!r.ok || !data.localId)throw Error(data.error?.message||'Firebase Auth');
    if(session!==owner)return;
    const uid=data.localId;
    await adminDB('',{['scheduleAdmins/'+uid]:true,['adminNames/'+uid]:email},'PATCH');
    $('newEmail').value='';
    $('roleStatus').textContent=t('ადმინისტრატორი დაემატა');
    await loadRoles();
  }catch(e){$('roleStatus').textContent=e.message;}finally{$('addUser').disabled=false;}
};
document.addEventListener('languagechanged',()=>{notificationLabel();setBranches(branches);if(session)loadRoles();});

const localVersion = window.AdminNative ? window.AdminNative.version() : new URLSearchParams(location.search).get('version');
$('version').textContent = 'smartclickhub Admin · v' + (localVersion || 'dev');
async function checkAdminUpdate() {
  const android = !!window.AdminNative;
  const local = localVersion;
  if (!/^\d+\.\d+\.\d+$/.test(local)) return;
  const base = 'https://github.com/' + REPO + '/releases/download/app-latest/';
  const res = await fetch(base + 'admin-version.json?t=' + Date.now(), { cache: 'no-store' });
  if (!res.ok) throw Error('HTTP ' + res.status);
  const remote = (await res.json()).version;
  if (!/^\d+\.\d+\.\d+$/.test(remote)) throw Error('Invalid version');
  const delta = remote.split('.').map((n, i) => Number(n) - Number(local.split('.')[i])).find(n => n);
  if (!(delta > 0)) return;
  $('download').href = base + (android ? 'smartclickhub-Admin.apk' : 'smartclickhub-Admin-Setup.exe');
  $('download').textContent = t('ხელმისაწვდომია ახალი ვერსია · ') + remote + t(' · ჩამოტვირთვა');
  $('upgrade').hidden = false;
  return true;
}
let lastCheck = 0;
async function checkVersion(manual = false) {
  if ($('checkUpdate').disabled || (!manual && Date.now()-lastCheck < 60000)) return;
  lastCheck = Date.now();
  $('checkUpdate').disabled = true;
  $('updateStatus').textContent = manual ? t('შემოწმება…') : '';
  try {
    const newer = await checkAdminUpdate();
    if (newer) {
      $('updateStatus').textContent = '';
      if (manual) $('upgrade').scrollIntoView({block:'center'});
    } else if (manual) $('updateStatus').textContent = t('ბოლო ვერსია გაქვს');
  } catch {
    if (manual) $('updateStatus').textContent = t('შემოწმება ვერ მოხერხდა');
  } finally { $('checkUpdate').disabled = false; }
}
$('checkUpdate').onclick = () => checkVersion(true);
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkVersion(); });
window.addEventListener('focus', () => checkVersion());
checkVersion();
setInterval(checkVersion, 3600000);

document.addEventListener('languagechanged', () => {
  $('authMsg').textContent = $('updateStatus').textContent = '';
  if (session) {
    closeHours();
    render();
    if ($('upload').classList.contains('active')) loadCurrentVideo();
  }
  if (!$('upgrade').hidden) checkVersion(true);
});
