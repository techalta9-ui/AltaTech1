const toggle = document.getElementById('lang');
const labels = [...document.querySelectorAll('[data-en]')].map(el => [el,el.textContent]);
function change(lang) {
  document.documentElement.lang = lang;
  document.title = 'smartclickhub · ' + (lang === 'en' ? 'Downloads' : 'ჩამოტვირთვა');
  toggle.textContent = lang === 'en' ? 'ქარ' : 'EN';
  for (const [el,ka] of labels) el.textContent = lang === 'en' ? el.dataset.en : ka;
}
change(localStorage.getItem('language') || 'ka');
toggle.onclick = () => {
  const lang = document.documentElement.lang === 'ka' ? 'en' : 'ka';
  localStorage.setItem('language',lang);
  change(lang);
};
const ua = navigator.userAgent;
const os = /Android TV|GoogleTV|SmartTV|AFT\w+/.test(ua) ? 'tv' :
  /Android/.test(ua) ? 'android' : /Windows/.test(ua) ? 'windows' : /Linux/.test(ua) ? 'linux' : '';
if (os) document.querySelector('[data-os="'+os+'"]').classList.add('match');

function openGuide() {
  if (location.hash !== '#guide') return;
  const guide = document.getElementById('guide');
  guide.open = true;
  guide.scrollIntoView({block:'start'});
}
window.addEventListener('hashchange',openGuide);
openGuide();
