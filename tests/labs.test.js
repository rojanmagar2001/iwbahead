// How challenges are checked. No browser needed.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { beforeEach, test } from 'node:test';
import { put, reset } from './storage.js';
import { solvedLabs } from '../js/store.js';
import { render } from '../js/md.js';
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

const LOG = '/var/log/nginx/access.log';
const typedAnswers = async (id) => render(await readFile(
  new URL(`../courses/systems-engineer/lessons/${id}.md`, import.meta.url), 'utf8',
)).quiz.filter((q) => q.type === 'typed').map((q) => q.accept);

test('terminal: typed answers in the lessons work here too', async () => {
  const sh = new Shell();
  const [sorts] = await typedAnswers('text');
  assert.ok(sorts.includes('sort -k1,1nr'));
  for (const sort of sorts) {
    const line = `awk '{print $1}' ${LOG} | sort | uniq -c | ${sort} | head`;
    const { out, ok } = sh.run(line);
    assert.ok(ok && specs.terminal['top-address'].ok(out, sh, line), `${sort}\n${out}`);
  }
  const [appends] = await typedAnswers('shell');
  for (const op of appends) {
    sh.run(`echo one > f; echo two ${op} f`);
    assert.equal(sh.run('cat f').out, 'one\ntwo\n', op);
  }
});

test('terminal: grep -w, sort -k and find -size', () => {
  const sh = new Shell();
  const run = (line) => { const r = sh.run(line); assert.ok(r.ok, `${line}: ${r.out}`); return r.out; };
  const count = specs.terminal['count-errors'];
  for (const line of [`grep -w 500 ${LOG} | wc -l`, `grep -cw 500 ${LOG}`, `grep '\\<500\\>' ${LOG} | wc -l`,
    `grep '[[:space:]]500[[:space:]]' ${LOG} | wc -l`]) assert.ok(count.ok(run(line), sh, line), line);
  run('echo "b 10" > t; echo "a 9" >> t; echo "c 10" >> t');
  assert.equal(run('sort -k 2 -n t'), 'a 9\nb 10\nc 10\n');
  assert.equal(run('sort -k2,2nr -k1,1 t'), 'b 10\nc 10\na 9\n');
  assert.equal(run('sort -k2nr -r t'), 'c 10\nb 10\na 9\n');
  assert.equal(run('sort -k2 -n -u t'), 'a 9\nb 10\n');
  assert.equal(run('find / -size +1M'), '/var/log/debug.log\n');
  assert.equal(run('find /var/log -type f -size +5M'), '');
  assert.equal(run("find / -name '*.pem' 2> /dev/null"), '');
  assert.match(run('ls -lh /var/log'), /4\.6M .*debug\.log/);
  assert.equal(run('cd /etc; cd /tmp; cd -'), '/etc\n');
  assert.equal(run('cat nope 2> /tmp/err || cat /tmp/err'), 'cat: nope: No such file or directory\n');
});

test('terminal: chmod takes four digits', () => {
  const sh = new Shell();
  const mode = (m) => { sh.run(`mkdir -p team; chmod ${m} team`); return sh.run('ls -l').out.match(/^(\S+).* team$/m)[1]; };
  assert.equal(mode('2770'), 'drwxrws---');
  assert.equal(mode('1777'), 'drwxrwsrwt');
  sh.run('chmod 4644 deploy.sh');
  assert.match(sh.run('ls -l deploy.sh').out, /^-rwSr--r--/);
  sh.run('chmod u+x,g-r deploy.sh; chmod -r notes.txt');
  assert.match(sh.run('ls -l deploy.sh').out, /^-rws---r--/);
  assert.match(sh.run('ls -l notes.txt').out, /^--w-------/);
  assert.equal(sh.run('chmod 888 notes.txt').ok, false);
});

test('terminal: a flag it does not know is refused, never ignored', () => {
  const sh = new Shell();
  for (const line of ['pwd -Z', 'whoami -Z', 'hostname -Z', 'date -Z', 'clear -Z', 'history -Z', 'man -Z ls', 'help -Z', 'cd -Z',
    'ls -Z', 'll -Z', 'cat -Z notes.txt', 'head -Z notes.txt', 'tail -Z notes.txt', 'grep -C 3 a notes.txt', 'grep --line-buffered a notes.txt',
    'wc -Z notes.txt', 'sort -Z notes.txt', 'sort -k1.2 notes.txt', 'uniq -Z notes.txt', "cut -Z -d' ' -f1 notes.txt",
    "awk -F: '{print $1}' /etc/passwd", 'touch -Z x', 'mkdir -Z x', 'rm -Z notes.txt', 'cp -Z notes.txt x', 'mv -Z notes.txt x',
    'chmod -Z 644 notes.txt', 'chmod g+s notes.txt', 'find / -mtime 1', 'find / -size big', 'find / -type l', 'find / -delete',
    'du -Z', 'echo -e x', 'date +%F', 'ls nope > f 2>&1', 'ls &']) {
    const { ok, out } = sh.run(line);
    assert.ok(!ok && /not supported here/.test(out), `${line}: ${out}`);
  }
  assert.ok(sh.node('notes.txt'));
  assert.equal(sh.run('echo -x').out, '-x\n');
  assert.equal(sh.run('tail -n +2 notes.txt').ok, false);
});

test('terminal: the huge file must be deleted, not moved or copied', () => {
  const huge = specs.terminal['huge-file'];
  for (const line of ['mv /var/log/debug.log /tmp', 'mv /var/log/debug.log ~/old', 'cp /var/log/debug.log /tmp/x; rm /var/log/debug.log',
    'echo x >> /var/log/debug.log; mv /var/log/debug.log /tmp']) {
    const sh = new Shell();
    sh.run(line);
    assert.equal(huge.ok('', sh, line), false, line);
    assert.match(huge.near('', sh, line), /still on the disk, at \/(tmp|home)/);
    sh.run('rm -f /tmp/debug.log /tmp/x ~/old');
    assert.ok(huge.ok('', sh, ''), line);
  }
});

/* ---------- Labs of the systems software course ---------- */

test('cache: rows, columns and strips', async () => {
  const { missesOf, time, visits } = await import('../js/labs/cache-walk.js');
  for (const order of ['row', 'column', 'strips', 'random']) {
    assert.equal(new Set(visits(order, 4)).size, 256, order);
  }
  const misses = (order, lines, height = 4) => missesOf({ order, lines, height });
  assert.deepEqual([2, 8, 32].map((n) => misses('row', n)), [32, 32, 32]);
  assert.deepEqual([4, 8, 16, 32].map((n) => misses('column', n)), [256, 256, 32, 32]);
  assert.deepEqual([2, 4, 8].map((h) => misses('strips', 4, h)), [32, 32, 256]);
  assert.equal(time(32), 3424);
  const c = specs['cache-walk'];
  assert.equal(c['column-fits'].check({}, { order: 'column', lines: 16 }), '');
  assert.match(c['column-fits'].check({}, { order: 'column', lines: 32 }), /smaller/);
  assert.equal(c.strips.check({}, { order: 'strips', lines: 4, height: 4 }), '');
  assert.notEqual(c.strips.check({}, { order: 'strips', lines: 4, height: 8 }), '');
  assert.equal(c['by-row'].check({ n: 32 }), '');
  assert.equal(c.total.check({ n: 3424 }), '');
});

test('interleave: every order of both programs', async () => {
  const { Machine } = await import('../js/labs/interleave.js');
  // Tries every order. Returns the results that are possible, and how many orders there are.
  const explore = (program, strong, result) => {
    const seen = new Set();
    let orders = 0;
    const go = (moves) => {
      const m = new Machine(program, strong);
      moves.forEach(([what, i]) => m[what](i));
      if (m.finished) { orders++; seen.add(result(m)); return; }
      for (const i of [0, 1]) {
        if (!m.done(i)) go([...moves, ['step', i]]);
        if (m.cores[i].buffer.length) go([...moves, ['flush', i]]);
      }
    };
    go([]);
    return { seen: [...seen].sort(), orders };
  };
  const reads = (m) => m.cores.map((c) => c.regs.r).join('');
  assert.deepEqual(explore('puzzle', true, reads).seen, ['01', '10', '11']);
  assert.deepEqual(explore('puzzle', false, reads).seen, ['00', '01', '10', '11']);
  const count = explore('count', true, (m) => m.memory.count);
  assert.deepEqual(count, { seen: [1, 2], orders: 20 });
  assert.equal(specs.interleave.orders.check({ n: count.orders }), '');

  const m = new Machine('puzzle');
  m.step(0); m.step(0); m.step(1); m.step(1);
  assert.equal(specs.interleave['both-zero'].check({}, m), '');
  const lost = new Machine('count', true);
  [0, 1, 0, 1, 0, 1].forEach((i) => lost.step(i));
  assert.equal(specs.interleave['lose-one'].check({}, lost), '');
});

test('crash: which orders are safe', async () => {
  const { outcomes } = await import('../js/labs/crash.js');
  const c = specs.crash;
  const best = ['log', 'syncLog', 'answer', 'page', 'syncPage', 'drop'];
  for (const id of ['power', 'fast']) assert.equal(c[id].check({}, { steps: best }), '', id);
  const slow = ['log', 'syncLog', 'page', 'syncPage', 'drop', 'answer'];
  assert.equal(c.power.check({}, { steps: slow }), '');
  assert.match(c.fast.check({}, { steps: slow }), /sooner/);
  for (const steps of [['log', 'answer', 'page'], ['page', 'answer']]) assert.equal(c.kill.check({}, { steps }), '');
  assert.notEqual(c.kill.check({}, { steps: ['answer', 'page'] }), '');
  // Without a log, the first crash point can already leave half a page.
  assert.deepEqual(outcomes(['page', 'syncPage', 'answer']).map((o) => o.power), ['torn', 'ok', 'ok']);
  // Deleting the record before the page is safe undoes the protection.
  assert.equal(outcomes(['log', 'syncLog', 'answer', 'page', 'drop', 'syncPage'])[4].power, 'torn');
  assert.equal(outcomes(['log', 'answer', 'syncLog', 'page', 'syncPage', 'drop'])[1].power, 'lost');
});

test('lsm: reads, tombstones and compaction', async () => {
  const { Tree } = await import('../js/labs/lsm.js');
  const c = specs.lsm;
  let t = new Tree();
  for (const k of ['a', 'b', 'c']) { t.put(k); t.flush(); }
  assert.deepEqual(t.get('a', false).read, [3, 2, 1]);
  assert.equal(c['three-reads'].check({}, t), '');
  assert.deepEqual(t.get('a', true).read, [1]);
  t.remove('a');
  assert.equal(t.get('a').value, null);
  assert.equal(c.hidden.check({}, t), '');
  t.compact();
  assert.notEqual(c.gone.check({}, t), ''); // the tombstone is still in the memtable
  t.flush();
  assert.equal(t.get('a').value, null);
  t.compact();
  assert.equal(c.gone.check({}, t), '');
  assert.equal(t.get('a').value, undefined);
  t = new Tree();
  for (const k of 'abcdefgh') t.put(k);
  t.compact();
  assert.equal(c.amplify.check({ n: t.written }), '');
  for (const k of 'abcd') t.put(k); // newer versions win
  t.compact();
  assert.equal(t.get('a').value, 'v9');
  assert.equal(t.get('h').value, 'v8');
});

test('raft: every challenge can be reached, and the rules hold in random runs', async () => {
  const { Raft } = await import('../js/labs/raft.js');
  const c = specs.raft;
  let r = new Raft();
  r.timeout(0);
  assert.deepEqual(r.leaders().map((s) => s.i), [0]);
  r.move(0); r.timeout(1);
  assert.equal(c['two-leaders'].check({}, r), '');
  r.write(0);
  assert.equal(c.uncommitted.check({}, r), '');
  r.move(0); r.beat(0);
  assert.deepEqual(r.leaders().map((s) => s.i), [1]);

  r = new Raft();
  r.timeout(0); r.move(4); r.write(0); r.move(4); r.timeout(4);
  assert.equal(c.refused.check({}, r), '');

  r = new Raft(); // Figure 8 of the paper
  r.timeout(0); r.move(0); r.move(1); r.write(0); // on servers 1 and 2
  r.timeout(4); r.move(4); r.move(0); r.move(1); r.move(4); r.move(4); // server 5 leads, then is alone
  assert.equal(r.servers[4].role, 'leader');
  r.write(4);
  r.beat(0); // the old leader learns of the higher term first
  while (r.servers[0].role !== 'leader') r.timeout(0);
  assert.ok(r.spread.size && r.servers[0].commit === 0);
  r.move(4); r.beat(4);
  while (r.servers[4].role !== 'leader') r.timeout(4);
  assert.equal(c.overwritten.check({}, r), '');

  let x = 7;
  const random = (n) => { x = (x * 48271) % 2147483647; return x % n; };
  for (let run = 0; run < 300; run++) {
    r = new Raft();
    const leaderOf = {};
    const committed = [];
    for (let step = 0; step < 60; step++) {
      r[['timeout', 'write', 'write', 'beat', 'move'][random(5)]](random(5));
      for (const s of r.servers) {
        if (s.role === 'leader') assert.equal(leaderOf[s.term] ??= s.i, s.i, 'one leader for each term');
        s.log.slice(0, s.commit).forEach((e, k) => assert.equal(committed[k] ??= e.id, e.id, 'committed entries stay'));
      }
    }
  }
});
