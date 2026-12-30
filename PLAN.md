# Plan: from reading to knowing

The lessons are good. What is weak is the evidence that anything was learned: a card can be crammed to 60 days in seconds, the right option is the longest one in 79% of questions, and a lesson marked "fuzzy" counts as finished. Each phase below leaves the site working and can ship alone.

Constraints: no build step, no server, no tracking, no runtime dependencies. Follow `DESIGN.md`. Existing saved progress must survive every change.

## Phase 1: foundations

- [x] Fix scheduling: only a due card can move up a box. A wrong answer always counts. Due dates fall on local day boundaries.
- [x] Fix: a malformed import breaks the site, the review badge goes stale, `#/%` leaves a blank page, `lesson/constructor` shows the wrong error, export leaves out `mission`.
- [x] Give saved data a version, validation and one list of keys used by export, import and erase.
- [x] Split `js/app.js` into a small router and `js/pages/*.js`.
- [x] Add question types beyond multiple choice (below).
- [x] Add tests (`tests/`, no dependencies in the repo) and a content check, and run both in CI.

## Phase 2: better practice (parallel)

- [ ] **Questions.** Make distractors plausible and similar in length to the answer. Add two recall questions per lesson.
- [ ] **Labs.** Every lab has challenges with a checkable goal, saved when solved.
- [ ] **Mastery and guidance.** Mastery comes from answers, not only self-rating. The home page says what to do next. Weak lessons are listed. A placement check lets people skip what they know. Guesses and notes are saved.

## Phase 3: dependable everywhere

- [ ] Works offline after one visit, and can be installed.
- [ ] A quiet reminder to back up progress.
- [ ] Accessibility pass: keyboard, focus, contrast, both themes, 390px.
- [ ] Independent review of the whole change, then fixes.

## Contracts

**Question types** in `:::quiz`. All start with `? ` and end with an optional `> why`. Questions are append-only: a saved card is `course/lesson#position`.

```
? Multiple choice: one + and at least one -
- wrong
+ right
> why

? Typed: one = line per accepted answer
= systemctl restart nginx
= sudo systemctl restart nginx
> why

? Self-graded recall: ~ holds the model answer, shown on request
~ The model answer.
> why
```

Typed answers ignore case only when no accepted answer contains an uppercase letter. Outer and repeated spaces never matter. After a typed answer is marked wrong the reader can choose "I was right" to override it.

**Stored data** (`iwb:` prefix). Existing keys keep their shape. New keys: `v` (number), `guesses` `{"course/lesson": text}`, `notes` `{"course/lesson": text}`, `labs` `{"lab-id": ["challenge-id"]}`, `last` `{"course": hash}`, `backup` (time of last export).

**Lab completion.** Labs call `solveLab(labId, challengeId)` and read `solvedLabs(labId)` from `js/store.js`. `js/labs/index.js` gives each lab its `challenges: [{id, text}]`, so other pages can show counts.

**Mastery** of a lesson, from its cards and rating: `new` (nothing done), `learning` (started), `solid` (every question answered, all in box 2 or higher), `strong` (all in box 4 or higher). A self-rating of `fuzzy` caps it at `learning`. Reading alone never makes a lesson solid.
