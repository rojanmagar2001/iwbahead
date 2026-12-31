import { challenges, hiddenNote, refs } from './challenges.js';

const SIDE = 16; // the table is 16 by 16
const LINE = 8; // values in one cache line
export const HIT_NS = 1;
export const MISS_NS = 100;

const ORDERS = {
  row: 'by row',
  column: 'by column',
  strips: 'by column, in strips of rows',
  random: 'in random order',
};

// The cells in the order a loop visits them. height: the rows in one strip.
export function visits(order, height = SIDE) {
  const all = [...Array(SIDE * SIDE).keys()];
  if (order === 'row') return all;
  if (order === 'random') {
    let x = 12345;
    for (let i = all.length - 1; i > 0; i--) {
      x = (x * 1103515245 + 12345) % 2147483648;
      const j = Math.floor((x / 2147483648) * (i + 1));
      [all[i], all[j]] = [all[j], all[i]];
    }
    return all;
  }
  const strip = order === 'column' ? SIDE : height;
  const out = [];
  for (let top = 0; top < SIDE; top += strip) {
    for (let c = 0; c < SIDE; c++) {
      for (let r = top; r < top + strip; r++) out.push(r * SIDE + c);
    }
  }
  return out;
}

// A cache that holds `lines` lines and throws out the one unused for longest.
// Returns { missed, misses }: missed[cell] is true if that visit had to go to memory.
export function walk(cells, lines) {
  const cache = [];
  const missed = Array(cells.length).fill(false);
  for (const cell of cells) {
    const line = Math.floor(cell / LINE);
    const at = cache.indexOf(line);
    if (at >= 0) cache.splice(at, 1);
    else {
      missed[cell] = true;
      if (cache.length === lines) cache.shift();
    }
    cache.push(line);
  }
  return { missed, misses: missed.filter(Boolean).length };
}
export const missesOf = (s) => walk(visits(s.order, s.height), s.lines).misses;
export const time = (misses) => misses * MISS_NS + (SIDE * SIDE - misses) * HIT_NS;

const FEWEST = (SIDE * SIDE) / LINE;
export const CHALLENGES = {
  'by-row': {
    hides: true,
    fields: [{ name: 'n', label: 'Misses', unit: 'misses' }],
    hint: 'One miss brings a whole line. How many lines does the table have?',
    why: 'The table has 256 values and a line holds 8, so 32 lines. Each is loaded once.',
    check({ n }) {
      if (n === FEWEST) return '';
      if (n === SIDE * SIDE) return 'That would be a miss for every value. A miss also brings the seven values after it.';
      if (n === SIDE) return 'One miss for each row would be enough if a line held 16 values. It holds 8.';
      return 'Count the lines in the table: all the values, divided by the values in one line.';
    },
  },
  'column-fits': {
    hint: 'One column touches a different line in each row. All of those lines must still be there for the next column.',
    why: 'A column touches 16 lines. With room for 16, they are still there for the next seven columns. With 8, each is thrown out just before it is needed.',
    check(_, s) {
      if (s.order !== 'column') return 'Choose the order "by column" first.';
      if (missesOf(s) > FEWEST) return 'There are still more misses than by row.';
      return s.lines > SIDE ? 'That works, but a smaller cache would do.' : '';
    },
  },
  strips: {
    hint: 'If the cache has room for 4 lines, how many rows can you go down before you should move to the next column?',
    why: 'A strip of 4 rows touches 4 lines at a time, and they fit. Matrix libraries use this trick, called blocking or tiling.',
    check(_, s) {
      if (s.lines !== 4) return 'Set the cache to 4 lines.';
      if (s.order !== 'strips') return 'Choose the order with strips.';
      if (missesOf(s) > FEWEST) return 'The strip is too high for this cache.';
      return '';
    },
  },
  total: {
    hides: true,
    fields: [{ name: 'n', label: 'Total time', unit: 'ns' }],
    hint: 'There are 256 visits. 32 of them are misses, and the others are hits.',
    why: '32 misses cost 3,200 ns, and 224 hits cost 224 ns. An eighth of the visits takes over 90% of the time.',
    check({ n }) {
      if (n === time(FEWEST)) return '';
      if (n === FEWEST * MISS_NS) return 'Those are only the misses. The hits take time as well.';
      if (n === FEWEST * MISS_NS + 256) return 'Close. A visit is either a hit or a miss, so there are not 256 hits.';
      return 'Multiply the misses by 100 ns and the hits by 1 ns, then add them.';
    },
  },
};

export default function (el) {
  const start = { order: 'column', lines: 8, height: 4 };
  let s = { ...start };
  const option = (value, text) => `<option value="${value}">${text}</option>`;
  el.innerHTML = `<div class="row">
      <label>Read the table <select class="in" data-r="order">${Object.entries(ORDERS).map(([k, v]) => option(k, v)).join('')}</select></label>
      <label>Cache <select class="in" data-r="lines">${[2, 4, 8, 16, 32].map((n) => option(n, `${n} lines`)).join('')}</select></label>
      <label data-r="strip">Strip height <select class="in" data-r="height">${[2, 4, 8].map((n) => option(n, `${n} rows`)).join('')}</select></label></div>
    <p>The table has 16 rows of 16 values. A cache line holds 8 of them, so each row is two lines. A cell
      with a dot went to memory. A plain cell was in the cache already.</p>
    <div data-result><div class="cells" data-r="cells" role="img"></div>
      <p class="big" data-r="status" aria-live="polite"></p>
      <p class="hint">Assuming ${HIT_NS} ns for a hit and ${MISS_NS} ns for a miss.</p></div>${hiddenNote}`;
  const at = refs(el);
  const draw = () => {
    for (const k of ['order', 'lines', 'height']) at(k).value = s[k];
    at('strip').hidden = s.order !== 'strips';
    const { missed, misses } = walk(visits(s.order, s.height), s.lines);
    at('cells').innerHTML = missed.map((m) => `<i${m ? ' class="miss"' : ''}></i>`).join('');
    const text = `${misses} misses and ${missed.length - misses} hits: about ${time(misses).toLocaleString('en')} ns.`;
    at('cells').setAttribute('aria-label', `The table, ${ORDERS[s.order]}. ${text}`);
    at('status').textContent = text;
  };
  for (const k of ['order', 'lines', 'height']) {
    at(k).addEventListener('change', (e) => {
      s[k] = k === 'order' ? e.target.value : Number(e.target.value);
      draw();
    });
  }
  draw();
  return challenges(el, {
    lab: 'cache-walk', specs: CHALLENGES, state: () => s, onOpen: () => { s = { ...start }; draw(); },
  }).stop;
}
