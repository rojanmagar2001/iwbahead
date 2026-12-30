// Visits a copy of the site, in a folder as on GitHub Pages, then cuts the connection or changes
// files on the server. Skipped when Playwright is not installed (see smoke.cjs).
import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import http from 'node:http';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

let chromium;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { /* skipped below */ }
const options = { skip: chromium ? false : 'Playwright is not installed' };

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PARTS = ['index.html', 'sw.js', 'offline.json', 'manifest.webmanifest', 'icon.svg',
  'icons', 'js', 'css', 'fonts', 'courses'];
const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.md': 'text/markdown', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
};

let browser;
before(async () => { browser = await chromium?.launch(); });
after(() => browser?.close());

// A server with its own copy of the site. `state` is up, down (connections drop) or stuck (no
// reply ever comes). `broken` is a file that returns an error.
async function serve(t) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'iwbahead-'));
  await Promise.all(PARTS.map((p) => cp(path.join(ROOT, p), path.join(dir, p), { recursive: true })));
  const site = { state: 'up', broken: '' };
  const server = http.createServer(async (req, res) => {
    if (site.state === 'down') { req.socket.destroy(); return; }
    if (site.state === 'stuck') return;
    const name = req.url.split('?')[0].replace(/^\/iwbahead\/?/, '') || 'index.html';
    try {
      if (!req.url.startsWith('/iwbahead/')) throw new Error('outside the site');
      const body = await readFile(path.join(dir, path.normalize(name)));
      // The same caching as GitHub Pages: ten minutes, which the worker must see past.
      res.writeHead(name === site.broken ? 500 : 200, {
        'content-type': TYPES[path.extname(name)] ?? 'text/plain', 'cache-control': 'max-age=600',
      }).end(body);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise((done) => { server.listen(0, '127.0.0.1', done); });
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  t.after(async () => {
    await context.close();
    server.closeAllConnections();
    server.close();
    await rm(dir, { recursive: true, force: true });
  });

  const base = `http://127.0.0.1:${server.address().port}/iwbahead/`;
  return Object.assign(site, {
    dir,
    context,
    base,
    async edit(file, change) {
      const at = path.join(dir, file);
      await writeFile(at, change(await readFile(at, 'utf8')));
    },
    async open(hash = '') {
      const page = await context.newPage();
      page.setDefaultTimeout(20000);
      page.errors = [];
      page.on('pageerror', (e) => page.errors.push(String(e)));
      await page.goto(`${base}${hash}`);
      await page.locator('main h1').waitFor();
      return page;
    },
    // Opens the site for the first time and waits until it is saved.
    async visit() {
      const page = await this.open();
      await page.evaluate(() => navigator.serviceWorker.ready);
      await page.waitForFunction(() => navigator.serviceWorker.controller);
      return page;
    },
  });
}

const follow = (page, address) => page.evaluate((a) => { location.hash = `#/systems-engineer/${a}`; }, address);
const heading = (page, name) => page.getByRole('heading', { level: 1, name, exact: true }).waitFor();
const saved = (page) => page.evaluate(async () => {
  const names = (await caches.keys()).filter((n) => /:[0-9a-f]{64}$/.test(n));
  return Promise.all(names.map(async (n) => (await (await caches.open(n)).keys()).map((r) => r.url)));
});

test('after one visit, everything works without a connection', options, async (t) => {
  const site = await serve(t);
  const page = await site.visit();
  const [files] = await saved(page);
  const wanted = (await Promise.all(['js', 'css', 'fonts', 'icons', 'courses'].map(async (d) => (
    await readdir(path.join(site.dir, d), { recursive: true })).map((f) => `${d}/${f}`)))).flat()
    .filter((f) => /\.\w+$/.test(f) && !f.endsWith('.txt'));
  assert.deepEqual(wanted.filter((f) => !files.includes(site.base + f)), []);

  site.state = 'down';
  // In the tab that was open, and in a new one.
  for (const tab of [page, await site.open('#/systems-engineer/lesson/dns')]) {
    await follow(tab, 'lesson/kubernetes');
    await heading(tab, 'How Kubernetes thinks');
    await tab.locator('.quiz fieldset').first().waitFor();
    await follow(tab, 'labs/raid');
    await tab.locator('.disk').first().waitFor();
    await follow(tab, 'guide/disk-full');
    await tab.locator('.doc, .prose').first().waitFor();
    await follow(tab, 'glossary');
    await tab.locator('.gloss dt').first().waitFor();
    await tab.keyboard.press('/');
    await tab.locator('#sn').getByText('Search every').waitFor();
    assert.deepEqual(tab.errors, []);
  }
  const fresh = await site.open();
  const look = await fresh.evaluate(async () => {
    await Promise.all(['700 1rem Archivo', '1rem Atkinson', 'italic 1rem Atkinson', '1rem "Atkinson Mono"']
      .map((f) => document.fonts.load(f)));
    return { fonts: [...document.fonts].map((f) => f.status), sheets: [...document.styleSheets].map((s) => s.cssRules.length > 9) };
  });
  assert.deepEqual(look, { fonts: Array(4).fill('loaded'), sheets: [true, true] });
});

test('a change on the server reaches the next visit, and open pages stay whole', options, async (t) => {
  const site = await serve(t);
  const old = await site.visit();
  // The new lab needs something only the new dom.js has.
  await site.edit('js/dom.js', (s) => `${s}\nexport const added = 'new';\n`);
  await site.edit('js/labs/raid.js', (s) => `import { added } from '../dom.js';\ndocument.title = added;\n${s}`);
  await site.edit('courses/systems-engineer/lessons/dns.md', (s) => `A line from the update.\n\n${s}`);

  const fresh = await site.open('#/systems-engineer/lesson/dns');
  await fresh.getByText('A line from the update.').waitFor();
  await follow(fresh, 'labs/raid');
  await fresh.locator('.disk').first().waitFor();
  assert.equal(await fresh.title(), 'new');

  // Browsers stop an idle worker. It has to remember which page has which copy.
  const cdp = await site.context.newCDPSession(old);
  await cdp.send('ServiceWorker.enable');
  await cdp.send('ServiceWorker.stopAllWorkers');
  await follow(old, 'labs/raid');
  await old.locator('.disk').first().waitFor();
  assert.notEqual(await old.title(), 'new');
  await follow(old, 'lesson/dns');
  await old.locator('.quiz').waitFor();
  assert.equal(await old.getByText('A line from the update.').count(), 0);
  assert.equal((await saved(old)).length, 2);

  await old.reload();
  await old.getByText('A line from the update.').waitFor();
  assert.deepEqual([...old.errors, ...fresh.errors], []);
});

test('old copies are deleted, and the caches of other sites are not', options, async (t) => {
  const site = await serve(t);
  const page = await site.visit();
  await page.evaluate(() => Promise.all(['other-site', 'iwbahead:/fork/:meta'].map((n) => caches.open(n))));
  for (let i = 0; i < 3; i++) {
    await site.edit('css/site.css', (s) => `${s}\n/* ${i} */`);
    await page.reload();
  }
  await page.waitForFunction(async () => (await caches.keys()).filter((n) => /:[0-9a-f]{64}$/.test(n)).length === 2);
  assert.deepEqual((await page.evaluate(() => caches.keys())).filter((n) => !n.startsWith('iwbahead:/iwbahead/:')).sort(),
    ['iwbahead:/fork/:meta', 'other-site']);
});

test('a connection that hangs does not hold the page up for long', options, async (t) => {
  const site = await serve(t);
  await site.visit();
  site.state = 'stuck';
  const from = Date.now();
  const page = await site.open('#/systems-engineer/lesson/boot');
  await page.locator('.quiz').waitFor();
  assert.ok(Date.now() - from < 8000, `took ${Date.now() - from} ms`);
});

test('an update that fails halfway changes nothing', options, async (t) => {
  const site = await serve(t);
  await site.visit();
  await site.edit('courses/systems-engineer/lessons/dns.md', () => 'A line from the update.');
  site.broken = 'js/quiz.js';
  const page = await site.open('#/systems-engineer/lesson/dns');
  await page.locator('.quiz').waitFor();
  assert.equal(await page.getByText('A line from the update.').count(), 0);
  site.broken = '';
  await page.reload();
  await page.getByText('A line from the update.').waitFor();
});

test('a lesson without a file does not stop later updates', options, async (t) => {
  const site = await serve(t);
  await site.visit();
  await rm(path.join(site.dir, 'courses/systems-engineer/lessons/boot.md'));
  await site.edit('courses/systems-engineer/lessons/dns.md', () => 'A line from the update.');
  const page = await site.open('#/systems-engineer/lesson/dns');
  await page.getByText('A line from the update.').waitFor();
});

test('the browser can install it', options, async (t) => {
  const site = await serve(t);
  const page = await site.visit();
  const cdp = await site.context.newCDPSession(page);
  const { errors, data } = await cdp.send('Page.getAppManifest');
  assert.deepEqual(errors, []);
  for (const icon of JSON.parse(data).icons) {
    const size = await page.evaluate(async (src) => {
      const image = new Image();
      image.src = src;
      await image.decode();
      return `${image.width}x${image.height}`;
    }, icon.src);
    assert.equal(size, icon.sizes);
  }
  const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
  // Test profiles are private windows, which never install anything.
  assert.deepEqual(installabilityErrors.filter((e) => e.errorId !== 'in-incognito'), []);
});

test('the site runs where a worker cannot', options, async (t) => {
  const site = await serve(t);
  for (const broken of [
    () => { delete Navigator.prototype.serviceWorker; },
    () => { ServiceWorkerContainer.prototype.register = () => Promise.reject(new Error('no')); },
    () => { Object.defineProperty(Navigator.prototype, 'serviceWorker', { get() { throw new Error('no'); } }); },
  ]) {
    const context = await browser.newContext({ reducedMotion: 'reduce' });
    await context.addInitScript(broken);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(`${site.base}#/systems-engineer/labs/raid`);
    await page.locator('.disk').first().waitFor();
    assert.deepEqual(errors, []);
    await context.close();
  }
});
