// The three question types, without any page code. The format is described in README.md.
//
//   { type: 'choice', q, why, options: [{ text, right }] }
//   { type: 'typed',  q, why, accept: ['...'] }
//   { type: 'recall', q, why, answer: '...' }

const TYPE_OF = { '-': 'choice', '+': 'choice', '=': 'typed', '~': 'recall' };

// Reads the lines of a :::quiz block. Every "? " line starts a question, even a broken one,
// because saved cards refer to questions by position. Mistakes go to report(message).
export function parseQuiz(lines, report = () => {}) {
  const questions = [];
  for (const line of lines.filter((l) => l.trim())) {
    const mark = /^[-?+=~>] /.test(line) ? line[0] : '';
    const text = line.slice(2).trim();
    const q = questions.at(-1);
    if (mark === '?') questions.push({ q: text, why: '' });
    else if (!mark) report(`cannot read the line "${line}"`);
    else if (!q) report(`"${line}" comes before any question`);
    else if (mark === '>') {
      if (q.why) report(`"${q.q}" has two "> " lines`);
      q.why = text;
    } else {
      const type = TYPE_OF[mark];
      q.type ??= type;
      if (q.type !== type) report(`"${q.q}" mixes question types`);
      else if (type === 'choice') (q.options ??= []).push({ text, right: mark === '+' });
      else if (type === 'typed') (q.accept ??= []).push(text);
      else {
        if (q.answer) report(`"${q.q}" has two "~ " lines`);
        q.answer = text;
      }
    }
  }
  for (const q of questions) {
    if (!q.type) {
      report(`"${q.q}" has no answers`);
      Object.assign(q, { type: 'recall', answer: '' });
    }
    if (q.type !== 'choice') continue;
    const right = q.options.filter((o) => o.right).length;
    if (right !== 1) report(`"${q.q}" needs exactly one "+ " line, and has ${right}`);
    if (right === q.options.length) report(`"${q.q}" needs at least one "- " line`);
    if (new Set(q.options.map((o) => o.text)).size < q.options.length) {
      report(`"${q.q}" has the same option twice`);
    }
  }
  return questions;
}

const tidy = (s) => s.trim().replace(/\s+/g, ' ');

// Extra spaces never matter. Case matters only when an accepted answer has a capital letter.
export function matches(accept, text) {
  const exact = accept.some((a) => /\p{Lu}/u.test(a));
  const norm = (s) => (exact ? tidy(s) : tidy(s).toLowerCase());
  return accept.some((a) => norm(a) === norm(text));
}
