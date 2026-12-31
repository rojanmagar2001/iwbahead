import { esc, icon } from '../dom.js';
import { challenges, refs, uid } from './challenges.js';
import { CHALLENGES, Shell, restore } from './shell.js';

export { CHALLENGES };

export default function (el) {
  let sh = new Shell();
  let recall = null; // position in the command history while using the arrow keys
  const id = uid();
  el.innerHTML = `<div class="term"><div class="scroll" data-r="out" role="log" aria-label="Terminal output" tabindex="0"></div>
    <form data-r="form"><label for="${id}" data-r="prompt"></label><input id="${id}" data-r="cmd" aria-label="Command"
      autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="go"></form></div>
    <p class="term-foot"><button type="button" class="chip" data-r="reset">Reset the server</button></p>`;
  const at = refs(el);
  const out = at('out');
  const cmd = at('cmd');

  const prompt = () => { at('prompt').textContent = `you@web-01:${sh.cwd.replace(/^\/home\/you(?=\/|$)/, '~')}$`; };
  const print = (html) => {
    out.insertAdjacentHTML('beforeend', html);
    while (out.childElementCount > 300) out.firstElementChild.remove();
    out.scrollTop = out.scrollHeight;
  };

  const panel = challenges(el, {
    lab: 'terminal',
    specs: CHALLENGES,
    live: true,
    finished: 'Keep exploring. There is a failing backup in /var/log/syslog and a weak setting in /etc/ssh.',
    onOpen: (c) => { if (CHALLENGES[c]?.needs) restore(sh, CHALLENGES[c].needs); },
  });

  at('form').addEventListener('submit', (e) => {
    e.preventDefault();
    const line = cmd.value;
    const before = at('prompt').textContent;
    cmd.value = '';
    recall = null;
    const r = sh.run(line);
    if (r.clear) out.innerHTML = '';
    const text = r.out ? `<div class="${r.ok ? '' : 'bad'}">${esc(r.out.replace(/\n$/, ''))}</div>` : '';
    print(`<div><b>${esc(before)}</b> ${esc(line)}</div>${text}`);
    prompt();
    const spec = CHALLENGES[panel.id()];
    if (!spec || !line.trim()) return;
    if (spec.ok(r.out, sh, line)) {
      print(`<div class="good">${icon('check')}Challenge solved</div>`);
      panel.solve(spec.why);
    } else panel.fail(spec.near(r.out, sh, line));
  });

  cmd.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      if (!sh.hist.length) return;
      e.preventDefault();
      const to = (recall ?? sh.hist.length) + (e.key === 'ArrowUp' ? -1 : 1);
      recall = Math.max(0, Math.min(sh.hist.length, to));
      cmd.value = sh.hist[recall] ?? '';
    } else if (e.key === 'Tab' && !e.shiftKey && cmd.value.trim()) {
      // Tab completes only when there is something to complete, so keyboard users can still leave the field.
      const c = sh.complete(cmd.value);
      if (!c.opts.length || (c.opts.length === 1 && c.line === cmd.value)) return;
      e.preventDefault();
      if (c.line === cmd.value) print(`<div>${esc(c.opts.join('  '))}</div>`);
      cmd.value = c.line;
    } else if (e.key === 'l' && e.ctrlKey) {
      e.preventDefault();
      out.innerHTML = '';
    } else if (e.key === 'c' && e.ctrlKey && cmd.selectionStart === cmd.selectionEnd) {
      print(`<div><b>${esc(at('prompt').textContent)}</b> ${esc(cmd.value)}^C</div>`);
      cmd.value = '';
    }
  });
  out.parentElement.addEventListener('click', () => {
    if (!String(getSelection())) cmd.focus({ preventScroll: true });
  });
  at('reset').addEventListener('click', () => {
    sh = new Shell();
    print('<div>The server is as it was at the start.</div>');
    prompt();
  });
  print('<div>Welcome to web-01. Type "help" to see what works here.</div>');
  prompt();
  return panel.stop;
}
