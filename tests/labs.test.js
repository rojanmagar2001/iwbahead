// How challenges are checked. No browser needed.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { put, reset } from './storage.js';
import { solvedLabs } from '../js/store.js';
import { LABS, labCount } from '../js/labs/index.js';
import { readAnswers, toNumber } from '../js/labs/challenges.js';
import { Pool } from '../js/labs/balancer.js';
import { Cluster } from '../js/labs/kube.js';
import { next, parse } from '../js/labs/cron.js';
import { CASES, shortfall } from '../js/labs/incident.js';
import { Shell, restore } from '../js/labs/shell.js';
import { survives, usable } from '../js/labs/raid.js';
import { subnet, toInt, toIp } from '../js/labs/subnet.js';

const specs = {};
for (const { id } of LABS) specs[id] = (await import(`../js/labs/${id}.js`)).CHALLENGES;

beforeEach(reset);

const isRight = (lab, id, answers, state) => assert.equal(specs[lab][id].check(answers, state), '', `${lab}/${id}`);
function isWrong(lab, id, answers, state, feedback = /./) {
  const said = specs[lab][id].check(answers, state);
  assert.match(said, feedback, `${lab}/${id} ${JSON.stringify(answers)}`);
  return said;
}

test('every lab has 3 to 7 challenges, and each one can be checked', () => {
  for (const lab of LABS) {
    assert.ok(lab.challenges.length >= 3 && lab.challenges.length <= 7, lab.id);
    assert.deepEqual(Object.keys(specs[lab.id]), lab.challenges.map((c) => c.id));
    for (const c of lab.challenges) {
      assert.match(c.id, /^[a-z0-9-]+$/);
      assert.ok(c.text && specs[lab.id][c.id].hint, c.id);
    }
  }
});

test('old missions become solved challenges', () => {
  put('mission', 3);
  assert.deepEqual(labCount('terminal'), { solved: 3, total: 7 });
  assert.deepEqual(solvedLabs('terminal'), ['where-am-i', 'hidden-files', 'read-notes']);
  put('mission', 99);
  assert.equal(labCount('terminal').solved, 7);
  assert.deepEqual(labCount('raid'), { solved: 0, total: 4 });
});

test('unknown saved challenges are not counted', () => {
  put('labs', { raid: ['compare', 'gone'] });
  assert.equal(labCount('raid').solved, 1);
});

test('numbers are read the way people type them', () => {
  assert.equal(toNumber(' 1,500 '), 1500);
  assert.equal(toNumber('86,4'), 86.4);
  assert.equal(toNumber('/26'), 26);
  assert.equal(toNumber('25 %', '%'), 25);
  assert.equal(toNumber('300ms', 'ms'), 300);
  for (const bad of ['', 'ten', '1.2.3', '-5', '5 apples']) assert.ok(Number.isNaN(toNumber(bad)), bad);
});

test('an empty or unreadable answer is not checked', () => {
  assert.match(readAnswers([{ name: 'n' }], { n: ' ' }).problem, /Type an answer/);
  assert.match(readAnswers([{ name: 'n' }], { n: 'x' }).problem, /Type a number/);
  assert.match(readAnswers([{ name: 'n', options: ['a'] }], { n: '' }).problem, /Choose/);
  assert.deepEqual(readAnswers([{ name: 'n', options: ['a'] }], { n: '0' }).answers, { n: 0 });
});

// lab, challenge, the right answer, wrong answers
const NUMBERS = [
  ['subnet', 'count-hosts', { n: 30 }, [32, 31, 27, 5, 14, 62]],
  ['subnet', 'fit-50', { prefix: 26 }, [25, 27, 24, 50, 26.5]],
  ['subnet', 'same-subnet', { prefix: 18 }, [17, 19, 16, 24]],
  ['journey', 'round-trips', { ms: 300 }, [100, 200, 250, 400, 150, 900]],
  ['balancer', 'dead-share', { n: 25 }, [0, 33, 75, 50]],
  ['slo', 'minutes', { n: 86.4 }, [43.2, 2.88, 1.44, 864, 8.64, 43113.6, 90]],
  ['slo', 'requests-left', { n: 500 }, [2000, 18500, 2500, 499, 501]],
  ['slo', 'burn', { n: 7.2 }, [0.72, 72, 432, 43.2, 0.072, 7, 8]],
  ['slo', 'in-series', { n: 99.8 }, [99.9, 99.95, 100, 99, 99.85, 0.998]],
  ['cron', 'either-day', { n: 11 }, [1, 5, 7, 12, 30, 3]],
  ['raid', 'compare', { n: 32 }, [4, 16, 80, 48, 40, 31]],
];
test('number answers', () => {
  for (const [lab, id, right, wrong] of NUMBERS) {
    const [name] = Object.keys(right);
    isRight(lab, id, right);
    for (const n of wrong) {
      const said = isWrong(lab, id, { [name]: n });
      assert.ok(!new RegExp(`(^|[^\\d.])${right[name]}(?![\\d.]*\\d)`).test(said), `gives it away: ${said}`);
    }
  }
  isRight('slo', 'minutes', { n: 86 });
  isRight('slo', 'in-series', { n: 99.8001 });
});

test('the answers agree with the labs own sums', () => {
  assert.equal(subnet(0, 27).hosts, 30);
  assert.ok(subnet(0, 26).hosts >= 50 && subnet(0, 27).hosts < 50);
  const together = (p) => subnet(toInt('10.4.70.12'), p).network === subnet(toInt('10.4.97.3'), p).network;
  assert.ok(together(18) && !together(19));
  assert.equal(toIp(subnet(toInt('172.16.45.200'), 20).last), '172.16.47.255');
  assert.equal((usable(6, 12) - usable(10, 12)) * 8, 32);
  // A 30-day month that starts on a Monday: June 2026.
  const runs = next(parse('0 6 1-7 * 1'), new Date(2026, 5, 1), 40).filter((d) => d.getMonth() === 5);
  assert.equal(runs.length, 11);
});

test('subnet addresses', () => {
  isRight('subnet', 'broadcast', { ip: '172.16.47.255' });
  isWrong('subnet', 'broadcast', { ip: '172.16.32.0' }, null, /network address/);
  isWrong('subnet', 'broadcast', { ip: '172.16.45.255' }, null, /not the last/);
  isWrong('subnet', 'broadcast', { ip: '172.16.63.255' }, null, /outside/);
  isWrong('subnet', 'broadcast', { ip: 'x' }, null, /IPv4/);
  isRight('subnet', 'split', { ip: '192.168.10.128' });
  isRight('subnet', 'split', { ip: '192.168.10.128/27' });
  isWrong('subnet', 'split', { ip: '192.168.10.128/26' }, null, /prefix/);
  isWrong('subnet', 'split', { ip: '192.168.10.160' }, null, /one too far/);
  isWrong('subnet', 'split', { ip: '192.168.10.64' });
});

test('chmod', () => {
  const answers = { 'private-key': '600', 'app-config': '640', 'fix-777': '755', 'team-directory': '770', 'drop-box': '733' };
  const mode = (m) => ({ mode: [...m].map(Number) });
  for (const [id, right] of Object.entries(answers)) {
    isWrong('chmod', id, {}, mode(specs.chmod[id].from));
    isWrong('chmod', id, {}, mode('640' === right ? '644' : '640'));
    isRight('chmod', id, {}, mode(right));
  }
  isWrong('chmod', 'private-key', {}, mode('400'), /Owner: not enough/);
  isWrong('chmod', 'private-key', {}, mode('640'), /Group: more/);
  isWrong('chmod', 'team-directory', {}, mode('760'), /directory/);
});

test('cron compares when a schedule runs, not how it is written', () => {
  const right = {
    nightly: ['15 3 * * *', '15 3 1-31 * *'],
    weekdays: ['30 8 * * 1-5', '30 08 * * mon-fri', '30 8 * * 1,2,3,4,5'],
    'office-hours': ['*/10 9-16 * * *', '0,10,20,30,40,50 9-16 * * *'],
    quarterly: ['0 0 1 1,4,7,10 *', '0 0 1 */3 *', '0 0 1 jan,apr,jul,oct *'],
  };
  for (const [id, texts] of Object.entries(right)) {
    texts.forEach((text) => isRight('cron', id, {}, { text }));
    isWrong('cron', id, {}, { text: '' }, /five fields/);
    isWrong('cron', id, {}, { text: '30 2 * * 1' });
  }
  isWrong('cron', 'nightly', {}, { text: '3 15 * * *' }, /wrong places/);
  isWrong('cron', 'office-hours', {}, { text: '*/10 9-17 * * *' }, /hour field.*should not/);
  isWrong('cron', 'quarterly', {}, { text: '0 0 * 1,4,7,10 *' }, /should not/);
  isWrong('cron', 'weekdays', {}, { text: '30 8 1-31 * 1-5' }, /either one is enough/);
  isWrong('cron', 'weekdays', {}, { text: '30 8 * * 1-4' }, /misses/);
});

test('journey: only the right step', () => {
  const at = { refused: 3, expired: 4, 'same-visitor': 6, 'pool-wait': 7 };
  for (const [id, right] of Object.entries(at)) {
    for (let i = 0; i < 10; i++) (i === right ? isRight : isWrong)('journey', id, {}, { i });
  }
});

test('raid', () => {
  const at = (lvl, n, failed = []) => ({ lvl, n, failed });
  for (const id of ['fewest-disks', 'any-two', 'lucky-ten']) isWrong('raid', id, {}, at(5, 4));
  isRight('raid', 'fewest-disks', {}, at(5, 6));
  isWrong('raid', 'fewest-disks', {}, at(0, 5), /one failure/);
  isWrong('raid', 'fewest-disks', {}, at(6, 8), /fewer disks/);
  isRight('raid', 'any-two', {}, at(6, 6, [0, 1]));
  isWrong('raid', 'any-two', {}, at(6, 6), /fail exactly two/);
  isWrong('raid', 'any-two', {}, at(10, 6, [0, 2]), /less than 16/);
  isWrong('raid', 'any-two', {}, at(5, 6, [0]), /two failures/);
  isRight('raid', 'lucky-ten', {}, at(10, 8, [0, 3, 4, 7]));
  isWrong('raid', 'lucky-ten', {}, at(10, 8, [0, 3, 4]), /more disks/);
  isWrong('raid', 'lucky-ten', {}, at(10, 8, [0, 1]), /gone/);
  assert.equal(survives(10, [0, 3, 4, 7], 8), true);
});

const run = (options, ticks = 200) => {
  const pool = new Pool(options);
  for (let i = 0; i < ticks; i++) pool.step();
  return pool;
};
const longest = (pool) => Math.max(...pool.servers.map((s) => s.queue));
test('the balancer behaves as its challenges say', () => {
  assert.equal(longest(run({ load: 16 })), 0);
  assert.ok(longest(run({ load: 17 })) > 30);
  assert.ok(longest(run({ load: 4, slow: ['B'] })) <= 1);
  assert.ok(longest(run({ load: 5, slow: ['B'] })) > 30);
  assert.ok(longest(run({ alg: 'lc', load: 13, slow: ['B'] }, 2000)) < 10);
  assert.ok(longest(run({ alg: 'lc', load: 14, slow: ['B'] }, 2000)) > 30);
  const dead = { dead: ['C'], checks: false, load: 8 };
  assert.equal(run(dead).errorRate(), 25);
  assert.ok(run({ ...dead, alg: 'lc' }).errorRate() > 50);
  assert.equal(run({ ...dead, checks: true }).errorRate(), 0);
});

test('balancer challenges', () => {
  const pool = (id, more) => new Pool({ ...specs.balancer[id].setup, ...more });
  for (const id of ['capacity', 'slow-round-robin', 'slow-best']) isWrong('balancer', id, {}, pool(id));
  isRight('balancer', 'capacity', {}, pool('capacity', { load: 16 }));
  isWrong('balancer', 'capacity', {}, pool('capacity', { load: 16, slow: ['A'] }), /Reset/);
  isRight('balancer', 'slow-round-robin', {}, pool('slow-round-robin', { load: 4 }));
  isWrong('balancer', 'slow-round-robin', {}, pool('slow-round-robin', { load: 4, alg: 'lc' }), /round robin/);
  isRight('balancer', 'slow-best', {}, pool('slow-best', { load: 13, alg: 'lc' }));
  isWrong('balancer', 'slow-best', {}, pool('slow-best', { load: 13 }), /busy/);
  isWrong('balancer', 'slow-best', {}, pool('slow-best', { load: 16, alg: 'lc' }), /more than/);
  isRight('balancer', 'black-hole', { reason: 2 }, pool('black-hole', { alg: 'lc' }));
  isWrong('balancer', 'black-hole', { reason: 2 }, pool('black-hole'), /quarter/);
  isWrong('balancer', 'black-hole', { reason: 2 }, pool('black-hole', { alg: 'lc', checks: true }), /health checks/);
  for (const reason of [0, 1, 3]) isWrong('balancer', 'black-hole', { reason }, pool('black-hole', { alg: 'lc' }));
});

test('kube challenges', () => {
  const settle = (c) => { for (let i = 0; i < 100 && !c.settled; i++) c.step(); return c; };
  const at = (id, ...acts) => {
    const c = settle(new Cluster(specs.kube[id].setup));
    isWrong('kube', id, {}, c);
    for (const act of acts) { act(c); settle(c); }
    return c;
  };
  const scale = (by) => (c) => c.scale(by);
  const kill = (node) => (c) => c.kill(c.pods.find((p) => p.node === node).id);
  const drain = (i) => (c) => c.toggle(i);

  isRight('kube', 'stay-at-two', {}, at('stay-at-two', scale(-2)));
  isWrong('kube', 'stay-at-two', {}, at('stay-at-two', kill(0), kill(1)), /asked for 4/);
  const busy = at('stay-at-two');
  busy.scale(-2);
  isWrong('kube', 'stay-at-two', {}, busy, /still working/);

  isRight('kube', 'one-pending', {}, at('one-pending', scale(9)));
  isWrong('kube', 'one-pending', {}, at('one-pending', scale(8)), /Every pod/);
  isWrong('kube', 'one-pending', {}, at('one-pending', scale(10)), /More than one/);
  isWrong('kube', 'one-pending', {}, at('one-pending', scale(5), drain(0)), /open/);

  isRight('kube', 'node-loss', {}, at('node-loss', scale(4), drain(1)));
  isWrong('kube', 'node-loss', {}, at('node-loss', scale(4)), /Drain a node/);
  isWrong('kube', 'node-loss', {}, at('node-loss', scale(5), drain(1)), /too many/);
  isWrong('kube', 'node-loss', {}, at('node-loss', drain(1)), /more would/);

  isRight('kube', 'rebalance', {}, at('rebalance', kill(1), kill(2)));
  isWrong('kube', 'rebalance', {}, at('rebalance', kill(1)), /at least two/);
  isWrong('kube', 'rebalance', {}, at('rebalance', scale(2)), /6 replicas/);
});

test('incidents: only a good result counts', () => {
  for (const c of CASES) {
    const cost = (used) => used.reduce((sum, i) => sum + c.c[i][1], 0);
    const good = { spent: cost(c.key), used: c.key, wrong: 0 };
    assert.equal(shortfall(c, good), '', c.id);
    assert.match(shortfall(c, { spent: 0, used: [], wrong: 0 }), /without evidence/);
    assert.match(shortfall(c, { ...good, wrong: 1 }), /wrong guess/);
    const all = [...c.c.keys()];
    assert.match(shortfall(c, { spent: cost(all), used: all, wrong: 0 }), /limit/);
  }
});

test('terminal: the shown answers work, and shortcuts do not', () => {
  const sh = new Shell();
  for (const [id, c] of Object.entries(specs.terminal)) {
    if (c.needs) restore(sh, c.needs);
    const attempt = (line) => { const { out } = sh.run(line); return [c.ok(out, sh, line), c.near(out, sh, line)]; };
    assert.equal(attempt('date')[0], false, `${id} is solved by an unrelated command`);
    if (id === 'where-am-i') assert.equal(attempt('echo /home/you')[0], false);
    if (id === 'hidden-files') assert.match(attempt('ls ~')[1], /missing/);
    if (id === 'count-errors') {
      assert.match(attempt('grep 500 /var/log/nginx/access.log | wc -l')[1], /too high/);
      assert.match(attempt('grep " 500 " /var/log/nginx/access.log')[1], /count them/);
    }
    if (id === 'top-address') {
      assert.match(attempt("awk '{print $1}' /var/log/nginx/access.log | sort | uniq -c | sort -n")[1], /order/);
      assert.match(attempt("awk '{print $1}' /var/log/nginx/access.log | uniq -c")[1], /next to each other/);
    }
    if (id === 'run-deploy') {
      assert.match(attempt('~/deploy.sh')[1], /ls -l/);
      assert.equal(attempt('cat ~/deploy.sh')[0], false);
    }
    assert.equal(attempt(c.answer)[0], true, id);
  }
  restore(sh, '/var/log/debug.log');
  assert.ok(sh.node('/var/log/debug.log'));
  sh.run('rm -r /var/log');
  const huge = specs.terminal['huge-file'];
  assert.equal(huge.ok('', sh, ''), false);
  assert.match(huge.near('', sh, ''), /logs you needed/);
  restore(sh, '/var/log/nginx/access.log');
  assert.ok(sh.node('/var/log/nginx/access.log'));
});
