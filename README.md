# iwbahead

"I will be ahead." A course site for systems engineering: 39 lessons, 7 guides, 10 labs that run in the browser, spaced review, a glossary and a list of outside resources. Plain HTML, CSS and JavaScript. No build step, no server, no tracking.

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
| `courses/systems-engineer/course.json` | tracks, lesson titles, guides, resources |
| `courses/systems-engineer/lessons/*.md` | one file per lesson |
| `courses/systems-engineer/guides/*.md` | one file per guide |
| `courses/systems-engineer/glossary.json` | terms |
| `js/labs/*.js` | one file per lab |
| `js/md.js` | the Markdown reader |
| `js/app.js` | pages, routing, search |
| `DESIGN.md` | colours, type and layout rules |

## Add a lesson

1. Add an entry to a track in `course.json`.
2. Create `lessons/<id>.md` with the same `id`.

Ordinary Markdown works: headings (`##`, `###`), lists, tables, links, quotes and code. Use `console` as the code language for a terminal session; lines starting with `$ ` are commands. Link to other pages with `[text](lesson:dns)`, `guide:home-lab`, `lab:subnet` or `page:review`.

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
:::
```

Add new quiz questions at the end of a quiz. Saved review cards refer to a question by its position.

## Add another course

Create `courses/<id>/` with the same files, then add it to `courses/index.json`. The site opens the first course by default. The others are at `#/<id>`, and with more than one course the home page shows a switcher.

## Fonts

Archivo and Atkinson Hyperlegible Next and Mono, both under the SIL Open Font License. The licences are in `fonts/`.
