// საიდუმლო კომბინაციის სტრიქონის დამუშავება, მაგ: "Control+Shift+Alt+Q"
function keyToVk(key) {
  const k = key.toUpperCase();
  if (/^[A-Z0-9]$/.test(k)) return k.charCodeAt(0);
  const f = /^F([1-9]|1[0-9]|2[0-4])$/.exec(k);
  if (f) return 0x6f + Number(f[1]);
  return null;
}

function parse(str) {
  if (!str || typeof str !== 'string') return null;
  const parts = str.split('+').map((s) => s.trim()).filter(Boolean);
  const r = { ctrl: false, shift: false, alt: false, key: null };
  for (const p of parts) {
    const l = p.toLowerCase();
    if (['control', 'ctrl', 'commandorcontrol', 'cmdorctrl'].includes(l)) r.ctrl = true;
    else if (l === 'shift') r.shift = true;
    else if (['alt', 'option'].includes(l)) r.alt = true;
    else r.key = p.toUpperCase();
  }
  const vk = r.key && keyToVk(r.key);
  // უსაფრთხოება: მინიმუმ ორი მოდიფიკატორი, რომ შემთხვევით ვერავინ გამოვიდეს
  if (!vk || [r.ctrl, r.shift, r.alt].filter(Boolean).length < 2) return null;
  const mods = [r.ctrl && 'Control', r.shift && 'Shift', r.alt && 'Alt'].filter(Boolean);
  return { ...r, vk, accelerator: [...mods, r.key].join('+') };
}

function matchesInput(c, input) {
  if (!c) return false;
  return !!input.control === c.ctrl && !!input.shift === c.shift && !!input.alt === c.alt &&
    String(input.key).toUpperCase() === c.key;
}

module.exports = { parse, matchesInput };
