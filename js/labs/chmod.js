import { $, $$ } from '../dom.js';
const WHO = ['Owner', 'Group', 'Everyone else'];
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
export default function (el) {
  let mode = [6, 4, 0];
  el.innerHTML = `<table class="perm"><thead><tr><th scope="col">Who</th><th scope="col">Read (4)</th><th scope="col">Write (2)</th><th scope="col">Execute (1)</th><th scope="col">Digit</th></tr></thead><tbody>
    ${WHO.map((w, i) => `<tr><th scope="row">${w}</th>${[4, 2, 1].map((b) => `<td><input type="checkbox" data-i="${i}" data-b="${b}" aria-label="${w} ${{ 4: 'read', 2: 'write', 1: 'execute' }[b]}"></td>`).join('')}<td class="num" data-d="${i}"></td></tr>`).join('')}</tbody></table>
    <div class="row"><label>Octal <input class="in short" id="oct" inputmode="numeric" maxlength="3" pattern="[0-7]{3}"></label><output class="big mono" id="sym"></output></div>
    <p id="cmd"></p><p id="note" aria-live="polite"></p>`;
  const draw = (fromInput) => {
    const oct = mode.join('');
    $$('input[type=checkbox]', el).forEach((c) => { c.checked = !!(mode[c.dataset.i] & c.dataset.b); });
    $$('[data-d]', el).forEach((d) => { d.textContent = mode[d.dataset.d]; });
    if (!fromInput) $('#oct', el).value = oct;
    $('#sym', el).textContent = '-' + mode.map((m) => (m & 4 ? 'r' : '-') + (m & 2 ? 'w' : '-') + (m & 1 ? 'x' : '-')).join('');
    $('#cmd', el).innerHTML = `Command: <code>chmod ${oct} file</code>`;
    const [u, g, o] = mode;
    $('#note', el).textContent = NOTES[oct] ?? (o & 2 ? 'Everyone else can write here. That is almost never what you want.'
      : (g & ~u) || (o & ~u) ? 'The owner has less access than someone else. Legal, but confusing.' : 'Nothing unusual about this mode.');
  };
  el.addEventListener('change', (e) => { if (e.target.dataset.b) { mode[e.target.dataset.i] ^= +e.target.dataset.b; draw(); } });
  $('#oct', el).addEventListener('input', (e) => { if (/^[0-7]{3}$/.test(e.target.value)) { mode = [...e.target.value].map(Number); draw(true); } });
  draw();
}
