import { $, $$, esc } from '../dom.js';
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
export function next({ parts, sets }, from, count = 5) {
  const out = []; const d = new Date(from); d.setSeconds(0, 0); d.setMinutes(d.getMinutes() + 1);
  const [mi, h, dom, mo, dow] = sets;
  const starDom = parts[2].startsWith('*'); const starDow = parts[4].startsWith('*');
  const end = new Date(from); end.setFullYear(end.getFullYear() + 9);
  while (out.length < count && d < end) {
    // When both day fields are restricted, cron runs if either one matches.
    const a = dom.has(d.getDate()); const b = dow.has(d.getDay());
    const day = !starDom && !starDow ? a || b : a && b;
    if (!mo.has(d.getMonth() + 1) || !day) { d.setDate(d.getDate() + 1); d.setHours(0, 0); continue; }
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
export default function (el) {
  const EX = ['*/15 * * * *', '30 2 * * *', '0 9 * * 1-5', '0 0 1 * *', '0 3 13 * 5'];
  el.innerHTML = `<label>Schedule <input class="in wide" id="c" value="30 2 * * 1" spellcheck="false" autocomplete="off"></label>
   <p class="hint">minute, hour, day of month, month, day of week</p>
   <div class="chips">${EX.map((e) => `<button type="button" class="chip mono" data-e="${e}">${e}</button>`).join('')}</div>
   <p class="big" id="x" aria-live="polite"></p><ol class="plain" id="n"></ol>`;
  const draw = () => {
    try {
      const p = parse($('#c', el).value); const runs = next(p, new Date());
      $('#x', el).textContent = explain(p);
      $('#n', el).innerHTML = runs.length ? runs.map((d) => `<li>${esc(d.toLocaleString('en', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }))}</li>`).join('') : '<li>This never runs. No such date exists.</li>';
    } catch (e) { $('#x', el).textContent = e.message; $('#n', el).innerHTML = ''; }
  };
  $('#c', el).addEventListener('input', draw);
  $$('[data-e]', el).forEach((b) => b.addEventListener('click', () => { $('#c', el).value = b.dataset.e; draw(); }));
  draw();
}
