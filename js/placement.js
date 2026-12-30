// The placement check: a few questions per lesson decide what can be skipped. No page code,
// and nothing here is saved. Answering in a check never makes a review card.
import { matches } from './questions.js';

const PER_LESSON = 2;

// Picks questions a page can mark by itself. Returns [{ n, question }] in quiz order.
export function sample(quiz, random = Math.random, per = PER_LESSON) {
  const pool = quiz.map((question, n) => ({ n, question })).filter((x) => x.question.type !== 'recall');
  while (pool.length > per) pool.splice(Math.floor(random() * pool.length), 1);
  return pool;
}

// answer: the chosen option's text, the typed text, or null for "I don't know".
export function isRight(question, answer) {
  if (answer === null) return false;
  return question.type === 'typed' ? matches(question.accept, answer)
    : question.options.some((o) => o.right && o.text === answer);
}

// marks: [{ lesson, right }]. A lesson can be skipped when it was asked about and every answer
// was right. Returns { skip, study }: lists of { lesson, right, asked }.
export function place(lessons, marks) {
  const results = lessons.map((lesson) => {
    const own = marks.filter((m) => m.lesson === lesson);
    return { lesson, asked: own.length, right: own.filter((m) => m.right).length };
  });
  const passed = (r) => r.asked > 0 && r.right === r.asked;
  return { skip: results.filter(passed), study: results.filter((r) => !passed(r)) };
}
