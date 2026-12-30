process.env.TZ = 'America/New_York'; // has clock changes, unlike UTC

import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { limitTo, put, reset, saved } from './storage.js';
import * as store from '../js/store.js';

const ID = 'systems-engineer/dns#0';
const at = (...parts) => new Date(...parts).getTime();
const NOW = at(2026, 5, 10, 21, 30);

beforeEach(reset);

/* ---------- Scheduling ---------- */

test('a new card moves to box 1 and is due at the start of tomorrow', () => {
  const r = store.grade(ID, true, NOW);
  assert.deepEqual(store.cards()[ID], { box: 1, due: at(2026, 5, 11) });
  assert.deepEqual(r, { before: undefined, moved: true, days: 1 });
});

test('answering again and again before the card is due changes nothing', () => {
  for (let i = 0; i < 5; i++) store.grade(ID, true, NOW + i);
  assert.deepEqual(store.cards()[ID], { box: 1, due: at(2026, 5, 11) });
  assert.equal(store.grade(ID, true, NOW).moved, false);
});

test('a due card climbs one box at a time and stops at 60 days', () => {
  let now = NOW;
  const days = [];
  for (let i = 0; i < 6; i++) {
    days.push(store.grade(ID, true, now).days);
    now = store.cards()[ID].due;
  }
  assert.deepEqual(days, [1, 3, 7, 21, 60, 60]);
});

test('a wrong answer always sends the card back, due now', () => {
  put('cards', { [ID]: { box: 4, due: NOW + 1e9 } });
  store.grade(ID, false, NOW);
  assert.deepEqual(store.cards()[ID], { box: 0, due: NOW });
  assert.deepEqual(store.due(NOW), [ID]);
  store.grade(ID, true, NOW + 1000);
  assert.equal(store.cards()[ID].box, 1);
});

test('due dates stay at midnight when the clocks change', () => {
  store.grade(ID, true, at(2026, 2, 7, 23, 0)); // clocks go forward on 8 March
  store.grade(ID, true, at(2026, 2, 8));
  assert.equal(store.cards()[ID].due, at(2026, 2, 11));
  put('cards', { [ID]: { box: 0, due: 0 } });
  assert.equal(store.grade(ID, true, at(2026, 10, 1, 0, 30)).days, 1); // a 25-hour day
  assert.equal(store.cards()[ID].due, at(2026, 10, 2));
});

test('overruling a wrong mark grades from the card as it was', () => {
  put('cards', { [ID]: { box: 2, due: NOW - 1 } });
  store.overrule(ID, store.grade(ID, false, NOW).before, NOW);
  assert.equal(store.cards()[ID].box, 3);
  const early = store.cards()[ID];
  store.overrule(ID, store.grade(ID, false, NOW).before, NOW);
  assert.deepEqual(store.cards()[ID], early);
  store.overrule('a/b#0', store.grade('a/b#0', false, NOW).before, NOW);
  assert.equal(store.cards()['a/b#0'].box, 1);
});

test('lessonCards lists the cards of one lesson only', () => {
  const c = { box: 1, due: 5 };
  put('cards', { 'c/dns#10': c, 'c/dns#2': c, 'c/dns-2#0': c, 'd/dns#0': c });
  assert.deepEqual(store.lessonCards('c/dns'), [{ n: 2, ...c }, { n: 10, ...c }]);
});

/* ---------- Damaged data ---------- */

test('damaged values read as empty and good ones beside them survive', () => {
  const good = { box: 1, due: 5 };
  put('cards', { [ID]: null, 'a/b#1': good, 'a/b#2': { box: 99, due: 1 }, nonsense: good });
  assert.deepEqual(store.cards(), { 'a/b#1': good });
  assert.deepEqual(store.due(10), ['a/b#1']);
  put('progress', { 'a/b': 'constructor', 'a/c': 'explain' });
  assert.deepEqual(store.progress(), { 'a/c': 'explain' });
  for (const bad of ['null', '[]', '"x"', '{broken']) {
    for (const key of Object.keys(store.KEYS)) {
      saved.set(`iwb:${key}`, bad);
      assert.deepEqual(store.get(key, store.KEYS[key].empty()), store.KEYS[key].empty(), `${key} ${bad}`);
    }
  }
});

/* ---------- Progress file ---------- */

const FULL = {
  progress: { 'c/dns': 'defend' }, cards: { 'c/dns#0': { box: 1, due: at(2026, 5, 11) } },
  steps: { 'c/dns': ['t0-1'] }, mission: 3, guesses: { 'c/dns': 'a guess' }, notes: { 'c/dns': 'a note' },
  labs: { subnet: ['one'] }, skips: { 'c/boot': true }, last: { c: '#/c/lesson/dns' },
};

test('everything exported comes back, and erase clears it', () => {
  Object.entries(FULL).forEach(([k, v]) => put(k, v));
  put('theme', 'dark');
  store.markBackup(NOW);
  const file = store.exportAll();
  assert.deepEqual(JSON.parse(file), { v: store.VERSION, ...FULL });
  store.eraseAll();
  assert.deepEqual(store.cards(), {});
  assert.equal(store.get('mission'), 0);
  assert.equal(store.backup(), 0);
  assert.equal(store.get('theme'), 'dark');
  store.importAll(file);
  for (const [k, v] of Object.entries(FULL)) assert.deepEqual(store.get(k), v);
});

test('an old file imports, its steps are renumbered, and newer keys are left alone', () => {
  put('notes', { 'c/dns': 'keep me' });
  const { progress } = FULL;
  const cards = { 'c/dns#0': { box: 1, due: at(2026, 5, 11, 15, 0) }, 'c/dns#1': { box: 0, due: NOW } };
  store.importAll(JSON.stringify({ progress, cards, steps: { 'c/dns': ['t1-0', 't1-2'] } }));
  assert.deepEqual(store.steps('c/dns'), ['t0-0', 't0-2']);
  assert.equal(store.cards()['c/dns#0'].due, at(2026, 5, 11));
  assert.equal(store.cards()['c/dns#1'].due, NOW);
  assert.equal(store.note('c/dns'), 'keep me');
});

test('a bad file changes nothing and says what is wrong', () => {
  Object.entries(FULL).forEach(([k, v]) => put(k, v));
  const before = new Map(saved);
  const bad = [
    ['nope', /not a progress file/], ['[]', /not a progress file/], ['{}', /not a progress file/],
    [{ progress: {}, cards: { [ID]: null } }, /"cards" has a bad entry, "systems-engineer\/dns#0"/],
    [{ progress: {}, cards: [] }, /"cards" is not/],
    [{ progress: { 'a/b': 'constructor' } }, /"progress"/],
    [{ progress: { 'a/b': 'explain' }, mission: -1 }, /"mission"/],
    [{ progress: {}, steps: { 'a/b': 'x' } }, /"steps"/],
    [{ progress: {}, last: { c: 'javascript:alert(1)' } }, /"last"/],
    [{ progress: {}, skips: { 'a/b': '<img>' } }, /"skips"/], [{ progress: {}, notes: { '<b>/x': 'n' } }, /"notes"/],
    [{ progress: {}, v: 99 }, /newer version/], [{ progress: {}, v: 'x' }, /"v"/],
  ];
  for (const [file, message] of bad) {
    const text = typeof file === 'string' ? file : JSON.stringify(file);
    assert.throws(() => store.importAll(text), message);
    assert.deepEqual(saved, before);
  }
});

test('a file that does not fit is undone', () => {
  put('progress', { 'a/b': 'fuzzy' });
  limitTo(60); // room for the first keys only
  assert.throws(() => store.importAll(JSON.stringify(FULL)), /would not store/);
  assert.deepEqual(store.cards(), {});
  assert.deepEqual(store.progress(), { 'a/b': 'fuzzy' });
});

/* ---------- Old data ---------- */

test('migrate renumbers old steps once', () => {
  put('steps', { 'c/dns': ['t1-0'], 'c/home-lab': ['t0-1'] });
  store.migrate();
  assert.deepEqual(store.get('steps'), { 'c/dns': ['t0-0'], 'c/home-lab': ['t0-1'] });
  assert.equal(store.get('v'), store.VERSION);
  put('steps', { 'c/dns': ['t1-0'] }); // a second exercise, saved by today's code
  store.migrate();
  assert.deepEqual(store.steps('c/dns'), ['t1-0']);
});

test('migrate on a new browser saves only the version', () => {
  store.migrate();
  assert.deepEqual([...saved.keys()], ['iwb:v']);
});

/* ---------- Helpers ---------- */

test('guesses, notes, last page and labs', () => {
  store.setGuess('c/dns', 'mine');
  store.setNote('c/dns', 'text');
  store.setLast('c', '#/c/review');
  assert.equal(store.guess('c/dns'), 'mine');
  assert.equal(store.last('c'), '#/c/review');
  store.setNote('c/dns', '  ');
  assert.deepEqual(store.get('notes'), {});
  assert.equal(store.solveLab('subnet', 'one'), true);
  assert.equal(store.solveLab('subnet', 'one'), false);
  store.solveLab('subnet', 'two');
  assert.deepEqual(store.solvedLabs('subnet'), ['one', 'two']);
  assert.deepEqual(store.solvedLabs('constructor'), []);
});

test('skips can be set and undone together, and make no cards', () => {
  store.setSkips({ 'c/a': true, 'c/b': true });
  store.setSkips({ 'c/a': false, 'c/d': true, 'c/x': false });
  assert.deepEqual(store.skips(), { 'c/b': true, 'c/d': true });
  assert.deepEqual(store.cards(), {});
  assert.deepEqual(store.progress(), {});
});

test('onChange reports the key, and values the browser refuses last for the visit', () => {
  const seen = [];
  const stop = store.onChange((k) => seen.push(k));
  store.grade(ID, true, NOW);
  limitTo(0);
  assert.equal(store.set('mission', 4), false);
  stop();
  assert.equal(store.get('mission'), 4);
  assert.deepEqual(seen, ['cards', 'mission']);
  reset();
  store.set('mission', 0);
});

/* ---------- Backup reminder ---------- */

const DAY = 864e5;
const tenCards = () => put('cards', Object.fromEntries(
  Array.from({ length: 10 }, (_, n) => [`systems-engineer/dns#${n}`, { box: 1, due: NOW }]),
));

test('the backup reminder needs progress worth saving', () => {
  assert.equal(store.backupDue(NOW), false);
  put('cards', { [ID]: { box: 1, due: NOW } });
  assert.equal(store.backupDue(NOW), false);
  tenCards();
  assert.equal(store.backupDue(NOW), true);
});

test('a saved file quiets the reminder for 30 days, and a dismissal for 14', () => {
  tenCards();
  store.putOffBackup(NOW);
  assert.equal(store.backupDue(NOW), false);
  assert.equal(store.backupDue(NOW + 14 * DAY - 1), false);
  assert.equal(store.backupDue(NOW + 14 * DAY), true);
  store.markBackup(NOW + 14 * DAY);
  assert.equal(store.backupDue(NOW + 44 * DAY - 1), false);
  assert.equal(store.backupDue(NOW + 44 * DAY), true);
});

test('a time from a wrong clock does not silence the reminder', () => {
  tenCards();
  put('backup', NOW + 1000 * DAY);
  assert.equal(store.backupDue(NOW), true);
});

test('a dismissal stays out of the file and is erased with the rest', () => {
  store.putOffBackup(NOW);
  assert.equal('reminded' in JSON.parse(store.exportAll()), false);
  store.eraseAll();
  assert.equal(store.get('reminded'), 0);
});
