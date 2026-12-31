// Pieces that more than one page uses.
import { $$, icon } from './dom.js';
import { onLeave, stillHere } from './context.js';
import { mount } from './labs/index.js';

export const resourceList = (list) => `<ul class="res">${list.map((r) => `
  <li><a href="${r.url}" target="_blank" rel="noopener">${r.title}${icon('out')}<span
    class="sr"> (opens a new tab)</span></a><span
    class="tag">${r.kind}${r.paid ? ', paid' : ''}</span><p>${r.why}</p></li>`).join('')}</ul>`;

// Rows of a link and a sentence: [{ href, title, text }].
export const linkRows = (rows, cls = 'lines') => `<ul class="${cls}">${rows.map((r) => `
  <li><a href="${r.href}">${r.title}</a><span>${r.text}</span></li>`).join('')}</ul>`;

// Starts every lab inside root, and stops them when the reader leaves the page.
export async function mountLabs(root) {
  const here = stillHere();
  for (const el of $$('[data-widget]', root)) {
    try {
      const stop = await mount(el);
      if (!stop) continue;
      if (here()) onLeave(stop); else stop();
    } catch (e) {
      console.error(e);
      el.innerHTML = '<p>This lab did not load. Reload the page to try again.</p>';
    }
  }
}
