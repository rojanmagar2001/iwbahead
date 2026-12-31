# iwbahead

"I will be ahead." A site with two courses, spaced review, glossaries and lists of outside resources.

- **Systems software** (opens first): a year of 38 lessons, 9 project guides and 5 labs. You build a shell, an allocator, an async runtime, a Redis-compatible server, a storage engine and Raft. In Rust, for people who can already program.
- **Systems engineering**: 39 lessons, 7 guides and 10 labs about running servers, networks and clouds.

 Plain HTML, CSS and JavaScript. No build step, no server, no tracking.

## Put it online with GitHub Pages

1. Merge this branch into `main`.
2. In the repository, open **Settings > Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**, then `main` and `/ (root)`. Save.
4. After a minute or two it is live at `https://<your-name>.github.io/iwbahead/`.

## Run it on your computer

```bash
python3 -m http.server 8000
```

Open `http://localhost:8000`. Opening `index.html` directly does not work, because browsers block pages from loading other local files.

## Where things are

| Path | What |
|---|---|
| `courses/index.json` | the list of courses |
| `courses/<id>/course.json` | tracks, lesson titles, guides, labs, resources, and the question on the home page |
| `courses/<id>/lessons/*.md` | one file per lesson |
| `courses/<id>/guides/*.md` | one file per guide |
| `courses/<id>/glossary.json` | terms |
| `js/labs/*.js` | one file per lab |
| `js/app.js` | the router: picks a page for the address |
| `js/pages/*.js` | one file per page, plus search |
| `js/context.js` | what pages share: the open course, loading, links, page cleanup |
| `js/shell.js`, `js/events.js` | header, footer and theme; clicks and keys that work everywhere |
| `js/quiz.js` | asks questions, for lessons and Review |
| `js/questions.js`, `js/session.js` | question format, review order (no page code) |
| `js/mastery.js`, `js/guidance.js`, `js/placement.js` | mastery rules, what to do next, the placement check (no page code) |
| `js/store.js` | everything saved in the browser |
| `js/md.js` | the Markdown reader |
| `sw.js`, `offline.json` | the offline copy: how it is kept up to date, and the list of files in it |
| `manifest.webmanifest`, `icons/` | name and icons for the installed app |
| `tests/` | unit tests, content check, browser test |
| `DESIGN.md` | colours, type and layout rules |

## Offline and installed

After one visit the whole site works without a connection. A browser that can install sites offers to install it, usually from its menu or address bar. This needs `https` or `localhost`. Anywhere else the site works as usual, with a connection.

Updates need no version number. Each time the site is opened, it checks its files with the server for up to 1.5 seconds and shows the new version if there is one. On a slower connection the new version appears at the next visit. A page that is already open keeps the version it started with. The comment at the top of `sw.js` explains why.

If you add a script, style, font or icon, add it to `offline.json`. `npm test` fails if one is missing. Lessons and guides are found through `course.json`, so they need nothing extra.

## Add a lesson

1. Add an entry to a track in `course.json`.
2. Create `lessons/<id>.md` with the same `id`.
3. Run `npm run counts`. It writes the number of questions of each lesson into `course.json`, so the home page does not have to load every lesson. Run it again whenever you add a question. The content check fails if a count is wrong.

Ordinary Markdown works: headings (`##`, `###`), lists, tables, links, quotes and code. Use `console` as the code language for a terminal session; lines starting with `$ ` are commands. Link to other pages with `[text](lesson:dns)`, `guide:home-lab`, `lab:subnet`, `page:review` or `course:systems-engineer`.

`npm run code` compiles every `rust` and `c` block, and runs those with a `main`. Write ```` ```rust build ```` for a program that must not be run, and ```` ```rust fails ```` for one that must not compile. The `libc` crate is available.

Teaching blocks:

```
:::predict
A question to think about first.
---
The answer, hidden until the reader asks for it.
:::

:::myth
What people believe.
---
What happens.
:::

:::debate the question in a few words
Both sides.
:::

:::try Name of the exercise
1. A step
2. Another step
:::

:::widget subnet

:::quiz
? A question
- A wrong option
+ The right option
> Why.
? A typed question, with one = line for each accepted answer
= systemctl restart nginx
= sudo systemctl restart nginx
> Why.
? A question the reader answers in their own words, then marks
~ The model answer.
> Why.
:::
```

A multiple choice question has exactly one `+` line. In typed answers, extra spaces never matter, and capitals matter only when an accepted answer contains one. The first `=` line is the one shown to the reader. The `>` line is optional. Use at most one `:::predict` block in a lesson, because one guess is saved per page.

Add new quiz questions at the end of a quiz. Saved review cards refer to a question by its position.

## How progress works

- **Learning**: a question is answered or the lesson is rated. **Solid**: every question right twice in a row, on different days. **Strong**: four times in a row. A rating never makes a lesson solid, and "Still fuzzy" holds it at learning.
- **Next**, on the home page, gives one piece of advice: due reviews, then the lesson left open, then a weak lesson, then a new one. The order is in `recommend()` in `js/guidance.js`.
- **Review** asks up to 20 due questions at a time. When none are due it offers extra practice, where an early right answer changes nothing and a wrong one counts.
- **Placement check**, at `#/<course>/check/<track>`, asks two questions per lesson. Lessons with both right can be marked as skipped. Skipping is not mastery, makes no review cards and can be undone on the lesson page.
- `#/<course>/lesson/<id>/<section>` opens a lesson at a section.

## Test

```bash
npm test                     # unit tests and content check, nothing to install
node tests/content.mjs --strict   # also fails if the right option is too often the longest
npm run counts               # updates the question counts in course.json
npm run smoke                # opens every page in a browser
npm run code                 # compiles the Rust and C in the lessons, needs cargo and gcc
```

`npm run smoke` also cuts the connection and changes files on a test server, to check the offline copy. The browser tests need Playwright, which is not part of the repository: `npm install --no-save playwright && npx playwright install chromium`. GitHub runs all of these except `--strict` on every push and pull request.

## Saved data

`KEYS` in `js/store.js` lists everything the site saves, and how each value is checked. Reading, export, import and erase all use it, so a new key only needs adding there. If a key changes meaning, raise `VERSION` and add a step to `upgrade()`.

The home page reminds a reader to save a file when there is progress to lose and no file was saved for 30 days. "Not now" hides it for 14 days. The rule is `backupDue()` in `js/store.js`.

## Add another course

Create `courses/<id>/` with the same files, then add it to `courses/index.json`. In `course.json`, `labs` lists the labs it shows, `guidesPage` names the guides page, and a track can have a `phase`. The site opens the first course by default. The others are at `#/<id>`, and with more than one course the home page shows a switcher.

## Fonts

Archivo and Atkinson Hyperlegible Next and Mono, both under the SIL Open Font License. The licences are in `fonts/`.
