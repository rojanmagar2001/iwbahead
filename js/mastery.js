// How well a lesson is known, judged by answers first and self-rating second.

export const MASTERY = ['new', 'learning', 'solid', 'strong'];

// cards: what store.lessonCards(id) returns. questionCount: how many questions the lesson has.
// rating: 'fuzzy', 'explain', 'defend' or undefined.
export function mastery(cards, questionCount, rating) {
  const live = cards.filter((c) => c.n < questionCount); // skip cards whose question is gone
  if (!live.length && !rating) return 'new';
  if (rating === 'fuzzy' || !questionCount || live.length < questionCount) return 'learning';
  const lowest = Math.min(...live.map((c) => c.box));
  if (lowest >= 4) return 'strong';
  return lowest >= 2 ? 'solid' : 'learning';
}
