// Produce only the public assets. No service credentials in this directory.
import { mkdirSync, copyFileSync, readFileSync, writeFileSync } from 'node:fs';
mkdirSync('public/admin',{recursive:true});
for (const f of ['index.html','portal.css','portal.js','mark.svg']) copyFileSync('portal/'+f,'public/'+f);
copyFileSync('admin/web/dashboard.css','public/admin/dashboard.css');
const read = name => readFileSync('admin/web/'+name,'utf8');
copyFileSync('admin/web/language.js','public/admin/language.js');
const html = read('index.html')
  .replace('<title>', '<link rel="icon" href="/mark.svg"><title>')
  .replace(/<footer>.*?<\/footer>/s,'<footer><a href="/">smartclickhub · Downloads</a> · <a href="/#guide">ინსტრუქცია / Guide</a></footer>')
  .replace('<script src="app.js">','<script src="config.js"></script><script src="app.js">')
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
copyFileSync('portal/config.js','public/admin/config.js');
