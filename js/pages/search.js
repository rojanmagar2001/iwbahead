import { $, $$, esc, icon } from '../dom.js';
import { loadGlossary, loadSource, plural, savedId, state, url } from '../context.js';
import { courseLabs } from '../labs/index.js';
import * as store from '../store.js';

const MOST = 12; // results shown
const dialog = $('#search');

const FORM = `<form method="dialog">
    <label class="sr" for="sq">Search lessons, guides, labs, terms and your notes</label>${icon('search')}
    <input id="sq" type="search" placeholder="Try a term or an error message" autocomplete="off">
    <button class="tool" aria-label="Close search">${icon('cross')}</button>
  </form><ul id="sr"></ul><p id="sn" aria-live="polite">Loading lessons…</p>`;

// Markdown and block marks would only clutter the excerpts.
const plain = (src) => src
  .replace(/```\w*|^:::.*$|^---$|^[?+>=~-] |[*`#|]|\]\([^)]*\)|\[/gm, ' ')
  .replace(/\s+/g, ' ');

// Everything that can be found: { t: title, s: text, sum, u: address, k: kind }.
async function buildIndex() {
  const { lessons, guides } = state.course;
  const doc = async (kind, label, x) => ({
    t: x.title, s: plain(await loadSource(kind, x.id)), sum: x.sum, u: url(kind, x.id), k: label,
  });
  const docs = await Promise.all([
    ...lessons.map((l) => doc('lesson', 'Lesson', l)),
    ...guides.map((g) => doc('guide', 'Guide', g)),
  ]);
  const labs = courseLabs(state.course).map((l) => ({
    t: l.title, s: l.about, sum: l.about, u: url('labs', l.id), k: 'Lab',
  }));
  const terms = (await loadGlossary()).map((g) => ({
    t: g.t, s: g.d, sum: g.d, u: url('lesson', g.l), k: 'Term',
  }));
  const notes = lessons.filter((l) => store.note(savedId(l))).map((l) => {
    const text = store.note(savedId(l)).replace(/\s+/g, ' ');
    return { t: l.title, s: text, sum: text.slice(0, 140), u: url('lesson', l.id, 'your-notes'), k: 'Your note' };
  });
  return [...docs, ...labs, ...terms, ...notes];
}

// Every word must appear. A word in the title counts most.
function find(index, words) {
  const score = (x) => {
    const title = x.t.toLowerCase();
    const text = x.s.toLowerCase();
    let total = 0;
    for (const w of words) {
      const times = text.split(w).length - 1;
      if (!title.includes(w) && !times) return null;
      total += (title.includes(w) ? 20 : 0) + Math.min(times, 8);
    }
    return { x, score: total, at: text.indexOf(words[0]) };
  };
  return index.map(score).filter(Boolean).sort((a, b) => b.score - a.score).slice(0, MOST);
}

function result({ x, at }, words) {
  const escaped = words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const re = new RegExp(`(${escaped.join('|')})`, 'ig');
  const mark = (s) => s.split(re)
    .map((part, i) => (i % 2 ? `<mark>${esc(part)}</mark>` : esc(part))).join('');
  const excerpt = at < 0
    ? x.sum
    : `${at > 50 ? '…' : ''}${x.s.slice(Math.max(0, at - 50), at + 90)}…`;
  return `<li><a href="${x.u}"><strong>${mark(x.t)}</strong><span class="tag">${x.k}</span>
    <p>${mark(excerpt)}</p></a></li>`;
}

export async function openSearch() {
  if (dialog.open || !state.course) return;
  dialog.innerHTML = FORM;
  dialog.showModal();
  let index;
  try { index = await buildIndex(); } catch {
    $('#sn').textContent = 'The lessons could not be loaded. '
      + 'Check your connection and open search again.';
    return;
  }
  const input = $('#sq');
  const run = () => {
    const words = input.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const hits = words.length ? find(index, words) : [];
    $('#sr').innerHTML = hits.map((h) => result(h, words)).join('');
    if (!words.length) $('#sn').textContent = 'Search every lesson, guide, lab, term and note.';
    else if (!hits.length) $('#sn').textContent = 'Nothing found. Try one word, or a shorter one.';
    else $('#sn').textContent = plural(hits.length, 'result') + (hits.length === MOST ? ' shown' : '');
  };
  input.addEventListener('input', run);
  input.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'Enter') return;
    e.preventDefault();
    const first = $('#sr a');
    if (e.key === 'Enter') first?.click(); else first?.focus();
  });
  run();
}

dialog.addEventListener('click', (e) => {
  if (e.target === dialog || e.target.closest('#sr a')) dialog.close();
});
dialog.addEventListener('keydown', (e) => {
  if (!['ArrowDown', 'ArrowUp'].includes(e.key) || e.target.id === 'sq') return;
  const links = $$('#sr a');
  const i = links.indexOf(document.activeElement);
  if (i < 0) return;
  e.preventDefault();
  (e.key === 'ArrowDown' ? links[i + 1] : links[i - 1] ?? $('#sq'))?.focus();
});
