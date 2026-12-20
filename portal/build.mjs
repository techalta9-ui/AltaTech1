// Produce only the public assets. No service credentials in this directory.
import { mkdirSync, copyFileSync, readFileSync, writeFileSync } from 'node:fs';
mkdirSync('public/admin',{recursive:true});
for (const f of ['index.html','portal.css','portal.js','mark.svg']) copyFileSync('portal/'+f,'public/'+f);
writeFileSync('public/admin/dashboard.css',readFileSync('admin/web/dashboard.css','utf8')+`
#forgot,#resetBack{display:block;color:var(--accent);font:inherit;background:none;border:none;padding:12px 0 0;text-align:center;width:100%;cursor:pointer}
#recovery{max-width:410px;width:calc(100% - 32px);margin:6vh auto;padding:24px;border:1px solid var(--line);border-radius:22px;background:var(--panel)}
#recovery input,#sendReset{width:100%;padding:13px;margin-top:10px}
#recoveryStatus{color:var(--accent);margin-top:14px}
#recoveryStatus.problem{color:var(--bad)}
`);
const read = name => readFileSync('admin/web/'+name,'utf8');
copyFileSync('admin/web/language.js','public/admin/language.js');
const html = read('index.html')
  .replace('<div id="authMsg"', '<a id="forgot" href="#reset" data-recovery="forgot">დაგავიწყდა პაროლი?</a><div id="authMsg"')
  .replace('<div id="workspace"', `<form id="recovery" hidden method="post">
    <h2 data-recovery="title"></h2><p class="hint" data-recovery="help"></p>
    <label><span data-recovery="email"></span><input type="email" autocomplete="email" id="resetEmail" required maxlength="254" placeholder="name@example.com"></label>
    <button type="submit" class="btn" id="sendReset" data-recovery="send"></button>
    <div role="status" id="recoveryStatus"></div>
    <button type="button" id="resetBack" data-recovery="back"></button>
  </form><div id="workspace"`)
  .replace('<title>', '<link rel="icon" href="/mark.svg"><title>')
  .replace(/<footer>.*?<\/footer>/s,'<footer><a href="/">smartclickhub · Downloads</a> · <a href="/#guide">ინსტრუქცია / Guide</a></footer>')
  .replace('<script src="app.js">','<script src="config.js"></script><script src="app.js">')
  .replace('</body>','<script src="recovery.js"></script></body>')
;
writeFileSync('public/admin/index.html',html);
const app = read('app.js').split('const localVersion =')[0]
;
if (app.includes('getToken(') || !app.includes('videoQueue')) throw Error('Unexpected upload implementation');
writeFileSync('public/admin/app.js',app + `
document.addEventListener('languagechanged', () => {
  if (session) { closeHours(); render(); }
});
`);
writeFileSync('public/admin/recovery.js',readFileSync('portal/recovery.js','utf8'));
copyFileSync('portal/config.js','public/admin/config.js');
