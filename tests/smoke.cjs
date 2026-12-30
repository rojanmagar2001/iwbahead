// Opens the site in a real browser. Needs Playwright, which is not part of this repository:
//   npm install --no-save playwright && npx playwright install chromium
const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');

const ROOT = path.join(__dirname, '..');
const COURSE = 'systems-engineer';
const LESSON = `${COURSE}/dns`;
const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.md': 'text/markdown', '.svg': 'image/svg+xml', '.woff2': 'font/woff2',
};
// A lesson with every question type, served in place of the real DNS lesson where a test asks for it.
const FIXTURE = `:::predict
Guess?
---
Answer.
:::

:::try Steps
1. First
2. Second
:::

:::quiz
? Pick one
- wrong
+ correct
> Because.
? Which command restarts nginx?
= systemctl restart nginx
= sudo systemctl restart nginx
> It stops and starts it.
? Explain a TTL.
~ How long an answer may be stored.
> Seconds, not minutes.
:::
`;

const server = http.createServer(async (req, res) => {
  const name = req.url.split('?')[0].replace(/\/$/, '/index.html');
  try {
    const body = await readFile(path.join(ROOT, path.normalize(name)));
    res.writeHead(200, { 'content-type': TYPES[path.extname(name)] ?? 'text/plain' }).end(body);
  } catch { res.writeHead(404).end(); }
});

const tests = [];
const test = (name, run) => tests.push([name, run]);

// What a test gets: a fresh browser profile and a few shortcuts.
async function open(browser, base, { saved = {}, fixture = false } = {}) {
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  await context.addInitScript((data) => {
    if (location.protocol !== 'http:' || sessionStorage.seeded) return; // seed only once
    sessionStorage.seeded = '1';
    Object.entries(data).forEach(([k, v]) => localStorage.setItem(`iwb:${k}`, JSON.stringify(v)));
  }, saved);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  if (fixture) await page.route('**/lessons/dns.md', (r) => r.fulfill({ body: FIXTURE }));
  return {
    page,
    errors,
    context,
    // Always a full load, so what is on the page is never left over from the last one.
    async go(hash) {
      await page.goto('about:blank');
      await page.goto(`${base}/${hash}`);
      await page.locator('main h1').waitFor();
    },
    follow: (hash) => page.evaluate((h) => { location.hash = h; }, hash),
    read: (key) => page.evaluate((k) => JSON.parse(localStorage.getItem(`iwb:${k}`)), key),
    heading: () => page.locator('main h1').first().innerText(),
    badge: async () => Number(await page.locator('.count').textContent({ timeout: 1000 }).catch(() => 0)),
    load: (data) => page.locator('#import').setInputFiles({
      name: 'p.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)),
    }),
  };
}

const card = (n, box = 0, due = 1) => ({ [`${LESSON}#${n}`]: { box, due } });
const reviewLink = `#/${COURSE}/review`;
const lessonLink = `#/${COURSE}/lesson/dns`;

test('every page and every lesson renders', async (start) => {
  const { page, go, follow, heading, errors } = await start();
  await go('');
  const course = JSON.parse(await readFile(path.join(ROOT, 'courses', COURSE, 'course.json'), 'utf8'));
  const labs = (await import('../js/labs/index.js')).LABS;
  const lessons = course.tracks.flatMap((t) => t.lessons);
  assert.equal(await page.locator('.port').count(), lessons.length);
  const pages = [
    ['', 'I will be ahead.'], ['guides', 'Guides'], ['labs', 'Labs'], ['review', 'Review'],
    ['resources', 'Resources'], ['glossary', 'Glossary'], ['nowhere', 'Page not found'],
    ...labs.map((l) => [`labs/${l.id}`, 'Labs']),
    ...course.guides.map((g) => [`guide/${g.id}`, g.title]),
    ...lessons.map((l) => [`lesson/${l.id}`, l.title]),
  ];
  for (const [address, title] of pages) {
    await follow(`#/${COURSE}${address && `/${address}`}`);
    await page.waitForFunction((t) => document.querySelector('main h1').textContent === t, title);
    if (address.startsWith('labs/')) await page.locator('.lab-body > *').first().waitFor();
    if (address.startsWith('lesson/')) assert.ok(await page.locator('.quiz fieldset, .typed, .recall').count());
    assert.equal(await heading(), title);
    assert.deepEqual(errors, [], address);
  }
});

test('addresses that lead nowhere say so', async (start) => {
  const { go, heading } = await start();
  for (const hash of ['#/%', '#/%/x', '#/nope', `#/${COURSE}/lesson/constructor`, `#/${COURSE}/constructor`,
    `#/${COURSE}/lesson`, `#/${COURSE}/labs/nope`]) {
    await go(hash);
    assert.equal(await heading(), 'Page not found', hash);
  }
});

test('multiple choice', async (start) => {
  const { page, go, read } = await start({ fixture: true });
  await go(lessonLink);
  await page.getByRole('group', { name: 'Pick one' }).getByRole('button', { name: 'correct' }).click();
  assert.match(await page.locator('.why').first().innerText(), /Right\. Because\. You will see this again in 1 day\./);
  assert.equal((await read('cards'))[`${LESSON}#0`].box, 1);
});

test('answering again before a card is due does not raise it', async (start) => {
  const { page, go, read } = await start({ fixture: true });
  for (let i = 0; i < 5; i++) {
    await go(lessonLink);
    await page.getByRole('button', { name: 'correct' }).click();
  }
  assert.equal((await read('cards'))[`${LESSON}#0`].box, 1);
  assert.match(await page.locator('.why').first().innerText(), /not due yet/);
});

test('typed answer, by keyboard', async (start) => {
  const { page, go, read, badge } = await start({ fixture: true });
  await go(lessonLink);
  const input = page.getByLabel('Which command restarts nginx?');
  await input.press('Enter');
  assert.match(await page.locator('.err').innerText(), /Type an answer/);
  assert.equal(await read('cards'), null);
  await input.fill('service nginx');
  await input.press('Enter');
  const why = page.locator('.why').nth(1);
  assert.match(await why.innerText(), /Not quite\. The answer is systemctl restart nginx/);
  assert.ok(await input.evaluate((el) => el === document.activeElement));
  assert.equal(await badge(), 1); // straight away, without changing page
  await page.getByRole('button', { name: 'I was right' }).press('Enter');
  assert.match(await why.innerText(), /Counted as right/);
  assert.ok(await why.evaluate((el) => el === document.activeElement));
  assert.equal((await read('cards'))[`${LESSON}#1`].box, 1);
  assert.equal(await badge(), 0);
  await go(lessonLink);
  await input.fill(' Sudo  systemctl restart nginx');
  await page.getByRole('button', { name: 'Check' }).click();
  assert.match(await why.innerText(), /^Right/);
});

test('recall, and the total under the quiz', async (start) => {
  const { page, go, read } = await start({ fixture: true });
  await go(lessonLink);
  const box = page.getByRole('group', { name: 'Explain a TTL.' });
  await box.getByLabel('Your answer').fill('storage time');
  assert.equal(await page.getByText('How long an answer may be stored.').isVisible(), false);
  await box.getByRole('button', { name: 'Show the answer' }).click();
  assert.ok(await box.locator('.answer').evaluate((el) => el === document.activeElement));
  await box.getByRole('button', { name: 'No, I missed it' }).click();
  assert.equal((await read('cards'))[`${LESSON}#2`].box, 0);
  await page.getByRole('button', { name: 'correct' }).click();
  const input = page.getByLabel('Which command restarts nginx?');
  await input.fill('x');
  await input.press('Enter');
  await page.getByText('1 of 3 right.').waitFor();
  await page.getByRole('button', { name: 'I was right' }).click();
  await page.getByText('2 of 3 right.').waitFor();
});

test('review repeats a missed question until it is right', async (start) => {
  const cards = { ...card(0, 3), ...card(1, 2), ...card(2, 1) };
  const { page, go, read, badge } = await start({ fixture: true, saved: { cards } });
  await go(reviewLink);
  assert.equal(await badge(), 3);
  let missed = false;
  let shown = 0;
  while (await page.locator('#cards .quiz').count()) {
    shown++;
    if (await page.locator('fieldset').count()) {
      await page.getByRole('button', { name: missed ? 'correct' : 'wrong' }).click();
      if (!missed) await page.getByText('comes back later in this session').waitFor();
      missed = true;
    } else if (await page.locator('.typed').count()) {
      await page.locator('.typed input').fill('systemctl restart nginx');
      await page.locator('.typed input').press('Enter');
    } else {
      await page.getByRole('button', { name: 'Show the answer' }).click();
      await page.getByRole('button', { name: 'Yes, I had it' }).click();
    }
    await page.locator('#nx button').click();
    assert.ok(await page.evaluate(() => document.activeElement.closest('#cards')), 'focus stays in the card');
  }
  assert.equal(shown, 4);
  assert.equal(await page.locator('#cards h2').innerText(), 'Done for today');
  assert.match(await page.locator('#cards').innerText(), /You missed 1 at first/);
  assert.equal(await badge(), 0);
  const boxes = Object.values(await read('cards')).map((c) => c.box);
  assert.deepEqual(boxes, [1, 3, 2]);
});

test('a damaged browser recovers, and a bad file is refused', async (start) => {
  const { page, go, read, errors, load, heading } = await start({
    saved: { cards: { [`${LESSON}#0`]: null, ...card(1) }, progress: null, steps: [], mission: 'x' },
  });
  for (const hash of ['#/', reviewLink, lessonLink, `#/${COURSE}/labs/terminal`]) {
    await go(hash);
    assert.notEqual(await heading(), 'This page did not load');
  }
  await load({ progress: {}, cards: { [`${LESSON}#0`]: null } });
  await page.getByText(`Nothing was loaded: "cards" has a bad entry, "${LESSON}#0"`).first().waitFor();
  assert.ok(`${LESSON}#1` in await read('cards'));
  await load({ progress: { [LESSON]: 'explain' }, cards: card(0), steps: {} });
  await page.waitForFunction(() => document.querySelector('#live').textContent === 'Progress loaded');
  assert.deepEqual(await read('cards'), card(0));
  assert.deepEqual(errors, []);
});

test('ticked steps from the old site survive', async (start) => {
  const { page, go, read } = await start({ saved: { steps: { [LESSON]: ['t1-1'] } } });
  await go(lessonLink);
  assert.equal(await page.locator('[data-step]').nth(1).isChecked(), true);
  assert.equal(await page.locator('[data-step]').nth(0).isChecked(), false);
  assert.equal(await read('v'), 1);
});

test('save and erase include missions', async (start) => {
  const { page, go, read } = await start({ saved: { mission: 2, cards: card(0) } });
  await go('#/');
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#export').click()]);
  assert.equal(JSON.parse(await readFile(await download.path(), 'utf8')).mission, 2);
  assert.ok(await read('backup') > 0);
  await page.locator('#wipe').click();
  await page.locator('#wipe').click();
  assert.equal(await read('mission'), 0);
  assert.deepEqual(await read('cards'), {});
});

test('search opens with a key and finds a lesson', async (start) => {
  const { page, go, heading } = await start();
  await go('#/');
  await page.keyboard.press('/');
  await page.locator('#sn').getByText('Search every').waitFor();
  await page.locator('#sq').fill('inode');
  await page.locator('#sq').press('Enter');
  await page.locator('.doc').waitFor();
  assert.equal(await page.locator('#search').isVisible(), false);
  assert.notEqual(await heading(), 'I will be ahead.');
});

(async () => {
  await new Promise((done) => { server.listen(0, '127.0.0.1', done); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  let failed = 0;
  for (const [name, run] of tests) {
    const opened = [];
    try {
      await run(async (options) => {
        const site = await open(browser, base, options);
        site.page.setDefaultTimeout(10000);
        opened.push(site);
        return site;
      });
      for (const site of opened) assert.deepEqual(site.errors, []);
      console.log(`ok      ${name}`);
    } catch (e) {
      failed++;
      console.log(`FAILED  ${name}\n${e.stack}`);
    }
    await Promise.all(opened.map((site) => site.context.close()));
  }
  await browser.close();
  server.close();
  console.log(failed ? `${failed} of ${tests.length} failed.` : `All ${tests.length} passed.`);
  process.exitCode = failed ? 1 : 0;
})();
