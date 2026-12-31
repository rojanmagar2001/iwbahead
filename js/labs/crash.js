import { challenges, refs } from './challenges.js';

export const STEPS = {
  log: 'Write the record to the log',
  syncLog: 'Sync the log',
  answer: 'Tell the client "committed"',
  page: 'Change the page in the data file',
  syncPage: 'Sync the data file',
  drop: 'Delete the log record',
};
const VERDICTS = {
  ok: 'fine',
  lost: 'a confirmed write is lost',
  torn: 'a damaged page, and no log to repair it',
};

// What the next start can find after a crash behind the given steps. A power failure assumes the
// worst: whatever was not synced may be missing or half written, and a deletion may have happened.
export function verdict(done, power) {
  const at = (s) => done.indexOf(s);
  const has = (s) => at(s) >= 0;
  const synced = (what, sync) => has(what) && at(sync) > at(what);
  const logSafe = (power ? synced('log', 'syncLog') : has('log')) && at('drop') <= at('log');
  const pageSafe = power ? synced('page', 'syncPage') : has('page');
  if (logSafe || pageSafe) return 'ok';
  if (power && has('page')) return 'torn';
  return has('answer') ? 'lost' : 'ok';
}
// One row for a crash after each step.
export const outcomes = (steps) => steps.map((step, i) => {
  const done = steps.slice(0, i + 1);
  return { step, kill: verdict(done, false), power: verdict(done, true) };
});
const survives = (steps, how) => outcomes(steps).every((o) => o[how] === 'ok');

const START = ['page', 'answer', 'log', 'syncLog', 'syncPage', 'drop'];
const all = (steps) => steps.length === START.length;
export const CHALLENGES = {
  kill: {
    hint: 'A killed process loses only what it had not handed to the kernel yet. When may you answer?',
    why: 'The page cache belongs to the kernel, so a killed process loses nothing it has written. Such a test cannot tell you whether a sync is missing.',
    check(_, { steps }) {
      if (steps.includes('syncLog') || steps.includes('syncPage')) return 'Leave out both syncs.';
      if (!steps.includes('answer') || !steps.includes('page')) return 'The client needs an answer, and the page must change.';
      return survives(steps, 'kill') ? '' : 'There is still a point at which kill -9 loses a confirmed write.';
    },
  },
  power: {
    hint: 'Before the page may be touched, the record must be safe. Before the record may go, the page must be safe.',
    why: 'At every moment, either the log or the page is complete on the disk. That is the whole idea of a write-ahead log.',
    check(_, { steps }) {
      if (!all(steps)) return 'Use all six steps.';
      return survives(steps, 'power') ? '' : 'There is still a point at which a power failure does damage. Look at the first bad row.';
    },
  },
  fast: {
    hint: 'What is the least that must have happened before "committed" is true?',
    why: 'One short write and one sync, then the client can go on. The page can wait, and many changes to it can be written together.',
    check(_, { steps }) {
      if (!all(steps)) return 'Use all six steps.';
      if (!survives(steps, 'power')) return 'It has to survive a power failure at every point.';
      return steps.indexOf('answer') === 2 ? '' : 'It is safe, but the client could have its answer sooner.';
    },
  },
  'no-log': {
    fields: [{
      name: 'pick',
      label: 'What is the problem?',
      options: [
        'The client gets its answer before the data is safe',
        'A power failure during the page write can leave half of it, and the old page is gone',
        'The data file needs a second sync after the answer',
        'A killed process can leave half of the page',
      ],
    }],
    hint: 'Remove the three steps that concern the log, and put the others in the best order. Then read the first row.',
    why: 'The page is changed where it is. If only half of it arrives, neither the old nor the new version exists. The log is there to write it again.',
    check({ pick }) {
      if (pick === 1) return '';
      return pick === 0 ? 'In this order, the page is synced before the answer.'
        : pick === 3 ? 'The kernel has the whole write, so it finishes it.' : 'One sync before the answer is enough for that.';
    },
  },
};

export default function (el) {
  let steps = [...START];
  let off = [];
  el.innerHTML = `<p>A database changes one page. Put its steps in order, or leave some out. The table shows what is
      left after a crash behind each step.</p>
    <div class="table" tabindex="0"><table class="crash"><thead><tr><th scope="col">Step</th><th scope="col">Move</th>
      <th scope="col">kill -9 after it</th><th scope="col">Power fails after it</th></tr></thead><tbody data-r="rows"></tbody></table></div>
    <div data-r="off" class="row"></div>
    <p class="big" data-r="status" aria-live="polite"></p>`;
  const at = refs(el);
  const cell = (v) => `<td class="${v === 'ok' ? 'fine' : 'broken'}">${VERDICTS[v]}</td>`;
  const draw = (focus) => {
    const rows = outcomes(steps);
    at('rows').innerHTML = rows.map((o, i) => `<tr><th scope="row">${STEPS[o.step]}</th><td><span class="moves">
        <button type="button" class="btn quiet" data-up="${o.step}" aria-label="Move up: ${STEPS[o.step]}"${i ? '' : ' disabled'}>Up</button>
        <button type="button" class="btn quiet" data-out="${o.step}" aria-label="Leave out: ${STEPS[o.step]}">Leave out</button></span></td>
        ${cell(o.kill)}${cell(o.power)}</tr>`).join('');
    at('off').innerHTML = off.map((s) => `<button type="button" class="btn quiet" data-in="${s}">Add: ${STEPS[s]}</button>`).join('');
    const bad = (how) => rows.filter((o) => o[how] !== 'ok').length;
    const say = (n) => (n ? `${n} of ${rows.length} crash points do damage` : 'every point is survived');
    at('status').textContent = `kill -9: ${say(bad('kill'))}. Power failure: ${say(bad('power'))}.`;
    if (!focus) return;
    const button = el.querySelector(focus);
    (button?.disabled ? button.nextElementSibling : button)?.focus();
  };
  el.addEventListener('click', (e) => {
    const { up, out, in: back } = e.target.closest('button')?.dataset ?? {};
    if (up) {
      const i = steps.indexOf(up);
      [steps[i - 1], steps[i]] = [steps[i], steps[i - 1]];
      draw(`[data-up="${up}"]`);
    } else if (out) {
      steps = steps.filter((s) => s !== out);
      off.push(out);
      draw(`[data-in="${out}"]`);
    } else if (back) {
      off = off.filter((s) => s !== back);
      steps.push(back);
      draw(`[data-up="${back}"]`);
    }
  });
  draw();
  return challenges(el, {
    lab: 'crash', specs: CHALLENGES, state: () => ({ steps }), onOpen: () => { steps = [...START]; off = []; draw(); },
  }).stop;
}
