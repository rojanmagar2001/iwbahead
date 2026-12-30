// Questions, the Markdown reader, the review session and mastery.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mastery } from '../js/mastery.js';
import { render } from '../js/md.js';
import { matches, parseQuiz } from '../js/questions.js';
import { createSession } from '../js/session.js';

const parse = (text) => {
  const problems = [];
  return { questions: parseQuiz(text.split('\n'), (p) => problems.push(p)), problems };
};

test('the three question types', () => {
  const { questions, problems } = parse('? A\n- no\n+ yes\n> why\n? B\n= x y\n= z\n? C\n~ model\n> so');
  assert.deepEqual(problems, []);
  assert.deepEqual(questions, [
    { type: 'choice', q: 'A', why: 'why', options: [{ text: 'no', right: false }, { text: 'yes', right: true }] },
    { type: 'typed', q: 'B', why: '', accept: ['x y', 'z'] },
    { type: 'recall', q: 'C', why: 'so', answer: 'model' },
  ]);
});

test('mistakes are reported and never shift later questions', () => {
  const cases = {
    '- x\n? A\n+ b\n- c': /before any question/, '? A': /no answers/, '? A\n+ x': /at least one "- "/,
    '? A\n- x\n- y': /exactly one/, '? A\n+ x\n= y': /mixes/, '? A\n~ x\n~ y': /two "~ "/,
    '? A\n+ x\n- x': /same option/, '? A\n~ x\nhuh': /cannot read/,
  };
  for (const [text, message] of Object.entries(cases)) {
    const { questions, problems } = parse(`${text}\n? Last\n~ z`);
    assert.match(problems.join('\n'), message);
    assert.equal(questions.length, 2);
    assert.equal(questions[1].q, 'Last');
  }
});

test('typed answers: spaces never matter, case only with a capital in an answer', () => {
  assert.ok(matches(['systemctl restart nginx'], '  Systemctl   RESTART nginx '));
  assert.ok(matches(['a', 'b  c'], 'b c'));
  assert.ok(!matches(['nginx'], 'nginxx'));
  assert.ok(matches(['grep -R x'], 'grep  -R x'));
  assert.ok(!matches(['grep -R x'], 'grep -r x'));
  assert.ok(!matches(['grep -R x', 'rg x'], 'RG x'));
});

test('exercise ids do not depend on the predict block', () => {
  const tryIt = ':::try T\n1. one\n2. two\n:::';
  const ids = (src) => [...render(src).html.matchAll(/data-step="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(ids(tryIt), ['t0-0', 't0-1']);
  assert.deepEqual(ids(`:::predict\nq\n---\na\n:::\n${tryIt}\n${tryIt}`), ['t0-0', 't0-1', 't1-0', 't1-1']);
});

test('a missed card goes to the back until it is right', () => {
  const s = createSession(['a', 'b']);
  assert.equal(s.next(false), 'b');
  assert.equal(s.next(true), 'a');
  assert.equal(s.left, 1);
  assert.equal(s.next(false), 'a');
  assert.equal(s.next(true), undefined);
  assert.equal(s.missed, 1);
  assert.equal(s.total, 2);
});

test('mastery comes from answers, capped by a fuzzy rating', () => {
  const boxes = (...list) => list.map((box, n) => ({ n, box, due: 0 }));
  assert.equal(mastery([], 3), 'new');
  assert.equal(mastery([], 3, 'defend'), 'learning');
  assert.equal(mastery([], 0, 'defend'), 'learning');
  assert.equal(mastery(boxes(5, 5), 3, 'defend'), 'learning');
  assert.equal(mastery(boxes(1, 5, 5), 3), 'learning');
  assert.equal(mastery(boxes(2, 5, 5), 3), 'solid');
  assert.equal(mastery(boxes(4, 5, 5), 3, 'explain'), 'strong');
  assert.equal(mastery(boxes(4, 5, 5), 3, 'fuzzy'), 'learning');
  assert.equal(mastery(boxes(4, 4, 0), 2), 'strong'); // the last question was removed
});
