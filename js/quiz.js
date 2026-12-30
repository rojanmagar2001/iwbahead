// Asks questions on a page. Lessons and the Review page both use ask().
import { $, $$, esc, icon } from './dom.js';
import { plural } from './context.js';
import { inline } from './md.js';
import { matches } from './questions.js';
import * as store from './store.js';

const ASK = { choice: askChoice, typed: askTyped, recall: askRecall };
let count = 0; // keeps element ids apart when a page shows several questions

// Puts one question into el and grades its card.
// onAnswer(right) is called once, and again if the reader overrules a wrong mark.
// wrongNote says where a missed question goes next.
export function ask(el, question, cardId, { onAnswer = () => {}, wrongNote }) {
  const frame = { el, question, cardId, uid: `q${count++}` };
  el.innerHTML = '<div class="ask"></div><div class="why" aria-live="polite" tabindex="-1"></div><div></div>';
  const [body, why, after] = el.children;

  const returns = (right, { moved, days }) => {
    if (!right) return wrongNote;
    return moved ? `You will see this again in ${plural(days, 'day')}.`
      : `It is not due yet, so it still comes back in ${plural(days, 'day')}.`;
  };
  // answer: HTML shown when wrong, for types that do not already show it.
  frame.grade = (right, answer = '') => {
    const result = store.grade(cardId, right);
    why.innerHTML = `<p><strong>${right ? 'Right.' : 'Not quite.'}</strong> ${right ? '' : answer}
      ${inline(question.why)} <span class="again">${returns(right, result)}</span></p>`;
    onAnswer(right);
    return result;
  };
  // Offers "I was right" after a wrong mark. onOverrule updates the question's own look.
  frame.offerOverrule = ({ before }, onOverrule) => {
    after.innerHTML = '<p><button type="button" class="btn quiet">I was right</button></p>';
    $('button', after).addEventListener('click', () => {
      const result = store.overrule(cardId, before);
      after.innerHTML = '';
      why.innerHTML = `<p><strong>Counted as right.</strong> ${inline(question.why)}
        <span class="again">${returns(true, result)}</span></p>`;
      onOverrule();
      onAnswer(true);
      why.focus(); // the button is gone
    });
  };
  ASK[question.type](body, frame);
}

/* ---------- Multiple choice ---------- */

// Shuffle by a hash of the text, so the order is stable for one question but not a pattern
// across them.
function hash(s) {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}

export const shuffled = (options, seed) => [...options]
  .sort((a, b) => hash(seed + a.text) - hash(seed + b.text));

function mark(button, right, label) {
  button.classList.add(right ? 'right' : 'wrong');
  button.insertAdjacentHTML('beforeend', `<span class="sr">${label}</span>${icon(right ? 'check' : 'cross')}`);
}

function askChoice(body, { question, cardId, grade }) {
  const options = shuffled(question.options, cardId);
  body.innerHTML = `<fieldset class="opts"><legend>${inline(question.q)}</legend>
    ${options.map((o) => `<button type="button" class="opt"><span>${inline(o.text)}</span></button>`).join('')}
  </fieldset>`;
  const buttons = $$('.opt', body);
  let done = false;
  body.addEventListener('click', (e) => {
    const picked = e.target.closest('.opt');
    if (!picked || done) return;
    done = true;
    buttons.forEach((button, i) => {
      button.setAttribute('aria-disabled', 'true'); // not `disabled`, which would drop focus
      if (options[i].right) mark(button, true, ', the right answer');
      else if (button === picked) mark(button, false, ', your answer, not right');
    });
    grade(options[buttons.indexOf(picked)].right);
  });
}

/* ---------- Typed answer ---------- */

function askTyped(body, { question, uid, grade, offerOverrule }) {
  body.innerHTML = `<form class="typed" novalidate>
      <label class="ask-q" for="${uid}">${inline(question.q)}</label>
      <div class="row"><input class="in" id="${uid}" type="text" autocomplete="off" autocapitalize="off"
        autocorrect="off" spellcheck="false" aria-describedby="${uid}-e">
        <button class="btn">Check</button></div>
      <p class="err" id="${uid}-e" aria-live="polite"></p>
    </form>`;
  const input = $('input', body);
  const error = $('.err', body);
  const look = (right) => {
    input.classList.toggle('right', right);
    input.classList.toggle('wrong', !right);
  };
  let done = false;
  $('form', body).addEventListener('submit', (e) => {
    e.preventDefault();
    if (done) return;
    if (!input.value.trim()) {
      error.textContent = 'Type an answer first. A guess is fine.';
      input.focus();
      return;
    }
    done = true;
    error.textContent = '';
    input.readOnly = true; // not `disabled`, which would drop focus
    $('button', body).setAttribute('aria-disabled', 'true');
    const right = matches(question.accept, input.value);
    look(right);
    const result = grade(right, `The answer is <code>${esc(question.accept[0])}</code>.`);
    if (!right) offerOverrule(result, () => look(true));
  });
}

/* ---------- Self-graded recall ---------- */

function askRecall(body, { question, uid, grade }) {
  body.innerHTML = `<div class="recall" role="group" aria-labelledby="${uid}-q">
      <p class="ask-q" id="${uid}-q">${inline(question.q)}</p>
      <label for="${uid}">Your answer, in your own words</label>
      <textarea class="in" id="${uid}" rows="3"></textarea>
      <button type="button" class="btn">Show the answer</button>
      <div class="answer" tabindex="-1" hidden><p>${inline(question.answer)}</p>
        <p id="${uid}-g">Did you have the main point?</p>
        <div class="row" role="group" aria-labelledby="${uid}-g">
          <button type="button" class="opt" data-right="1">Yes, I had it</button>
          <button type="button" class="opt" data-right="">No, I missed it</button></div></div>
    </div>`;
  const answer = $('.answer', body);
  const show = $('.btn', body);
  show.addEventListener('click', () => {
    answer.hidden = false;
    show.hidden = true;
    answer.focus();
  });
  let done = false;
  answer.addEventListener('click', (e) => {
    const picked = e.target.closest('.opt');
    if (!picked || done) return;
    done = true;
    $$('.opt', answer).forEach((x) => x.setAttribute('aria-disabled', 'true'));
    const right = !!picked.dataset.right;
    mark(picked, right, ', your choice');
    grade(right);
  });
}

/* ---------- The quiz at the end of a lesson ---------- */

export const QUIZ_ID = 'check-yourself'; // the section to open to answer the questions

export function lessonQuiz(el, questions, lessonId) {
  el.className = 'quiz';
  el.innerHTML = `<h2 id="${QUIZ_ID}" tabindex="-1">Check yourself</h2>`;
  const results = new Map();
  const end = document.createElement('p');
  end.setAttribute('aria-live', 'polite');
  questions.forEach((question, i) => {
    const slot = document.createElement('div');
    el.append(slot);
    ask(slot, question, `${lessonId}#${i}`, {
      wrongNote: 'It is on your Review page now.',
      onAnswer(right) {
        results.set(i, right);
        if (results.size < questions.length) return;
        const ok = [...results.values()].filter(Boolean).length;
        end.textContent = `${ok} of ${questions.length} right.${
          ok < questions.length ? ' Read those parts again, then rate yourself below.' : ''}`;
      },
    });
  });
  el.append(end);
}
