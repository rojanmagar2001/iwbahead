import { $, $$, esc, icon, jack, say } from './dom.js';
import { render, inline, setLinker } from './md.js';
import * as store from './store.js';
import { LABS, mount } from './labs/index.js';

const main = $('#main');
let courses = []; let C; let cleanups = []; let visit = 0;
const cache = new Map();

async function load(path, type = 'text') {
  if (!cache.has(path)) {
    const p = fetch(path).then((r) => { if (!r.ok) throw new Error(`${path} returned ${r.status}`); return r[type](); });
    p.catch(() => cache.delete(path)); cache.set(path, p);
  }
  return cache.get(path);
}
async function course(id) {
  const c = await load(`courses/${id}/course.json`, 'json');
  if (!c.lessons) {
    c.lessons = c.tracks.flatMap((t) => t.lessons.map((l) => Object.assign(l, { track: t })));
    c.byId = Object.fromEntries(c.lessons.map((l) => [l.id, l]));
  }
  return c;
}
const url = (...p) => (p.length || C !== undefined && C.id !== courses[0].id ? `#/${[C.id, ...p].join('/')}` : '#/');
const key = (l) => `${C.id}/${l.id}`;
const level = (l) => store.progress()[key(l)];
const nextLesson = () => C.lessons.find((l) => !level(l));
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

/* ---------- Shell ---------- */
const NAV = [['', 'Lessons'], ['guides', 'Guides'], ['labs', 'Labs'], ['review', 'Review'], ['resources', 'Resources'], ['glossary', 'Glossary']];
function shell(page) {
  const n = store.due().filter((id) => id.startsWith(C.id + '/')).length;
  const dark = isDark();
  $('#top').innerHTML = `<div class="wrap bar"><a class="logo" href="${url()}">iwbahead</a>
    <nav aria-label="Main">${NAV.map(([p, t]) => `<a href="${p ? url(p) : url()}"${page === p ? ' aria-current="page"' : ''}>${t}${p === 'review' && n ? ` <span class="count" aria-label="${n} due">${n}</span>` : ''}</a>`).join('')}</nav>
    <div class="tools"><button type="button" class="tool" id="open-search">${icon('search')}<span>Search</span></button><button type="button" class="tool" id="theme" aria-label="Switch to ${dark ? 'light' : 'dark'} theme">${icon(dark ? 'sun' : 'moon')}</button></div></div>`;
  $('#foot').innerHTML = `<div class="wrap"><p>Your progress is stored in this browser and nowhere else.</p><div class="row"><button type="button" class="link" id="export">Save progress to a file</button><label class="link">Load progress<input type="file" id="import" accept="application/json" class="sr"></label><button type="button" class="link" id="wipe">Erase progress</button></div></div>`;
}
const isDark = () => (document.documentElement.dataset.theme ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')) === 'dark';

/* ---------- Home: the patch panel ---------- */
function home() {
  const done = C.lessons.filter(level); const next = nextLesson();
  const mins = C.lessons.reduce((a, l) => a + l.min, 0);
  main.innerHTML = `<div class="home"><div class="wrap intro">
      <h1>I will be ahead.</h1>
      <div class="lede"><p>${done.length ? `You have finished ${done.length} of ${C.lessons.length} lessons.${next ? '' : ' Every port on the panel is connected.'}` : `${C.intro} ${C.lessons.length} short lessons, ${LABS.length} labs that run in this page, and about ${Math.round(mins / 60)} hours of reading. Free, with no account.`}</p>
      ${next ? `<a class="btn big-btn" id="go" href="${url('lesson', next.id)}">${done.length ? 'Continue' : 'Start'}: ${esc(next.short)}${icon('next')}</a>` : `<a class="btn big-btn" href="${url('review')}">Keep it fresh${icon('next')}</a>`}</div>
    </div>
    <div class="wrap">${courses.length > 1 ? `<nav class="chips" aria-label="Courses">${courses.map((c) => `<a class="chip" href="#/${c.id}"${c.id === C.id ? ' aria-current="page"' : ''}>${c.title}</a>`).join('')}</nav>` : ''}<div class="panel" id="panel"><h2 class="sr">All lessons</h2>${C.tracks.map((t) => `<section class="unit" style="--c:var(--${t.color})" aria-labelledby="t-${t.id}"><h3 id="t-${t.id}">${t.title}<small>${t.lessons.filter(level).length} of ${t.lessons.length}</small></h3><ol>${t.lessons.map((l) => {
    const lv = level(l); return `<li><a class="port${lv ? ' plugged' : ''}${lv === 'fuzzy' ? ' fuzzy' : ''}${l === next ? ' next' : ''}" data-l="${l.id}" href="${url('lesson', l.id)}" title="${esc(l.sum)}">${jack(lv ? 'plugged' : '')}<span>${l.short}<span class="sr">${lv ? `, ${store.LEVELS[lv]}` : ''}</span></span></a></li>`;
  }).join('')}</ol></section>`).join('')}<svg class="cables" aria-hidden="true"></svg></div>
    <p class="legend">Finish a lesson and its cable plugs in. ${jack('plugged fuzzy')} means you marked it as still fuzzy.</p></div></div>
    <div class="wrap below">
      <section class="taste"><h2>Every lesson starts with a question</h2><div class="prose"><p>You guess, then you compare. It feels slower than reading and you remember more. Try one:</p>
        <p class="q">A disk is 33% full, but the server says "No space left on device". What ran out?</p></div>
        <div class="opts" id="taste">${['Memory', 'Inodes', 'Permission'].map((t, i) => `<button type="button" class="opt" data-i="${i}">${t}</button>`).join('')}</div><p id="taste-a" aria-live="polite"></p></section>
      <section><h2>Labs you can use right now</h2><ul class="lines">${LABS.slice(0, 5).map((l) => `<li><a href="${url('labs', l.id)}">${l.title}</a><span>${l.about}</span></li>`).join('')}</ul><p><a href="${url('labs')}">See all ${LABS.length} labs</a></p></section>
      <section><h2>Guides to keep open while you work</h2><ul class="lines">${C.guides.map((g) => `<li><a href="${url('guide', g.id)}">${g.title}</a><span>${g.sum}</span></li>`).join('')}</ul></section>
    </div>`;
  const why = ['Not memory. If that ran out, programs would be killed and the disk would not complain.', `Yes. Every file needs an inode, and the number is usually fixed when the filesystem is made. Millions of tiny files use them up. The full story is in <a href="${url('lesson', 'storage')}">Disks and filesystems</a>.`, 'Not permission. That gives a different error: "Permission denied".'];
  $('#taste').addEventListener('click', (e) => { const b = e.target.closest('[data-i]'); if (!b) return; $$('.opt', $('#taste')).forEach((x) => x.classList.remove('right', 'wrong')); b.classList.add(b.dataset.i === '1' ? 'right' : 'wrong'); $('#taste-a').innerHTML = why[b.dataset.i]; });
  let first = true;
  const draw = () => { cables(first && !matchMedia('(prefers-reduced-motion: reduce)').matches); first = false; };
  document.fonts.ready.then(() => { if ($('#panel')) draw(); });
  const ro = new ResizeObserver(() => { if (!first) draw(); }); ro.observe($('#panel')); cleanups.push(() => ro.disconnect());
}

// Finished lessons in a row are joined by short patch leads. The main cable runs from the
// start button, round the side of the rack, and up into the next lesson.
function cables(animate) {
  const svg = $('.cables'); const panel = $('#panel'); const box = panel.getBoundingClientRect(); let out = '';
  svg.setAttribute('viewBox', `0 0 ${box.width} ${box.height}`);
  if (innerWidth < 900) { svg.innerHTML = ''; return; }
  const at = (el) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2 - box.left, y: r.bottom - box.top }; };
  for (const u of $$('.unit', panel)) {
    const ports = $$('.port', u); const c = getComputedStyle(u).getPropertyValue('--c');
    ports.forEach((p, i) => { const q = ports[i + 1]; if (!q?.matches('.plugged') || !p.matches('.plugged')) return; const a = at($('.jack', p)); const b = at($('.jack', q)); out += `<path d="M${a.x} ${a.y - 3} C${a.x} ${a.y + 22} ${b.x} ${b.y + 22} ${b.x} ${b.y - 3}" stroke="${c}"/>`; });
  }
  const go = $('#go'); const next = $('.port.next', panel);
  if (go && next) {
    const g = go.getBoundingClientRect(); const j = at($('.jack', next)); const c = getComputedStyle(next.closest('.unit')).getPropertyValue('--c');
    const x0 = g.right - 40 - box.left; const y0 = g.bottom - box.top; const side = box.width + 14; const lane = -18; const low = j.y + 13; const r = 12;
    out += `<path class="main${animate ? ' run' : ''}" pathLength="1" d="M${x0} ${y0} V${lane - r} Q${x0} ${lane} ${x0 + r} ${lane} H${side - r} Q${side} ${lane} ${side} ${lane + r} V${low - r} Q${side} ${low} ${side - r} ${low} H${j.x + r} Q${j.x} ${low} ${j.x} ${low - r} V${j.y - 6}" stroke="${c}"/>`;
  }
  svg.innerHTML = out;
}

/* ---------- Lesson and guide ---------- */
async function doc(kind, id) {
  const isLesson = kind === 'lesson';
  const item = isLesson ? C.byId[id] : C.guides.find((g) => g.id === id);
  if (!item) return missing();
  const here = visit; const src = await load(`courses/${C.id}/${kind}s/${id}.md`); if (here !== visit) return;
  const r = render(src); const list = isLesson ? C.lessons : C.guides; const i = list.indexOf(item); const prev = list[i - 1]; const next = list[i + 1];
  const t = item.track; const siblings = isLesson ? t.lessons : C.guides;
  document.title = `${item.title} | iwbahead`;
  main.innerHTML = `<div class="doc" style="--c:var(--${t?.color ?? 'aqua'})"><header class="band"><div class="wrap"><p class="crumb"><a href="${isLesson ? url() : url('guides')}">${isLesson ? 'Lessons' : 'Guides'}</a>${isLesson ? ` / ${t.title}` : ''}</p><h1>${item.title}</h1><p class="sum">${item.sum}</p><p class="meta">${item.min} minutes to read${isLesson ? '. The practice takes longer.' : ''}</p></div></header>
   <div class="wrap cols"><nav class="rail" aria-label="${isLesson ? t.title : 'Guides'}"><h2>${isLesson ? t.title : 'Guides'}</h2><ol>${siblings.map((s) => `<li><a href="${url(kind, s.id)}"${s === item ? ' aria-current="page"' : ''}>${isLesson ? jack(level(s) ? 'plugged' : '') : ''}<span>${isLesson ? s.short : s.title}</span></a></li>`).join('')}</ol></nav>
   <article class="prose">${r.html}
     ${isLesson ? `<section class="rate" aria-labelledby="rate-h"><h2 id="rate-h">How well do you know it now?</h2><p>Could you explain it to a friend? Could you answer someone who disagrees?</p><div class="row" id="rate">${Object.entries(store.LEVELS).map(([k, v]) => `<button type="button" class="opt" data-v="${k}" aria-pressed="${level(item) === k}">${v}</button>`).join('')}</div><p id="rated" aria-live="polite"></p></section>
     <section class="more"><h2>Go deeper</h2>${resources(item.links.map((x) => C.resources.find((z) => z.id === x)))}</section>` : ''}
     <nav class="pager" aria-label="Previous and next">${prev ? `<a href="${url(kind, prev.id)}">${icon('prev')}<span><small>Previous</small>${prev.title}</span></a>` : '<span></span>'}${next ? `<a class="fwd" href="${url(kind, next.id)}"><span><small>Next</small>${next.title}</span>${icon('next')}</a>` : ''}</nav></article>
   ${r.toc.length > 2 ? `<nav class="toc" aria-label="On this page"><h2>On this page</h2><ol>${r.toc.map((h) => `<li><a href="#${h.id}" data-jump="${h.id}">${inline(h.text)}</a></li>`).join('')}</ol></nav>` : ''}</div></div>`;
  if ($('[data-quiz]')) quiz($('[data-quiz]'), r.quiz, `${C.id}/${id}`);
  labs(main); steps(`${C.id}/${id}`);
  if (isLesson) {
    const said = () => { const lv = level(item); $('#rated').innerHTML = !lv ? '' : lv === 'fuzzy' ? `Saved. It will wait for you on the <a href="${url('review')}">Review page</a>.` : `Saved. The cable is plugged in.${next ? ` Next: <a href="${url('lesson', next.id)}">${next.title}</a>.` : ' That was the last lesson.'}`; };
    said();
    $('#rate').addEventListener('click', (e) => { const b = e.target.closest('[data-v]'); if (!b) return; store.rate(key(item), level(item) === b.dataset.v ? null : b.dataset.v); $$('#rate .opt').forEach((x) => x.setAttribute('aria-pressed', String(level(item) === x.dataset.v))); $('.rail [aria-current] .jack').classList.toggle('plugged', !!level(item)); said(); });
  }
  spy(r.toc);
}
function spy(toc) {
  if (!$('.toc')) return; const links = Object.fromEntries($$('.toc a').map((a) => [a.dataset.jump, a]));
  const io = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { $$('.toc a').forEach((a) => a.removeAttribute('aria-current')); links[e.target.id]?.setAttribute('aria-current', 'true'); } }, { rootMargin: '-10% 0px -70% 0px' });
  toc.forEach((h) => { const el = document.getElementById(h.id); if (el) io.observe(el); }); cleanups.push(() => io.disconnect());
}
function steps(id) {
  const all = store.get('steps', {}); const mine = new Set(all[id] ?? []);
  $$('[data-step]').forEach((c) => { c.checked = mine.has(c.dataset.step); c.addEventListener('change', () => { if (c.checked) mine.add(c.dataset.step); else mine.delete(c.dataset.step); store.set('steps', { ...store.get('steps', {}), [id]: [...mine] }); }); });
}
async function labs(root) {
  const here = visit;
  for (const el of $$('[data-widget]', root)) {
    try { const stop = await mount(el); if (stop) { if (here === visit) cleanups.push(stop); else stop(); } } catch (e) { console.error(e); el.innerHTML = '<p>This lab did not load. Reload the page to try again.</p>'; }
  }
}
const resources = (list) => `<ul class="res">${list.map((r) => `<li><a href="${r.url}" target="_blank" rel="noopener">${r.title}${icon('out')}</a><span class="tag">${r.kind}${r.paid ? ', paid' : ''}</span><p>${r.why}</p></li>`).join('')}</ul>`;

/* ---------- Quiz ---------- */
// Shuffle by a hash of the text, so the order is stable for one question but not a pattern across them.
const hash = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
function ask(el, q, id, after) {
  const opts = [...q.options].sort((a, b) => hash(id + a.text) - hash(id + b.text));
  el.innerHTML = `<fieldset class="opts"><legend>${inline(q.q)}</legend>${opts.map((o, i) => `<button type="button" class="opt" data-i="${i}">${inline(o.text)}</button>`).join('')}</fieldset><div class="why" aria-live="polite"></div>`;
  let done = false;
  el.addEventListener('click', (e) => {
    const b = e.target.closest('.opt'); if (!b || done) return; done = true; const right = opts[b.dataset.i].right;
    $$('.opt', el).forEach((x) => { const o = opts[x.dataset.i]; x.setAttribute('aria-disabled', 'true'); if (o.right) { x.classList.add('right'); x.insertAdjacentHTML('beforeend', icon('check')); } else if (x === b) { x.classList.add('wrong'); x.insertAdjacentHTML('beforeend', icon('cross')); } });
    const days = store.grade(id, right);
    $('.why', el).innerHTML = `<p><strong>${right ? 'Right.' : 'Not quite.'}</strong> ${inline(q.why)} <span class="again">${right ? `You will see this again in ${plural(days, 'day')}.` : 'It is on your Review page now.'}</span></p>`;
    after?.(right);
  });
}
function quiz(el, qs, id) {
  el.className = 'quiz'; el.innerHTML = '<h2>Check yourself</h2>'; let n = 0; let ok = 0;
  const end = document.createElement('p'); end.setAttribute('aria-live', 'polite');
  qs.forEach((q, i) => { const d = document.createElement('div'); el.append(d); ask(d, q, `${id}#${i}`, (r) => { n++; ok += r; if (n === qs.length) end.textContent = `${ok} of ${qs.length} right.${ok < qs.length ? ' Read those parts again, then rate yourself below.' : ''}`; }); });
  el.append(end);
}

/* ---------- Other pages ---------- */
const page = (title, sum, body, cls = '') => { document.title = `${title} | iwbahead`; main.innerHTML = `<header class="band plain-band"><div class="wrap"><h1>${title}</h1><p class="sum">${sum}</p></div></header><div class="wrap page-body ${cls}">${body}</div>`; };
function guides() { page('Guides', 'Step-by-step help for a job in front of you. Lessons explain why. Guides tell you what to type.', `<ul class="lines big-lines">${C.guides.map((g) => `<li><a href="${url('guide', g.id)}">${g.title}</a><span>${g.sum} ${g.min} minutes.</span></li>`).join('')}</ul>`); }
function labPage(id) {
  const lab = LABS.find((l) => l.id === (id ?? LABS[0].id)); if (!lab) return missing();
  page('Labs', 'Small machines to play with. Everything runs in your browser, so break what you like.', `<nav class="rail" aria-label="Labs"><ol>${LABS.map((l) => `<li><a href="${url('labs', l.id)}"${l === lab ? ' aria-current="page"' : ''}><span>${l.title}</span></a></li>`).join('')}</ol></nav><section class="lab-page"><h2>${lab.title}</h2><p>${lab.about}</p><div class="lab" data-bare data-widget="${lab.id}"></div></section>`, 'lab-cols');
  if (id) document.title = `${lab.title} | iwbahead`; labs(main);
}
async function review() {
  const here = visit; const mine = store.due().filter((id) => id.startsWith(C.id + '/')); const fuzzy = C.lessons.filter((l) => level(l) === 'fuzzy'); const total = Object.entries(store.cards()).filter(([id]) => id.startsWith(C.id + '/'));
  const queue = [];
  for (const id of mine.sort(() => Math.random() - 0.5)) {
    const [les, n] = id.slice(C.id.length + 1).split('#'); if (!C.byId[les]) continue;
    const q = render(await load(`courses/${C.id}/lessons/${les}.md`)).quiz[n]; if (q) queue.push({ id, q, les });
  }
  if (here !== visit) return;
  page('Review', 'Questions come back just before you would forget them.', `<section id="cards"></section>${fuzzy.length ? `<section><h2>Lessons you marked as fuzzy</h2><ul class="lines">${fuzzy.map((l) => `<li><a href="${url('lesson', l.id)}">${l.title}</a><span>${l.sum}</span></li>`).join('')}</ul></section>` : ''}`);
  const box = $('#cards'); let i = 0;
  const show = () => {
    if (i >= queue.length) {
      const next = total.filter(([, c]) => c.due > Date.now()).sort((a, b) => a[1].due - b[1].due)[0]; const l = nextLesson();
      box.innerHTML = queue.length ? `<h2>Done for today</h2><p>You went through ${plural(queue.length, 'question')}. Anything you got wrong is ready again when you reload.</p>`
        : total.length ? `<h2>Nothing is due</h2><p>The next question returns on ${new Date(next?.[1].due ?? Date.now()).toLocaleDateString('en', { weekday: 'long', day: 'numeric', month: 'long' })}.</p>`
          : '<h2>No questions yet</h2><p>Answer the questions at the end of a lesson and they will come back here after 1, 3, 7, 21 and 60 days.</p>';
      if (l) box.innerHTML += `<p><a class="btn" href="${url('lesson', l.id)}">Go to ${l.title}${icon('next')}</a></p>`; return;
    }
    const c = queue[i]; box.innerHTML = `<p class="num">Question ${i + 1} of ${queue.length}, from <a href="${url('lesson', c.les)}">${C.byId[c.les].title}</a></p><div class="quiz"></div><div id="nx"></div>`;
    ask($('.quiz', box), c.q, c.id, () => { $('#nx').innerHTML = `<button type="button" class="btn">${i + 1 < queue.length ? 'Next question' : 'Finish'}${icon('next')}</button>`; $('#nx button').addEventListener('click', () => { i++; show(); $('button, a.btn', box)?.focus(); }); });
  };
  show();
}
function library() {
  const kinds = [...new Set(C.resources.map((r) => r.kind))].sort();
  page('Resources', `${C.resources.length} books, courses and tools, chosen because each does one thing well. All are free unless marked.`, `<div class="filters"><label>Search <input type="search" class="in" id="rq"></label><label>Kind <select class="in" id="rk"><option value="">All kinds</option>${kinds.map((k) => `<option>${k}</option>`).join('')}</select></label><output id="rn" class="num"></output></div><div id="rl"></div>`);
  const draw = () => {
    const q = $('#rq').value.trim().toLowerCase(); const k = $('#rk').value; const hit = C.resources.filter((r) => (!k || r.kind === k) && `${r.title} ${r.why}`.toLowerCase().includes(q));
    $('#rn').textContent = `${hit.length} shown`;
    $('#rl').innerHTML = hit.length ? C.tracks.map((t) => { const x = hit.filter((r) => r.track === t.id); return x.length ? `<section class="res-group" style="--c:var(--${t.color})"><h2>${jack('plugged')}${t.title}</h2>${resources(x)}</section>` : ''; }).join('') : '<p>Nothing matches. Try a shorter word, or choose "All kinds".</p>';
  };
  $('.filters').addEventListener('input', draw); draw();
}
async function glossary() {
  const here = visit; const g = await load(`courses/${C.id}/glossary.json`, 'json'); if (here !== visit) return;
  page('Glossary', `${g.length} terms in plain words.`, '<div class="filters"><label>Find a term <input type="search" class="in" id="gq"></label><label class="check"><input type="checkbox" id="gh"> Hide meanings, so I can test myself</label></div><dl class="gloss" id="gl"></dl>');
  const draw = () => { const q = $('#gq').value.trim().toLowerCase(); const hit = g.filter((x) => `${x.t} ${x.d}`.toLowerCase().includes(q)).sort((a, b) => b.t.toLowerCase().startsWith(q) - a.t.toLowerCase().startsWith(q)); const hide = $('#gh').checked;
    $('#gl').innerHTML = hit.map((x) => `<div><dt>${x.t}</dt><dd>${hide ? `<details><summary>Show meaning</summary>${x.d}</details>` : `${x.d}`} <a href="${url('lesson', x.l)}">${C.byId[x.l].title}</a></dd></div>`).join('') || '<div><dt>No match</dt><dd>Try a shorter word.</dd></div>'; };
  $('.filters').addEventListener('input', draw); draw();
}
function missing() { page('Page not found', 'That address does not lead anywhere.', '<p><a class="btn" href="#/">Go to all lessons</a></p>'); }

/* ---------- Search ---------- */
async function openSearch() {
  const d = $('#search'); if (d.open) return;
  d.innerHTML = `<form method="dialog"><label class="sr" for="sq">Search lessons, guides, labs and terms</label>${icon('search')}<input id="sq" type="search" placeholder="Try: 502, inode, rollback" autocomplete="off"><button class="tool" aria-label="Close search">${icon('cross')}</button></form><ul id="sr"></ul><p id="sn" aria-live="polite">Loading lessons…</p>`;
  d.showModal();
  const text = (k, x) => load(`courses/${C.id}/${k}s/${x.id}.md`).then((s) => ({ t: x.title, s: s.replace(/```\w*|^:::.*$|^---$|^[?+>-] |[*`#|]|\]\([^)]*\)|\[/gm, ' ').replace(/\s+/g, ' '), u: url(k, x.id), k: k === 'lesson' ? 'Lesson' : 'Guide', sum: x.sum }));
  let all;
  try { all = [...await Promise.all([...C.lessons.map((l) => text('lesson', l)), ...C.guides.map((g) => text('guide', g))]), ...LABS.map((l) => ({ t: l.title, s: l.about, sum: l.about, u: url('labs', l.id), k: 'Lab' })), ...(await load(`courses/${C.id}/glossary.json`, 'json')).map((g) => ({ t: g.t, s: g.d, sum: g.d, u: url('lesson', g.l), k: 'Term' }))]; } catch { $('#sn').textContent = 'The lessons could not be loaded. Check your connection and open search again.'; return; }
  const run = () => {
    const words = $('#sq').value.trim().toLowerCase().split(/\s+/).filter(Boolean); if (!words.length) { $('#sr').innerHTML = ''; $('#sn').textContent = 'Search every lesson, guide, lab and term.'; return; }
    const hit = all.map((x) => { const t = x.t.toLowerCase(); const s = x.s.toLowerCase(); let score = 0; for (const w of words) { const n = s.split(w).length - 1; if (!t.includes(w) && !n) return null; score += (t.includes(w) ? 20 : 0) + Math.min(n, 8); } return { x, score, at: s.indexOf(words[0]) }; }).filter(Boolean).sort((a, b) => b.score - a.score).slice(0, 12);
    const mark = (s) => { const re = new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'ig'); return s.split(re).map((p, i) => (i % 2 ? `<mark>${esc(p)}</mark>` : esc(p))).join(''); };
    $('#sr').innerHTML = hit.map(({ x, at }) => `<li><a href="${x.u}"><strong>${mark(x.t)}</strong><span class="tag">${x.k}</span><p>${mark(at < 0 ? x.sum : (at > 50 ? '…' : '') + x.s.slice(Math.max(0, at - 50), at + 90) + '…')}</p></a></li>`).join('');
    $('#sn').textContent = hit.length ? plural(hit.length, 'result') + (hit.length === 12 ? ' shown' : '') : 'Nothing found. Try one word, or a shorter one.';
  };
  $('#sq').addEventListener('input', run);
  $('#sq').addEventListener('keydown', (e) => { if (e.key === 'ArrowDown') { e.preventDefault(); $('#sr a')?.focus(); } if (e.key === 'Enter') { e.preventDefault(); $('#sr a')?.click(); } });
  run();
}
$('#search').addEventListener('click', (e) => { if (e.target === e.currentTarget || e.target.closest('#sr a')) e.currentTarget.close(); });
$('#search').addEventListener('keydown', (e) => { if (!['ArrowDown', 'ArrowUp'].includes(e.key) || e.target.id === 'sq') return; const a = $$('#sr a'); const i = a.indexOf(document.activeElement); if (i < 0) return; e.preventDefault(); (e.key === 'ArrowDown' ? a[i + 1] : a[i - 1] ?? $('#sq'))?.focus(); });

/* ---------- Page-wide events ---------- */
document.addEventListener('click', async (e) => {
  const t = e.target; let b;
  if (t.closest('.skip')) { e.preventDefault(); main.focus(); main.scrollIntoView(); }
  else if ((b = t.closest('[data-jump]'))) { e.preventDefault(); const h = document.getElementById(b.dataset.jump); h.scrollIntoView(); h.focus({ preventScroll: true }); }
  else if ((b = t.closest('[data-reveal]'))) { const a = document.getElementById(b.dataset.reveal); a.hidden = false; b.setAttribute('aria-expanded', 'true'); b.hidden = true; a.focus(); }
  else if ((b = t.closest('[data-copy]'))) { const s = $('span', b); const was = s.textContent; try { await navigator.clipboard.writeText(b.dataset.copy); s.textContent = 'Copied'; say('Copied'); } catch { s.textContent = 'Select and copy by hand'; } setTimeout(() => { s.textContent = was; }, 1600); }
  else if (t.closest('#open-search')) openSearch();
  else if (t.closest('#theme')) { const v = isDark() ? 'light' : 'dark'; document.documentElement.dataset.theme = v; store.set('theme', v); b = $('#theme'); b.innerHTML = icon(v === 'dark' ? 'sun' : 'moon'); b.setAttribute('aria-label', `Switch to ${v === 'dark' ? 'light' : 'dark'} theme`); }
  else if (t.closest('#export')) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([store.exportAll()], { type: 'application/json' })); a.download = 'iwbahead-progress.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }
  else if ((b = t.closest('#wipe'))) { if (b.dataset.sure) { ['progress', 'cards', 'steps', 'mission'].forEach((k) => store.set(k, k === 'mission' ? 0 : {})); route(); say('Progress erased'); } else { b.dataset.sure = '1'; b.textContent = 'Erase everything? Click again to confirm'; setTimeout(() => { delete b.dataset.sure; b.textContent = 'Erase progress'; }, 5000); } }
});
document.addEventListener('change', async (e) => { if (e.target.id !== 'import' || !e.target.files[0]) return; const l = e.target.parentElement; try { store.importAll(await e.target.files[0].text()); await route(); say('Progress loaded'); } catch { l.firstChild.textContent = 'That is not a progress file. Try another'; } });
document.addEventListener('keydown', (e) => { if ((e.key === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !e.target.closest('input, textarea, select'))) { e.preventDefault(); openSearch(); } });

/* ---------- Router ---------- */
let started = false;
async function route() {
  visit++; const here = visit; cleanups.forEach((f) => f()); cleanups = [];
  const [cid, view, id] = location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
  try {
    if (!courses.length) courses = await load('courses/index.json', 'json');
    C = await course(courses.find((c) => c.id === cid)?.id ?? courses[0].id); if (here !== visit) return;
    setLinker((h) => { const [k, v] = h.split(':'); return k === 'page' ? url(v) : k === 'lab' ? url('labs', v) : url(k, v); });
    shell({ lesson: '', guide: 'guides' }[view] ?? view ?? ''); document.title = 'iwbahead: learn systems engineering';
    if (!cid) home(); else if (cid !== C.id) missing();
    else if (view === 'lesson' || view === 'guide') await doc(view, id); else if (!view) home(); else if (view === 'guides') guides(); else if (view === 'labs') labPage(id); else if (view === 'review') await review(); else if (view === 'resources') library(); else if (view === 'glossary') await glossary(); else missing();
  } catch (e) {
    console.error(e); if (here !== visit) return;
    main.innerHTML = `<div class="wrap page-body"><h1>This page did not load</h1><p>${location.protocol === 'file:' ? 'Browsers block pages opened straight from a folder. Run <code>python3 -m http.server</code> in the project folder and open localhost:8000.' : 'Check your connection, then try again.'}</p><button type="button" class="btn" onclick="location.reload()">Try again</button></div>`;
  }
  // On small screens the tab rows scroll sideways, so bring the current tab into view.
  $$('nav [aria-current="page"]').forEach((a) => { const row = a.closest('.rail ol, .bar nav'); if (row) row.scrollLeft = a.offsetLeft - row.offsetLeft - 40; });
  if (started && here === visit) { scrollTo(0, 0); main.focus({ preventScroll: true }); } started = true;
}
addEventListener('hashchange', route); route();
