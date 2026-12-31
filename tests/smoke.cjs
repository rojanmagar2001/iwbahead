// Opens the site in a real browser. Needs Playwright, which is not part of this repository:
//   npm install --no-save playwright && npx playwright install chromium
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { readFile } = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');

const ROOT = path.join(__dirname, '..');
const COURSE = 'systems-engineer';
const HOME = `#/${COURSE}`;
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
  const context = await browser.newContext({ reducedMotion: 'reduce', serviceWorkers: 'block' });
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

const COURSES = JSON.parse(readFileSync(path.join(ROOT, 'courses/index.json'), 'utf8')).map((c) => c.id);
const courseFile = async (id) => JSON.parse(await readFile(path.join(ROOT, 'courses', id, 'course.json'), 'utf8'));

for (const id of COURSES) {
  test(`every page and every lesson renders: ${id}`, async (start) => {
    const { page, go, follow, heading, errors } = await start();
    await go(`#/${id}`);
    const course = await courseFile(id);
    const lessons = course.tracks.flatMap((t) => t.lessons);
    assert.equal(await page.locator('.port').count(), lessons.length);
    const guides = course.guidesPage.title;
    const pages = [
      ['', 'I will be ahead.'], ['guides', guides], ['labs', 'Labs'], ['review', 'Review'], ['notes', 'Notes'],
      ['resources', 'Resources'], ['glossary', 'Glossary'], ['nowhere', 'Page not found'],
      ...course.tracks.map((t) => [`check/${t.id}`, `Check: ${t.title}`]),
      ...course.labs.map((l) => [`labs/${l}`, 'Labs']),
      ...course.guides.map((g) => [`guide/${g.id}`, g.title]),
      ...lessons.map((l) => [`lesson/${l.id}`, l.title]),
    ];
    for (const [address, title] of pages) {
      await follow(`#/${id}${address && `/${address}`}`);
      await page.waitForFunction((t) => document.querySelector('main h1').textContent === t, title);
      if (address.startsWith('labs/')) await page.locator('.lab-body > *').first().waitFor();
      if (address.startsWith('lesson/')) assert.ok(await page.locator('.quiz fieldset, .typed, .recall').count());
      assert.equal(await heading(), title);
      assert.deepEqual(errors, [], address);
    }
  });
}

test('the first course opens by default, and the others are one click away', async (start) => {
  const { page, go } = await start();
  await go('#/');
  const [first, second] = await Promise.all(COURSES.map(courseFile));
  assert.equal(await page.locator('.port').count(), first.tracks.flatMap((t) => t.lessons).length);
  await page.locator('#taste').getByRole('button', { name: first.taste.options.find((o) => o.right).text }).click();
  await page.locator('#taste-a a').waitFor();
  await page.getByRole('navigation', { name: 'Courses' }).getByRole('link', { name: second.title }).click();
  await page.waitForFunction((n) => document.querySelectorAll('.port').length === n, second.tracks.flatMap((t) => t.lessons).length);
});

test('a lab of another course is not shown', async (start) => {
  const { go, heading } = await start();
  await go(`#/${COURSE}/labs/raft`);
  assert.equal(await heading(), 'Page not found');
});

test('addresses that lead nowhere say so', async (start) => {
  const { go, heading } = await start();
  for (const hash of ['#/%', '#/%/x', '#/nope', `#/${COURSE}/lesson/constructor`, `#/${COURSE}/constructor`,
    `#/${COURSE}/lesson`, `#/${COURSE}/labs/nope`, `#/${COURSE}/check`,
    `#/${COURSE}/check/constructor`]) {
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
  for (const hash of [HOME, reviewLink, lessonLink, `#/${COURSE}/labs/terminal`]) {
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
  await go(HOME);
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
  await go(HOME);
  await page.keyboard.press('/');
  await page.locator('#sn').getByText('Search every').waitFor();
  await page.locator('#sq').fill('inode');
  await page.locator('#sq').press('Enter');
  await page.locator('.doc').waitFor();
  assert.equal(await page.locator('#search').isVisible(), false);
  assert.notEqual(await heading(), 'I will be ahead.');
});

/* ---------- Guidance ---------- */

const TOMORROW = Date.now() + 864e5;
// Every question of a lesson in one box. A course has fewer than 12 questions per lesson.
const cardsOf = (id, box, due = TOMORROW) => Object.fromEntries(
  Array.from({ length: 12 }, (_, n) => [`${COURSE}/${id}#${n}`, { box, due }]),
);
const HOSTILE = '<img src=x onerror="document.title=\'owned\'">';

test('home shows states in words and recommends one thing', async (start) => {
  const empty = await start();
  await empty.go(HOME);
  assert.equal(await empty.page.locator('#go').innerText(), 'Start: The job');
  assert.equal(await empty.page.locator('.port small').count(), 0);

  const progress = { [`${COURSE}/processes`]: 'fuzzy', [`${COURSE}/storage`]: 'defend' };
  const cards = { ...cardsOf('the-job', 2), ...cardsOf('boot', 4) };
  const { page, go } = await start({ saved: { progress, cards, skips: { [`${COURSE}/shell`]: true } } });
  await go(HOME);
  const port = (id) => page.locator(`[data-l="${id}"] small`).innerText();
  assert.deepEqual(await Promise.all(['the-job', 'boot', 'processes', 'storage', 'shell'].map(port)),
    ['Solid', 'Strong', 'Learning, fuzzy', 'Learning', 'Skipped']);
  assert.match(await page.locator('.where').innerText(), /1 strong, 1 solid, 2 learning, 1 skipped, 34 new/);
  assert.match(await page.locator('.unit').first().innerText(), /1 strong, 1 solid, 2 learning/);
  assert.match(await page.locator('.legend').innerText(), /You rated 1 lesson as known/);
  assert.equal(await page.locator('#go').innerText(), 'Read again: Processes');
  assert.equal(await page.locator('.port.next').getAttribute('data-l'), 'processes');
});

test('home leads back to the section that was open', async (start) => {
  const { page, go, follow, read } = await start();
  await go(lessonLink);
  await page.locator('#debugging').scrollIntoViewIfNeeded();
  await page.locator('#debugging').evaluate((el) => el.scrollIntoView());
  await page.waitForFunction((k) => localStorage.getItem(k)?.includes('/debugging'), 'iwb:last');
  await follow(HOME);
  await page.locator('#go').click();
  await page.waitForFunction(() => document.activeElement.id === 'debugging');
  assert.ok(await page.evaluate(() => scrollY) > 300);
  assert.equal((await read('last'))[COURSE], `${lessonLink}/debugging`);
});

test('the lesson page explains its state and follows the answers', async (start) => {
  const { page, go } = await start({ saved: { progress: { [LESSON]: 'defend' } } });
  await go(lessonLink);
  const standing = page.locator('#standing');
  assert.match(await standing.innerText(), /Learning\s+You have answered 0 of its/);
  await page.locator('.quiz fieldset .opt').first().click();
  await standing.getByText('You have answered 1 of its').waitFor();
  await page.getByRole('button', { name: 'Still fuzzy' }).click();
  await standing.getByText('keeps it at learning').waitFor();
});

test('review: stops at 20, keeps going, then says when the next are due', async (start) => {
  const cards = { ...cardsOf('dns', 3, 1), ...cardsOf('boot', 3, 2), ...cardsOf('storage', 3, 3),
    ...cardsOf('shell', 3, 4), ...cardsOf('processes', 3, 5), ...cardsOf('permissions', 3, 6),
    ...cardsOf('the-job', 3, 7), ...cardsOf('containers', 3, 8) };
  const { page, go, badge } = await start({ saved: { cards } });
  await go(reviewLink);
  const total = await badge();
  assert.ok(total > 20, `${total} due`);
  const answerAll = async () => {
    let shown = 0;
    for (; await page.locator('#cards .quiz').count(); shown++) {
      if (await page.locator('#cards fieldset').count()) {
        // The right option is marked only after an answer, so look it up through the "+" lines.
        await page.evaluate(async () => {
          const { render, inline } = await import('/js/md.js');
          const id = document.querySelector('#cards .num a').hash.split('/').pop();
          const src = await (await fetch(`courses/systems-engineer/lessons/${id}.md`)).text();
          const right = render(src).quiz.flatMap((q) => q.options ?? []).filter((o) => o.right);
          const text = (html) => { const d = document.createElement('div'); d.innerHTML = html; return d.textContent; };
          [...document.querySelectorAll('#cards .opt')]
            .find((b) => right.some((o) => text(inline(o.text)) === b.textContent)).click();
        });
      } else if (await page.locator('#cards .typed').count()) {
        await page.locator('.typed input').fill('no idea');
        await page.locator('.typed input').press('Enter');
        await page.getByRole('button', { name: 'I was right' }).click();
      } else {
        await page.getByRole('button', { name: 'Show the answer' }).click();
        await page.getByRole('button', { name: 'Yes, I had it' }).click();
      }
      await page.locator('#nx button').click();
    }
    return shown;
  };
  assert.equal(await answerAll(), 20);
  assert.equal(await badge(), total - 20);
  await page.getByRole('button', { name: `Keep going: ${total - 20} question` }).click();
  await page.locator('#cards .num').waitFor();
  assert.equal(await answerAll(), Math.min(20, total - 20));
  assert.equal(await badge(), 0);
  await go(reviewLink);
  assert.match(await page.locator('#cards').innerText(), /Nothing is due\s+The next \d+ questions return in 21 days, on/);
});

test('review: extra practice cannot raise a box, and a miss counts', async (start) => {
  const before = { ...card(0, 1, TOMORROW), ...card(1, 1, TOMORROW), ...card(2, 1, TOMORROW),
    ...card(3, 1, TOMORROW), ...card(4, 1, TOMORROW) };
  const { page, go, read, badge } = await start({ fixture: true, saved: { cards: before, v: 1 } });
  await go(reviewLink);
  assert.match(await page.locator('#cards').innerText(), /Nothing is due\s+The next \d questions return (tomorrow|in \d)/);
  assert.match(await page.locator('#weak').innerText(), /Your weakest lessons\s+DNS/);
  await page.locator('#extra').click();
  for (let i = 0; i < 3; i++) {
    await page.locator('#cards .num').getByText('Extra practice').waitFor();
    if (await page.locator('fieldset').count()) await page.getByRole('button', { name: 'correct' }).click();
    else if (await page.locator('.typed').count()) {
      await page.locator('.typed input').fill('systemctl restart nginx');
      await page.locator('.typed input').press('Enter');
    } else {
      await page.getByRole('button', { name: 'Show the answer' }).click();
      await page.getByRole('button', { name: 'Yes, I had it' }).click();
    }
    await page.locator('#nx button').click();
  }
  assert.equal(await page.locator('#cards h2').innerText(), 'Practice done');
  assert.deepEqual(await read('cards'), before);
  await go(reviewLink);
  await page.locator('#extra').click();
  await page.locator('#cards .num').waitFor();
  while (!await page.locator('fieldset').count()) {
    if (await page.locator('.typed').count()) {
      await page.locator('.typed input').fill('systemctl restart nginx');
      await page.locator('.typed input').press('Enter');
    } else {
      await page.getByRole('button', { name: 'Show the answer' }).click();
      await page.getByRole('button', { name: 'Yes, I had it' }).click();
    }
    await page.locator('#nx button').click();
  }
  await page.getByRole('button', { name: 'wrong' }).click();
  assert.equal(await badge(), 1);
});

test('placement check: applied on confirmation, undone, and reversible', async (start) => {
  const { page, go, read } = await start({ fixture: true, saved: { skips: { [`${COURSE}/boot`]: true } } });
  await go(`#/${COURSE}/check/networks`);
  await page.getByRole('button', { name: 'Start the check' }).click();
  await page.locator('#check form .btn').first().click();
  await page.getByText('Answer first').waitFor();
  while (await page.locator('#check form').count()) {
    // The served DNS lesson is the only one with these two questions.
    const right = page.getByLabel('correct', { exact: true });
    const typed = page.getByLabel('Which command restarts nginx?');
    if (await right.count()) {
      await right.press(' ');
      await page.keyboard.press('Enter');
    } else if (await typed.count()) {
      await typed.fill('systemctl restart nginx');
      await typed.press('Enter');
    } else await page.getByRole('button', { name: 'I don\'t know' }).click();
  }
  assert.match(await page.locator('#check h2').innerText(), /^2 of \d+ right$/);
  assert.equal(await page.locator('.picks li').count(), 1);
  assert.deepEqual(await read('skips'), { [`${COURSE}/boot`]: true });
  await page.getByRole('button', { name: 'Save these choices' }).click();
  await page.getByText('1 lesson skipped.').waitFor();
  assert.deepEqual(await read('skips'), { [`${COURSE}/boot`]: true, [LESSON]: true });
  await page.getByRole('button', { name: 'Undo' }).click();
  assert.deepEqual(await read('skips'), { [`${COURSE}/boot`]: true });
  await page.getByRole('button', { name: 'Save these choices' }).click();
  assert.equal(await read('cards'), null);
  assert.equal(await read('progress'), null);
  await go(lessonLink);
  assert.equal(await page.locator('.rail [aria-current] small').innerText(), 'Skipped');
  await page.getByRole('button', { name: 'Put it back' }).click();
  await page.getByText('back on your list').waitFor();
  assert.deepEqual(await read('skips'), { [`${COURSE}/boot`]: true });
});

test('guesses and notes are saved, listed and searchable, and never run as HTML', async (start) => {
  const { page, go, read, load } = await start({ fixture: true });
  await go(lessonLink);
  await page.getByLabel('Your guess').fill('about a day');
  const note = page.getByLabel('What do you want to remember');
  await note.fill('zebra crossing');
  await page.getByText('Saved.', { exact: true }).waitFor();
  assert.equal((await read('notes'))[LESSON], 'zebra crossing');
  await go(lessonLink);
  assert.equal(await page.getByLabel('Your guess').inputValue(), 'about a day');
  assert.equal(await note.inputValue(), 'zebra crossing');
  await page.getByRole('button', { name: 'Compare with the answer' }).click();
  assert.match(await page.locator('.predict .answer').innerText(), /Your guess\s+about a day\s+The answer\s+Answer\./);

  await note.fill('unsaved'); // leaving at once still saves it
  await page.evaluate(() => { location.hash = '#/systems-engineer/notes'; });
  await page.locator('.notes').getByText('unsaved').waitFor();

  const nasty = `</textarea>${HOSTILE}`;
  await load({
    progress: {}, notes: { [LESSON]: nasty }, guesses: { [LESSON]: nasty },
    last: { [COURSE]: `${lessonLink}/"><img src=x>` },
  });
  await page.locator('.notes').getByText('<img').waitFor();
  await page.keyboard.press('Control+k');
  await page.locator('#sn').getByText('Search every').waitFor();
  await page.locator('#sq').fill('textarea');
  await page.locator('#sr').getByText('Your note').waitFor();
  assert.equal(await page.locator('main img, #search img').count(), 0);
  await go(lessonLink);
  assert.equal(await note.inputValue(), nasty);
  await page.getByRole('button', { name: 'Compare with the answer' }).click();
  await page.locator('.compare').getByText('<img').waitFor();
  assert.equal(await page.locator('main img').count(), 0);
  await go(HOME);
  assert.equal(await page.locator('main img').count(), 0);
  assert.notEqual(await page.title(), 'owned');
});

test('the backup reminder saves a file or stays away, and only on the home page', async (start) => {
  const none = await start();
  await none.go(HOME);
  assert.equal(await none.page.locator('#backup').count(), 0);

  const cards = cardsOf('dns', 2);
  const { page, go, read } = await start({ saved: { cards } });
  await go(reviewLink);
  assert.equal(await page.locator('#backup').count(), 0);
  await go(HOME);
  const box = page.locator('#backup');
  assert.match(await box.innerText(), /You have not saved it to a file yet/);
  await box.getByRole('button', { name: 'Not now' }).press('Enter');
  assert.match(await box.innerText(), /two weeks/);
  assert.ok(await box.locator('p').evaluate((el) => el === document.activeElement));
  await go(HOME);
  assert.equal(await box.count(), 0);

  const old = Date.now() - 31 * 864e5;
  const second = await start({ saved: { v: 1, cards, backup: old, reminded: old } });
  await second.go(HOME);
  const [download] = await Promise.all([second.page.waitForEvent('download'),
    second.page.locator('#backup').getByRole('button', { name: 'Save progress to a file' }).click()]);
  assert.deepEqual(JSON.parse(await readFile(await download.path(), 'utf8')).cards, cards);
  await second.page.locator('#backup').getByText('Progress saved').waitFor();
  assert.ok(await second.read('backup') > old);
  await second.go(HOME);
  assert.equal(await second.page.locator('#backup').count(), 0);
  assert.equal((await read('reminded')) > 0, true);
});

test('two tabs keep each other\'s notes, guesses and steps', async (start) => {
  const { page: a, go, context, read, badge, follow } = await start({ fixture: true, saved: { v: 1 } });
  const b = await context.newPage();
  b.setDefaultTimeout(10000);
  await b.route('**/lessons/dns.md', (r) => r.fulfill({ body: FIXTURE }));
  await go(lessonLink);
  await b.goto(a.url());
  const note = (p) => p.getByLabel('What do you want to remember');
  const guess = (p) => p.getByLabel('Your guess');
  await note(b).waitFor();
  const saved = (key, text) => a.waitForFunction(([k, t]) => localStorage.getItem(k)?.includes(t), [`iwb:${key}`, text]);

  // A box without unsaved edits follows the other tab.
  await note(a).fill('A long note.');
  await saved('notes', 'A long note.');
  await b.waitForFunction(() => document.querySelector('#note').value === 'A long note.');
  await note(b).press('End');
  await note(b).pressSequentially(' More.');
  await saved('notes', 'More.');
  assert.equal((await read('notes'))[LESSON], 'A long note. More.');
  await guess(a).fill('one day');
  await b.waitForFunction(() => document.querySelector('.predict textarea').value === 'one day');

  // Unsaved edits, and a note saved elsewhere that this tab has not heard about: both stay.
  for (const [selector, key] of [['#note', 'notes'], ['.predict textarea', 'guesses']]) {
    await b.evaluate(([s, k, id]) => {
      localStorage.setItem(`iwb:${k}`, JSON.stringify({ [id]: 'theirs' }));
      const box = document.querySelector(s);
      box.value = 'mine';
      box.dispatchEvent(new Event('input'));
    }, [selector, key, LESSON]);
    await saved(key, 'mine');
    assert.equal((await read(key))[LESSON], 'theirs\n\nmine');
    assert.equal(await b.locator(selector).inputValue(), 'theirs\n\nmine');
  }

  await a.locator('[data-step]').nth(0).check();
  await b.waitForFunction(() => document.querySelector('[data-step]').checked);
  await b.evaluate(([k, id]) => localStorage.setItem(k, JSON.stringify({ [id]: [] })), ['iwb:steps', LESSON]);
  await b.locator('[data-step]').nth(1).check(); // changes only this step
  assert.deepEqual((await read('steps'))[LESSON], ['t0-1']);

  await b.getByRole('button', { name: 'wrong' }).click();
  await a.locator('.count').waitFor();
  assert.equal(await badge(), 1);
  await b.getByRole('button', { name: 'I can explain it' }).click();
  await a.locator('[data-v="explain"][aria-pressed="true"]').waitFor();
  await follow(HOME); // nothing on the old page may answer now
  await a.locator('.home').waitFor();
  await note(b).fill('after leaving');
  await saved('notes', 'after leaving');
});

test('a question due later today says so', async (start) => {
  const noon = new Date(2026, 5, 10, 12).getTime();
  const { page, go } = await start({ fixture: true, saved: { v: 1, cards: card(0, 2, noon + 36e5) } });
  await page.clock.setFixedTime(noon);
  await go(reviewLink);
  assert.match(await page.locator('#cards').innerText(), /The next question returns later today\./);
  await go(lessonLink);
  await page.getByRole('button', { name: 'correct' }).click();
  assert.match(await page.locator('.why').first().innerText(), /still comes back later today\./);
});

test('home: rate it again, and the labs when everything is skipped', async (start) => {
  const course = JSON.parse(await readFile(path.join(ROOT, 'courses', COURSE, 'course.json'), 'utf8'));
  const ids = course.tracks.flatMap((t) => t.lessons).map((l) => `${COURSE}/${l.id}`);
  const skips = Object.fromEntries(ids.map((id) => [id, true]));
  const all = await start({ saved: { v: 1, skips } });
  await all.go(HOME);
  assert.equal(await all.page.locator('#go').innerText(), 'Go to the labs');
  delete skips[LESSON];
  const { page, go } = await start({ saved: { v: 1, skips, cards: cardsOf('dns', 2), progress: { [LESSON]: 'fuzzy' } } });
  await go(HOME);
  assert.match(await page.locator('#go').innerText(), /^Rate it again/);
  await page.locator('#go').click();
  await page.waitForFunction(() => document.activeElement.id === 'rate-h');
});

test('no page is wider than a phone', async (start) => {
  const cards = { ...cardsOf('dns', 2), ...cardsOf('boot', 1), ...card(0) };
  const { page, go } = await start({ saved: { cards, notes: { [LESSON]: 'x'.repeat(300) } } });
  const all = [];
  for (const id of COURSES) {
    const course = await courseFile(id);
    all.push(`#/${id}`, `#/${id}/guide/${course.guides[1].id}`, ...course.labs.map((l) => `#/${id}/labs/${l}`));
    // Lessons with tables and code are the widest. The old course has been checked by one of them.
    if (id !== COURSE) all.push(...course.tracks.flatMap((t) => t.lessons).map((l) => `#/${id}/lesson/${l.id}`));
  }
  for (const hash of [HOME, lessonLink, reviewLink, ...['notes', 'check/linux', 'glossary', 'resources', 'lesson/docker']
    .map((p) => `#/${COURSE}/${p}`), ...all]) {
    await page.setViewportSize({ width: 390, height: 844 });
    await go(hash);
    if (hash.includes('/labs/')) await page.locator('.ch').waitFor();
    // 320 is a desktop page at 400% zoom.
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${hash} at ${width}`);
    }
  }
});

test('a new page moves the focus to its heading', async (start) => {
  const { page, go } = await start();
  await go(HOME);
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Guides' }).press('Enter');
  await page.waitForFunction(() => document.activeElement.textContent === 'Guides' && document.activeElement.matches('h1'));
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
