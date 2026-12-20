// Run from the repository root with jsdom 24 available. No production network.
const { JSDOM } = require('jsdom');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const test = require('node:test');
const flush = () => new Promise(resolve => setImmediate(resolve));
for (const android of [true, false]) test(android ? 'Admin Android' : 'Admin Windows', async () => {
  const { window: w } = new JSDOM(fs.readFileSync('admin/web/index.html','utf8'), {
    url: 'https://local.test/?version=1.0.9', runScripts: 'outside-only'
  });
  try {
    w.HTMLElement.prototype.scrollIntoView = () => {};
    if (android) w.AdminNative = { version: () => '1.0.9' };
    let saved, allowed = false, reads = 0;
    w.fetch = async (url, opts = {}) => {
      if (url.includes('devices.json')) {
        reads++;
        assert.ok(url.endsWith('?auth=TEST'));
      }
      if (url.includes('/owners/')) return Response.json(true);
      if (url.includes('/scheduleAdmins.json') || url.includes('/adminNames.json')) return Response.json({});
      if (url.includes('signUp'))return Response.json({localId:'newUID'});
      if (url.includes('scheduleAdmins/')) return new Response(JSON.stringify(allowed));
      if (['PUT','PATCH'].includes(opts.method)) saved = [url, JSON.parse(opts.body)];
      if(url.includes('/branches.json'))return Response.json({abc:'Shop A',xyz:'Shop B'});
      if(url.includes('/frames/'))return Response.json({jpeg:'AAAA',at:Date.now()});
      if(url.includes('playRequests/'))return Response.json({stop:1234});
      return new Response(JSON.stringify(url.includes('devices.json') ?
        { abc:{platform:'Android TV Box',name:'TV',command:-1234,seconds:5400,loops:10,lastSeen:Date.now(),playing:false}, xyz:{platform:'Windows'} } :
        url.includes('signIn') ? {idToken:'TEST',localId:'tester',expiresIn:3600} :
        url.includes('admin-version') ? {version:'1.0.11'} :
        url.includes('schedules') ? {wake:'09:30',sleep:'23:00'} : {assets:[]}));
    };
    if (!android) w.localStorage.setItem('language','en');
    w.eval(fs.readFileSync('admin/web/language.js','utf8')+'\n'+fs.readFileSync('admin/web/app.js','utf8'));
    await flush();
    const el = id => w.document.getElementById(id);
    assert.ok(el('download').href.endsWith(android ? '.apk' : '.exe'));
    assert.equal(el('enter').textContent,android ? 'შესვლა':'Sign in');
    assert.equal(reads,0);
    for (allowed of [false,true]) {
      for (const [k,v] of Object.entries({apiKey:'TEST',pass:'TEST',email:'test@example.com'})) el(k).value = v;
      el('enter').click();
      await flush();
      assert.equal(el('workspace').hidden,!allowed);
      assert.equal(reads,allowed ? 1:0);
    }
    el('platform').value = 'Android TV Box';
    el('platform').onchange();
    assert.equal(w.document.querySelectorAll('.dev').length, 1);
    w.document.querySelector('.editHours').click();
    await flush();
    assert.equal(el('wake').value, '09:30');
    for (const [k,v] of Object.entries({wake:'10:00'})) el(k).value = v;
    el('saveHours').click();
    await flush();
    assert.ok(saved[0].endsWith('/abc.json?auth=TEST'));
    assert.deepEqual(saved[1], {wake:'10:00',sleep:'23:00'});
    for (const [platform,ids] of [['Android TV Box',['abc']],['',['abc','xyz']]]) {
      el('platform').value = platform;
      el('platform').onchange();
      el('groupHours').click();
      saved = null;
      el('saveHours').click();
      await flush();
      assert.equal(saved, null);
      el('confirmGroup').checked = true;
      el('saveHours').click();
      await flush();
      assert.ok(saved[0].endsWith('/schedules.json?auth=TEST'));
      assert.deepEqual(Object.keys(saved[1]),ids);
      assert.deepEqual(saved[1].abc,{wake:'10:00',sleep:'22:00'});
    }
    el('branch').value=JSON.stringify('Shop A');el('branch').onchange();
    assert.equal(w.document.querySelectorAll('.dev').length,1);
    w.document.querySelector('.dev .sendStop').click();await flush();
    assert.ok(saved[0].includes('playRequests/abc.json'));
    assert.deepEqual(saved[1],{stop:{'.sv':'timestamp'}});
    assert.match(el('receipt').textContent,/1\/1/);
    w.document.querySelector('.inspect').click();await flush();
    assert.match(el('totals').textContent,/1.50/);
    assert.equal(el('shot').hidden,false);
    el('hideDetails').click();
    el('branch').value='';el('branch').onchange();
    assert.equal(el('roles').hidden,false);
    el('newEmail').value='new@example.org';
    el('newPass').value='Temporary1234!';
    el('addUser').click();await flush();
    assert.deepEqual(saved[1],{'scheduleAdmins/newUID':true,'adminNames/newUID':'new@example.org'});
    w.document.querySelector('.sendPlay').click();
    el('saveHours').click();
    await flush();
    assert.match(saved[0], /playRequests\/(abc|xyz)\.json/);
    assert.deepEqual(saved[1],{'.sv':'timestamp'});
    for (const mode of ['groupPlay','groupStop']) {
      el(mode).click(); el('confirmGroup').checked = true; el('saveHours').click(); await flush();
      assert.ok(saved[0].endsWith('/playRequests.json?auth=TEST'));
      const at = {'.sv':'timestamp'}; const cmd = mode === 'groupPlay' ? at : {stop:at};
      assert.deepEqual(saved[1],{abc:cmd,xyz:cmd});
    }
  } finally { w.close(); }
});
