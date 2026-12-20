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
    let saved;
    w.fetch = async (url, opts = {}) => {
      if (opts.method === 'PUT') saved = [url, JSON.parse(opts.body)];
      return new Response(JSON.stringify(url.includes('devices.json') ?
        { abc:{platform:'Android TV Box',name:'TV'}, xyz:{platform:'Windows'} } :
        url.includes('signIn') ? {idToken:'TEST',expiresIn:3600} :
        url.includes('admin-version') ? {version:'1.0.11'} :
        url.includes('schedules') ? {wake:'09:30',sleep:'23:00'} : {assets:[]}));
    };
    w.eval(fs.readFileSync('admin/web/app.js','utf8'));
    await flush();
    const el = id => w.document.getElementById(id);
    assert.ok(el('download').href.endsWith(android ? '.apk' : '.exe'));
    el('platform').value = 'Android TV Box';
    el('platform').onchange();
    assert.equal(w.document.querySelectorAll('.dev').length, 1);
    w.document.querySelector('.editHours').click();
    await flush();
    assert.equal(el('wake').value, '09:30');
    for (const [k,v] of Object.entries({wake:'10:00',apiKey:'TEST',pass:'TEST',email:'test@example.com'})) el(k).value = v;
    el('saveHours').click();
    await flush();
    assert.ok(saved[0].endsWith('/abc.json?auth=TEST'));
    assert.deepEqual(saved[1], {wake:'10:00',sleep:'23:00'});
  } finally { w.close(); }
});
