// Produce only the public assets. No service credentials in this directory.
import { mkdirSync, copyFileSync, readFileSync, writeFileSync } from 'node:fs';
mkdirSync('public/admin',{recursive:true});
for (const f of ['index.html','portal.css','portal.js']) copyFileSync('portal/'+f,'public/'+f);
copyFileSync('admin/web/dashboard.css','public/admin/dashboard.css');
const read = name => readFileSync('admin/web/'+name,'utf8');
writeFileSync("public/admin/language.js",read("language.js").replace("ის ამ მოწყობილობაზე ინახება.","ბრაუზერში მხოლოდ ამ სესიისთვის გამოიყენება.").replace("It is stored on this device","It is kept in memory").replace("is stored on this device","is kept in memory"));
const html = read('index.html')
  .replace(/<footer>.*?<\/footer>/s,'<footer><a href="/">AltaKiosk · Downloads</a></footer>')
  .replace('<script src="app.js">','<script src="config.js"></script><script src="app.js">')
  .replace('ის ამ მოწყობილობაზე ინახება.','ბრაუზერში მხოლოდ ამ სესიისთვის გამოიყენება.');
writeFileSync('public/admin/index.html',html);
const app = read('app.js').split('const localVersion =')[0]
  .replace(/const store = [\s\S]*?\n};/, 'let uploadToken = "";\nconst store = { get: () => uploadToken, set: value => { uploadToken = value; } };')
  .replace('stream?.close();','stream?.close(); store.set("");')
  ;
if (app.includes("localStorage.getItem('gh_token')") || !app.includes('const store = { get:')) throw Error('Unexpected Admin storage implementation');
writeFileSync('public/admin/app.js',app + `
document.addEventListener('languagechanged', () => {
  if (session) { closeHours(); render(); }
});
`);
copyFileSync('portal/config.js','public/admin/config.js');
