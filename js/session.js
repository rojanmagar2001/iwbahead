// The order of a review session. A card answered wrong goes to the back of the line and
// returns until it is answered right.
export function createSession(items) {
  const line = [...items];
  const missed = new Set();
  return {
    total: items.length,
    get current() { return line[0]; },
    get missed() { return missed.size; },
    get left() { return line.length; },
    // Call once per showing, with the final result. Returns the next item, if any.
    next(right) {
      const item = line.shift();
      if (!right) {
        missed.add(item);
        line.push(item);
      }
      return line[0];
    },
  };
}

export const LIMIT = 20; // questions in one session

// The cards for the next session: the ones that have waited longest.
export const longestDue = (ids, cards, limit = LIMIT) => [...ids]
  .sort((a, b) => cards[a].due - cards[b].due).slice(0, limit);

export const shuffle = (list) => list.map((x) => [Math.random(), x])
  .sort((a, b) => a[0] - b[0]).map(([, x]) => x);
