// Clicks and keys that work on every page.
import { $, say } from './dom.js';
import { main } from './context.js';
import { openSearch } from './pages/search.js';
import { toggleTheme, updateBadge } from './shell.js';
import * as store from './store.js';

function skip(link, e) {
  e.preventDefault();
  main.focus();
  main.scrollIntoView();
}

function jump(link, e) {
  e.preventDefault();
  const heading = document.getElementById(link.dataset.jump);
  heading.scrollIntoView();
  heading.focus({ preventScroll: true });
}

function reveal(button) {
  const answer = document.getElementById(button.dataset.reveal);
  answer.hidden = false;
  button.setAttribute('aria-expanded', 'true');
  button.hidden = true;
  answer.focus();
}

async function copy(button) {
  const label = $('span', button);
  const was = label.textContent;
  try {
    await navigator.clipboard.writeText(button.dataset.copy);
    label.textContent = 'Copied';
    say('Copied');
  } catch { label.textContent = 'Select and copy by hand'; }
  setTimeout(() => { label.textContent = was; }, 1600);
}

function saveFile() {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([store.exportAll()], { type: 'application/json' }));
  a.download = 'iwbahead-progress.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  store.markBackup();
}

async function loadFile(input, redraw) {
  const [file] = input.files;
  if (!file) return;
  try {
    store.importAll(await file.text());
    await redraw();
    say('Progress loaded');
  } catch (e) {
    const message = `Nothing was loaded: ${e.message}. Try another file`;
    input.parentElement.firstChild.textContent = message;
    input.value = ''; // so the same file can be chosen again after a fix
    say(message);
  }
}

function erase(button, redraw) {
  if (button.dataset.sure) {
    store.eraseAll();
    redraw();
    say('Progress erased');
    return;
  }
  button.dataset.sure = '1';
  button.textContent = 'Erase everything? Click again to confirm';
  say('Erase everything? Press the button again to confirm');
  setTimeout(() => {
    delete button.dataset.sure;
    button.textContent = 'Erase progress';
  }, 10000);
}

// redraw: draws the current page again after the saved data was replaced.
export function listen(redraw) {
  const clicks = {
    '.skip': skip,
    '[data-jump]': jump,
    '[data-reveal]': reveal,
    '[data-copy]': copy,
    '#open-search': openSearch,
    '#theme': toggleTheme,
    '#export, [data-export]': saveFile,
    '#wipe': (button) => erase(button, redraw),
  };
  document.addEventListener('click', (e) => {
    for (const [selector, run] of Object.entries(clicks)) {
      const el = e.target.closest(selector);
      if (el) { run(el, e); return; }
    }
  });
  document.addEventListener('change', (e) => {
    if (e.target.id === 'import') loadFile(e.target, redraw);
  });
  document.addEventListener('keydown', (e) => {
    const slash = e.key === '/' && !e.target.closest('input, textarea, select');
    if (slash || (e.key === 'k' && (e.metaKey || e.ctrlKey))) {
      e.preventDefault();
      openSearch();
    }
  });
  addEventListener('storage', (e) => store.changedElsewhere(e.key));
  store.onChange((key) => { if (key === 'cards') updateBadge(); });
}
