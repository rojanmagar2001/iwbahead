// A lesson or a guide.
import { $, $$, esc, icon, jack } from '../dom.js';
import {
  level, loadDoc, main, missing, onLeave, savedId, setTitle, standing, standings, state, stillHere, url,
} from '../context.js';
import { readLast } from '../guidance.js';
import { NAMES, explain, tally } from '../mastery.js';
import { inline } from '../md.js';
import { mountLabs, resourceList } from '../parts.js';
import { QUIZ_ID, lessonQuiz } from '../quiz.js';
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
        ${isLesson ? rating(item) + notes(item) + deeper(item) : ''}
        ${pager(kind, prev, next)}</article>
      ${contents(text.toc)}
    </div></div>`;

  const quizEl = $('[data-quiz]');
  if (quizEl) lessonQuiz(quizEl, text.quiz, savedId(item));
  mountLabs(main);
  startSteps(savedId(item));
  startGuess(savedId(item));
  if (isLesson) {
    startStanding(item);
    startRating(item, next);
    startNotes(savedId(item));
  }
  followSections(text.toc, isLesson ? item : undefined);
}

/* ---------- Markup ---------- */

function header(item, isLesson) {
  const parent = isLesson ? `<a href="${url()}">Lessons</a> / ${item.track.title}`
    : `<a href="${url('guides')}">${state.course.guidesPage.title}</a>`;
  return `<header class="band"><div class="wrap"><p class="crumb">${parent}</p>
    <h1>${item.title}</h1><p class="sum">${item.sum}</p>
    <p class="meta">${item.min} minutes to read${isLesson ? '. The practice takes longer.' : ''}</p>
    ${isLesson ? '<div id="skipped"></div>' : ''}
  </div></header>`;
}

const stateWords = (s) => (s.shown === 'new' ? '' : NAMES[s.shown]);
const trackTally = (item) => tally(standings(item.track.lessons)) || 'All new';

// The rest of the track, or all guides.
function siblings(item, kind) {
  const isLesson = kind === 'lesson';
  const title = isLesson ? item.track.title : state.course.guidesPage.title;
  const links = (isLesson ? item.track.lessons : state.course.guides).map((s) => {
    const current = s === item ? ' aria-current="page"' : '';
    const mark = isLesson ? `<span class="mark">${jack(standing(s).shown)}</span>` : '';
    const words = isLesson ? `<small>${stateWords(standing(s))}</small>` : '';
    return `<li><a href="${url(kind, s.id)}"${current}>${mark}<span>${s.short ?? s.title}${words}</span></a></li>`;
  });
  const sum = isLesson ? `<p class="tally">${trackTally(item)}</p>` : '';
  return `<nav class="rail" aria-label="${title}"><h2>${title}</h2>${sum}<ol>${links.join('')}</ol></nav>`;
}

const rating = (item) => `<section class="rate" aria-labelledby="stand-h">
  <h2 id="stand-h">Where you stand</h2>
  <div id="standing" aria-live="polite"></div>
  <details><summary>How this is decided</summary><ul>
    <li><strong>Learning</strong>: you answered a question or rated the lesson.</li>
    <li><strong>Solid</strong>: every question right at least twice in a row. The second time counts only
      when the question is due again, on a later day.</li>
    <li><strong>Strong</strong>: every question right at least four times in a row, over eleven days or more.</li></ul>
    <p>Your own rating is kept, but it cannot make a lesson solid. "Still fuzzy" holds it at learning.
      A wrong answer sends a question back to the start.</p></details>
  <h2 id="rate-h" tabindex="-1">How well do you know it now?</h2>
  <p>Could you explain it to a friend? Could you answer someone who disagrees?</p>
  <div class="row" id="rate" role="group" aria-labelledby="rate-h">${Object.entries(store.LEVELS).map(([k, v]) => `
    <button type="button" class="opt" data-v="${k}" aria-pressed="${level(item) === k}">${v}</button>`)
    .join('')}</div>
  <p id="rated" aria-live="polite"></p></section>`;

const notes = (item) => `<section class="notes-box"><h2 id="your-notes" tabindex="-1">Your notes</h2>
  <label for="note">What do you want to remember from this lesson?</label>
  <textarea class="in" id="note" rows="4">${esc(store.note(savedId(item)))}</textarea>
  <p class="hint"><span id="note-status" role="status">Saved in this browser as you type.</span>
    <a href="${url('notes')}">All notes</a></p></section>`;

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

// Shows how well the lesson is known, and keeps it true while the reader answers and rates.
function startStanding(item) {
  let shown = '';
  const draw = () => {
    const now = standing(item);
    const text = `<p class="state">${jack(now.state)}<strong>${NAMES[now.state]}</strong></p><p>${explain(now)}</p>`;
    if (text !== shown) $('#standing').innerHTML = text; // so it is only read out when it changes
    shown = text;
    $('.rail [aria-current] .mark').innerHTML = jack(now.shown);
    $('.rail [aria-current] small').textContent = stateWords(now);
    $('.rail .tally').textContent = trackTally(item);
    $('#skipped').innerHTML = now.shown === 'skipped' ? `<p>You skipped this lesson, so it is left out of
      what comes next. <button type="button" class="link">Put it back</button></p>` : '';
  };
  draw();
  $('#skipped').addEventListener('click', (e) => {
    if (!e.target.closest('button')) return;
    store.setSkips({ [savedId(item)]: false });
    $('#skipped').innerHTML = '<p tabindex="-1">This lesson is back on your list.</p>';
    $('#skipped p').focus();
  });
  onLeave(store.onChange((key) => { if (['cards', 'progress', 'skips'].includes(key)) draw(); }));
}

// Ties a text box to its saved text, which another tab may change at any time.
// Call edited() on input, and save() to store the text. If the saved text changed since this
// box last showed it, save() keeps both. save() returns undefined when there was nothing to do.
function tie(input, key, read, write) {
  let base = read(); // the saved text this box started from
  let dirty = false;
  const save = () => {
    if (!dirty) return undefined;
    const mine = input.value;
    const theirs = read();
    if (theirs !== base && !mine.includes(theirs)) {
      const both = theirs.includes(mine) ? theirs : `${theirs}\n\n${mine}`;
      const caret = Math.max(0, input.selectionStart + both.length - mine.length);
      input.value = both;
      input.setSelectionRange(caret, caret);
    }
    const stored = write(input.value);
    base = read();
    dirty = false;
    return stored;
  };
  onLeave(store.onChange((k) => {
    if (k !== key || dirty || read() === base) return;
    base = read();
    input.value = base;
  }));
  return { save, edited: () => { dirty = true; } };
}

// Saves the guess as it is typed, and puts it beside the answer when that is shown.
function startGuess(id) {
  const box = $('.predict');
  if (!box) return;
  const input = $('textarea', box);
  input.value = store.guess(id);
  const text = tie(input, 'guesses', () => store.guess(id), (value) => store.setGuess(id, value));
  input.addEventListener('input', () => { text.edited(); text.save(); });
  $('[data-reveal]', box).addEventListener('click', () => {
    const text = input.value.trim();
    if (!text) return;
    const answer = $('.answer', box);
    const compare = document.createElement('div');
    compare.className = 'compare';
    compare.innerHTML = `<div><h4>Your guess</h4><p class="note">${esc(text)}</p></div><div><h4>The answer</h4></div>`;
    compare.lastElementChild.append(...answer.childNodes);
    answer.append(compare);
    input.hidden = true; // the guess now stands beside the answer
    $('label', box).hidden = true;
  });
}

function startNotes(id) {
  const input = $('#note');
  const status = $('#note-status');
  const text = tie(input, 'notes', () => store.note(id), (value) => store.setNote(id, value));
  let timer;
  const save = () => {
    clearTimeout(timer);
    const stored = text.save();
    if (stored === undefined) return;
    status.textContent = stored ? 'Saved.'
      : 'Not saved: this browser would not store it. Copy your note before you leave.';
  };
  input.addEventListener('input', () => {
    clearTimeout(timer);
    text.edited();
    timer = setTimeout(save, 500);
    status.textContent = '';
  });
  input.addEventListener('blur', save);
  addEventListener('pagehide', save);
  onLeave(() => {
    save();
    removeEventListener('pagehide', save);
  });
}

function startRating(item, next) {
  const describe = () => {
    const lv = level(item);
    if (!lv) return '';
    if (lv === 'fuzzy') {
      return `Saved. It is listed on your <a href="${url('review')}">Review page</a>.`;
    }
    const then = next ? `Next: <a href="${url('lesson', next.id)}">${next.title}</a>.`
      : 'That was the last lesson.';
    return `Saved. Your answers decide when it is solid. ${then}`;
  };
  $('#rated').innerHTML = describe();
  onLeave(store.onChange((key) => {
    if (key !== 'progress') return;
    $$('#rate .opt').forEach((x) => x.setAttribute('aria-pressed', String(level(item) === x.dataset.v)));
    $('#rated').innerHTML = describe();
  }));
  $('#rate').addEventListener('click', (e) => {
    const button = e.target.closest('[data-v]');
    if (!button) return;
    const picked = button.dataset.v;
    store.rate(savedId(item), level(item) === picked ? null : picked); // a second click undoes it
  });
}

// Remembers which steps of a "Try it" exercise are ticked.
function startSteps(id) {
  const boxes = $$('[data-step]');
  const draw = () => {
    const ticked = store.steps(id);
    boxes.forEach((box) => { box.checked = ticked.includes(box.dataset.step); });
  };
  draw();
  for (const box of boxes) {
    box.addEventListener('change', () => {
      // Read again: another tab may have ticked other steps.
      const others = store.steps(id).filter((step) => step !== box.dataset.step);
      store.setSteps(id, box.checked ? [...others, box.dataset.step] : others);
    });
  }
  onLeave(store.onChange((key) => { if (key === 'steps') draw(); }));
}

// Marks the section being read in the page contents. For a lesson, also remembers it, so the
// home page can lead back to it.
function followSections(toc, lesson) {
  const { id: course } = state.course;
  const remember = (section) => store.setLast(course, url('lesson', lesson.id, ...section));
  if (lesson && readLast(store.last(course), course)?.id !== lesson.id) remember([]);

  const links = $$('.toc a');
  const observer = new IntersectionObserver((entries) => {
    for (const { target } of entries.filter((x) => x.isIntersecting)) {
      links.forEach((a) => a.removeAttribute('aria-current'));
      links.find((a) => a.dataset.jump === target.id)?.setAttribute('aria-current', 'true');
      if (lesson) remember([target.id]);
    }
  }, { rootMargin: '-10% 0px -70% 0px' });
  for (const id of [...toc.map((h) => h.id), QUIZ_ID]) {
    const el = document.getElementById(id);
    if (el) observer.observe(el);
  }
  onLeave(() => observer.disconnect());
}
