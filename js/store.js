// Everything the site remembers lives in this browser's localStorage, under the "iwb:" prefix.
// KEYS is the one list of what is saved. Reading, exporting, importing and erasing all use it.

const PREFIX = 'iwb:';

// Version of the saved data. Raise it, and add a step to upgrade(), when a key changes meaning.
export const VERSION = 1;

export const LEVELS = {
  fuzzy: 'Still fuzzy',
  explain: 'I can explain it',
  defend: 'I can defend it',
};

// Days until a card in each box returns.
export const DAYS = [0, 1, 3, 7, 21, 60];

/* ---------- What is saved ---------- */

const isMap = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const isText = (x) => typeof x === 'string';
const isCount = (x) => Number.isInteger(x) && x >= 0;

const PAGE_ID = /^[\w-]+\/[\w-]+$/; // course/lesson
const CARD_ID = /^[\w-]+\/[\w-]+#\d+$/; // course/lesson#position
const NAME = /^[\w-]+$/;

const isLevel = (x) => isText(x) && Object.hasOwn(LEVELS, x);
const isCard = (x) => isMap(x) && isCount(x.box) && x.box < DAYS.length
  && Number.isFinite(x.due) && x.due >= 0 && x.due <= 8.64e15; // the last date JavaScript has
const listOf = (re) => (x) => Array.isArray(x) && x.every((v) => isText(v) && re.test(v));

// A map saves many entries, checked one by one, so one bad entry does not cost the others.
const map = (idRe, valid) => ({
  empty: () => ({}),
  problem(value) {
    if (!isMap(value)) return 'is not a list of entries';
    const bad = Object.entries(value).find(([id, v]) => !idRe.test(id) || !valid(v));
    return bad ? `has a bad entry, "${bad[0]}"` : '';
  },
  clean(value) {
    if (!isMap(value)) return {};
    return Object.fromEntries(Object.entries(value).filter(([id, v]) => idRe.test(id) && valid(v)));
  },
});
const single = (empty, valid) => ({
  empty: () => empty,
  problem: (value) => (valid(value) ? '' : 'has a bad value'),
  clean: (value) => (valid(value) ? value : empty),
});

// `file: false` stays out of the progress file. `keep: true` survives "Erase progress".
export const KEYS = {
  progress: map(PAGE_ID, isLevel),
  cards: map(CARD_ID, isCard),
  steps: map(PAGE_ID, listOf(/^t\d+-\d+$/)),
  mission: single(0, isCount),
  guesses: map(PAGE_ID, isText),
  notes: map(PAGE_ID, isText),
  labs: map(NAME, listOf(NAME)),
  skips: map(PAGE_ID, (x) => x === true),
  last: map(NAME, (x) => isText(x) && x.startsWith('#/')),
  backup: { ...single(0, (x) => Number.isFinite(x) && x >= 0), file: false },
  // When the backup reminder was last put away.
  reminded: { ...single(0, (x) => Number.isFinite(x) && x >= 0), file: false },
  theme: { ...single(null, (x) => x === 'light' || x === 'dark'), file: false, keep: true },
  v: { ...single(0, isCount), file: false, keep: true },
};
const fileKeys = Object.keys(KEYS).filter((k) => KEYS[k].file !== false);
const erasedKeys = Object.keys(KEYS).filter((k) => !KEYS[k].keep);

/* ---------- Reading and writing ---------- */

const unsaved = new Map(); // values the browser refused to store: kept for this visit only
const watchers = new Set();

// Call fn(key) after a saved value changes. Returns a function that stops it.
export function onChange(fn) {
  watchers.add(fn);
  return () => watchers.delete(fn);
}

// Another tab saved something. name: the localStorage key, or null when all of it was cleared.
export function changedElsewhere(name) {
  const keys = name === null ? Object.keys(KEYS) : name.startsWith(PREFIX) ? [name.slice(PREFIX.length)] : [];
  keys.forEach((key) => watchers.forEach((fn) => fn(key)));
}

function read(key) {
  if (unsaved.has(key)) return unsaved.get(key);
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw === null ? undefined : JSON.parse(raw);
  } catch { return undefined; }
}

// A missing or damaged value reads as empty, so bad data can never stop a page from loading.
export function get(key, fallback = KEYS[key].empty()) {
  const value = read(key);
  return value === undefined ? fallback : KEYS[key].clean(value);
}

// Returns false when the browser would not store the value (private mode, or storage is full).
export function set(key, value) {
  let stored = true;
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
    unsaved.delete(key);
  } catch {
    unsaved.set(key, value);
    stored = false;
  }
  watchers.forEach((fn) => fn(key));
  return stored;
}

const entry = (key, id) => { const all = get(key); return Object.hasOwn(all, id) ? all[id] : undefined; };
function setEntry(key, id, value) {
  const all = get(key);
  if (value === undefined) delete all[id]; else all[id] = value;
  return set(key, all);
}

/* ---------- Lessons ---------- */

// progress: { "course/lesson": "fuzzy" | "explain" | "defend" }
export const progress = () => get('progress');
export const rate = (id, level) => setEntry('progress', id, level || undefined);

// Ticked steps of a "Try it" exercise, as ["t0-0", "t0-2"].
export const steps = (id) => entry('steps', id) ?? [];
export const setSteps = (id, list) => setEntry('steps', id, list);

// Free text. An empty text removes the entry.
export const guess = (id) => entry('guesses', id) ?? '';
export const setGuess = (id, text) => setEntry('guesses', id, text.trim() ? text : undefined);
export const note = (id) => entry('notes', id) ?? '';
export const setNote = (id, text) => setEntry('notes', id, text.trim() ? text : undefined);

// Lessons the reader chose to skip after a placement check. Not mastery: it only takes them
// off the list of what to do next.
export const skips = () => get('skips');
// changes: { "course/lesson": true to skip, false to put it back }.
export function setSkips(changes) {
  const all = get('skips');
  for (const [id, on] of Object.entries(changes)) {
    if (on) all[id] = true; else delete all[id];
  }
  return set('skips', all);
}

// The last lesson opened in a course and the section reached, as "#/course/lesson/dns/section".
export const last = (course) => entry('last', course) ?? '';
export const setLast = (course, hash) => setEntry('last', course, hash);

/* ---------- Labs ---------- */

export const solvedLabs = (lab) => entry('labs', lab) ?? [];
// Returns true the first time a challenge is solved.
export function solveLab(lab, challenge) {
  const done = solvedLabs(lab);
  if (done.includes(challenge)) return false;
  setEntry('labs', lab, [...done, challenge]);
  return true;
}

/* ---------- Review cards (Leitner boxes) ---------- */

export const cards = () => get('cards');

// The cards of one lesson, in question order: [{ n, box, due }].
export const lessonCards = (id) => Object.entries(cards())
  .filter(([k]) => k.startsWith(`${id}#`))
  .map(([k, c]) => ({ n: Number(k.slice(id.length + 1)), ...c }))
  .sort((a, b) => a.n - b.n);

// The start of the local day, `days` days after `now`. Counting in dates keeps it right
// when the clocks change.
function dayStart(now, days = 0) {
  const d = new Date(now);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days).getTime();
}
export const daysUntil = (due, now = Date.now()) => Math.max(0,
  Math.round((dayStart(due) - dayStart(now)) / 86400000));

// A right answer moves a new or due card up a box. A right answer before the card is due
// changes nothing, so answering again and again proves nothing. A wrong answer always
// sends the card back to the start, due at once.
// Returns { before, moved, days }: the card as it was, whether it changed, days until it returns.
export function grade(id, right, now = Date.now()) {
  const before = entry('cards', id);
  const moved = !right || !before || before.due <= now;
  let card = before;
  if (moved) {
    const box = right ? Math.min((before?.box ?? 0) + 1, DAYS.length - 1) : 0;
    card = { box, due: box ? dayStart(now, DAYS[box]) : now };
    setEntry('cards', id, card);
  }
  return { before, moved, days: daysUntil(card.due, now) };
}

// "I was right": undo a wrong grade using the `before` it returned, then grade it right.
export function overrule(id, before, now = Date.now()) {
  setEntry('cards', id, before);
  return grade(id, true, now);
}

export const due = (now = Date.now()) => Object.entries(cards())
  .filter(([, c]) => c.due <= now).map(([id]) => id);

/* ---------- Old data ---------- */

// Turns data saved by an older version into today's form. Missing keys stay missing.
function upgrade(data, from) {
  const out = { ...data };
  if (from < 1) {
    // Exercises used to share a counter with the guess box above them. Every lesson had one
    // guess box before its one exercise, so its steps were t1-*. They are t0-* now.
    if (out.steps) {
      out.steps = Object.fromEntries(Object.entries(out.steps)
        .map(([id, list]) => [id, [...new Set(list.map((s) => s.replace(/^t1-/, 't0-')))]]));
    }
    // Cards used to come due at the time of day they were answered.
    if (out.cards) {
      out.cards = Object.fromEntries(Object.entries(out.cards)
        .map(([id, c]) => [id, c.box ? { ...c, due: dayStart(c.due) } : c]));
    }
  }
  return out;
}

// Run once, before the first page is drawn.
export function migrate() {
  const from = get('v');
  if (from >= VERSION) return;
  const saved = Object.fromEntries(fileKeys.filter((k) => read(k) !== undefined).map((k) => [k, get(k)]));
  const now = upgrade(saved, from);
  const stored = Object.keys(now).map((k) => (now[k] === saved[k] ? true : set(k, now[k])));
  if (stored.every(Boolean)) set('v', VERSION);
}

/* ---------- Progress file ---------- */

export const backup = () => get('backup');
export const markBackup = (now = Date.now()) => set('backup', now);
export const putOffBackup = (now = Date.now()) => set('reminded', now);

const WORTH_SAVING = 10; // answered questions, ratings, notes, guesses and labs, counted together
const BACKUP_DAYS = 30;
const QUIET_DAYS = 14;

// True when there is progress to lose, no file was saved for a month, and the reader has not put
// the reminder away in the last two weeks.
export function backupDue(now = Date.now()) {
  const size = ['cards', 'progress', 'notes', 'guesses', 'labs']
    .reduce((sum, k) => sum + Object.keys(get(k)).length, 0);
  // A time in the future comes from a clock that was wrong, so it counts as long ago.
  const recent = (time, days) => time <= now && now - time < days * 86400000;
  return size >= WORTH_SAVING && !recent(backup(), BACKUP_DAYS) && !recent(get('reminded'), QUIET_DAYS);
}

export function exportAll() {
  const data = Object.fromEntries(fileKeys.map((k) => [k, get(k)]));
  return JSON.stringify({ v: VERSION, ...data }, null, 2);
}

// Replaces saved data with the file's. Checks the whole file before it writes anything, and
// throws an Error with a readable message if any part is wrong. Keys the file does not have,
// such as notes in an old file, are left as they are.
export function importAll(text) {
  let file;
  try { file = JSON.parse(text); } catch { throw new Error('this is not a progress file'); }
  if (!isMap(file) || !isMap(file.progress)) throw new Error('this is not a progress file');
  const from = Object.hasOwn(file, 'v') ? file.v : 0;
  if (!isCount(from)) throw new Error('"v" has a bad value');
  if (from > VERSION) throw new Error('the file is from a newer version of this site, so reload first');
  const found = fileKeys.filter((k) => Object.hasOwn(file, k));
  for (const k of found) {
    const problem = KEYS[k].problem(file[k]);
    if (problem) throw new Error(`"${k}" ${problem}`);
  }
  const data = upgrade(Object.fromEntries(found.map((k) => [k, file[k]])), from);
  const before = Object.fromEntries(found.map((k) => [k, get(k)]));
  if (!found.every((k) => set(k, data[k]))) {
    found.forEach((k) => set(k, before[k]));
    throw new Error('this browser would not store it');
  }
}

export const eraseAll = () => erasedKeys.forEach((k) => set(k, KEYS[k].empty()));
