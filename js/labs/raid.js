import { $ } from '../dom.js';
import { challenges, refs } from './challenges.js';

const L = {
  0: { min: 2, cap: (n) => n, ok: (f) => f.length === 0, note: 'Data is split across every disk with no copy. Fast, and one failure loses everything.' },
  1: { min: 2, cap: () => 1, ok: (f, n) => f.length < n, note: 'Every disk holds the same data. Simple and safe, but you pay for each copy.' },
  5: { min: 3, cap: (n) => n - 1, ok: (f) => f.length <= 1, note: 'One disk of parity spread across the set. Survives one failure. Rebuilds on large disks are slow and risky.' },
  6: { min: 4, cap: (n) => n - 2, ok: (f) => f.length <= 2, note: 'Two disks of parity. A second failure during a rebuild is survivable.' },
  10: { min: 4, cap: (n) => n / 2, ok: (f) => !f.some((i) => i % 2 === 0 && f.includes(i + 1)), note: 'Mirrored pairs, then striped. Fast writes. Dies only if both halves of one pair fail.' },
};
export const survives = (lvl, failed, n) => L[lvl].ok(failed, n);
export const usable = (lvl, n) => L[lvl].cap(n);

const TB = 4; // size of each disk in the lab
export const CHALLENGES = {
  'fewest-disks': {
    hint: 'Without any copy or parity, 20 TB takes five disks. Then add the least you can that still survives one failure.',
    why: 'Five disks hold the data and one more holds parity. RAID 10 would need ten disks for the same space.',
    check(_, { lvl, n }) {
      if (usable(lvl, n) * TB < 20) return 'That is less than 20 TB usable.';
      if (lvl === 0) return 'There is enough space, but one failure loses everything.';
      return n > 6 ? 'That works, but fewer disks would do.' : '';
    },
  },
  'any-two': {
    hint: 'To survive any two failures, the layout must hold two disks\' worth of parity, or three copies.',
    why: 'Two parity disks cover any two failures. RAID 10 survives two only when they are in different pairs.',
    check(_, { lvl, n, failed }) {
      if (n !== 6) return 'Use all six disks.';
      if (usable(lvl, n) * TB < 16) return `That leaves less than 16 TB usable.${lvl === 10 ? ' It would also depend on which two disks fail.' : ''}`;
      if (lvl !== 6) return 'There is enough space, but two failures would lose the data.';
      return failed.length === 2 ? '' : 'The layout looks right. Now fail exactly two disks.';
    },
  },
  'lucky-ten': {
    hint: 'Each pair holds the same data twice. What does each pair need to keep?',
    why: 'One disk of each pair is enough, so four failures can be survived. The next one, whichever it is, loses the data.',
    check(_, { lvl, n, failed }) {
      if (lvl !== 10 || n !== 8) return 'Choose RAID 10 with eight disks first.';
      if (!survives(lvl, failed, n)) return 'The data is gone. Both disks of one pair failed. Click a failed disk to bring it back.';
      return failed.length === 4 ? '' : 'The data is safe, but more disks can still fail.';
    },
  },
  compare: {
    fields: [{ name: 'n', label: 'Extra space with RAID 6', unit: 'TB' }],
    hint: 'RAID 6 gives up two disks, however many there are. RAID 10 gives up half. Remember that each disk is 8 TB here.',
    why: 'RAID 6 gives 80 TB and RAID 10 gives 48 TB. You pay for that with slower small writes and slower rebuilds.',
    check({ n }) {
      if (n === 32) return '';
      if (n === 4) return 'That is a number of disks. The answer is in TB.';
      if (n === 16) return 'That would be right for 4 TB disks. These are larger.';
      if (n === 80 || n === 48) return 'That is the usable space of one layout. The question asks for the difference.';
      if (n === 40) return 'That is the difference for RAID 5. RAID 6 uses more parity.';
      return 'Work out the usable space of each layout first, in disks. Then take the difference and turn it into TB.';
    },
  },
};

export default function (el) {
  let lvl = 5; let n = 4; let failed = [];
  el.innerHTML = `<div class="row"><label>Layout <select class="in" data-r="layout">${Object.keys(L).map((k) => `<option value="${k}">RAID ${k}</option>`).join('')}</select></label><label>Disks <select class="in" data-r="count"></select></label></div>
   <p>Each disk is ${TB} TB. Click one to fail it, and click again to bring it back.</p><div class="disks" data-r="disks"></div><p class="big" data-r="status" aria-live="polite"></p><p data-r="note"></p>`;
  const at = refs(el);
  const draw = () => {
    const counts = [2, 3, 4, 5, 6, 8].filter((x) => x >= L[lvl].min && (lvl !== 10 || x % 2 === 0));
    if (!counts.includes(n)) n = counts[0];
    failed = failed.filter((i) => i < n);
    at('layout').value = lvl;
    at('count').innerHTML = counts.map((c) => `<option${c === n ? ' selected' : ''}>${c}</option>`).join('');
    const focus = at('disks').contains(document.activeElement) ? document.activeElement.dataset.k : undefined;
    at('disks').innerHTML = Array.from({ length: n }, (_, i) => {
      const dead = failed.includes(i);
      const pair = lvl === 10 ? `pair ${Math.floor(i / 2) + 1}` : '';
      return `<button type="button" class="disk${dead ? ' dead' : ''}" data-k="${i}">Disk ${i + 1}<small>${dead ? `${pair && `${pair}, `}failed` : pair || 'healthy'}</small></button>`;
    }).join('');
    if (focus) $(`[data-k="${focus}"]`, at('disks'))?.focus();
    const ok = survives(lvl, failed, n);
    at('status').textContent = `${usable(lvl, n) * TB} TB usable of ${n * TB} TB. ${!ok ? 'The data is gone. Time for backups.' : failed.length ? 'Running degraded. Data is intact; replace the disk now.' : 'All data is safe.'}`;
    at('note').textContent = L[lvl].note;
  };
  at('layout').addEventListener('change', (e) => { lvl = +e.target.value; failed = []; draw(); });
  at('count').addEventListener('change', (e) => { n = +e.target.value; draw(); });
  at('disks').addEventListener('click', (e) => {
    const b = e.target.closest('[data-k]');
    if (!b) return;
    const k = +b.dataset.k;
    failed = failed.includes(k) ? failed.filter((x) => x !== k) : [...failed, k];
    draw();
  });
  draw();
  return challenges(el, {
    lab: 'raid',
    specs: CHALLENGES,
    state: () => ({ lvl, n, failed }),
    onOpen: () => { lvl = 5; n = 4; failed = []; draw(); },
  }).stop;
}
