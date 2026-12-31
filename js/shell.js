// The header, the footer and the colour theme.
import { $, icon } from './dom.js';
import { dueCards, state, url } from './context.js';
import * as store from './store.js';

const NAV = [
  ['', 'Lessons'], ['guides', 'Guides'], ['labs', 'Labs'],
  ['review', 'Review'], ['notes', 'Notes'], ['resources', 'Resources'], ['glossary', 'Glossary'],
];
const SECTION = { lesson: '', guide: 'guides', check: '' }; // pages that belong to another tab

const isDark = () => {
  const chosen = document.documentElement.dataset.theme;
  return chosen ? chosen === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
};
const themeIcon = () => icon(isDark() ? 'sun' : 'moon');
const themeLabel = () => `Switch to ${isDark() ? 'light' : 'dark'} theme`;

export function toggleTheme() {
  const theme = isDark() ? 'light' : 'dark';
  document.documentElement.dataset.theme = theme;
  store.set('theme', theme);
  $('#theme').innerHTML = themeIcon();
  $('#theme').setAttribute('aria-label', themeLabel());
}

function badge() {
  const n = dueCards().length;
  return n ? ` <span class="count" aria-label="${n} due">${n}</span>` : '';
}
export function updateBadge() {
  const el = $('#due');
  if (el) el.innerHTML = badge();
}

export function drawShell(view = '') {
  const tab = Object.hasOwn(SECTION, view) ? SECTION[view] : view;
  const links = NAV.map(([page, title]) => {
    const current = page === tab ? ' aria-current="page"' : '';
    const count = page === 'review' ? `<span id="due">${badge()}</span>` : '';
    return `<a href="${page ? url(page) : url()}"${current}>${page === 'guides' ? state.course.guidesPage.title : title}${count}</a>`;
  });
  $('#top').innerHTML = `<div class="wrap bar"><a class="logo" href="${url()}">iwbahead</a>
    <nav aria-label="Main">${links.join('')}</nav>
    <div class="tools">
      <button type="button" class="tool" id="open-search">${icon('search')}<span>Search</span></button>
      <button type="button" class="tool" id="theme" aria-label="${themeLabel()}">${themeIcon()}</button>
    </div></div>`;
  $('#foot').innerHTML = `<div class="wrap">
    <p>Your progress is stored in this browser and nowhere else.</p>
    <div class="row">
      <button type="button" class="link" id="export">Save progress to a file</button>
      <label class="link">Load progress<input type="file" id="import" accept="application/json" class="sr"></label>
      <button type="button" class="link" id="wipe">Erase progress</button>
    </div></div>`;
}
