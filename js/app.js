// The router: reads the address, opens the course and draws one page.
import { $, $$ } from './dom.js';
import { main, missing, openCourse, startVisit, state, stillHere } from './context.js';
import { listen } from './events.js';
import { workOffline } from './offline.js';
import { drawShell } from './shell.js';
import { migrate } from './store.js';
import { check } from './pages/check.js';
import { doc } from './pages/doc.js';
import { glossary } from './pages/glossary.js';
import { guides } from './pages/guides.js';
import { home } from './pages/home.js';
import { labs } from './pages/labs.js';
import { library } from './pages/library.js';
import { notes } from './pages/notes.js';
import { review } from './pages/review.js';

// "#/course/view/id/section". Each page gets the id, and may return a promise.
const PAGES = new Map(Object.entries({
  '': home,
  lesson: (id) => doc('lesson', id),
  guide: (id) => doc('guide', id),
  guides,
  labs,
  review,
  check,
  notes,
  resources: library,
  glossary,
}));

// Returns { course, view, id, section }. An address that cannot be decoded matches no page.
function readAddress() {
  const parts = location.hash.replace(/^#\/?/, '').split('/');
  try {
    const [course, view = '', id, section] = parts.map(decodeURIComponent);
    return { course, view, id, section };
  } catch { return { course: undefined, view: 'unknown' }; }
}

function draw({ course, view, id }) {
  if (course === '') return home();
  if (course !== state.course.id || !PAGES.has(view)) return missing();
  return PAGES.get(view)(id);
}

function failed() {
  const help = location.protocol === 'file:'
    ? 'Browsers block pages opened straight from a folder. Run <code>python3 -m http.server</code> '
      + 'in the project folder and open localhost:8000.'
    : 'Check your connection, then try again.';
  main.innerHTML = `<div class="wrap page-body"><h1>This page did not load</h1><p>${help}</p>
    <button type="button" class="btn" onclick="location.reload()">Try again</button></div>`;
}

// On small screens the tab rows scroll sideways, so bring the current tab into view.
function showCurrentTabs() {
  for (const a of $$('nav [aria-current="page"]')) {
    const row = a.closest('.rail ol, .bar nav');
    if (row) row.scrollLeft = a.offsetLeft - row.offsetLeft - 40;
  }
}

// Opens the page at a section when the address names one. Returns false if there is none.
function showSection(id) {
  const heading = id && document.getElementById(id);
  if (!heading || !main.contains(heading)) return false;
  heading.scrollIntoView();
  heading.focus({ preventScroll: true });
  return true;
}

let started = false;
async function route() {
  startVisit();
  const here = stillHere();
  const address = readAddress();
  try {
    const course = await openCourse(address.course);
    if (!here()) return;
    state.course = course;
    drawShell(address.view);
    document.title = `iwbahead: ${course.title.toLowerCase()}`;
    await draw(address);
  } catch (e) {
    console.error(e);
    if (!here()) return;
    failed();
  }
  if (!here()) return;
  showCurrentTabs();
  if (!showSection(address.section) && started) {
    // A new page starts at its heading, so a screen reader says where the reader is now.
    const heading = $('h1', main) ?? main;
    heading.tabIndex = -1;
    scrollTo(0, 0);
    heading.focus({ preventScroll: true });
  }
  started = true;
}

migrate();
listen(route);
addEventListener('hashchange', route);
route();
workOffline();
