import { challenges, refs } from './challenges.js';

const KEYS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
export const ROOM = 4; // keys in the memtable before it becomes a file

// An LSM tree with one level. A value of null is a tombstone. files[0] is the newest.
export class Tree {
  constructor() {
    this.memtable = new Map();
    this.files = [];
    this.made = 0;
    this.version = 0;
    this.written = 0; // entries written to files
    this.puts = 0;
    this.deleted = new Set(); // keys whose last change was a deletion
    this.last = null; // the last get
  }
  put(key) { this.set(key, `v${++this.version}`); this.deleted.delete(key); }
  remove(key) { this.set(key, null); this.deleted.add(key); }
  set(key, value) {
    this.puts++;
    this.last = null;
    this.memtable.set(key, value);
    if (this.memtable.size === ROOM) this.flush();
  }
  add(entries) {
    const sorted = new Map([...entries].sort(([a], [b]) => (a < b ? -1 : 1)));
    this.written += sorted.size;
    return { id: ++this.made, entries: sorted };
  }
  flush() {
    if (!this.memtable.size) return;
    this.files.unshift(this.add(this.memtable));
    this.memtable = new Map();
  }
  // Merges all files. No older file is left, so tombstones can go too.
  compact() {
    if (!this.files.length) return;
    this.last = null;
    const merged = new Map(this.files.toReversed().flatMap((f) => [...f.entries]));
    const live = [...merged].filter(([, v]) => v !== null);
    this.files = live.length ? [this.add(live)] : [];
  }
  // With filters, only files that hold the key are read. (Real filters are sometimes wrong.)
  get(key, filters) {
    const read = [];
    let value;
    if (this.memtable.has(key)) value = this.memtable.get(key);
    else {
      for (const f of this.files) {
        if (filters && !f.entries.has(key)) continue;
        read.push(f.id);
        if (f.entries.has(key)) { value = f.entries.get(key); break; }
      }
    }
    this.last = { key, read, value, filters };
    return this.last;
  }
}

export const CHALLENGES = {
  'three-reads': {
    hint: 'A key is found in the first file that has it. So it must be only in the oldest of three.',
    why: 'Each file had to be read until the key turned up. A Bloom filter would have skipped the first two.',
    check(_, t) {
      if (!t.last) return 'Read a key with Get first.';
      if (t.last.filters) return 'Turn the Bloom filters off for this one.';
      if (t.last.read.length < 3) return `That get read ${t.last.read.length} files. It should read at least three.`;
      return t.last.value ? '' : 'Three files were read, but the key was not found.';
    },
  },
  hidden: {
    hint: 'Put a key and get it into a file. Then delete the key, and read it.',
    why: 'The old value is still on the disk. The tombstone is newer, so the search ends there.',
    check(_, t) {
      if (!t.last) return 'Read the deleted key with Get.';
      if (t.last.value !== null) return 'That get did not end at a tombstone.';
      return t.files.some((f) => f.entries.get(t.last.key)) ? '' : 'No file holds an older value of this key any more.';
    },
  },
  gone: {
    hint: 'A tombstone in the memtable cannot be merged. It must be in a file first.',
    why: 'When every older file takes part in the merge, nothing is left that the tombstone would have to hide.',
    check(_, t) {
      const left = [...t.deleted].filter((k) => !t.memtable.has(k) && !t.files.some((f) => f.entries.has(k)));
      if (left.length && t.files.length) return '';
      if (!t.deleted.size) return 'Delete a key first.';
      return t.files.length ? 'A trace of the deleted key is still there, in the memtable or in a file.' : 'Keep at least one other key, so that a file is left.';
    },
  },
  amplify: {
    fields: [{ name: 'n', label: 'Entries written to files', unit: 'entries' }],
    hint: 'Count each file when it is written: two from the memtable, then one from the merge.',
    why: 'Two files of 4, then a merged one of 8. You stored 8 entries and wrote 16, so the write amplification is 2. More merges make it grow.',
    check({ n }) {
      if (n === 16) return '';
      if (n === 8) return 'That is what you stored. The merge writes everything again.';
      if (n === 24) return 'Reading files for the merge is not writing. Count only what is written.';
      return 'Do it in the lab, and look at the line below the files.';
    },
  },
};

export default function (el) {
  let t = new Tree();
  el.innerHTML = `<div class="row"><label>Key <select class="in" data-r="key">${KEYS.map((k) => `<option>${k}</option>`).join('')}</select></label>
      <button type="button" class="btn" data-do="put">Put</button><button type="button" class="btn" data-do="remove">Delete</button>
      <button type="button" class="btn" data-do="get">Get</button></div>
    <div class="row"><button type="button" class="btn quiet" data-do="flush">Flush the memtable</button>
      <button type="button" class="btn quiet" data-do="compact">Compact all files</button>
      <label><input type="checkbox" data-r="filters"> Bloom filters</label></div>
    <p class="big" data-r="status" aria-live="polite"></p>
    <div class="runs" data-r="runs"></div><p class="hint" data-r="cost"></p>`;
  const at = refs(el);
  let said = 'The tree is empty. Put some keys. The memtable becomes a file when it holds four.';
  const run = (title, entries, read) => `<section class="run${read ? ' read' : ''}"><h4>${title}${read ? '<small>read</small>' : ''}</h4>
      <ul>${[...entries].map(([k, v]) => `<li><code>${k}</code> ${v ?? 'deleted'}</li>`).join('') || '<li>empty</li>'}</ul></section>`;
  const draw = () => {
    at('status').textContent = said;
    at('runs').innerHTML = run('Memtable', t.memtable, Boolean(t.last)) + t.files.map((f) => run(`File ${f.id}`, f.entries, t.last?.read.includes(f.id))).join('');
    at('cost').textContent = `You made ${t.puts} changes. ${t.written} entries were written to files.`;
  };
  const DO = {
    put(k) { t.put(k); return `Stored ${k}.${t.memtable.size ? '' : ' The memtable was full, so it became a file.'}`; },
    remove(k) { t.remove(k); return `Stored a tombstone for ${k}.${t.memtable.size ? '' : ' The memtable was full, so it became a file.'}`; },
    get(k) {
      const { read, value } = t.get(k, at('filters').checked);
      const what = value === undefined ? `${k} is nowhere` : value === null ? `${k} was deleted` : `${k} is ${value}`;
      return `${what}. ${read.length === 1 ? '1 file' : `${read.length} files`} read.`;
    },
    flush() { const n = t.memtable.size; t.flush(); return n ? 'The memtable became a file.' : 'The memtable is empty.'; },
    compact() { const n = t.files.length; t.compact(); return n ? `Merged ${n} file${n === 1 ? '' : 's'}. Old versions and tombstones are gone.` : 'There are no files to merge.'; },
  };
  el.addEventListener('click', (e) => {
    const action = e.target.closest('[data-do]')?.dataset.do;
    if (!action) return;
    said = DO[action](at('key').value);
    draw();
  });
  draw();
  return challenges(el, {
    lab: 'lsm',
    specs: CHALLENGES,
    state: () => t,
    onOpen() { t = new Tree(); at('filters').checked = false; said = 'The tree is empty.'; draw(); },
  }).stop;
}
