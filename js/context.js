// What every page shares: the open course, loading files, links, and drawing a page.
import { $ } from './dom.js';
import { nextNew, readLast, recommend } from './guidance.js';
import { measure } from './mastery.js';
import { render, setLinker } from './md.js';
import * as store from './store.js';

export const main = $('#main');

// courses: the list from courses/index.json. course: the open one, with two extras:
// `lessons` (every lesson in order, each with its `track`) and `byId`.
export const state = { courses: [], course: undefined };

/* ---------- Loading ---------- */

const cache = new Map();
export async function load(path, type = 'text') {
  if (!cache.has(path)) {
    const p = fetch(path).then((r) => {
      if (!r.ok) throw new Error(`${path} returned ${r.status}`);
      return r[type]();
    });
    p.catch(() => cache.delete(path));
    cache.set(path, p);
  }
  return cache.get(path);
}

// Opens the course with this id, or the first course when there is no such id.
export async function openCourse(id) {
  if (!state.courses.length) state.courses = await load('courses/index.json', 'json');
  const { id: found } = state.courses.find((c) => c.id === id) ?? state.courses[0];
  const course = await load(`courses/${found}/course.json`, 'json');
  if (!course.lessons) {
    course.lessons = course.tracks.flatMap(
      (track) => track.lessons.map((l) => Object.assign(l, { track })),
    );
    // No prototype, so an address such as lesson/constructor finds nothing.
    course.byId = Object.assign(
      Object.create(null),
      Object.fromEntries(course.lessons.map((l) => [l.id, l])),
    );
  }
  return course;
}

// kind: 'lesson' or 'guide'. Returns the Markdown source.
export const loadSource = (kind, id) => load(`courses/${state.course.id}/${kind}s/${id}.md`);
// Returns { html, toc, quiz }.
export const loadDoc = async (kind, id) => render(await loadSource(kind, id));
export const loadGlossary = () => load(`courses/${state.course.id}/glossary.json`, 'json');

/* ---------- Links and lessons ---------- */

// url('lesson', 'dns') is a page of the open course. url() is its home page.
export function url(...parts) {
  const { course, courses } = state;
  const other = course && course.id !== courses[0].id;
  return parts.length || other ? `#/${[course.id, ...parts].join('/')}` : '#/';
}
// Links inside lessons: lesson:dns, guide:home-lab, lab:subnet, page:review, course:other-course.
setLinker((href) => {
  const [kind, id] = href.split(':');
  if (kind === 'page') return url(id);
  if (kind === 'course') return `#/${id}`;
  return kind === 'lab' ? url('labs', id) : url(kind, id);
});

// The id used in saved data: "course/lesson".
export const savedId = (item) => `${state.course.id}/${item.id}`;
export const level = (lesson) => store.progress()[savedId(lesson)];

// Turns "course/lesson#2" into { lesson, n }. Undefined if this course has no such lesson, or
// if the lesson no longer has that question.
export function findCard(cardId) {
  const [, course, id, n] = /^(.+)\/(.+)#(\d+)$/.exec(cardId);
  const lesson = course === state.course.id ? state.course.byId[id] : undefined;
  return lesson && Number(n) < lesson.questions ? { lesson, n: Number(n) } : undefined;
}
export const dueCards = () => store.due().filter(findCard);

// How well one lesson is known: see measure() in mastery.js.
export const standing = (lesson) => ({
  lesson,
  ...measure({
    cards: store.lessonCards(savedId(lesson)),
    count: lesson.questions,
    rating: level(lesson),
    skipped: Object.hasOwn(store.skips(), savedId(lesson)),
  }),
});
export const standings = (lessons = state.course.lessons) => lessons.map(standing);

export const nextLesson = () => nextNew(standings());

// The one thing to do next: see recommend() in guidance.js.
export function advice(list = standings()) {
  const due = Object.create(null);
  for (const { lesson } of dueCards().map(findCard)) due[lesson.id] = (due[lesson.id] ?? 0) + 1;
  return recommend({ list, due, last: readLast(store.last(state.course.id), state.course.id) });
}

export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
// Until a question returns. A card can be due later today after travelling east.
export const inDays = (n) => (n ? `in ${plural(n, 'day')}` : 'later today');

/* ---------- Page lifetime ---------- */

let visit = 0;
let cleanups = [];

// The router calls this before each page: it stops whatever the last page left running.
export function startVisit() {
  visit++;
  cleanups.forEach((fn) => fn());
  cleanups = [];
}
export const onLeave = (fn) => cleanups.push(fn);

// After waiting for something, a page must check that the reader has not moved on:
//   const here = stillHere(); await load(...); if (!here()) return;
export function stillHere() {
  const mine = visit;
  return () => mine === visit;
}

/* ---------- Drawing ---------- */

export const setTitle = (title) => { document.title = `${title} | iwbahead`; };

export function page(title, sum, body, cls = '') {
  setTitle(title);
  main.innerHTML = `
    <header class="band plain-band"><div class="wrap">
      <h1>${title}</h1><p class="sum">${sum}</p>
    </div></header>
    <div class="wrap page-body ${cls}">${body}</div>`;
}

export const missing = () => page(
  'Page not found',
  'That address does not lead anywhere.',
  '<p><a class="btn" href="#/">Go to all lessons</a></p>',
);
