// Everything the site remembers lives in this browser's localStorage.
const mem = {};
export function get(key, fallback) {
  try {
    const raw = localStorage.getItem('iwb:' + key);
    return raw === null ? (mem[key] ?? fallback) : JSON.parse(raw);
  } catch { return mem[key] ?? fallback; }
}
export function set(key, value) {
  mem[key] = value;
  try { localStorage.setItem('iwb:' + key, JSON.stringify(value)); } catch { /* private mode: keep it in memory */ }
}

export const LEVELS = {
  fuzzy: 'Still fuzzy',
  explain: 'I can explain it',
  defend: 'I can defend it',
};

// progress: { "course/lesson": "fuzzy" | "explain" | "defend" }
export const progress = () => get('progress', {});
export function rate(id, level) {
  const p = progress();
  if (level) p[id] = level; else delete p[id];
  set('progress', p);
}

// Leitner boxes: a right answer moves the card up a box, a wrong one sends it back to the start.
const DAYS = [0, 1, 3, 7, 21, 60];
const DAY = 86400000;
export const cards = () => get('cards', {});
export function grade(id, right, now = Date.now()) {
  const all = cards();
  const box = right ? Math.min((all[id]?.box ?? 0) + 1, DAYS.length - 1) : 0;
  all[id] = { box, due: now + DAYS[box] * DAY };
  set('cards', all);
  return DAYS[box];
}
export const due = (now = Date.now()) => Object.entries(cards()).filter(([, c]) => c.due <= now).map(([id]) => id);

export function exportAll() {
  return JSON.stringify({ progress: progress(), cards: cards(), steps: get('steps', {}) }, null, 2);
}
export function importAll(text) {
  const d = JSON.parse(text);
  const isMap = (x) => x && typeof x === 'object' && !Array.isArray(x);
  if (!isMap(d) || !isMap(d.progress)) throw new Error('not a progress file');
  for (const v of Object.values(d.progress)) if (!(v in LEVELS)) throw new Error('unknown level');
  set('progress', d.progress);
  set('cards', isMap(d.cards) ? d.cards : {});
  set('steps', isMap(d.steps) ? d.steps : {});
}
