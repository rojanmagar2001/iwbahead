// Home: the patch panel.
import { $, $$, esc, icon, jack } from '../dom.js';
import { advice, main, onLeave, plural, standings, state, url } from '../context.js';
import { LABS } from '../labs/index.js';
import { NAMES, tally } from '../mastery.js';
import { linkRows } from '../parts.js';
import { QUIZ_ID } from '../quiz.js';
import * as store from '../store.js';

const TASTE = [
  ['Memory', () => 'Not memory. If that ran out, programs would be killed and the disk would not complain.'],
  ['Inodes', () => `Yes. Every file needs an inode, and the number is usually fixed when the filesystem is made.
    Millions of tiny files use them up. The full story is in
    <a href="${url('lesson', 'storage')}">Disks and filesystems</a>.`],
  ['Permission', () => 'Not permission. That gives a different error: "Permission denied".'],
];

// What the button says and where it goes, for each kind of advice from guidance.js.
const ACTIONS = {
  review: (a) => [`Review ${plural(a.due, 'question')}`, url('review')],
  resume: (a) => [`Continue: ${a.lesson.short}`, url('lesson', a.lesson.id, ...(a.section ? [a.section] : []))],
  weak: (a) => (a.answer ? [`Answer questions: ${a.lesson.short}`, url('lesson', a.lesson.id, QUIZ_ID)]
    : [`Read again: ${a.lesson.short}`, url('lesson', a.lesson.id)]),
  new: (a) => [`Start: ${a.lesson.short}`, url('lesson', a.lesson.id)],
  answer: (a) => [`Answer questions: ${a.lesson.short}`, url('lesson', a.lesson.id, QUIZ_ID)],
  rate: (a) => [`Rate it again: ${a.lesson.short}`, url('lesson', a.lesson.id, 'rate-h')],
  labs: () => ['Go to the labs', url('labs')],
  done: () => ['Go to Review', url('review')],
};

function nextUp(next) {
  const [label, href] = ACTIONS[next.kind](next);
  const other = next.other
    ? `<p class="other">Or start a new lesson: <a href="${url('lesson', next.other.id)}">${next.other.title}</a></p>` : '';
  return `<section class="next-up" aria-labelledby="next-h"><h2 id="next-h">Next</h2>
    <p>${next.reason}</p>
    <a class="btn big-btn" id="go" href="${href}">${label}${icon('next')}</a>${other}</section>`;
}

function intro(list, next) {
  const { course } = state;
  const hours = Math.round(course.lessons.reduce((sum, l) => sum + l.min, 0) / 60);
  const known = tally(list);
  const fresh = list.filter((s) => s.shown === 'new').length;
  const text = known
    ? `Your ${list.length} lessons: ${known}${fresh ? `, ${fresh} new` : ''}.`
    : `${course.intro} ${course.lessons.length} short lessons, ${LABS.length} labs that run in this page,
      and about ${hours} hours of reading. Free, with no account.`;
  return `<div class="wrap intro"><div><h1>I will be ahead.</h1><p class="where">${text}</p></div>
    <div class="lede">${nextUp(next)}</div></div>`;
}

function courseSwitch() {
  if (state.courses.length < 2) return '';
  const chips = state.courses.map((c) => {
    const current = c.id === state.course.id ? ' aria-current="page"' : '';
    return `<a class="chip" href="#/${c.id}"${current}>${c.title}</a>`;
  });
  return `<nav class="chips" aria-label="Courses">${chips.join('')}</nav>`;
}

function port(s, next) {
  const { lesson, shown } = s;
  const fuzzy = shown === 'learning' && s.rating === 'fuzzy' ? ', fuzzy' : '';
  const words = shown === 'new' ? '<span class="sr">, new</span>'
    : `<span class="sr">, </span><small>${NAMES[shown]}${fuzzy}</small>`;
  return `<li><a class="port ${shown}${lesson === next ? ' next' : ''}" data-l="${lesson.id}"
    href="${url('lesson', lesson.id)}" title="${esc(lesson.sum)}">${jack(shown)}
    <span>${lesson.short}${words}</span></a></li>`;
}

function unit(track, list, next) {
  const own = list.filter((s) => s.lesson.track === track);
  return `<section class="unit" style="--c:var(--${track.color})" aria-labelledby="t-${track.id}">
    <h3 id="t-${track.id}">${track.title}<small>${tally(own) || plural(own.length, 'lesson')}</small></h3>
    <ol>${own.map((s) => port(s, next)).join('')}</ol>
  </section>`;
}

// What the words on the panel mean, and why a rating alone does not make a lesson solid.
function legend(list) {
  const rated = list.filter((s) => s.shown === 'learning' && ['explain', 'defend'].includes(s.rating)).length;
  const note = rated ? `<p>You rated ${plural(rated, 'lesson')} as known that ${rated === 1 ? 'shows' : 'show'} as
    learning. Your ratings are saved, but only answers make a lesson solid.</p>` : '';
  return `<div class="legend"><ul>
      <li>${jack('learning')}<span><strong>Learning</strong>: you have started.</span></li>
      <li>${jack('solid')}<span><strong>Solid</strong>: every question right twice in a row, on different days.
        The cable plugs in.</span></li>
      <li>${jack('strong')}<span><strong>Strong</strong>: every question right four times in a row.</span></li>
      ${list.some((s) => s.shown === 'skipped') ? `<li>${jack('skipped')}<span><strong>Skipped</strong>: you chose to
        leave it out. Open it to put it back.</span></li>` : ''}</ul>${note}</div>`;
}

// Tracks where a check could still find something to skip.
function checks(list) {
  const open = state.course.tracks.filter((t) => list
    .some((s) => s.lesson.track === t && ['new', 'learning'].includes(s.shown)));
  if (!open.length) return '';
  return `<section><h2>Know some of this already?</h2>
    <p>Take a short check of a track. It tells you which lessons to study and which you can skip.</p>
    <ul class="chips">${open.map((t) => `<li><a class="chip" href="${url('check', t.id)}"><span
      class="sr">Check </span>${t.title}</a></li>`).join('')}</ul></section>`;
}

const taste = () => `<section class="taste"><h2>Every lesson starts with a question</h2>
  <div class="prose"><p>You guess, then you compare. It feels slower than reading and you remember more.
    Try one:</p>
    <p class="q">A disk is 33% full, but the server says "No space left on device". What ran out?</p></div>
  <div class="opts" id="taste">${TASTE.map(([t], i) => `
    <button type="button" class="opt" data-i="${i}">${t}</button>`).join('')}</div>
  <p id="taste-a" aria-live="polite"></p></section>`;

function backupReminder() {
  if (!store.backupDue()) return '';
  const last = store.backup();
  const when = last ? `You last saved it to a file on ${new Date(last).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}.`
    : 'You have not saved it to a file yet.';
  return `<section class="backup" id="backup" aria-labelledby="backup-h"><h2 id="backup-h">Keep a copy of your progress</h2>
    <p>Your progress is only in this browser, and clearing its data would erase it. ${when}</p>
    <div class="row"><button type="button" class="btn quiet" data-export>Save progress to a file</button>
      <button type="button" class="link" id="not-now">Not now</button></div></section>`;
}

const labRows = () => LABS.slice(0, 5)
  .map((l) => ({ href: url('labs', l.id), title: l.title, text: l.about }));
const guideRows = () => state.course.guides
  .map((g) => ({ href: url('guide', g.id), title: g.title, text: g.sum }));

export function home() {
  const { course } = state;
  const list = standings();
  const next = advice(list);
  main.innerHTML = `<div class="home">${intro(list, next)}
    <div class="wrap">${courseSwitch()}
      <div class="panel" id="panel"><h2 class="sr">All lessons</h2>
        ${course.tracks.map((t) => unit(t, list, next.lesson)).join('')}
        <svg class="cables" aria-hidden="true"></svg></div>
      ${legend(list)}
    </div></div>
    <div class="wrap below">
      ${backupReminder()}
      ${checks(list)}
      ${taste()}
      <section><h2>Labs you can use right now</h2>${linkRows(labRows())}
        <p><a href="${url('labs')}">See all ${LABS.length} labs</a></p></section>
      <section><h2>Guides to keep open while you work</h2>${linkRows(guideRows())}</section>
    </div>`;
  startBackup();
  startTaste();
  startCables();
}

// Once the reader has saved a file or said "Not now", a line of text takes the reminder's place, so
// the page does not jump and the keyboard keeps its position.
function startBackup() {
  const box = $('#backup');
  if (!box) return;
  $('#not-now').addEventListener('click', () => store.putOffBackup());
  const stop = store.onChange((key) => {
    if (!['backup', 'reminded'].includes(key) || store.backupDue()) return;
    stop();
    const focused = box.contains(document.activeElement);
    const text = key === 'backup' ? 'Progress saved to iwbahead-progress.json. Keep it somewhere other than this device.'
      : 'This will stay away for two weeks. You can save your progress at any time, at the bottom of the page.';
    box.removeAttribute('aria-labelledby');
    box.innerHTML = `<p tabindex="-1">${text}</p>`;
    if (focused) box.firstChild.focus();
  });
  onLeave(stop);
}

function startTaste() {
  $('#taste').addEventListener('click', (e) => {
    const button = e.target.closest('[data-i]');
    if (!button) return;
    $$('.opt', $('#taste')).forEach((x) => x.classList.remove('right', 'wrong'));
    const [name, why] = TASTE[button.dataset.i];
    button.classList.add(name === 'Inodes' ? 'right' : 'wrong');
    $('#taste-a').innerHTML = why();
  });
}

function startCables() {
  const panel = $('#panel');
  let drawn = false;
  document.fonts.ready.then(() => {
    if (!panel.isConnected) return;
    drawCables(!matchMedia('(prefers-reduced-motion: reduce)').matches);
    drawn = true;
  });
  const observer = new ResizeObserver(() => { if (drawn) drawCables(false); });
  observer.observe(panel);
  onLeave(() => observer.disconnect());
}

const cableColour = (unitEl) => getComputedStyle(unitEl).getPropertyValue('--c');

// Solid lessons in a row are joined by short patch leads. The main cable runs from the
// "Next" button, round the side of the rack, and up into the lesson it is about.
function drawCables(animate) {
  const svg = $('.cables');
  const panel = $('#panel');
  const box = panel.getBoundingClientRect();
  svg.setAttribute('viewBox', `0 0 ${box.width} ${box.height}`);
  if (innerWidth < 900) { svg.innerHTML = ''; return; }

  // The bottom centre of an element, measured from the panel's corner.
  const at = (el) => {
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2 - box.left, y: r.bottom - box.top };
  };
  svg.innerHTML = $$('.unit', panel).map((u) => patchLeads(u, at)).join('') + mainCable(box, at, animate);
}

const isSolid = (port) => port.matches('.solid, .strong');

function patchLeads(unitEl, at) {
  const colour = cableColour(unitEl);
  const ports = $$('.port', unitEl);
  return ports.slice(1).map((right, i) => {
    const left = ports[i];
    if (!isSolid(left) || !isSolid(right)) return '';
    const a = at($('.jack', left));
    const b = at($('.jack', right));
    return `<path d="M${a.x} ${a.y - 3} C${a.x} ${a.y + 22} ${b.x} ${b.y + 22} ${b.x} ${b.y - 3}"
      stroke="${colour}"/>`;
  }).join('');
}

function mainCable(box, at, animate) {
  const go = $('#go');
  const next = $('.port.next');
  if (!go || !next) return '';
  const start = go.getBoundingClientRect();
  const end = at($('.jack', next));
  const x = start.right - box.left;
  const y = start.top + start.height / 2 - box.top;
  const side = box.width + 14;
  const low = end.y + 13;
  const r = 12; // corner radius
  // Leaves the side of the button, so it never crosses the text below it.
  const path = [
    `M${x} ${y} H${side - r} Q${side} ${y} ${side} ${y + r}`,
    `V${low - r} Q${side} ${low} ${side - r} ${low}`,
    `H${end.x + r} Q${end.x} ${low} ${end.x} ${low - r} V${end.y - 6}`,
  ].join(' ');
  return `<path class="main${animate ? ' run' : ''}" pathLength="1" d="${path}"
    stroke="${cableColour(next.closest('.unit'))}"/>`;
}
