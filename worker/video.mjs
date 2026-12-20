import {playlist} from './playlist.mjs';
import {createSign,createHash} from 'node:crypto';
const root = 'https://altakiosk-8c685-default-rtdb.europe-west1.firebasedatabase.app';
const repo = '/repos/techalta9-ui/AltaTech1/releases';
const service = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
if(service.project_id !== 'altakiosk-8c685') throw Error('Unexpected project');
const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
const iat = Math.floor(Date.now()/1000);
const aud = 'https://oauth2.googleapis.com/token';
const jwt = encode({alg:'RS256',typ:'JWT'})+'.'+encode({iss:service.client_email,aud,iat,exp:iat+1800,
  scope:'https://www.googleapis.com/auth/firebase.database https://www.googleapis.com/auth/userinfo.email'});
const assertion = jwt+'.'+createSign('RSA-SHA256').update(jwt).sign(service.private_key,'base64url');
async function request(url,opts,source) {
  const r = await fetch(url,{redirect:'error',signal:AbortSignal.timeout(300000),...opts});
  if (!r.ok) throw Error(source+' HTTP '+r.status);
  return r.status===204 ? null : r.json();
}
const {access_token} = await request(aud,{method:'POST',body:new URLSearchParams({
  grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion})},'Firebase auth');
if (!access_token) throw Error('Missing access token');
function db(path,value) {
  return request(root+'/'+path+'.json'+(value===undefined?'':'?print=silent'),{
    method:value===undefined?'GET':'PUT',body:JSON.stringify(value),
    headers:{Authorization:'Bearer '+access_token}},'Database');
}
function gh(path,method='GET',body) {
  const upload = Buffer.isBuffer(body);
  return request('https://'+(upload?'uploads':'api')+'.github.com'+repo+path,{
    method,body:upload?body:JSON.stringify(body),headers:{Authorization:'Bearer '+process.env.GITHUB_TOKEN,
      'Content-Type':upload?'video/mp4':'application/json','User-Agent':'smartclickhub-Publisher'}},'Release '+method);
}
// Bootstrap only the existing project administrator, never a new account.
if(process.env.GITHUB_EVENT_NAME==='push' && !await db('owners')){
  const admins=await db('scheduleAdmins');
  const uid=Object.keys(admins||{}).find(id=>admins[id]===true && createHash('sha256').update(id).digest('hex')==='850d6d67788cb89b456e91818b36c2fdda939a9f26ca396ebec9068901e9acbe');
  if(!uid)throw Error('Original owner not found');
  await db('owners/'+uid,true);
  console.log('Owner enabled');
}
const job = await db('videoQueue/job');
if (process.env.GITHUB_EVENT_NAME==='schedule' && !['queued','expired','writing'].includes(job?.state)) process.exit(0);
const release = await gh('/latest');
if (release.tag_name !== 'v1' || release.prerelease || release.draft) throw Error('Unexpected video release');
console.log('Database and video release accessible');
async function checkAdmin() {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(job.uid) || await db('scheduleAdmins/'+job.uid)!==true)
    throw Error('Admin permission required');
}
async function publish() {
  await checkAdmin();
  if(!Number.isInteger(job.size)||job.size<12||job.size>209715200) throw Error('Size');
  let file=Buffer.alloc(job.size), step=1048576;
  for(let offset=0;offset<file.length;offset+=step) {
    const data = await db('videoQueue/parts/'+job.id+'/'+offset/step);
    if(typeof data !== 'string') throw Error('Missing chunk');
    const part=Buffer.from(data,'base64');
    if(part.length!==Math.min(step,file.length-offset)) throw Error('Chunk size');
    part.copy(file,offset);
  }
  if(file.toString('latin1',4,8)!=='ftyp') throw Error('Invalid MP4 header');
  if(job.sizes)file=playlist(file,job.sizes);
  const name='video.mp4', temp='pending-'+job.id, backup='previous-'+job.id;
  const rename=(a,name)=>gh('/assets/'+a.id,'PATCH',{name});
  const remove=a=>gh('/assets/'+a.id,'DELETE');
  const hash='sha256:'+createHash('sha256').update(file).digest('hex');
  const current=release.assets.find(a=>a.name.toLowerCase()===name);
  if(current?.digest===hash) return;
  const existing=release.assets.find(a=>a.name===temp);
  const asset=existing || await gh('/'+release.id+'/assets?name='+temp,'POST',file);
  try {
    if(asset.size!==file.length || asset.state!=='uploaded' || (asset.digest && asset.digest!==hash)) throw Error('Upload mismatch');
    await checkAdmin();
    if(current) await rename(current,backup);
    try { await rename(asset,name); }
    catch(e) {
      if(current) await rename(current,name);
      throw e;
    }
  } catch(e) {
    const check=await gh('/assets/'+asset.id);
    if(check.name===temp) await remove(asset);
    throw e;
  }
  const old=current || release.assets.find(a=>a.name===backup);
  if(old) await remove(old).catch(()=>console.warn('Backup retained'));
}
if(job && /^[a-f0-9-]{36}$/.test(job.id)) {
  if(job.state==='writing' && Date.now()-job.at>3600000) {
    // Claim only an unchanged interrupted upload.
    const url=root+'/videoQueue/job.json';
    const headers={Authorization:'Bearer '+access_token};
    const r=await fetch(url,{headers:{...headers,'X-Firebase-ETag':'true'}});
    if(!r.ok || !r.headers.get('etag')) throw Error('Cannot verify stale upload');
    const last=await r.json();
    if(last?.id!==job.id || last.state!=='writing') process.exit(0);
    await request(url,{method:'PUT',headers:{...headers,'if-match':r.headers.get('etag')},body:JSON.stringify({...job,state:'expired'})},'Expire');
    job.state='expired';
  }
  if(['queued','expired'].includes(job.state)) {
    let state='error';
    try {
      if(job.state==='queued') {await publish(); state='done';}
    } finally {
      await db('videoQueue/parts/'+job.id,null);
      await db('videoQueue/job',{...job,state,at:{'.sv':'timestamp'}});
    }
  }
}
