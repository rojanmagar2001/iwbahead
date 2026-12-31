// The challenge panel that every lab shows above its controls.
//
// A lab describes each challenge in CHALLENGES, keyed by the id in index.js:
//   check(answers, state)  returns '' when it is solved, or feedback that does not give the answer
//   hint                   shown when the reader asks
//   why                    shown when it is solved
//   fields                 [{ name, label, unit }] a number, { text: true } for text,
//                          { options: [...] } for a choice (the answer is its position)
//   hides                  true when the lab's own results, marked data-result, would give it away
import { $, $$, esc, icon } from '../dom.js';
import { onChange, solvedLabs, solveLab } from '../store.js';
import { findLab } from './index.js';

let made = 0;
// Two copies of a lab can be on one page, so an id must be new each time.
export const uid = () => `lab-${++made}`;
// Finds an element of one lab by its data-r name.
export const refs = (root) => (name) => $(`[data-r="${name}"]`, root);

// Reads "62", "1,500", "86,4", "/26" or "25 %". Returns NaN for anything else.
export function toNumber(text, unit = '') {
  let t = text.trim().toLowerCase();
  if (unit && t.endsWith(unit.toLowerCase())) t = t.slice(0, -unit.length).trim();
  t = t.replace(/^\/\s*/, '').replace(/,(?=\d{3}(\D|$))/g, '').replace(',', '.');
  return /^(\d+\.?\d*|\.\d+)$/.test(t) ? Number(t) : NaN;
}

// Turns what was typed into { answers } or { problem }.
export function readAnswers(fields, raw) {
  const answers = {};
  for (const f of fields) {
    const text = (raw[f.name] ?? '').trim();
    if (!text) return { problem: f.options ? 'Choose an answer first.' : 'Type an answer first.' };
    answers[f.name] = f.text ? text : toNumber(text, f.options ? '' : f.unit);
    if (Number.isNaN(answers[f.name])) return { problem: 'Type a number, such as 12 or 12.5.' };
  }
  return { answers };
}

const field = (f, id) => {
  const label = `<label for="${id}">${f.label}</label>`;
  if (f.options) {
    const options = f.options.map((o, i) => `<option value="${i}">${esc(o)}</option>`).join('');
    return `<div class="ch-field">${label}<select class="in" id="${id}" name="${f.name}">
      <option value="">Choose one</option>${options}</select></div>`;
  }
  return `<div class="ch-field">${label}<span class="ch-in"><input class="in" id="${id}" name="${f.name}"
    autocomplete="off" autocapitalize="none" spellcheck="false"${f.text ? '' : ' inputmode="decimal"'}>${f.unit ?? ''}</span></div>`;
};

// options:
//   lab, specs   the lab's id and its CHALLENGES
//   state()      what check() receives as its second argument
//   onOpen(id)   prepares the lab for a challenge. id is null when the reader goes back to exploring
//   live         the lab decides when a challenge is solved, so there is no Check button
//   always       a challenge is always open
//   finished     shown when a live lab has no challenges left
// Returns { id(), solve(text), fail(text), stop() }.
export function challenges(root, { lab, specs, state = () => ({}), onOpen = () => {}, live, always, finished = '' }) {
  const list = findLab(lab).challenges;
  const key = uid();
  let at = -1;
  let turn = 0;
  let again = false; // doing solved challenges again, so go through the whole list

  const panel = document.createElement('section');
  panel.className = 'ch';
  panel.setAttribute('aria-label', 'Challenges');
  panel.innerHTML = `
    <div class="ch-head"><p><strong>Challenges</strong> <span class="num ch-count"></span></p>
      <button type="button" class="btn quiet ch-toggle"></button></div>
    <form class="ch-body" novalidate hidden>
      <div class="chips" role="group" aria-label="Choose a challenge">${list.map((c, i) => `
        <button type="button" class="chip" data-go="${i}">${i + 1}${icon('check')}</button>`).join('')}</div>
      <p class="ch-goal" tabindex="-1"${live ? ' aria-live="polite"' : ''}></p>
      <div class="ch-fields"></div>
      <div class="row"><button class="btn ch-check"${live ? ' hidden' : ''}>Check</button>
        <button type="button" class="btn quiet ch-hint"></button>
        <button type="button" class="btn quiet ch-next" hidden>Next challenge${icon('next')}</button></div>
      <p class="ch-tip" aria-live="polite"></p>
    </form>
    <p class="ch-say" role="status"></p>`;
  const part = (name) => $(`.ch-${name}`, panel);
  root.prepend(panel);

  const isSolved = (c) => solvedLabs(lab).includes(c.id);
  // The first unsolved challenge after the open one, then from the start. -1 if none is left.
  const nextOpen = () => [...list.keys()].map((i) => (at + 1 + i) % list.length)
    .find((i) => !isSolved(list[i])) ?? -1;

  const following = () => { const i = nextOpen(); return i < 0 && again && at + 1 < list.length ? at + 1 : i; };

  function say(text, kind = '') {
    const mine = ++turn;
    const el = part('say');
    el.textContent = '';
    el.className = `ch-say ${kind}`;
    // Emptied first, so a screen reader repeats a message that has not changed.
    if (text) requestAnimationFrame(() => { if (mine === turn) el.textContent = text; });
  }

  function count() {
    const solved = list.filter(isSolved).length;
    part('count').textContent = `${solved} of ${list.length} solved`;
    const idle = solved === 0 ? 'Start a challenge' : solved < list.length ? 'Next challenge' : 'Do them again';
    part('toggle').textContent = at >= 0 ? 'Back to exploring' : idle;
    part('toggle').hidden = Boolean(always);
    $$('[data-go]', panel).forEach((b, i) => {
      const done = isSolved(list[i]);
      b.classList.toggle('done', done);
      b.setAttribute('aria-pressed', i === at);
      b.setAttribute('aria-label', `Challenge ${i + 1}${done ? ', solved' : ''}`);
    });
  }

  function open(i, focus = true) {
    at = i;
    again = list.every(isSolved);
    const c = list[i];
    const spec = specs[c?.id];
    part('body').hidden = !c;
    $$('[data-result]', root).forEach((el) => { el.hidden = Boolean(spec?.hides); });
    $$('[data-hidden-note]', root).forEach((el) => { el.hidden = !spec?.hides; });
    part('next').hidden = true;
    part('tip').textContent = '';
    say(c && !live && isSolved(c) ? 'You have solved this one. You can do it again.' : '');
    if (c) {
      part('goal').textContent = c.text;
      part('fields').innerHTML = (spec.fields ?? []).map((f, k) => field(f, `${key}-${k}`)).join('');
      part('hint').textContent = 'Show a hint';
      part('hint').hidden = !spec.hint;
    }
    count();
    onOpen(c?.id ?? null);
    if (focus) (c ? part('goal') : part('toggle')).focus();
  }

  // Live labs move on by themselves, so the reader can keep typing in the lab.
  function solve(text) {
    const n = at + 1;
    solveLab(lab, list[at].id);
    const next = following();
    if (live && !always) {
      open(next, false);
      say(`Challenge ${n} solved. ${next < 0 ? `That was the last one. ${finished}` : text}`, 'good');
      return;
    }
    part('next').hidden = next < 0;
    say(`Solved. ${text}${next < 0 ? ' That was the last one.' : ''}`, 'good');
  }
  const fail = (text) => say(text, text ? 'bad' : '');

  part('toggle').addEventListener('click', () => open(at >= 0 ? -1 : Math.max(0, nextOpen())));
  part('next').addEventListener('click', () => open(Math.max(0, following())));
  $$('[data-go]', panel).forEach((b) => b.addEventListener('click', () => open(Number(b.dataset.go))));
  part('hint').addEventListener('click', () => {
    const { hint, answer } = specs[list[at].id];
    if (answer && part('tip').textContent) {
      part('tip').textContent = `One way: ${answer}. Type it yourself, because your fingers need the practice.`;
      return;
    }
    part('tip').textContent = hint;
    if (answer) part('hint').textContent = 'Show an answer';
  });
  part('body').addEventListener('submit', (e) => {
    e.preventDefault();
    if (live) return;
    const spec = specs[list[at].id];
    const raw = Object.fromEntries(new FormData(part('body')));
    const { answers, problem } = readAnswers(spec.fields ?? [], raw);
    const wrong = problem ?? spec.check(answers, state());
    if (wrong) fail(wrong); else solve(spec.why);
  });

  // Another copy of this lab may change what is solved.
  const unwatch = onChange((k) => { if (k === 'labs') count(); });
  const first = nextOpen();
  if (always) open(Math.max(0, first), false);
  else if (live && first >= 0) open(first, false);
  else count();
  return { id: () => list[at]?.id, solve, fail, stop: unwatch };
}

// Shown in place of results that would give a challenge away.
export const hiddenNote = '<p class="hint" data-hidden-note hidden>Results are hidden during this challenge. Go back to exploring to see them.</p>';
