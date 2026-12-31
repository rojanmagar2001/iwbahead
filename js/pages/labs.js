import { $, $$ } from '../dom.js';
import { main, missing, onLeave, page, setTitle, state, url } from '../context.js';
import { courseLabs, labCount } from '../labs/index.js';
import { mountLabs } from '../parts.js';
import { onChange } from '../store.js';

function row(l, open) {
  const current = l === open ? ' aria-current="page"' : '';
  return `<li><a href="${url('labs', l.id)}"${current}><span>${l.title}</span><small data-count="${l.id}"></small></a></li>`;
}

function showCounts() {
  let done = 0;
  let all = 0;
  $$('[data-count]', main).forEach((el) => {
    const { solved, total } = labCount(el.dataset.count);
    done += solved;
    all += total;
    el.innerHTML = `<span aria-hidden="true">${solved}/${total}</span><span class="sr">, ${solved} of ${total} solved</span>`;
  });
  $('.lab-total', main).textContent = `${done} of ${all} challenges solved across all labs.`;
}

export function labs(id) {
  const list = courseLabs(state.course);
  const lab = id ? list.find((l) => l.id === id) : list[0];
  if (!lab) return missing();
  page(
    'Labs',
    'Small machines to play with. Everything runs in your browser, so break what you like.',
    `<nav class="rail lab-nav" aria-label="Labs"><ol>${list.map((l) => row(l, lab)).join('')}</ol></nav>
    <section class="lab-page"><h2>${lab.title}</h2><p>${lab.about}</p>
      <div class="lab" data-bare data-widget="${lab.id}"></div>
      <p class="hint lab-total"></p></section>`,
    'lab-cols',
  );
  if (id) setTitle(lab.title);
  showCounts();
  onLeave(onChange((key) => { if (key === 'labs') showCounts(); }));
  mountLabs(main);
}
