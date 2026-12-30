// A lesson or a guide.
import { $, $$, icon, jack } from '../dom.js';
import {
  level, loadDoc, main, missing, onLeave, savedId, setTitle, state, stillHere, url,
} from '../context.js';
import { inline } from '../md.js';
import { mountLabs, resourceList } from '../parts.js';
import { lessonQuiz } from '../quiz.js';
import * as store from '../store.js';

export async function doc(kind, id) {
  const { course } = state;
  const isLesson = kind === 'lesson';
  const list = isLesson ? course.lessons : course.guides;
  const item = list.find((x) => x.id === id);
  if (!item) return missing();
  const here = stillHere();
  const text = await loadDoc(kind, id);
  if (!here()) return;

  const at = list.indexOf(item);
  const [prev, next] = [list[at - 1], list[at + 1]];
  setTitle(item.title);
  main.innerHTML = `<div class="doc" style="--c:var(--${item.track?.color ?? 'aqua'})">
    ${header(item, isLesson)}
    <div class="wrap cols">${siblings(item, kind)}
      <article class="prose">${text.html}
        ${isLesson ? rating(item) + deeper(item) : ''}
        ${pager(kind, prev, next)}</article>
      ${contents(text.toc)}
    </div></div>`;

  const quizEl = $('[data-quiz]');
  if (quizEl) lessonQuiz(quizEl, text.quiz, savedId(item));
  mountLabs(main);
  startSteps(savedId(item));
  if (isLesson) startRating(item, next);
  followContents(text.toc);
}

/* ---------- Markup ---------- */

function header(item, isLesson) {
  const parent = isLesson ? `<a href="${url()}">Lessons</a> / ${item.track.title}`
    : `<a href="${url('guides')}">Guides</a>`;
  return `<header class="band"><div class="wrap"><p class="crumb">${parent}</p>
    <h1>${item.title}</h1><p class="sum">${item.sum}</p>
    <p class="meta">${item.min} minutes to read${isLesson ? '. The practice takes longer.' : ''}</p>
  </div></header>`;
}

// The rest of the track, or all guides.
function siblings(item, kind) {
  const isLesson = kind === 'lesson';
  const title = isLesson ? item.track.title : 'Guides';
  const links = (isLesson ? item.track.lessons : state.course.guides).map((s) => {
    const current = s === item ? ' aria-current="page"' : '';
    const mark = isLesson ? jack(level(s) ? 'plugged' : '') : '';
    return `<li><a href="${url(kind, s.id)}"${current}>${mark}<span>${s.short ?? s.title}</span></a></li>`;
  });
  return `<nav class="rail" aria-label="${title}"><h2>${title}</h2><ol>${links.join('')}</ol></nav>`;
}

const rating = (item) => `<section class="rate" aria-labelledby="rate-h">
  <h2 id="rate-h">How well do you know it now?</h2>
  <p>Could you explain it to a friend? Could you answer someone who disagrees?</p>
  <div class="row" id="rate">${Object.entries(store.LEVELS).map(([k, v]) => `
    <button type="button" class="opt" data-v="${k}" aria-pressed="${level(item) === k}">${v}</button>`)
    .join('')}</div>
  <p id="rated" aria-live="polite"></p></section>`;

function deeper(item) {
  const list = item.links.map((id) => state.course.resources.find((r) => r.id === id));
  return `<section class="more"><h2>Go deeper</h2>${resourceList(list)}</section>`;
}

function pager(kind, prev, next) {
  const back = prev ? `<a href="${url(kind, prev.id)}">${icon('prev')}
    <span><small>Previous</small>${prev.title}</span></a>` : '<span></span>';
  const on = next ? `<a class="fwd" href="${url(kind, next.id)}">
    <span><small>Next</small>${next.title}</span>${icon('next')}</a>` : '';
  return `<nav class="pager" aria-label="Previous and next">${back}${on}</nav>`;
}

function contents(toc) {
  if (toc.length < 3) return '';
  const links = toc.map((h) => `<li><a href="#${h.id}" data-jump="${h.id}">${inline(h.text)}</a></li>`);
  return `<nav class="toc" aria-label="On this page"><h2>On this page</h2><ol>${links.join('')}</ol></nav>`;
}

/* ---------- Behaviour ---------- */

function startRating(item, next) {
  const describe = () => {
    const lv = level(item);
    if (!lv) return '';
    if (lv === 'fuzzy') {
      return `Saved. It will wait for you on the <a href="${url('review')}">Review page</a>.`;
    }
    const then = next ? `Next: <a href="${url('lesson', next.id)}">${next.title}</a>.`
      : 'That was the last lesson.';
    return `Saved. The cable is plugged in. ${then}`;
  };
  $('#rated').innerHTML = describe();
  $('#rate').addEventListener('click', (e) => {
    const button = e.target.closest('[data-v]');
    if (!button) return;
    const picked = button.dataset.v;
    store.rate(savedId(item), level(item) === picked ? null : picked); // a second click undoes it
    const now = level(item);
    $$('#rate .opt').forEach((x) => x.setAttribute('aria-pressed', String(now === x.dataset.v)));
    $('.rail [aria-current] .jack').classList.toggle('plugged', !!now);
    $('#rated').innerHTML = describe();
  });
}

// Remembers which steps of a "Try it" exercise are ticked.
function startSteps(id) {
  const ticked = new Set(store.steps(id));
  for (const box of $$('[data-step]')) {
    box.checked = ticked.has(box.dataset.step);
    box.addEventListener('change', () => {
      if (box.checked) ticked.add(box.dataset.step); else ticked.delete(box.dataset.step);
      store.setSteps(id, [...ticked]);
    });
  }
}

// Marks the section being read in the page contents.
function followContents(toc) {
  const links = $$('.toc a');
  if (!links.length) return;
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries.filter((x) => x.isIntersecting)) {
      links.forEach((a) => a.removeAttribute('aria-current'));
      links.find((a) => a.dataset.jump === entry.target.id)?.setAttribute('aria-current', 'true');
    }
  }, { rootMargin: '-10% 0px -70% 0px' });
  for (const h of toc) {
    const el = document.getElementById(h.id);
    if (el) observer.observe(el);
  }
  onLeave(() => observer.disconnect());
}
