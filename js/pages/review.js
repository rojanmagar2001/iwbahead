// Review: the questions that are due.
import { $, icon } from '../dom.js';
import {
  dueCards, findCard, level, loadDoc, nextLesson, page, plural, state, stillHere, url,
} from '../context.js';
import { linkRows } from '../parts.js';
import { ask } from '../quiz.js';
import { createSession } from '../session.js';
import * as store from '../store.js';

// The due questions in random order: [{ id, lesson, question }].
async function dueQuestions() {
  const found = await Promise.all(dueCards().map(async (id) => {
    const { lesson, n } = findCard(id);
    return { id, lesson, question: (await loadDoc('lesson', lesson.id)).quiz[n] };
  }));
  return found.filter((c) => c.question)
    .map((c) => [Math.random(), c]).sort((a, b) => a[0] - b[0]).map(([, c]) => c);
}

function fuzzyLessons() {
  const list = state.course.lessons.filter((l) => level(l) === 'fuzzy');
  if (!list.length) return '';
  const rows = list.map((l) => ({ href: url('lesson', l.id), title: l.title, text: l.sum }));
  return `<section><h2>Lessons you marked as fuzzy</h2>${linkRows(rows)}</section>`;
}

export async function review() {
  const here = stillHere();
  const session = createSession(await dueQuestions());
  if (!here()) return;
  page('Review', 'Questions come back just before you would forget them.',
    `<section id="cards"></section>${fuzzyLessons()}`);
  const box = $('#cards');
  if (session.current) showCard(box, session); else showEnd(box, session);
}

function showCard(box, session) {
  const { id, lesson, question } = session.current;
  const count = `${plural(session.left, 'question')} left`;
  box.innerHTML = `<p class="num">${count}. This one is from
      <a href="${url('lesson', lesson.id)}">${lesson.title}</a></p>
    <div class="quiz"></div><div id="nx"></div>`;
  let result;
  ask($('.quiz', box), question, id, {
    wrongNote: 'It comes back later in this session.',
    onAnswer(right) {
      result = right;
      const last = right && session.left === 1;
      $('#nx').innerHTML = `<button type="button" class="btn">
        ${last ? 'Finish' : 'Next question'}${icon('next')}</button>`;
      $('#nx button').addEventListener('click', () => {
        if (session.next(result)) showCard(box, session); else showEnd(box, session);
        $('.quiz input, .quiz textarea, .quiz button, h2', box).focus();
      });
    },
  });
}

function showEnd(box, session) {
  box.innerHTML = summary(session);
  const next = nextLesson();
  if (next) {
    box.innerHTML += `<p><a class="btn" href="${url('lesson', next.id)}">
      Go to ${next.title}${icon('next')}</a></p>`;
  }
}

function summary(session) {
  if (session.total) {
    const missed = session.missed
      ? `You missed ${session.missed} at first, so expect ${session.missed === 1 ? 'it' : 'them'} again tomorrow.`
      : 'You got every one right the first time.';
    return `<h2 tabindex="-1">Done for today</h2>
      <p>You went through ${plural(session.total, 'question')}. ${missed}</p>`;
  }
  const later = Object.entries(store.cards())
    .filter(([id, c]) => findCard(id) && c.due > Date.now()).map(([, c]) => c.due);
  if (!later.length) {
    return `<h2>No questions yet</h2><p>Answer the questions at the end of a lesson and they will come
      back here after 1, 3, 7, 21 and 60 days.</p>`;
  }
  const date = new Date(Math.min(...later))
    .toLocaleDateString('en', { weekday: 'long', day: 'numeric', month: 'long' });
  return `<h2>Nothing is due</h2><p>The next question returns on ${date}.</p>`;
}
