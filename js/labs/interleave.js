import { esc } from '../dom.js';
import { challenges, refs } from './challenges.js';

// Each step is [text, what it does]. m reads and writes shared memory, r holds registers.
const add = [
  ['r = count', (m, r) => { r.r = m.load('count'); }],
  ['r = r + 1', (m, r) => { r.r += 1; }],
  ['count = r', (m, r) => m.store('count', r.r)],
];
const swap = (mine, other) => [
  [`${mine} = 1`, (m) => m.store(mine, 1)],
  [`r = ${other}`, (m, r) => { r.r = m.load(other); }],
];
export const PROGRAMS = {
  count: { title: 'count += 1, twice', shared: { count: 0 }, threads: [add, add] },
  puzzle: { title: 'store, then load', shared: { x: 0, y: 0 }, threads: [swap('x', 'y'), swap('y', 'x')] },
};

// Two threads on two cores. With orderings weaker than SeqCst, a store waits in the core's own
// buffer until flush() sends it to memory. Its own core sees it at once.
export class Machine {
  constructor(program = 'count', strong = false) {
    Object.assign(this, { program, strong });
    this.memory = { ...PROGRAMS[program].shared };
    this.cores = [0, 1].map(() => ({ at: 0, regs: {}, buffer: [] }));
    this.log = [];
  }
  steps(i) { return PROGRAMS[this.program].threads[i]; }
  done(i) { return this.cores[i].at === this.steps(i).length; }
  get finished() { return this.done(0) && this.done(1) && this.cores.every((c) => !c.buffer.length); }

  step(i) {
    if (this.done(i)) return;
    const core = this.cores[i];
    const [text, run] = this.steps(i)[core.at++];
    run({
      load: (name) => core.buffer.findLast(([n]) => n === name)?.[1] ?? this.memory[name],
      store: (name, value) => {
        core.buffer.push([name, value]);
        if (this.strong) this.flush(i, false);
      },
    }, core.regs);
    const read = /^r/.test(text) ? `, so r is ${core.regs.r}` : '';
    this.log.push(`Thread ${i + 1}: ${text}${read}`);
  }
  // Sends the oldest waiting store to memory.
  flush(i, tell = true) {
    const item = this.cores[i].buffer.shift();
    if (!item) return;
    this.memory[item[0]] = item[1];
    if (tell) this.log.push(`Core ${i + 1} sends ${item[0]} = ${item[1]} to memory`);
  }
}

export const CHALLENGES = {
  'lose-one': {
    hint: 'Both threads must read count before either of them has written it.',
    why: 'Both read 0 and both wrote 1. An atomic fetch_add makes the three steps one, so nobody can get in between.',
    check(_, m) {
      if (m.program !== 'count') return 'Choose the program "count += 1, twice".';
      if (!m.finished) return 'Let both threads finish, and send every waiting store to memory.';
      return m.memory.count === 1 ? '' : 'The count is 2, so nothing was lost. Start again with another order.';
    },
  },
  orders: {
    fields: [{ name: 'n', label: 'Different orders', unit: 'orders' }],
    hint: 'There are six places in a row. Choose which three belong to thread 1.',
    why: 'Six over three is 20. With two threads of 50 steps, it is a number with 30 digits. That is why testing alone cannot find every race.',
    check({ n }) {
      if (n === 20) return '';
      if (n === 720) return 'That counts orders in which one thread runs its own steps in the wrong order.';
      if (n === 9 || n === 6) return 'There are more. Thread 2 can come in after any step, and more than once.';
      return 'Each thread keeps its own order. Only the way they are mixed can change.';
    },
  },
  'both-zero': {
    hint: 'A store that is still in a buffer cannot be seen by the other thread.',
    why: 'Both stores waited in their buffers while both loads read memory. Release and Acquire allow this. Real CPUs do it.',
    check(_, m) {
      if (m.program !== 'puzzle' || m.strong) return 'Choose the program "store, then load" with Release and Acquire.';
      if (!m.done(0) || !m.done(1)) return 'Let both threads run to their end.';
      return m.cores.every((c) => c.regs.r === 0) ? '' : 'At least one thread read 1. Start again.';
    },
  },
  'with-seqcst': {
    fields: [{
      name: 'pick',
      label: 'Which result can no longer happen?',
      options: ['Thread 1 reads 0 and thread 2 reads 1', 'Thread 1 reads 1 and thread 2 reads 0', 'Both read 0', 'Both read 1'],
    }],
    hint: 'Set the ordering to SeqCst and try. Whichever load comes last, what has happened before it?',
    why: 'With SeqCst there is one order of all four steps. Before the last load, both stores are done, so it reads 1.',
    check({ pick }) {
      if (pick === 2) return '';
      return pick === 3 ? 'It can: do both stores first, then both loads.' : 'It can: let one thread finish before the other starts.';
    },
  },
};

export default function (el) {
  let m = new Machine();
  el.innerHTML = `<div class="row">
      <label>Program <select class="in" data-r="program">${Object.entries(PROGRAMS).map(([k, p]) => `<option value="${k}">${p.title}</option>`).join('')}</select></label>
      <label>Ordering <select class="in" data-r="order"><option value="weak">Release and Acquire</option><option value="strong">SeqCst</option></select></label>
      <button type="button" class="btn quiet" data-r="reset">Start again</button></div>
    <p>You are the scheduler. Choose who takes the next step, and when a waiting store reaches memory.</p>
    <div class="cores" data-r="cores"></div>
    <p class="big" data-r="memory" aria-live="polite"></p>
    <ol class="plain trace" data-r="log"></ol>`;
  const at = refs(el);
  const core = (c, i) => `<section class="core"><h4>Thread ${i + 1}</h4>
      <ol>${m.steps(i).map(([text], n) => `<li${n === c.at ? ' class="now"' : ''}>
        <code>${esc(text)}</code>${n < c.at ? ' done' : n === c.at ? ' next' : ''}</li>`).join('')}</ol>
      <p>r is ${c.regs.r ?? 'empty'}. ${c.buffer.length ? `Waiting: ${c.buffer.map(([n, v]) => `${n} = ${v}`).join(', ')}.` : 'Nothing is waiting.'}</p>
      <div class="row"><button type="button" class="btn" data-step="${i}"${m.done(i) ? ' disabled' : ''}>Step thread ${i + 1}</button>
        <button type="button" class="btn quiet" data-flush="${i}"${c.buffer.length ? '' : ' disabled'}>Send to memory</button></div></section>`;
  const draw = () => {
    at('program').value = m.program;
    at('order').value = m.strong ? 'strong' : 'weak';
    const { step, flush } = document.activeElement.dataset;
    const inside = at('cores').contains(document.activeElement);
    at('cores').innerHTML = m.cores.map(core).join('');
    if (inside) {
      // A used-up button is disabled, so fall back to one that still works.
      const same = at('cores').querySelector(step ? `[data-step="${step}"]` : `[data-flush="${flush}"]`);
      (same?.disabled ? at('cores').querySelector('button:not(:disabled)') ?? at('reset') : same)?.focus();
    }
    at('memory').textContent = `Memory: ${Object.entries(m.memory).map(([k, v]) => `${k} = ${v}`).join(', ')}.${m.finished ? ' Everything is done.' : ''}`;
    at('log').innerHTML = m.log.map((l) => `<li>${esc(l)}</li>`).join('');
  };
  const reset = (program, strong) => { m = new Machine(program, strong); draw(); };
  at('program').addEventListener('change', (e) => reset(e.target.value, m.strong));
  at('order').addEventListener('change', (e) => reset(m.program, e.target.value === 'strong'));
  at('reset').addEventListener('click', () => reset(m.program, m.strong));
  at('cores').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.step) m.step(Number(b.dataset.step)); else m.flush(Number(b.dataset.flush));
    draw();
  });
  draw();
  return challenges(el, {
    lab: 'interleave',
    specs: CHALLENGES,
    state: () => m,
    onOpen: (id) => reset(['both-zero', 'with-seqcst'].includes(id) ? 'puzzle' : 'count', false),
  }).stop;
}
