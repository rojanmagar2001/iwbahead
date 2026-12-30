import { main, missing, page, setTitle, url } from '../context.js';
import { LABS } from '../labs/index.js';
import { mountLabs } from '../parts.js';

export function labs(id) {
  const lab = LABS.find((l) => l.id === (id ?? LABS[0].id));
  if (!lab) return missing();
  const list = LABS.map((l) => {
    const current = l === lab ? ' aria-current="page"' : '';
    return `<li><a href="${url('labs', l.id)}"${current}><span>${l.title}</span></a></li>`;
  });
  page(
    'Labs',
    'Small machines to play with. Everything runs in your browser, so break what you like.',
    `<nav class="rail" aria-label="Labs"><ol>${list.join('')}</ol></nav>
    <section class="lab-page"><h2>${lab.title}</h2><p>${lab.about}</p>
      <div class="lab" data-bare data-widget="${lab.id}"></div></section>`,
    'lab-cols',
  );
  if (id) setTitle(lab.title);
  mountLabs(main);
}
