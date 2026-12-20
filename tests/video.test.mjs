import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync} from 'node:crypto';

for(const mode of ['ok','denied','rename failure']) test('video publisher: '+mode,async()=>{
  const key=generateKeyPairSync('rsa',{modulusLength:2048}).privateKey;
  process.env.FIREBASE_SERVICE_ACCOUNT=JSON.stringify({project_id:'altakiosk-8c685',client_email:'test@example.org',private_key:key.export({format:'pem',type:'pkcs8'})});
  process.env.GITHUB_TOKEN='test-only';
  const job={state:'queued',size:12,id:'a'.repeat(36),uid:'demo'};
  const parts=Buffer.from('0000ftyp0000');
  const assets=[{id:1,name:'video.mp4'}];
  let status,cleared=false;
  const original=global.fetch;
  global.fetch=async(url,opts)=>{
    const path=new URL(url).pathname;
    if(path==='/token') return Response.json({access_token:'sample'});
    if(path==='/videoQueue/job.json') {
      if(opts.method==='PUT')status=JSON.parse(opts.body).state;
      return Response.json(job);
    }
    if(path.startsWith('/videoQueue/parts/')) {
      if(opts.method==='PUT') cleared=opts.body==='null';
      return Response.json(parts.toString('base64'));
    }
    if(path==='/scheduleAdmins/demo.json')return Response.json(mode!=='denied');
    if(path.endsWith('/latest'))return Response.json({tag_name:'v1',id:42,assets});
    if(path.endsWith('/42/assets')){
      assert.deepEqual(opts.body,parts);
      assets.push({name:'pending-'+job.id,id:2,size:12,state:'uploaded'});
      return Response.json(assets[1]);
    }
    const index=assets.findIndex(a=>path.endsWith('/assets/'+a.id));
    assert.ok(index>=0);
    if(opts.method==='PATCH'){
      if(mode==='rename failure' && assets[index].id===2)return new Response(null,{status:500});
      assets[index].name=JSON.parse(opts.body).name;
    }
    if(opts.method==='DELETE') {assets.splice(index,1);return new Response(null,{status:204});}
    return Response.json(assets[index]);
  };
  try {
    const run=import('../worker/video.mjs?mode='+encodeURIComponent(mode));
    if(mode==='ok') await run;
    else await assert.rejects(run, mode==='denied'?/permission/:/HTTP 500/);
    assert.equal(status,mode==='ok'?'done':'error');
    assert.equal(cleared,true);
    assert.deepEqual(assets.map(a=>[a.id,a.name]),[[mode==='ok'?2:1,'video.mp4']]);
  } finally {global.fetch=original;}
});
