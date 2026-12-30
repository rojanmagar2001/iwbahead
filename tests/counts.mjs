// `npm run counts` writes the number of questions of every lesson into course.json, so the
// home page knows them without loading every lesson. The content check compares them.
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { render } from '../js/md.js';

const root = new URL('../', import.meta.url);

// Sets "questions" after "min" in the text of course.json, and leaves the layout alone.
export function setCounts(text, counts) {
  let out = text;
  for (const [id, n] of Object.entries(counts)) {
    const entry = new RegExp(`("id":\\s*"${id}",[^{}]*?"min":\\s*\\d+,)(\\s*"questions":\\s*\\d+,)?`);
    if (!entry.test(out)) throw new Error(`course.json: cannot find "min" for "${id}"`);
    out = out.replace(entry, `$1 "questions": ${n},`);
  }
  for (const l of JSON.parse(out).tracks.flatMap((t) => t.lessons)) {
    if (l.questions !== counts[l.id]) throw new Error(`course.json: could not set "${l.id}"`);
  }
  return out;
}

function update(course) {
  const dir = new URL(`courses/${course}/`, root);
  const file = new URL('course.json', dir);
  const text = readFileSync(file, 'utf8');
  const lessons = JSON.parse(text).tracks.flatMap((t) => t.lessons);
  const counts = Object.fromEntries(lessons.map(({ id }) => [id,
    render(readFileSync(new URL(`lessons/${id}.md`, dir), 'utf8')).quiz.length]));
  const changed = lessons.filter((l) => l.questions !== counts[l.id]).length;
  if (changed) writeFileSync(file, setCounts(text, counts));
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  console.log(`${course}: ${total} questions in ${lessons.length} lessons, ${changed} counts changed.`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  JSON.parse(readFileSync(new URL('courses/index.json', root), 'utf8')).forEach((c) => update(c.id));
}
