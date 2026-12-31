// Solves challenges in a real browser. Skipped when Playwright is not installed (see smoke.cjs).
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import http from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { LABS } from '../js/labs/index.js';

let chromium;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { /* skipped below */ }
const options = { skip: chromium ? false : 'Playwright is not installed' };

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.md': 'text/markdown', '.svg': 'image/svg+xml', '.woff2': 'font/woff2',
};
const server = http.createServer(async (req, res) => {
  const name = req.url.split('?')[0].replace(/\/$/, '/index.html');
  try {
    const body = await readFile(path.join(ROOT, path.normalize(name)));
    res.writeHead(200, { 'content-type': TYPES[path.extname(name)] ?? 'text/plain' }).end(body);
  } catch { res.writeHead(404).end(); }
});

let browser;
let base;
before(async () => {
  if (!chromium) return;
  await new Promise((done) => { server.listen(0, '127.0.0.1', done); });
  base = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
  server.close();
});

async function start({ saved = {}, lesson } = {}) {
  const context = await browser.newContext({ reducedMotion: 'reduce', serviceWorkers: 'block' });
  await context.addInitScript((data) => {
    if (location.protocol !== 'http:' || sessionStorage.seeded) return;
    sessionStorage.seeded = '1';
    Object.entries(data).forEach(([k, v]) => localStorage.setItem(`iwb:${k}`, JSON.stringify(v)));
  }, saved);
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  if (lesson) await page.route('**/lessons/dns.md', (r) => r.fulfill({ body: lesson }));
  return {
    page,
    errors,
    async go(address) {
      await page.goto('about:blank');
      await page.goto(`${base}/#/${courseOf(address)}/${address}`);
      await page.locator('.ch').first().waitFor();
    },
    solved: () => page.evaluate(() => JSON.parse(localStorage.getItem('iwb:labs')) ?? {}),
    close: () => context.close(),
  };
}

const NEWER = ['cache-walk', 'interleave', 'crash', 'lsm', 'raft'];
const courseOf = (address) => (NEWER.some((l) => address === `labs/${l}`) ? 'systems-software' : 'systems-engineer');

const say = (page) => page.locator('.ch-say');
const check = (page) => page.getByRole('button', { name: 'Check', exact: true }).click();
const pick = (page, n) => page.getByRole('button', { name: new RegExp(`^Challenge ${n}(,|$)`) }).click();

// One way through a challenge in each lab that has a Check button: [number, what to do].
const SOLVE = {
  subnet: [2, async (page) => page.getByLabel('Prefix length').fill('/26')],
  chmod: [4, async (page) => {
    for (const box of ['Owner read', 'Owner write', 'Owner execute', 'Group read', 'Group write', 'Group execute']) {
      await page.getByLabel(box).press('Space');
    }
  }],
  journey: [2, async (page) => {
    for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'Next step' }).press('Enter');
  }],
  balancer: [5, async (page) => {
    await page.getByLabel('Algorithm').selectOption('lc');
    await page.getByLabel('Why does it happen?').selectOption('2');
  }],
  kube: [1, async (page) => {
    await page.getByRole('button', { name: 'Fewer replicas' }).click({ clickCount: 2 });
    await page.getByText('Actual state matches desired state').first().waitFor();
    await page.getByText('2 running').waitFor();
  }],
  slo: [3, async (page) => page.getByLabel('Time until the budget is gone').fill('7.2 hours')],
  cron: [2, async (page) => page.getByLabel('Schedule').fill('30 8 * * mon-fri')],
  'cache-walk': [2, async (page) => page.getByLabel('Cache').selectOption('16')],
  interleave: [3, async (page) => {
    for (const n of [1, 1, 2, 2]) await page.getByRole('button', { name: `Step thread ${n}` }).press('Enter');
  }],
  crash: [2, async (page) => {
    const up = (name) => page.getByRole('button', { name: `Move up: ${name}` }).press('Enter');
    for (let i = 0; i < 2; i++) await up('Write the record');
    for (let i = 0; i < 2; i++) await up('Sync the log');
  }],
  lsm: [2, async (page) => {
    for (const name of ['Put', 'Flush the memtable', 'Delete', 'Get']) await page.getByRole('button', { name, exact: true }).press('Enter');
  }],
  raft: [1, async (page) => {
    const press = (name) => page.getByRole('button', { name }).press('Enter');
    await press('Timer runs out, server 1');
    await press('Change side, server 1');
    await press('Timer runs out, server 2');
  }],
  raid: [2, async (page) => {
    await page.getByLabel('Layout').selectOption('6');
    await page.getByLabel('Disks').selectOption('6');
    await page.getByRole('button', { name: /^Disk 1/ }).press('Enter');
    await page.getByRole('button', { name: /^Disk 4/ }).press('Enter');
  }],
};

test('one challenge in every lab, saved after a reload', options, async () => {
  const { page, go, solved, errors, close } = await start();
  const expected = {};
  for (const lab of LABS.filter((l) => SOLVE[l.id])) {
    const [n, act] = SOLVE[lab.id];
    await go(`labs/${lab.id}`);
    assert.equal(await page.locator('.ch-body').isVisible(), false, 'a lab opens for exploring');
    await page.getByRole('button', { name: 'Start a challenge' }).click();
    assert.ok(await page.locator('.ch-goal').evaluate((el) => el === document.activeElement));
    await pick(page, n);
    await act(page);
    await check(page);
    await say(page).getByText('Solved.').waitFor();
    expected[lab.id] = [lab.challenges[n - 1].id];
  }

  await go('labs/terminal');
  const type = async (line) => {
    await page.getByLabel('Command').fill(line);
    await page.getByLabel('Command').press('Enter');
  };
  await type('ls');
  await say(page).getByText('not which one it is').waitFor();
  await type('pwd');
  await say(page).getByText('Challenge 1 solved.').waitFor();
  assert.match(await page.locator('.ch-goal').innerText(), /hidden file/);
  assert.ok(await page.getByLabel('Command').evaluate((el) => el === document.activeElement));
  expected.terminal = ['where-am-i'];

  await go('labs/incident');
  await page.getByRole('button', { name: /^Check inodes/ }).click();
  await page.getByRole('button', { name: /run out of inodes/ }).click();
  await say(page).getByText('Solved.').waitFor();
  expected.incident = ['uploads'];

  assert.deepEqual(await solved(), expected);
  for (const lab of LABS) {
    await go(`labs/${lab.id}`);
    const n = lab.challenges.length;
    assert.equal(await page.locator('.ch-count').innerText(), `1 of ${n} solved`, lab.id);
    assert.match(await page.locator(`[data-count="${lab.id}"]`).innerText(), new RegExp(`1/${n}`));
  }
  // The total counts only the labs of the open course.
  for (const [lab, done] of [['raid', LABS.length - NEWER.length], ['raft', NEWER.length]]) {
    await go(`labs/${lab}`);
    assert.match(await page.locator('.lab-total').innerText(), new RegExp(`^${done} of \\d+ challenges`));
  }
  assert.deepEqual(errors, []);
  await close();
});

test('no challenge is solved by opening it and pressing Check', options, async () => {
  const { page, go, solved, errors, close } = await start();
  for (const lab of LABS.filter((l) => SOLVE[l.id])) {
    await go(`labs/${lab.id}`);
    await page.getByRole('button', { name: 'Start a challenge' }).click();
    for (let n = 1; n <= lab.challenges.length; n++) {
      await pick(page, n);
      await check(page);
      await page.locator('.ch-say.bad:not(:empty)').waitFor();
      // Hidden results stay hidden, and Back to exploring brings them back.
      if (await page.locator('[data-hidden-note]:visible').count()) {
        assert.equal(await page.locator('[data-result]:visible').count(), 0, lab.id);
      }
    }
    await page.getByRole('button', { name: 'Back to exploring' }).click();
    const results = page.locator('[data-result]');
    assert.equal(await page.locator('[data-result]:visible').count(), await results.count(), lab.id);
  }
  assert.deepEqual(await solved(), {});
  assert.deepEqual(errors, []);
  await close();
});

test('an incident solved by guessing is not saved, and can be tried again', options, async () => {
  const { page, go, solved, close } = await start();
  await go('labs/incident');
  await page.getByRole('button', { name: /run out of inodes/ }).click();
  await say(page).getByText('Not saved yet.').waitFor();
  await page.locator('.lab').getByText('You named the cause without evidence').waitFor();
  assert.deepEqual(await solved(), {});
  await page.getByRole('button', { name: 'Start this case again' }).click();
  assert.equal(await page.getByText('Time spent: 0 minutes').count(), 1);
  assert.equal(await say(page).innerText(), '');
  await close();
});

test('old missions carry over', options, async () => {
  const { page, go, solved, close } = await start({ saved: { mission: 5 } });
  await go('labs/terminal');
  assert.equal(await page.locator('.ch-count').innerText(), '5 of 7 solved');
  assert.match(await page.locator('.ch-goal').innerText(), /Run deploy\.sh/);
  assert.equal((await solved()).terminal.length, 5);
  await close();
});

test('doing solved challenges again goes through the whole list', options, async () => {
  const labs = Object.fromEntries(LABS.map((l) => [l.id, l.challenges.map((c) => c.id)]));
  const { page, go, close } = await start({ saved: { labs } });
  await go('labs/terminal');
  await page.getByRole('button', { name: 'Do them again' }).click();
  const { CHALLENGES } = await import('../js/labs/shell.js');
  for (const { id, text } of LABS.find((l) => l.id === 'terminal').challenges) {
    assert.equal(await page.locator('.ch-goal').innerText(), text);
    await page.getByLabel('Command').fill(CHALLENGES[id].answer);
    await page.getByLabel('Command').press('Enter');
  }
  await say(page).getByText('That was the last one.').waitFor();

  await go('labs/subnet');
  await page.getByRole('button', { name: 'Do them again' }).click();
  await pick(page, 2);
  await SOLVE.subnet[1](page);
  await check(page);
  await page.getByRole('button', { name: 'Next challenge' }).click();
  assert.equal(await page.locator('.chip[aria-pressed="true"]').innerText(), '3');
  await close();
});

test('two copies of every lab on one lesson do not clash', options, async () => {
  const twice = LABS.flatMap((l) => [l.id, l.id]).map((id) => `:::widget ${id}\n`).join('\n');
  const { page, go, errors, close } = await start({ lesson: `## Labs\n\n${twice}` });
  await go('lesson/dns');
  await page.waitForFunction((n) => document.querySelectorAll('.lab .ch').length === n, LABS.length * 2);
  const slo = page.locator('[data-widget="slo"]');
  await slo.first().getByRole('button', { name: 'Start a challenge' }).click();
  await slo.last().getByRole('button', { name: 'Start a challenge' }).click();
  await slo.last().getByLabel('Downtime allowed').fill('86.4');
  assert.equal(await slo.first().getByLabel('Downtime allowed').inputValue(), '');
  await slo.last().getByRole('button', { name: 'Check' }).click();
  // Both copies show what is solved. Only one has the message.
  await slo.last().getByText('Solved.').waitFor();
  assert.equal(await slo.first().locator('.ch-count').innerText(), '1 of 4 solved');
  assert.equal(await slo.first().locator('.ch-say').innerText(), '');
  await page.getByLabel('Command').last().fill('pwd');
  await page.getByLabel('Command').last().press('Enter');
  const logs = page.getByRole('log', { name: 'Terminal output' });
  assert.match(await logs.last().innerText(), /\/home\/you/);
  assert.doesNotMatch(await logs.first().innerText(), /\/home\/you/);
  const repeated = await page.evaluate(() => {
    const ids = [...document.querySelectorAll('.lab [id]')].map((el) => el.id);
    return ids.filter((id, i) => ids.indexOf(id) !== i);
  });
  assert.deepEqual(repeated, []);
  assert.deepEqual(errors, []);
  await close();
});
