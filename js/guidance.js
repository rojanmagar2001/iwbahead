// What to do next. Pure functions: pages pass in what is known about each lesson.
//
// A `list` is every lesson of a course in order, each entry { lesson, ...measure() }.

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

const isConfident = (s) => s.rating === 'explain' || s.rating === 'defend';
const hasUnanswered = (s) => s.answered < s.count;
// Started and left open. A reader who rated the lesson as known chose to move on.
const isUnfinished = (s) => hasUnanswered(s) && !isConfident(s);

// Marked fuzzy, but every answer says otherwise. Only a new rating can change that.
const isOutgrown = (s) => s.rating === 'fuzzy' && s.count > 0 && s.ready === s.count;

// Lessons in progress, weakest first: marked fuzzy, then most missed, then least proven.
export function weakest(list) {
  const share = (n, s) => (s.count ? n / s.count : 0);
  return list.filter((s) => s.shown === 'learning').sort((a, b) => (b.rating === 'fuzzy') - (a.rating === 'fuzzy')
    || b.missed - a.missed
    || share(a.ready, a) - share(b.ready, b)
    || share(a.answered, a) - share(b.answered, b));
}

// Why a lesson is on the list of weak ones.
export function weakness(s) {
  const facts = [];
  if (s.rating === 'fuzzy') facts.push('You marked it as still fuzzy.');
  if (s.missed) facts.push(`You missed ${plural(s.missed, 'question')} last time.`);
  if (s.count && !s.answered) facts.push(`Its ${plural(s.count, 'question')} are not answered yet.`);
  else if (hasUnanswered(s)) facts.push(`${s.count - s.answered} of ${plural(s.count, 'question')} not answered yet.`);
  else if (!s.missed) facts.push(`${s.ready} of ${plural(s.count, 'question')} right twice in a row so far.`);
  return facts.join(' ');
}

export const nextNew = (list) => list.find((s) => s.shown === 'new')?.lesson;

// Reads a saved "#/course/lesson/dns/section". It can come from an imported file, so only
// plain ids get through. Returns { id, section } or undefined.
export function readLast(hash, courseId) {
  const [, course, id, section] = /^#\/([\w-]+)\/lesson\/([\w-]+)(?:\/([\w-]+))?$/.exec(hash) ?? [];
  return course === courseId ? { id, section } : undefined;
}

// The one thing to do now: due reviews, then the lesson left open, then a weak lesson, then a
// new one. due: { lessonId: questions due }. last: what readLast() returned.
// Returns { kind, lesson, reason, ... }; `other` is the next new lesson when that is not the advice.
//   review  { due }     lesson is where most of the due questions come from
//   resume  { section } the section reached, if known
//   weak    { answer }  answer: go straight to its questions
//   new
//   answer              only unanswered questions of lessons rated as known are left
//   rate                marked fuzzy, but every question is right by now
//   labs                no lesson: all are skipped and there is nothing to review
//   done                no lesson
export function recommend({ list, due = {}, last }) {
  const fresh = nextNew(list);
  const advise = (kind, lesson, reason, more = {}) => ({
    kind, lesson, reason, ...more, other: fresh === lesson ? undefined : fresh,
  });

  const waiting = list.filter((s) => due[s.lesson.id]);
  if (waiting.length) {
    const total = waiting.reduce((sum, s) => sum + due[s.lesson.id], 0);
    const { lesson } = waiting.reduce((a, b) => (due[b.lesson.id] > due[a.lesson.id] ? b : a));
    const from = waiting.length === 1 ? `from ${lesson.title}` : `most of them from ${lesson.title}`;
    const where = waiting.length > 1 && total === waiting.length ? `from ${waiting.length} lessons` : from;
    return advise('review', lesson, `${total === 1 ? 'It is' : 'They are'} due now, ${where}. Answering just before you forget is what makes it stick.`, { due: total });
  }

  const open = last && list.find((s) => s.lesson.id === last.id);
  const started = open && (last.section || open.state === 'learning');
  if (started && open.shown !== 'skipped' && isUnfinished(open)) {
    const left = open.answered
      ? `You have answered ${open.answered} of its ${open.count} questions.`
      : 'You started it and have not answered its questions yet.';
    return advise('resume', open.lesson, `${left}${last.section ? ' This takes you back to where you stopped.' : ''}`, { section: last.section });
  }

  const weak = weakest(list).find((s) => !isOutgrown(s) && (s.rating === 'fuzzy' || s.missed || isUnfinished(s)));
  if (weak) return advise('weak', weak.lesson, weakness(weak), { answer: weak.rating !== 'fuzzy' });

  if (fresh) {
    const first = list.every((s) => s.shown === 'new');
    return advise('new', fresh, `${first ? 'The first lesson' : 'Nothing else needs you, so take the next new lesson'}. It takes about ${fresh.min} minutes to read.`);
  }

  const unproven = weakest(list).find(hasUnanswered);
  if (unproven) return advise('answer', unproven.lesson, `You rated it as known. ${weakness(unproven)}`);
  const outgrown = list.find((s) => s.shown === 'learning' && isOutgrown(s));
  if (outgrown) return advise('rate', outgrown.lesson, 'You marked it as still fuzzy, but you now get every question right. If it is clear to you, say so.');
  if (list.length && list.every((s) => s.shown === 'skipped' && !s.answered)) {
    return advise('labs', undefined, 'You skipped every lesson, so there is nothing to review. Practise in the labs, or open a skipped lesson below to put it back.');
  }
  return advise('done', undefined, 'No lesson is waiting for you. Your questions come back on the Review page when they are due.');
}

// Extra practice: questions that are not due, from the weakest lessons, least known first.
// cards: { cardId: { box, due } }. toId(lesson) gives "course/lesson". Returns card ids.
export function practiceIds(list, cards, toId, now, { lessons = 3, limit = 10 } = {}) {
  return weakest(list).slice(0, lessons)
    .flatMap((s) => Array.from({ length: s.count }, (_, n) => `${toId(s.lesson)}#${n}`))
    .filter((id) => !(cards[id]?.due <= now))
    .sort((a, b) => (cards[a]?.box ?? -1) - (cards[b]?.box ?? -1))
    .slice(0, limit);
}
