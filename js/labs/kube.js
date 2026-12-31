import { $, esc } from '../dom.js';
import { challenges, refs } from './challenges.js';

const ROOM = 4; // pods that fit on one node
const MOST = 14;
const WORDS = { pending: 'Pending', starting: 'Starting', ready: 'Running', dying: 'Terminating' };

// Three nodes and a controller. No page code here, so tests can run it in Node.
export class Cluster {
  // running: ready pods to start with, as a list of node numbers from 0.
  constructor({ want = 4, running = [] } = {}) {
    this.want = want;
    this.made = 1;
    this.nodes = [0, 1, 2].map((i) => ({ i, on: true }));
    this.pods = running.map((node) => ({ id: this.name(), node, state: 'ready' }));
    this.log = [];
    this.settled = false; // true when the last step found nothing to do
  }

  name() { return `web-${(this.made++ * 7919 % 46656).toString(36).padStart(3, '0')}`; }
  note(text) { this.log = [text, ...this.log].slice(0, 6); }
  live() { return this.pods.filter((p) => p.state !== 'dying'); }
  count(state, node) { return this.pods.filter((p) => p.state === state && (node === undefined || p.node === node)).length; }
  room() {
    return this.nodes.filter((n) => n.on)
      .map((n) => ({ i: n.i, used: this.pods.filter((p) => p.node === n.i).length }))
      .filter((n) => n.used < ROOM)
      .sort((a, b) => a.used - b.used)[0];
  }

  scale(by) {
    this.want = Math.max(0, Math.min(MOST, this.want + by));
    this.settled = false;
  }
  kill(id) {
    const pod = this.live().find((p) => p.id === id);
    if (!pod) return;
    pod.state = 'dying';
    this.settled = false;
    this.note(`You killed ${id}.`);
  }
  toggle(i) {
    const node = this.nodes[i];
    node.on = !node.on;
    this.settled = false;
    if (!node.on) this.pods.filter((p) => p.node === i).forEach((p) => { p.state = 'dying'; });
    this.note(node.on ? `Node ${i + 1} accepts pods again. Existing pods stay where they are.` : `Draining node ${i + 1}.`);
  }

  // One pass of the loop. Returns true if there is something new to show.
  step() {
    let changed = false;
    if (this.count('dying')) { this.pods = this.live(); changed = true; }
    const starting = this.pods.find((p) => p.state === 'starting');
    if (starting) { starting.state = 'ready'; changed = true; }
    const have = this.live().length;
    if (have < this.want) {
      this.pods.push({ id: this.name(), node: null, state: 'pending' });
      this.note(`Have ${have}, want ${this.want}. Created ${this.pods.at(-1).id}.`);
      changed = true;
    } else if (have > this.want) {
      const pod = this.live().find((p) => p.state === 'pending') ?? this.live()[0];
      pod.state = 'dying';
      this.note(`Have ${have}, want ${this.want}. Stopping ${pod.id}.`);
      changed = true;
    }
    const waiting = this.pods.find((p) => p.state === 'pending');
    const node = waiting && this.room();
    if (node) {
      Object.assign(waiting, { node: node.i, state: 'starting' });
      this.note(`Scheduler placed ${waiting.id} on node ${node.i + 1}.`);
      changed = true;
    } else if (waiting && !waiting.told) {
      waiting.told = true;
      this.note(`${waiting.id} is Pending. No node has room.`);
      changed = true;
    }
    if (changed) { this.settled = false; return true; }
    if (this.settled) return false;
    this.settled = true;
    this.note(waiting ? 'A pod is still waiting. Nothing more can happen until a node has room.' : 'Actual state matches desired state. Nothing to do.');
    return true;
  }
}

/* ---------- Challenges ---------- */

const wait = (c) => (c.settled ? '' : 'The cluster is still working. Wait until the log stops changing, then check again.');
const closed = (c) => c.nodes.filter((n) => !n.on).length;
export const CHALLENGES = {
  'stay-at-two': {
    hint: 'The controller compares what is running with what you asked for. Which of the two should you change?',
    why: 'You changed the desired state, and the controller did the rest. Killing pods only gives it more to repair.',
    check(_, c) {
      if (c.want !== 2) return `The controller will not leave it at two. It is still asked for ${c.want}.`;
      if (wait(c)) return wait(c);
      return c.count('ready') === 2 ? '' : 'The right number is asked for, but it is not running. Is there an open node?';
    },
  },
  'one-pending': {
    hint: `Each node has room for ${ROOM} pods. How many fit on three nodes?`,
    why: 'Three nodes hold 12 pods, so the thirteenth waits. Pending means no node can take the pod. It does not mean the pod is slow to start.',
    check(_, c) {
      if (closed(c)) return 'All three nodes must be open.';
      if (wait(c)) return wait(c);
      const n = c.count('pending');
      if (n === 1) return '';
      return n ? 'More than one pod is waiting. Ask for fewer.' : 'Every pod has a node. The nodes are not full yet.';
    },
  },
  'node-loss': {
    hint: 'Count the room on the nodes that are left when one is gone.',
    why: 'Two nodes hold 8 pods. Plan for the room you have after a failure, not before it.',
    check(_, c) {
      if (closed(c) !== 1) return closed(c) ? 'Drain only one node.' : 'Drain a node to see whether your number holds.';
      if (wait(c)) return wait(c);
      if (c.count('pending')) return 'Some pods have nowhere to run, so that is too many.';
      return c.want === 8 ? '' : 'They all run, but more would also fit.';
    },
  },
  rebalance: {
    setup: { want: 6, running: [1, 1, 1, 2, 2, 2] },
    hint: 'Kubernetes places a pod once, when the pod is new. It does not move running pods. What makes a new pod?',
    why: 'The scheduler only places new pods, and here it picks the emptiest node. Real clusters do not rebalance by themselves either.',
    check(_, c) {
      if (c.want !== 6) return 'Keep 6 replicas.';
      if (closed(c)) return 'All three nodes must be open.';
      if (wait(c)) return wait(c);
      const n = c.count('ready', 0);
      if (n >= 2) return '';
      return n ? 'One pod moved in. You need at least two.' : 'Node 1 is still empty. Waiting will not fill it.';
    },
  },
};

export default function (el) {
  let cluster = new Cluster();
  el.innerHTML = `<div class="row"><span>Desired replicas</span><button type="button" class="chip" data-r="less" aria-label="Fewer replicas">−</button><output data-r="want" class="big num" aria-label="Desired replicas"></output><button type="button" class="chip" data-r="more" aria-label="More replicas">+</button><span data-r="have" class="num"></span></div>
   <p>Each node has room for ${ROOM} pods. Click a pod to kill it. Drain a node to empty it.</p><div class="nodes" data-r="nodes"></div><ol class="log" data-r="log" aria-live="polite" aria-label="Controller log"></ol>`;
  const at = refs(el);
  const pod = (p) => `<button type="button" class="pod ${p.state}" data-p="${p.id}" aria-label="Kill ${p.id}, ${WORDS[p.state]}">${p.id}<small>${WORDS[p.state]}</small></button>`;
  const box = (n) => `<div class="node${n.on ? '' : ' off'}"><div class="row"><strong>Node ${n.i + 1}</strong>
    <button type="button" class="chip" data-n="${n.i}" aria-label="${n.on ? 'Drain' : 'Uncordon'} node ${n.i + 1}">${n.on ? 'Drain' : 'Uncordon'}</button></div>
    <div class="pods">${cluster.pods.filter((p) => p.node === n.i).map(pod).join('')}</div></div>`;
  // Adds only the new lines, so a screen reader does not read the whole log again each time.
  let logged = [];
  const drawLog = () => {
    const { log } = cluster;
    let fresh = 0;
    while (fresh < log.length && !log.slice(fresh).every((x, k) => x === logged[k])) fresh++;
    if (fresh === log.length) at('log').innerHTML = '';
    at('log').insertAdjacentHTML('afterbegin', log.slice(0, fresh).map((x) => `<li>${esc(x)}</li>`).join(''));
    while (at('log').childElementCount > log.length) at('log').lastElementChild.remove();
    logged = log;
  };
  const draw = () => {
    // Everything is drawn again, so remember which button had the focus.
    const now = at('nodes').contains(document.activeElement) ? document.activeElement.dataset : {};
    const near = now.p && $('[data-n]', document.activeElement.closest('.node'))?.dataset.n;
    const waiting = cluster.pods.filter((p) => p.node === null);
    at('want').textContent = cluster.want;
    at('have').textContent = `${cluster.count('ready')} running`;
    at('nodes').innerHTML = cluster.nodes.map(box).join('')
      + (waiting.length ? `<div class="node wait"><strong>Waiting for a node</strong><div class="pods">${waiting.map(pod).join('')}</div></div>` : '');
    drawLog();
    if (now.n) $(`[data-n="${now.n}"]`, el).focus();
    // A killed pod disappears. Move to a node's button rather than losing the reader's place.
    else if (now.p) ($(`[data-p="${now.p}"]`, el) ?? $(`[data-n="${near ?? 0}"]`, el)).focus();
  };
  at('less').addEventListener('click', () => { cluster.scale(-1); draw(); });
  at('more').addEventListener('click', () => { cluster.scale(1); draw(); });
  at('nodes').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.p) cluster.kill(b.dataset.p); else cluster.toggle(Number(b.dataset.n));
    draw();
  });
  draw();
  const timer = setInterval(() => { if (cluster.step()) draw(); }, 900);
  const panel = challenges(el, {
    lab: 'kube',
    specs: CHALLENGES,
    state: () => cluster,
    onOpen(id) {
      cluster = new Cluster(CHALLENGES[id]?.setup);
      draw();
    },
  });
  return () => { clearInterval(timer); panel.stop(); };
}
