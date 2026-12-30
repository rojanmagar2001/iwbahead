// What to do next, weak lessons, the placement check and question counts.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { practiceIds, readLast, recommend, weakest, weakness } from '../js/guidance.js';
import { explain, measure, tally } from '../js/mastery.js';
import { isRight, place, sample } from '../js/placement.js';
import { longestDue } from '../js/session.js';
import { setCounts } from './counts.mjs';

// A lesson of 3 questions. boxes: one per answered question.
const lesson = (id, boxes = [], { rating, skipped, count = 3 } = {}) => ({
  lesson: { id, title: id.toUpperCase(), min: 9 },
  ...measure({ cards: boxes.map((box, n) => ({ n, box, due: 0 })), count, rating, skipped }),
});
const brief = (list, more) => {
  const { kind, lesson: l, other } = recommend({ list, ...more });
  return [kind, l?.id, other?.id];
};

test('skipping is shown apart from mastery and never hides what was earned', () => {
  assert.equal(lesson('a', [], { skipped: true }).shown, 'skipped');
  assert.equal(lesson('a', [], { skipped: true }).state, 'new');
  assert.equal(lesson('a', [2, 2, 2], { skipped: true }).shown, 'solid');
});

test('tally names every state that is not new', () => {
  const list = [lesson('a', [4, 4, 5]), lesson('b', [2, 3, 2]), lesson('c', [2, 2, 2]), lesson('d', [1]),
    lesson('e', [], { skipped: true }), lesson('f')];
  assert.equal(tally(list), '1 strong, 2 solid, 1 learning, 1 skipped');
  assert.equal(tally([lesson('f')]), '');
});

test('the explanation says what is missing', () => {
  assert.match(explain(lesson('a', [], { rating: 'defend' })), /answered 0 of its 3.*all of them right twice/);
  assert.match(explain(lesson('a', [2, 1, 1])), /1 of its 3 questions has been right twice/);
  assert.match(explain(lesson('a', [4, 4, 4], { rating: 'fuzzy' })), /still fuzzy/);
  assert.match(explain(lesson('a', [2, 2, 2])), /twice in a row, on different days/);
});

test('advice: due, then the open lesson, then a weak one, then a new one', () => {
  const list = [lesson('a', [2, 2, 2]), lesson('b', [1, 1, 1], { rating: 'fuzzy' }), lesson('c', [1]),
    lesson('d', [], { skipped: true }), lesson('e'), lesson('f')];
  const last = { id: 'c' };
  assert.deepEqual(brief(list, { due: { a: 1, c: 2 }, last }), ['review', 'c', 'e']);
  assert.equal(recommend({ list, due: { a: 1, c: 2 } }).due, 3);
  assert.deepEqual(brief(list, { last }), ['resume', 'c', 'e']);
  assert.deepEqual(brief(list, {}), ['weak', 'b', 'e']);
  assert.deepEqual(brief(list.filter((s) => s.lesson.id !== 'b'), {}), ['weak', 'c', 'e']);
  assert.deepEqual(brief([list[0], list[3], list[4], list[5]], {}), ['new', 'e', undefined]);
  assert.deepEqual(brief([list[0], list[3]], {}), ['done', undefined, undefined]);
  assert.deepEqual(brief([lesson('x'), lesson('y')], {}), ['new', 'x', undefined]);
});

test('advice: what does not count as an open lesson', () => {
  const next = lesson('z');
  const kind = (s, section) => brief([s, next], { last: { id: 'a', section } })[0];
  assert.equal(kind(lesson('a')), 'new'); // opened, never read
  assert.equal(kind(lesson('a'), 'part-two'), 'resume');
  assert.equal(kind(lesson('a', [1, 1, 1]), 'part-two'), 'new'); // all answered, waiting for its day
  assert.equal(kind(lesson('a', [], { rating: 'explain' }), 'part-two'), 'new'); // the reader moved on
  assert.equal(kind(lesson('a', [], { skipped: true }), 'part-two'), 'new');
  assert.deepEqual(brief([next], { last: { id: 'gone', section: 'x' } }), ['new', 'z', undefined]);
});

test('lessons rated as known do not block new ones, but come back at the end', () => {
  const rated = lesson('a', [], { rating: 'explain' });
  assert.deepEqual(brief([rated, lesson('b')], {}), ['new', 'b', undefined]);
  assert.deepEqual(brief([rated], {}), ['answer', 'a', undefined]);
});

test('a fuzzy rating the answers have outgrown does not block new lessons', () => {
  const fuzzy = lesson('a', [2, 3, 2], { rating: 'fuzzy' });
  assert.deepEqual(brief([fuzzy, lesson('b')], {}), ['new', 'b', undefined]);
  assert.deepEqual(brief([fuzzy, lesson('b', [2, 2, 2])], {}), ['rate', 'a', undefined]);
  assert.deepEqual(brief([lesson('a', [2, 1, 2], { rating: 'fuzzy' }), lesson('b')], {}), ['weak', 'a', 'b']);
});

test('with every lesson skipped, advice leads to the labs unless there are cards to review', () => {
  const skipped = lesson('a', [], { skipped: true });
  assert.deepEqual(brief([skipped, skipped], {}), ['labs', undefined, undefined]);
  assert.deepEqual(brief([skipped, lesson('b', [1], { skipped: true })], {}), ['done', undefined, undefined]);
});

test('weakest first, with reasons, and nothing skipped or solid', () => {
  const list = [lesson('solid', [2, 2, 2]), lesson('early', [1, 1, 1]), lesson('missed', [0, 1, 1]),
    lesson('fuzzy', [5, 5, 5], { rating: 'fuzzy' }), lesson('skip', [1], { skipped: true }), lesson('part', [2])];
  assert.deepEqual(weakest(list).map((s) => s.lesson.id), ['fuzzy', 'missed', 'early', 'part']);
  assert.equal(weakness(list[2]), 'You missed 1 question last time.');
  assert.equal(weakness(list[5]), '2 of 3 questions not answered yet.');
});

test('the saved last page is read strictly', () => {
  assert.deepEqual(readLast('#/c/lesson/dns/a-lookup', 'c'), { id: 'dns', section: 'a-lookup' });
  assert.deepEqual(readLast('#/c/lesson/dns', 'c'), { id: 'dns', section: undefined });
  for (const bad of ['', '#/d/lesson/dns', '#/c/review', '#/c/lesson/dns/"><img src=x>', '#/c/lesson/a/b/c']) {
    assert.equal(readLast(bad, 'c'), undefined, bad);
  }
});

test('practice picks questions that are not due, least known first', () => {
  const list = [lesson('a', [1, 0]), lesson('b', [2, 1, 1]), lesson('c', [2, 2, 2])];
  const cards = { 'x/a#0': { box: 1, due: 50 }, 'x/a#1': { box: 0, due: 5 },
    'x/b#0': { box: 2, due: 50 }, 'x/b#1': { box: 1, due: 50 }, 'x/b#2': { box: 1, due: 50 } };
  const toId = (l) => `x/${l.id}`;
  assert.deepEqual(practiceIds(list, cards, toId, 10), ['x/a#2', 'x/a#0', 'x/b#1', 'x/b#2', 'x/b#0']);
  assert.deepEqual(practiceIds(list, cards, toId, 10, { limit: 1 }), ['x/a#2']);
});

test('a session takes the cards that waited longest', () => {
  const cards = { a: { due: 3 }, b: { due: 1 }, c: { due: 2 } };
  assert.deepEqual(longestDue(['a', 'b', 'c'], cards, 2), ['b', 'c']);
});

const QUIZ = [
  { type: 'recall', q: 'r', answer: 'x' },
  { type: 'choice', q: 'c', options: [{ text: 'no', right: false }, { text: 'yes', right: true }] },
  { type: 'typed', q: 't', accept: ['ls -l'] },
  { type: 'choice', q: 'd', options: [{ text: 'no', right: false }, { text: 'yes', right: true }] },
];

test('a check asks two questions a page can mark', () => {
  assert.deepEqual(sample(QUIZ, () => 0).map((x) => x.n), [2, 3]);
  assert.deepEqual(sample(QUIZ, () => 0.99).map((x) => x.n), [1, 2]);
  assert.deepEqual(sample([QUIZ[0]]), []);
});

test('a check marks answers, and not knowing is not right', () => {
  assert.ok(isRight(QUIZ[1], 'yes'));
  assert.ok(!isRight(QUIZ[1], 'no'));
  assert.ok(isRight(QUIZ[2], ' ls  -l '));
  assert.ok(!isRight(QUIZ[1], null) && !isRight(QUIZ[2], null));
});

test('only a lesson with every answer right can be skipped', () => {
  const [a, b, c] = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const marks = [[a, true], [a, true], [b, true], [b, false]].map(([lesson, right]) => ({ lesson, right }));
  const { skip, study } = place([a, b, c], marks);
  assert.deepEqual(skip, [{ lesson: a, asked: 2, right: 2 }]);
  assert.deepEqual(study.map((r) => [r.lesson.id, r.right, r.asked]), [['b', 1, 2], ['c', 0, 0]]);
});

test('counts are written after "min" and the layout stays', () => {
  const text = `{ "tracks": [{ "id": "t", "lessons": [
    { "id": "a", "min": 8, "sum": "x" },
    { "id": "ab", "min": 9, "questions": 1, "sum": "y" }
  ] }] }`;
  const out = setCounts(text, { a: 2, ab: 5 });
  assert.equal(out, text.replace('"min": 8,', '"min": 8, "questions": 2,').replace('"questions": 1', '"questions": 5'));
  assert.equal(setCounts(out, { a: 2, ab: 5 }), out);
  assert.throws(() => setCounts(text, { nope: 1 }), /cannot find/);
});
