const video = document.getElementById('v');
const status = document.getElementById('status');

video.muted = true;
video.defaultMuted = true;
video.volume = 0;
video.loop = true;

let sleeping = false;
window.kiosk.onSleep((value) => {
  sleeping = value;
  document.body.style.visibility = value ? 'hidden' : '';
  document.documentElement.style.background = 'black';
  if (value) { video.pause(); window.kiosk.playing(false); }
  else if (video.dataset.src) play();
});
function play() {
  if (sleeping) return;
  video.muted = true;
  const p = video.play();
  if (p && p.catch) p.catch(() => setTimeout(play, 1000));
}

window.kiosk.onVideo((url) => {
  if (video.dataset.src === url) return;
  video.dataset.src = url;
  video.src = url;
  video.load();
  play();
});

video.addEventListener('playing', () => { status.style.display = 'none'; window.kiosk.playing(true); });
video.addEventListener('waiting', () => window.kiosk.playing(false));
video.addEventListener('pause', () => setTimeout(play, 200));       // არასდროს გაჩერდეს
video.addEventListener('volumechange', () => { if (!video.muted) video.muted = true; });
video.addEventListener('ended', () => { video.currentTime = 0; play(); }); // loop-ის სარეზერვო
video.addEventListener('error', () => {
  status.style.display = 'block';
  window.kiosk.playing(false);
  window.kiosk.videoError();
  setTimeout(() => { if (video.dataset.src) { video.src = video.dataset.src; play(); } }, 3000);
});

// ყოველი შესაძლო შეყვანის გათიშვა გვერდის დონეზეც
for (const ev of ['contextmenu', 'wheel', 'mousedown', 'mouseup', 'click', 'dblclick', 'touchstart',
                  'touchmove', 'touchend', 'keydown', 'keyup', 'dragstart', 'selectstart', 'gesturestart']) {
  window.addEventListener(ev, (e) => { e.preventDefault(); e.stopPropagation(); }, { capture: true, passive: false });
}

const toast = document.getElementById('toast');
let toastTimer;
window.kiosk.onStatus((text) => {
  toast.textContent = text;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 4000);
});

window.kiosk.ready();
