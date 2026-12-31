// The placement check of one track: questions first, answers at the end.
import { $, $$, esc, icon, say } from '../dom.js';
import { loadDoc, missing, page, plural, savedId, standings, state, stillHere, url } from '../context.js';
import { inline } from '../md.js';
import { isRight, place, sample } from '../placement.js';
import { shuffled } from '../quiz.js';
import * as store from '../store.js';

const isSkipped = (lesson) => Object.hasOwn(store.skips(), savedId(lesson));

export async function check(id) {
  const track = state.course.tracks.find((t) => t.id === id);
  if (!track) return missing();
  const here = stillHere();
  // Lessons that are already solid need no check.
  const lessons = standings(track.lessons)
    .filter((s) => s.state !== 'solid' && s.state !== 'strong').map((s) => s.lesson);
  const picked = await Promise.all(lessons.map(async (lesson) => {
    const { quiz } = await loadDoc('lesson', lesson.id);
    return sample(quiz).map((x) => ({ ...x, lesson }));
  }));
  if (!here()) return;
  const questions = picked.flat();

  page(`Check: ${track.title}`, 'Find out which lessons you can skip.', '<section id="check"></section>');
  const box = $('#check');
  if (!questions.length) {
    box.innerHTML = `<h2>Nothing to check</h2><p>Every lesson in this track is solid already.</p>
      <p><a class="btn" href="${url()}">Go to all lessons</a></p>`;
    return;
  }
  const known = track.lessons.length - lessons.length;
  box.innerHTML = `<div class="prose"><p>${plural(questions.length, 'question')} from
      ${plural(lessons.length, 'lesson')}. You see how you did at the end.
      ${known ? `${plural(known, 'lesson')} you already know well ${known === 1 ? 'is' : 'are'} left out.` : ''}</p>
    <p>Do not look things up. If you are not sure, say so: a lucky guess would hide a lesson you need.
      Nothing changes until you confirm, and your review questions are not touched.</p></div>
    <button type="button" class="btn">Start the check${icon('next')}</button>`;
  $('button', box).addEventListener('click', () => askNext(box, { lessons, questions, answers: [] }));
}

/* ---------- Questions ---------- */

function field({ question, lesson, n }) {
  if (question.type === 'typed') {
    return `<label class="ask-q" for="ca">${inline(question.q)}</label>
      <p><input class="in" id="ca" name="answer" type="text" autocomplete="off" autocapitalize="off"
        autocorrect="off" spellcheck="false" aria-describedby="ce"></p>`;
  }
  const options = shuffled(question.options, `${savedId(lesson)}#${n}`);
  return `<fieldset class="opts" aria-describedby="ce"><legend tabindex="-1">${inline(question.q)}</legend>
    ${options.map((o) => `<label class="opt pick"><input type="radio" name="answer"
      value="${esc(o.text)}"><span>${inline(o.text)}</span></label>`).join('')}</fieldset>`;
}

function askNext(box, run) {
  const at = run.answers.length;
  if (at === run.questions.length) {
    showResults(box, run);
    return;
  }
  box.innerHTML = `<form class="quiz" novalidate>
    <p class="num" id="cn">Question ${at + 1} of ${run.questions.length}</p>${field(run.questions[at])}
    <p class="err" id="ce" aria-live="polite"></p>
    <div class="row"><button class="btn">${at + 1 === run.questions.length ? 'See how you did' : 'Next question'}</button>
      <button type="button" class="btn quiet">I don't know</button></div></form>`;
  const answer = (value) => {
    run.answers.push(value);
    askNext(box, run);
  };
  $('form', box).addEventListener('submit', (e) => {
    e.preventDefault();
    const value = new FormData(e.target).get('answer') ?? '';
    if (value.trim()) answer(value);
    else {
      $('#ce').textContent = 'Answer first, or choose "I don\'t know".';
      $('input', box).focus();
    }
  });
  $('.quiet', box).addEventListener('click', () => answer(null));
  $('legend, #ca', box).focus();
  scrollTo(0, 0);
  if (at) say(`Question ${at + 1} of ${run.questions.length}`);
}

/* ---------- Results ---------- */

const score = (r) => (r.asked ? `${r.right} of ${r.asked} right` : 'no questions could be asked');

const skipRow = (r) => `<li><label class="check"><input type="checkbox" value="${r.lesson.id}" checked>
  ${r.lesson.title}</label><span>${score(r)}</span></li>`;
const studyRow = (r) => `<li><a href="${url('lesson', r.lesson.id)}">${r.lesson.title}</a>
  <span>${score(r)}${isSkipped(r.lesson) ? '. You skip it now, so it would go back on your list' : ''}</span></li>`;

function answerRow({ question, lesson }, answer, right, i) {
  const best = question.type === 'typed' ? `<code>${esc(question.accept[0])}</code>`
    : inline(question.options.find((o) => o.right).text);
  const given = question.type === 'typed' ? `<code>${esc(answer ?? '')}</code>` : inline(answer ?? '');
  const argue = question.type === 'typed' && answer !== null && !right
    ? `<p><button type="button" class="btn quiet" data-right="${i}">I was right</button></p>` : '';
  return `<li><p class="ask-q">${inline(question.q)}</p>
    <p><strong>${right ? 'Right.' : 'Not right.'}</strong>
      ${answer === null ? 'You said you don\'t know.' : `You answered: ${given}.`}
      ${right ? '' : `The answer is: ${best}.`} ${inline(question.why)}
      <span class="again">Lesson: ${lesson.title}.</span></p>${argue}</li>`;
}

function showResults(box, run) {
  run.right ??= run.questions.map(({ question }, i) => isRight(question, run.answers[i]));
  const marks = run.questions.map(({ lesson }, i) => ({ lesson, right: run.right[i] }));
  const { skip, study } = place(run.lessons, marks);
  const back = study.filter((r) => isSkipped(r.lesson)).map((r) => r.lesson);
  const total = run.right.filter(Boolean).length;

  box.innerHTML = `<h2 tabindex="-1">${total} of ${run.questions.length} right</h2>
    ${study.length ? `<h3>Study ${study.length === 1 ? 'this' : 'these'}</h3>
      <ul class="lines">${study.map(studyRow).join('')}</ul>` : ''}
    ${skip.length ? `<h3>You can skip ${skip.length === 1 ? 'this' : 'these'}</h3>
      <p>Untick any you want to keep. A skipped lesson is marked "Skipped", not solid, and is left out of
        what comes next. You can put it back at any time.</p>
      <ul class="lines picks">${skip.map(skipRow).join('')}</ul>` : ''}
    <div id="apply">${skip.length || back.length ? `<button type="button" class="btn">Save these choices</button>`
      : `<p>You have nothing to skip here, so nothing changes.</p>
        <p><a class="btn" href="${url('lesson', study[0].lesson.id)}">Go to ${study[0].lesson.title}${icon('next')}</a></p>`}</div>
    <details class="answers"${run.open ? ' open' : ''}><summary>See every question and answer</summary>
      <ol>${run.questions.map((q, i) => answerRow(q, run.answers[i], run.right[i], i)).join('')}</ol></details>`;

  $('.answers', box).addEventListener('click', (e) => {
    const button = e.target.closest('[data-right]');
    if (!button) return;
    run.right[button.dataset.right] = true;
    run.open = true;
    showResults(box, run);
    say(`Counted as right. ${$('h2', box).textContent}`);
  });
  $('#apply button')?.addEventListener('click', () => apply(box, skip, back));
  $('h2', box).focus();
  $('h2', box).scrollIntoView({ block: 'center' });
}

function apply(box, skip, back) {
  const ticked = new Set($$('.picks input', box).filter((x) => x.checked).map((x) => x.value));
  const changes = Object.fromEntries([
    ...skip.map((r) => [savedId(r.lesson), ticked.has(r.lesson.id)]),
    ...back.map((lesson) => [savedId(lesson), false]),
  ]);
  const before = Object.fromEntries(Object.keys(changes)
    .map((id) => [id, Object.hasOwn(store.skips(), id)]));
  const stored = store.setSkips(changes);

  $$('.picks input, .answers [data-right]', box).forEach((x) => { x.disabled = true; });
  const done = [
    ticked.size ? `${plural(ticked.size, 'lesson')} skipped.` : 'No lessons skipped.',
    back.length ? `${plural(back.length, 'lesson')} back on your list.` : '',
    stored ? '' : 'This browser would not store it, so it lasts for this visit only.',
  ];
  const area = $('#apply');
  area.innerHTML = `<p tabindex="-1"><strong>${done.filter(Boolean).join(' ')}</strong></p>
    <div class="row"><a class="btn" href="${url()}">Go to all lessons${icon('next')}</a>
      <button type="button" class="btn quiet">Undo</button></div>`;
  $('p', area).focus();
  $('button', area).addEventListener('click', () => {
    store.setSkips(before);
    $$('.picks input, .answers [data-right]', box).forEach((x) => { x.disabled = false; });
    area.innerHTML = '<p tabindex="-1">Undone. Nothing is changed.</p><button type="button" class="btn">Save these choices</button>';
    $('button', area).addEventListener('click', () => apply(box, skip, back));
    $('p', area).focus();
  });
}
