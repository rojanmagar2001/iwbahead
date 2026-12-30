import { $, $$ } from '../dom.js';
const L = {
  0: { min: 2, cap: (n) => n, ok: (f) => f.length === 0, note: 'Data is split across every disk with no copy. Fast, and one failure loses everything.' },
  1: { min: 2, cap: () => 1, ok: (f, n) => f.length < n, note: 'Every disk holds the same data. Simple and safe, but you pay for each copy.' },
  5: { min: 3, cap: (n) => n - 1, ok: (f) => f.length <= 1, note: 'One disk of parity spread across the set. Survives one failure. Rebuilds on large disks are slow and risky.' },
  6: { min: 4, cap: (n) => n - 2, ok: (f) => f.length <= 2, note: 'Two disks of parity. A second failure during a rebuild is survivable.' },
  10: { min: 4, cap: (n) => n / 2, ok: (f) => !f.some((i) => i % 2 === 0 && f.includes(i + 1)), note: 'Mirrored pairs, then striped. Fast writes. Dies only if both halves of one pair fail.' },
};
export const survives = (lvl, failed, n) => L[lvl].ok(failed, n);
export const usable = (lvl, n) => L[lvl].cap(n);
export default function (el) {
  let lvl = 5; let n = 4; let failed = [];
  el.innerHTML = `<div class="row"><label>Layout <select class="in" id="l">${Object.keys(L).map((k) => `<option value="${k}"${+k === lvl ? ' selected' : ''}>RAID ${k}</option>`).join('')}</select></label><label>Disks <select class="in" id="n"></select></label></div>
   <p>Each disk is 4 TB. Click one to fail it.</p><div class="disks" id="d"></div><p class="big" id="s" aria-live="polite"></p><p id="t"></p>`;
  const draw = () => {
    const opts = [2, 3, 4, 5, 6, 8].filter((x) => x >= L[lvl].min && (lvl !== 10 || x % 2 === 0));
    if (!opts.includes(n)) n = opts[0];
    failed = failed.filter((i) => i < n);
    $('#n', el).innerHTML = opts.map((o) => `<option${o === n ? ' selected' : ''}>${o}</option>`).join('');
    const focus = document.activeElement?.dataset?.k;
    $('#d', el).innerHTML = Array.from({ length: n }, (_, i) => `<button type="button" class="disk${failed.includes(i) ? ' dead' : ''}" data-k="${i}" aria-pressed="${failed.includes(i)}">Disk ${i + 1}<small>${failed.includes(i) ? 'failed' : lvl === 10 ? `pair ${Math.floor(i / 2) + 1}` : 'healthy'}</small></button>`).join('');
    if (focus) $(`[data-k="${focus}"]`, el)?.focus();
    const ok = survives(lvl, failed, n);
    $('#s', el).textContent = `${usable(lvl, n) * 4} TB usable of ${n * 4} TB. ${!ok ? 'The data is gone. Time for backups.' : failed.length ? 'Running degraded. Data is intact; replace the disk now.' : 'All data is safe.'}`;
    $('#t', el).textContent = L[lvl].note;
  };
  $('#l', el).addEventListener('change', (e) => { lvl = +e.target.value; failed = []; draw(); });
  $('#n', el).addEventListener('change', (e) => { n = +e.target.value; draw(); });
  $('#d', el).addEventListener('click', (e) => { const b = e.target.closest('[data-k]'); if (!b) return; const k = +b.dataset.k; failed = failed.includes(k) ? failed.filter((x) => x !== k) : [...failed, k]; draw(); });
  draw();
}
