import { $$, esc } from '../dom.js';
import { challenges, hiddenNote, refs, uid } from './challenges.js';

const F = [['minute', 0, 59], ['hour', 0, 23], ['day of month', 1, 31], ['month', 1, 12], ['day of week', 0, 7]];
const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DOW = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const NAMES = [null, null, null, MON, DOW];
export function parse(expr) {
  const parts = expr.trim().split(/\s+/);
  if (parts.length !== 5) throw new Error(`A schedule has five fields. This one has ${expr.trim() ? parts.length : 0}.`);
  const sets = parts.map((p, i) => {
    const [name, lo, hi] = F[i]; const set = new Set();
    const num = (v) => {
      const k = NAMES[i] ? NAMES[i].findIndex((n) => n.slice(0, 3).toLowerCase() === v.toLowerCase()) : -1;
      const n = k >= 0 ? k + (i === 3 ? 1 : 0) : /^\d+$/.test(v) ? +v : NaN;
      if (!(n >= lo && n <= hi)) throw new Error(`"${v}" does not work for ${name}. Use ${lo} to ${hi}.`);
      return n;
    };
    for (const item of p.split(',')) {
      const m = /^(\*|\w+(?:-\w+)?)(?:\/(\d+))?$/.exec(item);
      if (!m || m[2] === '0') throw new Error(`Cannot read "${item}" in the ${name} field.`);
      let [a, b] = m[1] === '*' ? [lo, i === 4 ? 6 : hi] : m[1].split('-').map(num);
      if (b === undefined) b = m[2] ? hi : a;
      if (b < a) throw new Error(`The range "${m[1]}" runs backwards.`);
      for (let n = a; n <= b; n += +(m[2] ?? 1)) set.add(i === 4 ? n % 7 : n);
    }
    return set;
  });
  return { parts, sets };
}
// When both day fields are restricted, cron runs if either one matches.
function onDay({ parts, sets }, d) {
  const dom = sets[2].has(d.getDate()); const dow = sets[4].has(d.getDay());
  return !parts[2].startsWith('*') && !parts[4].startsWith('*') ? dom || dow : dom && dow;
}
export function next(schedule, from, count = 5) {
  const out = []; const d = new Date(from); d.setSeconds(0, 0); d.setMinutes(d.getMinutes() + 1);
  const [mi, h, , mo] = schedule.sets;
  const end = new Date(from); end.setFullYear(end.getFullYear() + 9);
  while (out.length < count && d < end) {
    if (!mo.has(d.getMonth() + 1) || !onDay(schedule, d)) { d.setDate(d.getDate() + 1); d.setHours(0, 0); continue; }
    if (!h.has(d.getHours())) { d.setHours(d.getHours() + 1, 0); continue; }
    if (mi.has(d.getMinutes())) out.push(new Date(d));
    d.setMinutes(d.getMinutes() + 1);
  }
  return out;
}
const list = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`);
export function explain({ parts, sets }) {
  const [mi, h, dom, mo, dow] = sets.map((s) => [...s].sort((a, b) => a - b));
  const step = (p) => /^\*\/(\d+)$/.exec(p)?.[1];
  let t;
  if (mi.length === 1 && h.length <= 4) t = `At ${list(h.map((x) => `${String(x).padStart(2, '0')}:${String(mi[0]).padStart(2, '0')}`))}`;
  else {
    t = parts[0] === '*' ? 'Every minute' : step(parts[0]) ? `Every ${step(parts[0])} minutes` : `At minute ${list(mi)}`;
    t += parts[1] === '*' ? (parts[0] === '*' || step(parts[0]) ? '' : ' of every hour') : step(parts[1]) ? `, every ${step(parts[1])} hours` : `, during hour ${list(h)}`;
  }
  const days = [];
  if (parts[2] !== '*') days.push(`on day ${list(dom)} of the month`);
  if (parts[4] !== '*') days.push(`on ${list(dow.map((x) => DOW[x]))}`);
  t += days.length ? ` ${days.join(parts[2].startsWith('*') || parts[4].startsWith('*') ? ' and ' : ' or ')}` : ', every day';
  if (parts[3] !== '*') t += ` in ${list(mo.map((x) => MON[x - 1]))}`;
  return `${t}.`;
}

/* ---------- Challenges ---------- */

const gap = (got, want) => ([...got].some((x) => !want.has(x)) ? 'It includes values it should not.' : 'It misses some values.');
const same = (a, b) => a.size === b.size && [...a].every((x) => b.has(x));

// Compares when two schedules run, not how they are written. Names the field to look at.
export function compare(text, wanted) {
  let got;
  try { got = parse(text); } catch (e) { return e.message; }
  const want = parse(wanted);
  const [m, h, , mo] = got.sets;
  const [wm, wh, , wmo] = want.sets;
  if (!same(m, wm) && !same(h, wh) && same(m, wh) && same(h, wm)) return 'The right numbers are in the wrong places. Which field comes first?';
  if (!same(m, wm)) return `Look at the minute field again. ${gap(m, wm)}`;
  if (!same(h, wh)) return `Look at the hour field again. ${gap(h, wh)}`;
  if (!same(mo, wmo)) return `Look at the month field again. ${gap(mo, wmo)}`;
  let extra = false; let missed = false;
  // Four years hold every mix of date and weekday that matters here.
  for (const d = new Date(2026, 0, 1); d.getFullYear() < 2030; d.setDate(d.getDate() + 1)) {
    if (!wmo.has(d.getMonth() + 1)) continue;
    const a = onDay(got, d); const b = onDay(want, d);
    extra ||= a && !b;
    missed ||= b && !a;
  }
  if (extra) return `It runs on days it should not. ${got.parts[2] !== '*' && got.parts[4] !== '*' ? 'When both day fields are set, either one is enough.' : 'Look at the two day fields.'}`;
  return missed ? 'It misses some days. Look at the two day fields.' : '';
}
const write = (wanted, hint, why) => ({ hides: true, hint, why, check: (_, { text }) => compare(text, wanted) });
export const CHALLENGES = {
  nightly: write(
    '15 3 * * *',
    'The first field is the minute and the second is the hour. A * means every value.',
    'Minute first, then hour. That order catches everyone once.',
  ),
  weekdays: write(
    '30 8 * * 1-5',
    'A dash makes a range. In the last field, Sunday is 0 and Monday is 1.',
    'The day-of-month field stays *, so only the weekday decides.',
  ),
  'office-hours': write(
    '*/10 9-16 * * *',
    'A slash makes steps: */5 is every five. The hour range includes its last hour, all the way to the final minute.',
    'The range ends at 16, not 17. With 17 it would keep running until 17:50.',
  ),
  quarterly: write(
    '0 0 1 1,4,7,10 *',
    'Commas make a list. "Once in each of those months" means you must choose a day of the month too.',
    'In the month field, */3 means the same: it counts 1, 4, 7, 10.',
  ),
  'either-day': {
    hides: true,
    fields: [{ name: 'n', label: 'Runs in that month' }],
    hint: 'Both day fields are set. cron runs when either one matches, so list the first seven days, then add the Mondays that are not among them.',
    why: 'It runs on days 1 to 7, and on every Monday: 8, 15, 22 and 29 too. For the first Monday only, use 0 6 1-7 * * and test the weekday in the command.',
    check({ n }) {
      if (n === 11) return '';
      if (n === 1) return 'That is what your colleague expects. cron does not combine two day fields that way.';
      if (n === 5) return 'That counts only the Mondays. What does 1-7 add?';
      if (n === 7) return 'That counts only the first seven days. What does the last field add?';
      if (n === 12) return 'Close. One day matches both fields, but it runs only once.';
      if (n === 30) return 'Not every day matches. List the days that match at least one field.';
      return 'Write out the days that match the first day field, then the days that match the second.';
    },
  },
};

export default function (el) {
  const EX = ['*/15 * * * *', '30 2 * * *', '0 9 * * 1-5', '0 0 1 * *', '0 3 13 * 5'];
  const id = uid();
  el.innerHTML = `<label>Schedule <input class="in wide" data-r="text" aria-describedby="${id}" value="30 2 * * 1" spellcheck="false" autocomplete="off" autocapitalize="none"></label>
   <p class="hint">minute, hour, day of month, month, day of week</p><p class="err" data-r="err" id="${id}" aria-live="polite"></p>
   <div data-result><div class="chips" role="group" aria-label="Examples">${EX.map((e) => `<button type="button" class="chip mono" data-e="${e}">${e}</button>`).join('')}</div>
   <p class="big" data-r="words" aria-live="polite"></p><ol class="plain" data-r="runs"></ol></div>${hiddenNote}`;
  const at = refs(el);
  let open = null; // the challenge being worked on
  const show = (d) => d.toLocaleString('en', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const draw = () => {
    let error = ''; let words = ''; let runs = '';
    try {
      const p = parse(at('text').value);
      words = explain(p);
      runs = next(p, new Date()).map((d) => `<li>${esc(show(d))}</li>`).join('') || '<li>This never runs. No such date exists.</li>';
    } catch (e) { error = e.message; }
    // During a challenge the field starts empty, and Check explains what is wrong with it.
    at('err').textContent = open ? '' : error;
    at('text').setAttribute('aria-invalid', Boolean(error) && !open);
    at('words').textContent = words;
    at('runs').innerHTML = runs;
  };
  at('text').addEventListener('input', draw);
  $$('[data-e]', el).forEach((b) => b.addEventListener('click', () => { at('text').value = b.dataset.e; draw(); }));
  draw();
  return challenges(el, {
    lab: 'cron',
    specs: CHALLENGES,
    state: () => ({ text: at('text').value }),
    onOpen(id) {
      open = id;
      at('text').value = id ? '' : '30 2 * * 1';
      draw();
    },
  }).stop;
}
