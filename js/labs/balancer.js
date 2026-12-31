import { $, $$ } from '../dom.js';
import { challenges, refs } from './challenges.js';

const NAMES = ['A', 'B', 'C', 'D'];
const RATE = 4; // requests a healthy server finishes per tick
const SLOW = 1;
const ROOM = 60; // requests that fit in one queue

// Four servers behind a balancer. No page code here, so tests can run it in Node.
export class Pool {
  constructor({ alg = 'rr', load = 11, checks = true, slow = [], dead = [] } = {}) {
    Object.assign(this, { alg, load, checks });
    this.servers = NAMES.map((name) => ({
      name, queue: 0, rate: slow.includes(name) ? SLOW : RATE, up: !dead.includes(name), inPool: true,
    }));
    this.turn = 0;
    this.tick = 0;
    this.clear();
  }

  clear() { this.served = 0; this.failed = 0; this.recent = []; }

  // Percentage of requests that failed in the last 20 ticks.
  errorRate() {
    const [ok, bad] = this.recent.reduce((a, r) => [a[0] + r[0], a[1] + r[1]], [0, 0]);
    return ok + bad ? Math.round(bad / (ok + bad) * 100) : 0;
  }

  pick() {
    const pool = this.servers.filter((s) => s.inPool);
    if (!pool.length) return null;
    if (this.alg === 'rr') return pool[this.turn++ % pool.length];
    if (this.alg === 'rand') return pool[Math.floor(Math.random() * pool.length)];
    const least = Math.min(...pool.map((s) => s.queue));
    const tied = pool.filter((s) => s.queue === least);
    return tied[this.turn++ % tied.length];
  }

  step() {
    this.tick++;
    let ok = 0;
    let bad = 0;
    // A health check notices a change after a few ticks, as real ones do.
    if (this.tick % 5 === 0 || !this.checks) this.servers.forEach((s) => { s.inPool = this.checks ? s.up : true; });
    for (let k = 0; k < this.load; k++) {
      const s = this.pick();
      if (!s || !s.up || s.queue >= ROOM) bad++; else s.queue++;
    }
    this.servers.filter((s) => s.up).forEach((s) => {
      const n = Math.min(s.queue, s.rate);
      s.queue -= n;
      ok += n;
    });
    this.served += ok;
    this.failed += bad;
    this.recent = [...this.recent, [ok, bad]].slice(-20);
  }
}

const statusOf = (s) => {
  if (!s.up) return s.inPool ? 'down, still receiving traffic' : 'down, removed from pool';
  if (!s.inPool) return 'recovering';
  return s.rate < RATE ? 'slow' : 'healthy';
};

/* ---------- Challenges ---------- */

// Checks that the reader has not changed the servers, so the numbers in the goal still hold.
function changed(pool, { slow = [], dead = [] }) {
  const same = pool.servers.every((s) => s.up !== dead.includes(s.name) && (s.rate < RATE) === slow.includes(s.name));
  return same ? '' : 'The servers are not as this challenge set them up. Press Reset to put them back.';
}
const checksOn = (pool) => (pool.checks ? 'Turn health checks off first. This challenge is about what happens without them.' : '');
const REASONS = [
  'It sends every server the same share, dead or alive.',
  'The dead server answers slowly, so requests pile up on it.',
  'The dead server never has a queue, so it always looks like the best choice.',
  'The healthy servers run out of room and refuse requests.',
];
const slowB = { slow: ['B'] };
const deadC = { dead: ['C'], checks: false, load: 8 };

export const CHALLENGES = {
  capacity: {
    setup: {},
    hint: `A healthy server finishes ${RATE} requests per tick. Queues grow when more arrives than leaves.`,
    why: 'Four servers finish 16 requests per tick. At full capacity there is no room for a spike, so real pools run well below it.',
    check: (_, pool) => changed(pool, {}) || (pool.load === 16 ? '' : pool.load < 16
      ? 'The queues stay short, but the servers can take more than that.'
      : 'More arrives than the servers can finish. Watch the queues grow.'),
  },
  'slow-round-robin': {
    setup: slowB,
    hint: `Server B finishes ${SLOW} request per tick. Round robin gives every server the same number. Which server is the first to fall behind?`,
    why: 'Each server gets a quarter of the traffic, so B can keep up only while the total is 4. The other three are nearly idle.',
    check(_, pool) {
      if (pool.alg !== 'rr') return changed(pool, slowB) || 'Set the algorithm to round robin for this one.';
      return changed(pool, slowB) || (pool.load === 4 ? '' : pool.load < 4
        ? 'Server B keeps up, and could take a little more.'
        : 'Server B gets more than it can finish. Watch its queue.');
    },
  },
  'slow-best': {
    setup: slowB,
    hint: 'Add up what all four servers can finish. Then find the algorithm that sends each server only what it can handle.',
    why: 'Least connections sends B less work because its queue is longer. The pool can use all it has: 4 + 1 + 4 + 4.',
    check(_, pool) {
      if (pool.alg !== 'lc') return changed(pool, slowB) || 'This algorithm does not look at how busy a server is, so B still gets a full share.';
      return changed(pool, slowB) || (pool.load === 13 ? '' : pool.load < 13
        ? 'The queues stay short, but the pool can carry more.'
        : 'That is more than all four servers can finish together. B is slow, so the total is lower than before.');
    },
  },
  'dead-share': {
    setup: deadC,
    hides: true,
    fields: [{ name: 'n', label: 'Requests that fail', unit: '%' }],
    hint: 'Without health checks the balancer does not know that C is dead. How many of every four requests go to C?',
    why: 'One request in four goes to the dead server. A health check would take it out of the pool within seconds.',
    check({ n }) {
      if (n === 25) return '';
      if (n === 0) return 'The balancer has not noticed that C is dead, so C still gets traffic.';
      if (n === 33) return 'That would be right for three servers. How many are still in the pool?';
      if (n === 75) return 'That is the part that works.';
      return 'Round robin gives each server in the pool the same share. How many servers are in the pool?';
    },
  },
  'black-hole': {
    setup: deadC,
    fields: [{ name: 'reason', label: 'Why does it happen?', options: REASONS }],
    hint: 'Try each algorithm and watch the recent error rate for a few seconds. Then look at the number waiting on server C.',
    why: 'A server that fails fast looks idle, so it attracts traffic. This is why least connections needs good health checks.',
    check({ reason }, pool) {
      if (changed(pool, deadC)) return changed(pool, deadC);
      if (checksOn(pool)) return checksOn(pool);
      if (pool.alg !== 'lc') return 'With this algorithm about a quarter of requests fail. Another one is much worse.';
      return [
        'That describes round robin. What does this algorithm look at?',
        'A dead server here refuses at once. Look at how many requests wait on C.',
        '',
        'Look at the queues of A, B and D. They have plenty of room.',
      ][reason];
    },
  },
};

export default function (el) {
  let pool = new Pool();
  let setup = {};
  let timer = 0;
  el.innerHTML = `<div class="row"><label>Algorithm <select class="in" data-r="alg"><option value="rr">Round robin</option><option value="lc">Least connections</option><option value="rand">Random</option></select></label>
    <label class="grow">Traffic <output data-r="load-text" aria-live="off"></output><input type="range" data-r="load" aria-label="Traffic" min="2" max="24"></label>
    <label class="check"><input type="checkbox" data-r="checks"> Health checks</label></div>
    <p class="hint">A healthy server finishes ${RATE} requests per tick. A slow one finishes ${SLOW}.</p>
    <div class="servers">${NAMES.map((name, i) => `<div class="server" data-i="${i}"><strong>Server ${name}</strong><span class="st"></span><div class="queue"><span></span></div><span class="num q"></span><div class="row"><button type="button" class="chip" data-slow="${i}"></button><button type="button" class="chip" data-kill="${i}"></button></div></div>`).join('')}</div>
    <p data-r="result" data-result class="big num"></p><div class="row"><button type="button" class="btn quiet" data-r="pause">Pause</button><button type="button" class="btn quiet" data-r="reset">Reset</button></div>
    <p class="hint" data-r="ideas">Try this: slow down server B under round robin, then switch to least connections. Next, kill a server with health checks off.</p>`;
  const at = refs(el);

  const draw = () => {
    at('load-text').textContent = `${pool.load} requests per tick`;
    at('load').setAttribute('aria-valuetext', `${pool.load} requests per tick`);
    pool.servers.forEach((s, i) => {
      const box = $(`[data-i="${i}"]`, el);
      box.classList.toggle('down', !s.up);
      $('.st', box).textContent = statusOf(s);
      $('.queue span', box).style.width = `${s.queue / ROOM * 100}%`;
      $('.q', box).textContent = `${s.queue} waiting`;
      const slow = $('[data-slow]', box);
      const kill = $('[data-kill]', box);
      slow.textContent = s.rate < RATE ? 'Speed up' : 'Slow down';
      kill.textContent = s.up ? 'Kill' : 'Restart';
      slow.setAttribute('aria-label', `${slow.textContent} server ${s.name}`);
      kill.setAttribute('aria-label', `${kill.textContent} server ${s.name}`);
    });
    at('result').textContent = `${pool.served} served, ${pool.failed} failed. Recent error rate: ${pool.errorRate()}%`;
  };
  // Starts again from a setup, and makes the controls match it.
  const reset = (to) => {
    pool = new Pool(to);
    at('alg').value = pool.alg;
    at('load').value = pool.load;
    at('checks').checked = pool.checks;
    draw();
  };
  const run = (on) => {
    clearInterval(timer);
    timer = on ? setInterval(() => { pool.step(); draw(); }, 400) : 0;
    at('pause').textContent = on ? 'Pause' : 'Resume';
  };

  at('alg').addEventListener('change', (e) => { pool.alg = e.target.value; pool.clear(); draw(); });
  at('load').addEventListener('input', (e) => { pool.load = +e.target.value; draw(); });
  at('checks').addEventListener('change', (e) => { pool.checks = e.target.checked; draw(); });
  $$('[data-slow]', el).forEach((b, i) => b.addEventListener('click', () => {
    pool.servers[i].rate = pool.servers[i].rate < RATE ? RATE : SLOW;
    draw();
  }));
  $$('[data-kill]', el).forEach((b, i) => b.addEventListener('click', () => {
    Object.assign(pool.servers[i], { up: !pool.servers[i].up, queue: 0 });
    draw();
  }));
  at('pause').addEventListener('click', () => run(!timer));
  // Reset clears the servers and the counts, and keeps the reader's settings.
  at('reset').addEventListener('click', () => {
    const { alg, load, checks } = pool;
    reset({ ...setup, alg, load, checks });
  });
  reset({});
  run(true);
  const panel = challenges(el, {
    lab: 'balancer',
    specs: CHALLENGES,
    state: () => pool,
    onOpen(id) {
      setup = CHALLENGES[id]?.setup ?? {};
      at('ideas').hidden = Boolean(id);
      reset(setup);
    },
  });
  return () => { clearInterval(timer); panel.stop(); };
}
