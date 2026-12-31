// A stand-in for the browser's localStorage. Import it before js/store.js.
export const saved = new Map();
let room = Infinity; // characters that fit
export const limitTo = (characters) => { room = characters; };

globalThis.localStorage = {
  getItem: (k) => (saved.has(k) ? saved.get(k) : null),
  setItem(k, v) {
    const others = [...saved].filter(([id]) => id !== k).reduce((sum, [, x]) => sum + x.length, 0);
    if (others + v.length > room) throw new Error('QuotaExceededError');
    saved.set(k, v);
  },
};

export const put = (key, value) => saved.set(`iwb:${key}`, JSON.stringify(value));
export function reset() {
  saved.clear();
  room = Infinity;
}
