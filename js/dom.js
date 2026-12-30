export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const say = (msg) => { $('#live').textContent = ''; requestAnimationFrame(() => { $('#live').textContent = msg; }); };
export const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const paths = {
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4"/>',
  moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  cross: '<path d="m6 6 12 12M18 6 6 18"/>',
  copy: '<rect x="8.5" y="8.5" width="11" height="11" rx="2"/><path d="M15.5 8.5v-2a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2"/>',
  next: '<path d="M5 12h14m-5.5-5.5L19 12l-5.5 5.5"/>',
  prev: '<path d="M19 12H5m5.5-5.5L5 12l5.5 5.5"/>',
  out: '<path d="M8 16 17 7M9.5 7H17v7.5"/>',
};
export const icon = (name) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${paths[name]}</svg>`;

// An RJ45 jack. "plugged" is filled. The names in mastery.js work too: solid and strong are
// filled, learning is half in, skipped is dashed. Always put the state in words beside it.
export const jack = (state = '') => `<svg class="jack ${state}" viewBox="0 0 32 28" aria-hidden="true"><path class="shell" d="M2 26V9h6V5h4V2h8v3h4v4h6v17z"/><path class="pins" d="M9 26v-6M13.7 26v-6M18.3 26v-6M23 26v-6"/></svg>`;
