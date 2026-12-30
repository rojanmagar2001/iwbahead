// How well a lesson is known, judged by answers first and self-rating second.

export const MASTERY = ['new', 'learning', 'solid', 'strong'];

// What a page may show for a lesson, best first. "skipped" is the reader's choice, not mastery.
export const NAMES = {
  strong: 'Strong', solid: 'Solid', learning: 'Learning', skipped: 'Skipped', new: 'New',
};

const SOLID = 2; // boxes a card must reach
const STRONG = 4;

// cards: what store.lessonCards(id) returns. questionCount: how many questions the lesson has.
// rating: 'fuzzy', 'explain', 'defend' or undefined.
export function mastery(cards, questionCount, rating) {
  const live = cards.filter((c) => c.n < questionCount); // skip cards whose question is gone
  if (!live.length && !rating) return 'new';
  if (rating === 'fuzzy' || !questionCount || live.length < questionCount) return 'learning';
  const lowest = Math.min(...live.map((c) => c.box));
  if (lowest >= STRONG) return 'strong';
  return lowest >= SOLID ? 'solid' : 'learning';
}

// Everything the pages say about one lesson:
//   state     its mastery
//   shown     its mastery, or 'skipped' when the reader skipped it before earning solid
//   answered, missed, ready   cards answered, in box 0, and far enough along to be solid
export function measure({ cards, count, rating, skipped }) {
  const state = mastery(cards, count, rating);
  const live = cards.filter((c) => c.n < count);
  const earned = state === 'solid' || state === 'strong';
  return {
    state,
    shown: skipped && !earned ? 'skipped' : state,
    rating,
    count,
    answered: live.length,
    missed: live.filter((c) => c.box === 0).length,
    ready: live.filter((c) => c.box >= SOLID).length,
  };
}

// "2 strong, 12 solid, 5 learning". New lessons are left out, so this can be empty.
export function tally(list) {
  return Object.keys(NAMES).filter((k) => k !== 'new')
    .map((k) => [list.filter((s) => s.shown === k).length, k])
    .filter(([n]) => n).map(([n, k]) => `${n} ${k}`).join(', ');
}

// What the state means and what would raise it, in one or two sentences.
export function explain({ state, rating, count, answered, ready }) {
  if (state === 'strong') return 'You got every question right at least four times in a row, spread over days.';
  if (state === 'solid') {
    return 'You got every question right at least twice in a row, on different days. Keep reviewing and it becomes strong.';
  }
  const missing = answered < count;
  const progress = missing
    ? `You have answered ${answered} of its ${count} questions.`
    : `${ready} of its ${count} questions ${ready === 1 ? 'has' : 'have'} been right twice in a row, on different days.`;
  if (state === 'new') return `Answer its ${count} questions to start.`;
  if (rating === 'fuzzy') {
    return `${progress} You marked it as still fuzzy, which keeps it at learning until you change your rating.`;
  }
  if (missing) return `${progress} It becomes solid when you get all of them right twice in a row, on different days.`;
  return `${progress} When all of them have, it is solid. They come back on your Review page.`;
}
