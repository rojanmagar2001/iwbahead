import { $, $$, esc } from '../dom.js';
export default function (el) {
  let want = 4; let seq = 1; let pods = []; const nodes = [0, 1, 2].map((i) => ({ i, on: true })); const CAP = 4; const log = []; let quiet = true;
  el.innerHTML = `<div class="row"><span>Desired replicas</span><button type="button" class="chip" id="less" aria-label="Fewer replicas">−</button><output id="w" class="big num"></output><button type="button" class="chip" id="more" aria-label="More replicas">+</button><span id="have" class="num"></span></div>
   <p>Click a pod to kill it. Drain a node to empty it.</p><div class="nodes" id="n"></div><ol class="log" id="l" aria-live="polite" aria-label="Controller log"></ol>`;
  const note = (t) => { log.unshift(t); log.length = Math.min(log.length, 6); };
  const name = () => `web-${(seq++ * 7919 % 46656).toString(36).padStart(3, '0')}`;
  const live = () => pods.filter((p) => p.st !== 'dying');
  const step = () => {
    let changed = false;
    if (pods.some((p) => p.st === 'dying')) { pods = live(); changed = true; }
    const p0 = pods.find((p) => p.st === 'starting'); if (p0) { p0.st = 'ready'; changed = true; }
    if (live().length < want) { pods.push({ id: name(), node: null, st: 'pending' }); note(`Have ${live().length - 1}, want ${want}. Created ${pods.at(-1).id}.`); changed = true; }
    else if (live().length > want) { const p = live().sort((a, b) => (a.st === 'pending' ? -1 : 0) - (b.st === 'pending' ? -1 : 0))[0]; p.st = 'dying'; note(`Have ${live().length + 1}, want ${want}. Stopping ${p.id}.`); changed = true; }
    const pend = pods.find((p) => p.st === 'pending');
    if (pend) {
      const free = nodes.filter((n) => n.on).map((n) => ({ n, c: pods.filter((p) => p.node === n.i).length })).filter((x) => x.c < CAP).sort((a, b) => a.c - b.c)[0];
      if (free) { pend.node = free.n.i; pend.st = 'starting'; note(`Scheduler placed ${pend.id} on node ${free.n.i + 1}.`); changed = true; }
      else if (!pend.told) { pend.told = true; note(`${pend.id} is Pending. No node has room.`); changed = true; }
    }
    if (changed) { quiet = false; draw(); } else if (!quiet) { quiet = true; note('Actual state matches desired state. Nothing to do.'); draw(); }
  };
  const pod = (p) => `<button type="button" class="pod ${p.st}" data-p="${p.id}">${p.id}<small>${{ pending: 'Pending', starting: 'Starting', ready: 'Running', dying: 'Terminating' }[p.st]}</small></button>`;
  const draw = () => {
    const f = document.activeElement; const key = el.contains(f) ? (f.dataset.p ? `[data-p="${f.dataset.p}"]` : f.dataset.n ? `[data-n="${f.dataset.n}"]` : '') : '';
    $('#w', el).textContent = want; $('#have', el).textContent = `${pods.filter((p) => p.st === 'ready').length} running`;
    const pend = pods.filter((p) => p.node === null);
    $('#n', el).innerHTML = nodes.map((n) => `<div class="node${n.on ? '' : ' off'}"><div class="row"><strong>Node ${n.i + 1}</strong><button type="button" class="chip" data-n="${n.i}">${n.on ? 'Drain' : 'Uncordon'}</button></div><div class="pods">${pods.filter((p) => p.node === n.i).map(pod).join('')}</div></div>`).join('') + (pend.length ? `<div class="node wait"><strong>Waiting for a node</strong><div class="pods">${pend.map(pod).join('')}</div></div>` : '');
    $('#l', el).innerHTML = log.map((x) => `<li>${esc(x)}</li>`).join('');
    if (key) $(key, el)?.focus();
  };
  $('#less', el).addEventListener('click', () => { want = Math.max(0, want - 1); draw(); });
  $('#more', el).addEventListener('click', () => { want = Math.min(14, want + 1); draw(); });
  $('#n', el).addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.p) { const p = pods.find((x) => x.id === b.dataset.p); if (p && p.st !== 'dying') { p.st = 'dying'; note(`You killed ${p.id}.`); } }
    else { const n = nodes[b.dataset.n]; n.on = !n.on; if (!n.on) pods.filter((p) => p.node === n.i).forEach((p) => { p.st = 'dying'; }); note(n.on ? `Node ${n.i + 1} accepts pods again. Existing pods stay where they are.` : `Draining node ${n.i + 1}.`); }
    draw();
  });
  draw(); const t = setInterval(step, 900); return () => clearInterval(t);
}
