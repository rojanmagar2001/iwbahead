import { $$ } from '../dom.js';
import { challenges, refs } from './challenges.js';

const WHO = ['Owner', 'Group', 'Everyone else'];
const BITS = { 4: 'read', 2: 'write', 1: 'execute' };
const NOTES = {
  '600': 'Private file. This is what SSH demands for a private key.',
  '644': 'The usual mode for a config file or web page: owner edits, everyone reads.',
  '640': 'Owner edits, the group reads, nobody else sees it. Good for configs that hold a password.',
  '700': 'A private directory or script. SSH expects this on ~/.ssh.',
  '750': 'Owner edits and runs, the group runs, others are locked out.',
  '755': 'The usual mode for programs and public directories.',
  '777': 'Anyone on the machine can change this. It hides the ownership problem you should be fixing.',
  '666': 'Anyone can write to this file, including a compromised web server.',
  '000': 'Nobody has access except root, who skips these checks.',
};

// Says who has too much or too little, never which box to tick.
function compare(mode, want, dir) {
  for (const [i, who] of WHO.entries()) {
    const missing = want[i] & ~mode[i];
    const extra = mode[i] & ~want[i];
    if (missing === 1 && dir) return `${who}: not enough yet. On a directory, one permission shows the names and another lets people go in.`;
    if (missing) return `${who}: not enough access yet for what they need to do.`;
    if (extra) return `${who}: more access than they need.`;
  }
  return '';
}
const goal = (want, { from = '000', dir = false, name = 'file', hint, why }) => ({
  hides: true, from, dir, name, hint, why,
  check: (_, { mode }) => compare(mode, [...want].map(Number), dir),
});
export const CHALLENGES = {
  'private-key': goal('600', {
    name: 'id_ed25519',
    hint: 'Editing a file needs two permissions: one to see it and one to save it.',
    why: 'ssh ignores a private key that the group or others can read.',
  }),
  'app-config': goal('640', {
    name: 'app.conf',
    hint: 'Give the group only what reading needs. A config file is never run.',
    why: 'The app runs as a user in the file\'s group, so it can read the password but not change it.',
  }),
  'fix-777': goal('755', {
    name: 'backup.sh',
    from: '777',
    hint: 'Only one kind of access has to go, and it has to go in two rows.',
    why: 'Anyone who can write to a script can choose what the next person runs.',
  }),
  'team-directory': goal('770', {
    name: 'team', dir: true,
    hint: 'On a directory, read lists the names, write adds and removes names, and execute lets you go in. You need execute to use write.',
    why: 'Deleting a file needs write on its directory, not on the file.',
  }),
  'drop-box': goal('733', {
    name: 'dropbox', dir: true,
    hint: 'Listing the names is one permission. Adding a file needs the other two.',
    why: 'Without read, nobody can list the names. Write and execute together let them add files.',
  }),
};

export default function (el) {
  let mode = [6, 4, 0];
  let target = {};
  el.innerHTML = `<div class="table"><table class="perm"><thead><tr><th scope="col">Who</th><th scope="col">Read (4)</th><th scope="col">Write (2)</th><th scope="col">Execute (1)</th><th scope="col">Digit</th></tr></thead><tbody>
    ${WHO.map((w, i) => `<tr><th scope="row">${w}</th>${[4, 2, 1].map((b) => `<td><input type="checkbox" data-i="${i}" data-b="${b}" aria-label="${w} ${BITS[b]}"></td>`).join('')}<td class="num" data-d="${i}"></td></tr>`).join('')}</tbody></table></div>
    <div class="row"><label>Octal <input class="in short" data-r="octal" inputmode="numeric" maxlength="3" autocomplete="off"></label><output class="big mono" data-r="letters"></output></div>
    <p data-r="command"></p><p data-r="note" data-result aria-live="polite"></p>`;
  const at = refs(el);
  const draw = (typed) => {
    const octal = mode.join('');
    $$('[data-b]', el).forEach((c) => { c.checked = Boolean(mode[c.dataset.i] & c.dataset.b); });
    $$('[data-d]', el).forEach((d) => { d.textContent = mode[d.dataset.d]; });
    if (!typed) at('octal').value = octal;
    at('letters').textContent = (target.dir ? 'd' : '-') + mode.map((m) => (m & 4 ? 'r' : '-') + (m & 2 ? 'w' : '-') + (m & 1 ? 'x' : '-')).join('');
    at('command').innerHTML = `Command: <code>chmod ${octal} ${target.name ?? 'file'}</code>`;
    const [u, g, o] = mode;
    at('note').textContent = NOTES[octal] ?? (o & 2 ? 'Everyone else can write here. That is almost never what you want.'
      : (g & ~u) || (o & ~u) ? 'The owner has less access than someone else. Legal, but confusing.' : 'Nothing unusual about this mode.');
  };
  $$('[data-b]', el).forEach((c) => c.addEventListener('change', () => {
    mode[c.dataset.i] ^= Number(c.dataset.b);
    draw();
  }));
  at('octal').addEventListener('input', (e) => {
    if (/^[0-7]{3}$/.test(e.target.value)) { mode = [...e.target.value].map(Number); draw(true); }
  });
  // Half-typed modes change nothing, so show the real one again.
  at('octal').addEventListener('change', () => draw());
  draw();
  return challenges(el, {
    lab: 'chmod',
    specs: CHALLENGES,
    state: () => ({ mode }),
    onOpen(id) {
      target = CHALLENGES[id] ?? {};
      mode = [...(target.from ?? '640')].map(Number);
      draw();
    },
  }).stop;
}
