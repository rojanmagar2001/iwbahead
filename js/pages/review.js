// Review: the questions that are due.
import { $, icon } from '../dom.js';
import {
  dueCards, findCard, inDays, loadDoc, nextLesson, page, plural, savedId, standings, state, stillHere, url,
} from '../context.js';
import { practiceIds, weakest, weakness } from '../guidance.js';
import { linkRows } from '../parts.js';
import { ask } from '../quiz.js';
import { createSession, longestDue, shuffle } from '../session.js';
import * as store from '../store.js';

const MOST_WEAK = 5; // lessons listed

// Loads the questions of these cards, in random order: [{ id, lesson, question }].
async function loadQuestions(ids) {
  const found = await Promise.all(ids.map(async (id) => {
    const { lesson, n } = findCard(id);
    return { id, lesson, question: (await loadDoc('lesson', lesson.id)).quiz[n] };
  }));
  return shuffle(found.filter((c) => c.question));
}

const practice = () => practiceIds(standings(), store.cards(), savedId, Date.now());

function weakLessons() {
  const list = weakest(standings()).slice(0, MOST_WEAK);
  if (!list.length) return '';
  const rows = list.map((s) => ({
    href: url('lesson', s.lesson.id), title: s.lesson.title, text: weakness(s),
  }));
  return `<h2>Your weakest lessons</h2>${linkRows(rows)}`;
}

export async function review() {
  const here = stillHere();
  const questions = await loadQuestions(longestDue(dueCards(), store.cards()));
  if (!here()) return;
  page('Review', 'Questions come back just before you would forget them.',
    '<section id="cards"></section><section id="weak"></section>');
  $('#weak').innerHTML = weakLessons();
  run($('#cards'), questions);
}

// Goes through the questions, then shows how it went. extra: practice, not due questions.
function run(box, questions, extra = false) {
  const session = Object.assign(createSession(questions), { extra });
  if (session.current) showCard(box, session); else showEnd(box, session);
}

function showCard(box, session) {
  const { id, lesson, question } = session.current;
  const count = `${session.extra ? 'Extra practice, ' : ''}${plural(session.left, 'question')} left`;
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
        focusOn(box);
      });
    },
  });
}

const focusOn = (box) => $('.quiz input, .quiz textarea, .quiz button, h2', box).focus();

function showEnd(box, session) {
  const more = dueCards().length;
  const extra = more ? [] : practice();
  const next = nextLesson();
  const buttons = [
    more && `<button type="button" class="btn" id="more">Keep going: ${plural(more, 'question')} left${icon('next')}</button>`,
    next && `<a class="btn${more ? ' quiet' : ''}" href="${url('lesson', next.id)}">Go to ${next.title}${icon('next')}</a>`,
    extra.length && `<button type="button" class="btn quiet" id="extra">Practise ${
      plural(extra.length, 'question')} from weak lessons</button>`,
  ];
  box.innerHTML = `${summary(session, more)}
    <div class="row">${buttons.filter(Boolean).join('')}</div>
    ${extra.length ? `<p class="hint after">In extra practice, a right answer does not change when a question comes
      back, unless you had never answered it. A wrong answer brings it back at once.</p>` : ''}`;
  $('#weak').innerHTML = weakLessons();

  const start = (button, ids, isExtra) => button?.addEventListener('click', async () => {
    const here = stillHere();
    try {
      const questions = await loadQuestions(ids);
      if (!here()) return;
      run(box, questions, isExtra);
      focusOn(box);
    } catch {
      if (here()) button.textContent = 'The questions did not load. Try again';
    }
  });
  start($('#more', box), longestDue(dueCards(), store.cards()), false);
  start($('#extra', box), extra, true);
}

// "The next 3 questions return tomorrow, on Thursday 31 December."
function returns() {
  const later = Object.entries(store.cards())
    .filter(([id, c]) => findCard(id) && c.due > Date.now()).map(([, c]) => c.due);
  if (!later.length) return '';
  const first = Math.min(...later);
  const count = later.filter((due) => store.daysUntil(due) === store.daysUntil(first)).length;
  const days = store.daysUntil(first);
  const when = days === 1 ? 'tomorrow' : inDays(days);
  const date = new Date(first).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  return `The next ${count === 1 ? 'question returns' : `${count} questions return`} ${when}${days ? `, on ${date}` : ''}.`;
}

function summary(session, more) {
  if (session.total) {
    const missed = session.missed
      ? `You missed ${session.missed} at first, so expect ${session.missed === 1 ? 'it' : 'them'} again tomorrow.`
      : 'You got every one right the first time.';
    const title = session.extra ? 'Practice done' : 'Done for today';
    return `<h2 tabindex="-1">${more ? 'A good place to stop' : title}</h2>
      <p>You went through ${plural(session.total, 'question')}. ${missed} ${more ? '' : returns()}</p>`;
  }
  const later = returns();
  if (later) return `<h2 tabindex="-1">Nothing is due</h2><p>${later}</p>`;
  return `<h2 tabindex="-1">No questions yet</h2><p>Answer the questions at the end of a lesson and they will come
    back here after 1, 3, 7, 21 and 60 days.</p>`;
}
