// Home: the patch panel.
import { $, $$, esc, icon, jack } from '../dom.js';
import { level, main, nextLesson, onLeave, state, url } from '../context.js';
import { LABS } from '../labs/index.js';
import { linkRows } from '../parts.js';
import { LEVELS } from '../store.js';

const TASTE = [
  ['Memory', () => 'Not memory. If that ran out, programs would be killed and the disk would not complain.'],
  ['Inodes', () => `Yes. Every file needs an inode, and the number is usually fixed when the filesystem is made.
    Millions of tiny files use them up. The full story is in
    <a href="${url('lesson', 'storage')}">Disks and filesystems</a>.`],
  ['Permission', () => 'Not permission. That gives a different error: "Permission denied".'],
];

function intro(done, next) {
  const { course } = state;
  const hours = Math.round(course.lessons.reduce((sum, l) => sum + l.min, 0) / 60);
  const text = done
    ? `You have finished ${done} of ${course.lessons.length} lessons.
      ${next ? '' : 'Every port on the panel is connected.'}`
    : `${course.intro} ${course.lessons.length} short lessons, ${LABS.length} labs that run in this page,
      and about ${hours} hours of reading. Free, with no account.`;
  const button = next
    ? `<a class="btn big-btn" id="go" href="${url('lesson', next.id)}">${done ? 'Continue' : 'Start'}:
      ${esc(next.short)}${icon('next')}</a>`
    : `<a class="btn big-btn" href="${url('review')}">Keep it fresh${icon('next')}</a>`;
  return `<div class="wrap intro"><h1>I will be ahead.</h1>
    <div class="lede"><p>${text}</p>${button}</div></div>`;
}

function courseSwitch() {
  if (state.courses.length < 2) return '';
  const chips = state.courses.map((c) => {
    const current = c.id === state.course.id ? ' aria-current="page"' : '';
    return `<a class="chip" href="#/${c.id}"${current}>${c.title}</a>`;
  });
  return `<nav class="chips" aria-label="Courses">${chips.join('')}</nav>`;
}

function port(lesson, next) {
  const lv = level(lesson);
  const cls = ['port', lv && 'plugged', lv === 'fuzzy' && 'fuzzy', lesson === next && 'next'];
  return `<li><a class="${cls.filter(Boolean).join(' ')}" data-l="${lesson.id}"
    href="${url('lesson', lesson.id)}" title="${esc(lesson.sum)}">${jack(lv ? 'plugged' : '')}
    <span>${lesson.short}<span class="sr">${lv ? `, ${LEVELS[lv]}` : ''}</span></span></a></li>`;
}

const unit = (t, next) => `
  <section class="unit" style="--c:var(--${t.color})" aria-labelledby="t-${t.id}">
    <h3 id="t-${t.id}">${t.title}<small>${t.lessons.filter(level).length} of ${t.lessons.length}</small></h3>
    <ol>${t.lessons.map((l) => port(l, next)).join('')}</ol>
  </section>`;

const taste = () => `<section class="taste"><h2>Every lesson starts with a question</h2>
  <div class="prose"><p>You guess, then you compare. It feels slower than reading and you remember more.
    Try one:</p>
    <p class="q">A disk is 33% full, but the server says "No space left on device". What ran out?</p></div>
  <div class="opts" id="taste">${TASTE.map(([t], i) => `
    <button type="button" class="opt" data-i="${i}">${t}</button>`).join('')}</div>
  <p id="taste-a" aria-live="polite"></p></section>`;

const labRows = () => LABS.slice(0, 5)
  .map((l) => ({ href: url('labs', l.id), title: l.title, text: l.about }));
const guideRows = () => state.course.guides
  .map((g) => ({ href: url('guide', g.id), title: g.title, text: g.sum }));

export function home() {
  const { course } = state;
  const next = nextLesson();
  main.innerHTML = `<div class="home">${intro(course.lessons.filter(level).length, next)}
    <div class="wrap">${courseSwitch()}
      <div class="panel" id="panel"><h2 class="sr">All lessons</h2>
        ${course.tracks.map((t) => unit(t, next)).join('')}
        <svg class="cables" aria-hidden="true"></svg></div>
      <p class="legend">Finish a lesson and its cable plugs in. ${jack('plugged fuzzy')} means you marked it
        as still fuzzy.</p>
    </div></div>
    <div class="wrap below">
      ${taste()}
      <section><h2>Labs you can use right now</h2>${linkRows(labRows())}
        <p><a href="${url('labs')}">See all ${LABS.length} labs</a></p></section>
      <section><h2>Guides to keep open while you work</h2>${linkRows(guideRows())}</section>
    </div>`;
  startTaste();
  startCables();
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

// Finished lessons in a row are joined by short patch leads. The main cable runs from the
// start button, round the side of the rack, and up into the next lesson.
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

function patchLeads(unitEl, at) {
  const colour = cableColour(unitEl);
  const ports = $$('.port', unitEl);
  return ports.slice(1).map((right, i) => {
    const left = ports[i];
    if (!left.matches('.plugged') || !right.matches('.plugged')) return '';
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
  const x = start.right - 40 - box.left;
  const y = start.bottom - box.top;
  const side = box.width + 14;
  const lane = -18; // height of the run above the panel
  const low = end.y + 13;
  const r = 12; // corner radius
  const path = [
    `M${x} ${y} V${lane - r} Q${x} ${lane} ${x + r} ${lane}`,
    `H${side - r} Q${side} ${lane} ${side} ${lane + r}`,
    `V${low - r} Q${side} ${low} ${side - r} ${low}`,
    `H${end.x + r} Q${end.x} ${low} ${end.x} ${low - r} V${end.y - 6}`,
  ].join(' ');
  return `<path class="main${animate ? ' run' : ''}" pathLength="1" d="${path}"
    stroke="${cableColour(next.closest('.unit'))}"/>`;
}
