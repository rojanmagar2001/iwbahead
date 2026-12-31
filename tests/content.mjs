// Checks the course files: ids match files, links lead somewhere, quizzes can be read.
// `--strict` also fails when the right option is too often the longest one.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { LABS, findLab } from '../js/labs/index.js';
import { inline, render, setLinker } from '../js/md.js';

const MOST_LONGEST = 0.45;
const PAGES = ['guides', 'labs', 'review', 'notes', 'resources', 'glossary'];

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const json = (path) => JSON.parse(read(path));

const problems = [];
const report = (where, message) => problems.push(`${where}: ${message}`);

function repeats(where, ids) {
  ids.filter((id, i) => ids.indexOf(id) !== i).forEach((id) => report(where, `"${id}" is used twice`));
}

// Every :::block that opens must close, or it swallows the rest of the file.
function checkBlocks(where, source) {
  let open = '';
  for (const line of source.split('\n').map((l) => l.trimEnd())) {
    if (line === ':::') {
      if (!open) report(where, 'a ::: closes nothing');
      open = '';
    } else if (/^:::(?!widget)/.test(line)) {
      if (open) report(where, `"${open}" is not closed`);
      open = line;
    }
  }
  if (open) report(where, `"${open}" is not closed`);
}

const plain = (text) => inline(text).replace(/<[^>]+>/g, '').replace(/&[#\w]+;/g, '.');
const count = { choice: 0, typed: 0, recall: 0, longest: 0 };

function checkQuiz(quiz) {
  for (const q of quiz) {
    count[q.type]++;
    [q.q, q.why, q.answer ?? ''].forEach(inline); // checks their links
    if (q.type !== 'choice') continue;
    const size = (o) => plain(o.text).length;
    const right = Math.max(...q.options.filter((o) => o.right).map(size));
    const wrong = Math.max(...q.options.filter((o) => !o.right).map(size));
    if (right > wrong) count.longest++;
  }
}

// Returns the number of questions.
function checkDoc(dir, kind, id, targets) {
  const where = `${dir}/${kind}s/${id}.md`;
  setLinker((href) => {
    if (!targets.has(href)) report(where, `the link "${href}" leads nowhere`);
    return href;
  });
  const source = read(where).replace(/\r/g, '');
  checkBlocks(where, source);
  let doc;
  try { doc = render(source, (message) => report(where, message)); } catch (e) {
    report(where, e.message);
    return 0;
  }
  for (const [, lab] of doc.html.matchAll(/data-widget="([^"]*)"/g)) {
    if (!targets.has(`lab:${lab}`)) report(where, `there is no lab "${lab}"`);
  }
  const blocks = doc.html.split('<div data-quiz>').length - 1;
  if (kind === 'lesson' && (blocks !== 1 || !doc.quiz.length)) report(where, 'needs one quiz with questions');
  if (kind === 'guide' && blocks) report(where, 'a guide cannot have a quiz, because Review reads lessons only');
  if (doc.html.split('class="predict"').length > 2) report(where, 'has two :::predict blocks, but one guess is saved per page');
  checkQuiz(doc.quiz);
  return doc.quiz.length;
}

function checkFiles(dir, kind, items) {
  const ids = items.map((x) => x.id);
  const files = readdirSync(new URL(`${dir}/${kind}s/`, root)).map((f) => f.replace(/\.md$/, ''));
  ids.filter((id) => !files.includes(id)).forEach((id) => report(dir, `${kind} "${id}" has no file`));
  files.filter((f) => !ids.includes(f)).forEach((f) => report(dir, `${kind}s/${f} is not in course.json`));
  return ids.filter((id) => files.includes(id));
}

function checkCourse(id) {
  const dir = `courses/${id}`;
  const course = json(`${dir}/course.json`);
  if (course.id !== id) report(dir, `course.json has the id "${course.id}"`);
  const lessons = course.tracks.flatMap((t) => t.lessons);
  const { guides, resources } = course;
  repeats(dir, [...lessons, ...guides].map((x) => x.id)); // saved data does not tell them apart
  repeats(dir, resources.map((r) => r.id));
  repeats(dir, course.labs);
  course.labs.filter((l) => !findLab(l)).forEach((l) => report(dir, `there is no lab "${l}"`));

  const targets = new Set([
    ...lessons.map((l) => `lesson:${l.id}`), ...guides.map((g) => `guide:${g.id}`),
    ...course.labs.map((l) => `lab:${l}`), ...PAGES.map((p) => `page:${p}`),
    ...courses.map((c) => `course:${c}`),
  ]);
  for (const lesson of checkFiles(dir, 'lesson', lessons)) {
    const found = checkDoc(dir, 'lesson', lesson, targets);
    const { questions } = lessons.find((l) => l.id === lesson);
    if (questions !== found) {
      report(`${dir}/course.json`, `"${lesson}" says ${questions} questions but has ${found}. Run: npm run counts`);
    }
  }
  for (const guide of checkFiles(dir, 'guide', guides)) checkDoc(dir, 'guide', guide, targets);
  setLinker((href) => {
    if (!targets.has(href)) report(dir, `taste: the link "${href}" leads nowhere`);
    return href;
  });
  course.taste.options.forEach((o) => inline(o.why));
  if (course.taste.options.filter((o) => o.right).length !== 1) report(dir, 'taste needs one right option');

  for (const l of lessons) {
    for (const link of l.links) {
      if (!resources.some((r) => r.id === link)) report(dir, `${l.id} links to no resource "${link}"`);
    }
  }
  for (const r of resources) {
    if (!course.tracks.some((t) => t.id === r.track)) report(dir, `resource ${r.id} has no track "${r.track}"`);
  }
  for (const term of json(`${dir}/glossary.json`)) {
    if (!targets.has(`lesson:${term.l}`)) report(dir, `the term "${term.t}" points to no lesson "${term.l}"`);
  }
}

for (const lab of LABS) {
  if (!existsSync(new URL(`js/labs/${lab.id}.js`, root))) report('js/labs', `"${lab.id}" has no file`);
}
const courses = json('courses/index.json').map((c) => c.id);
const folders = readdirSync(new URL('courses/', root), { withFileTypes: true })
  .filter((f) => f.isDirectory()).map((f) => f.name);
repeats('courses/index.json', courses);
folders.filter((f) => !courses.includes(f)).forEach((f) => report('courses/index.json', `"${f}" is missing`));
courses.forEach(checkCourse);
LABS.filter((l) => !courses.some((c) => json(`courses/${c}/course.json`).labs.includes(l.id)))
  .forEach((l) => report('js/labs', `no course lists the lab "${l.id}"`));

const ratio = count.choice ? count.longest / count.choice : 0;
const percent = `${Math.round(ratio * 100)}%`;
console.log(`Questions: ${count.choice} choice, ${count.typed} typed, ${count.recall} recall.`);
console.log(`The right option is the longest in ${count.longest} of ${count.choice} (${percent}).`);
if (ratio > MOST_LONGEST) {
  const message = `the right option is the longest in ${percent} of questions. The limit is ${MOST_LONGEST * 100}%`;
  if (process.argv.includes('--strict')) report('quizzes', message);
  else console.log(`Warning: ${message}.`);
}
problems.forEach((p) => console.error(p));
console.log(problems.length ? `${problems.length} problems.` : 'Course files are fine.');
process.exitCode = problems.length ? 1 : 0;
