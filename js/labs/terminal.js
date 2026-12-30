import { $, esc, icon } from '../dom.js';
import { get, set } from '../store.js';
import { Shell, MISSIONS } from './shell.js';
export default function (el) {
  const sh = new Shell(); let at = Math.min(get('mission', 0), MISSIONS.length); let hi = null;
  el.innerHTML = `<div class="mission" id="m" aria-live="polite"></div>
   <div class="term"><div class="scroll" id="o" role="log" aria-label="Terminal output" tabindex="0"></div><form id="f"><label for="cmd" id="ps"></label><input id="cmd" aria-label="Command" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="go"></form></div>`;
  const out = $('#o', el); const cmd = $('#cmd', el);
  const ps = () => { $('#ps', el).textContent = `you@web-01:${sh.cwd.replace(/^\/home\/you/, '~')}$`; };
  const print = (html) => { out.insertAdjacentHTML('beforeend', html); while (out.childElementCount > 300) out.firstElementChild.remove(); out.scrollTop = out.scrollHeight; };
  const mission = () => {
    set('mission', at); const m = MISSIONS[at];
    $('#m', el).innerHTML = m ? `<p><strong>Mission ${at + 1} of ${MISSIONS.length}.</strong> ${m.t}</p><div class="row"><button type="button" class="chip" data-x="hint">Show a hint</button><button type="button" class="chip" data-x="ans">Show an answer</button></div><p id="mh"></p>`
      : `<p><strong>All ${MISSIONS.length} missions done.</strong> Keep exploring. There is a failing backup in /var/log/syslog and a weak setting in /etc/ssh.</p><div class="row"><button type="button" class="chip" data-x="again">Start the missions again</button></div>`;
  };
  $('#m', el).addEventListener('click', (e) => {
    const x = e.target.closest('[data-x]')?.dataset.x; if (!x) return; const m = MISSIONS[at];
    if (x === 'hint') $('#mh', el).textContent = m.h; else if (x === 'ans') $('#mh', el).innerHTML = `<code>${esc(m.a)}</code> Type it yourself; your fingers need the practice.`;
    else { at = 0; const n = new Shell(); sh.root = n.root; sh.cwd = n.cwd; ps(); mission(); }
  });
  $('#f', el).addEventListener('submit', (e) => {
    e.preventDefault(); const line = cmd.value; const p = $('#ps', el).textContent; cmd.value = ''; hi = null;
    const r = sh.run(line); if (r.clear) out.innerHTML = '';
    print(`<div><b>${esc(p)}</b> ${esc(line)}</div>${r.out ? `<div class="${r.ok ? '' : 'bad'}">${esc(r.out.replace(/\n$/, ''))}</div>` : ''}`); ps();
    if (MISSIONS[at]?.ok(r.out, sh) && line.trim()) { print(`<div class="good">${icon('check')}Mission ${at + 1} complete</div>`); at++; mission(); }
  });
  cmd.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { if (!sh.hist.length) return; e.preventDefault(); hi = Math.max(0, Math.min(sh.hist.length, (hi ?? sh.hist.length) + (e.key === 'ArrowUp' ? -1 : 1))); cmd.value = sh.hist[hi] ?? ''; }
    // Tab completes only when there is something to complete, so keyboard users can still leave the field.
    else if (e.key === 'Tab' && !e.shiftKey && cmd.value.trim()) { const c = sh.complete(cmd.value); if (!c.opts.length) return; e.preventDefault(); if (c.line === cmd.value && c.opts.length > 1) print(`<div>${esc(c.opts.join('  '))}</div>`); cmd.value = c.line; }
    else if (e.key === 'l' && e.ctrlKey) { e.preventDefault(); out.innerHTML = ''; }
    else if (e.key === 'c' && e.ctrlKey && cmd.selectionStart === cmd.selectionEnd) { print(`<div><b>${esc($('#ps', el).textContent)}</b> ${esc(cmd.value)}^C</div>`); cmd.value = ''; }
  });
  $('.term', el).addEventListener('click', () => { if (!String(getSelection())) cmd.focus({ preventScroll: true }); });
  print('<div>Welcome to web-01. Type "help" to see what works here.</div>'); ps(); mission();
}
