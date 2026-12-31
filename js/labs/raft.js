import { challenges, refs } from './challenges.js';

const SIZE = 5;
const MAJORITY = 3;

// Raft without timers: the reader decides whose timer runs out. Messages between servers on the
// same side of the network arrive at once. Entries are { term, id }.
export class Raft {
  constructor() {
    this.servers = [...Array(SIZE).keys()].map((i) => ({
      i, side: 0, role: 'follower', term: 0, votedFor: null, log: [], commit: 0, acks: [],
    }));
    this.made = 0;
    this.spread = new Set(); // ids that were once on a majority
    this.said = 'All five servers can reach each other. Nobody leads. Let a timer run out.';
    this.outdated = false; // the last candidate reached a majority but lost through its old log
  }
  reach(s) { return this.servers.filter((o) => o !== s && o.side === s.side); }
  leaders() { return this.servers.filter((s) => s.role === 'leader'); }
  // Everyone follows a higher term.
  see(s, term) {
    if (term > s.term) Object.assign(s, { term, votedFor: null, role: 'follower' });
  }

  timeout(i) {
    const c = this.servers[i];
    this.outdated = false;
    Object.assign(c, { term: c.term + 1, role: 'candidate', votedFor: i });
    const lastTerm = (s) => s.log.at(-1)?.term ?? 0;
    const fresh = (s) => lastTerm(c) > lastTerm(s) || (lastTerm(c) === lastTerm(s) && c.log.length >= s.log.length);
    const near = this.reach(c);
    const { term } = c;
    let votes = 1;
    let old = 0;
    for (const s of near) {
      this.see(s, term);
      if (s.term > term) { this.see(c, s.term); continue; }
      if (!fresh(s)) { old++; continue; }
      if (s.votedFor === null || s.votedFor === i) { s.votedFor = i; votes++; }
    }
    const name = `Server ${i + 1}`;
    if (c.role !== 'candidate') {
      this.said = `${name} asked for votes in term ${term}, but others are already in term ${c.term}. It gives up.`;
    } else if (votes >= MAJORITY) {
      c.role = 'leader';
      c.acks = Array(SIZE).fill(0);
      this.said = `${name} has ${votes} of 5 votes and leads in term ${term}. `;
      this.beat(i, true);
    } else {
      this.outdated = near.length + 1 >= MAJORITY && old > 0;
      const why = near.length + 1 < MAJORITY ? 'It cannot reach a majority.' : `${old} refused because its log is out of date.`;
      this.said = `${name} has ${votes} of 5 votes in term ${term}, and needs 3. ${why}`;
    }
  }

  write(i) {
    const l = this.servers[i];
    if (l.role !== 'leader') return;
    l.log.push({ term: l.term, id: ++this.made });
    const before = l.commit;
    this.said = '';
    this.beat(i, true);
    if (l.role !== 'leader') return;
    this.said = l.commit > before ? `Server ${i + 1} stored the write on a majority. It is committed.`
      : `Server ${i + 1} stored the write, but not on a majority. It is not committed, and the client gets no answer.`;
  }

  // The leader sends its log to everyone it can reach.
  beat(i, quiet = false) {
    const l = this.servers[i];
    if (l.role !== 'leader') return;
    const near = this.reach(l);
    const ahead = near.find((s) => s.term > l.term);
    if (ahead) {
      this.see(l, ahead.term);
      this.said = `Server ${i + 1} learns of term ${ahead.term} and steps down.`;
      return;
    }
    for (const s of near) {
      this.see(s, l.term);
      s.role = 'follower';
      const same = l.log.findIndex((e, k) => s.log[k]?.id !== e.id);
      // Keep what agrees, and replace the rest only at a gap or a real conflict.
      if (same >= 0) s.log = [...s.log.slice(0, same), ...l.log.slice(same)];
    }
    // How far each server has confirmed this leader's log. It cannot know about other copies.
    [l, ...near].forEach((s) => { l.acks[s.i] = l.log.length; });
    for (const e of l.log) {
      if (this.holders(e.id) >= MAJORITY) this.spread.add(e.id);
    }
    // Only an entry of the leader's own term counts. It takes the earlier ones with it.
    const onMajority = (n) => l.acks.filter((a) => a >= n).length >= MAJORITY;
    const stored = l.log.findLastIndex((e, k) => e.term === l.term && onMajority(k + 1)) + 1;
    l.commit = Math.max(l.commit, stored);
    near.forEach((s) => { s.commit = Math.max(s.commit, Math.min(l.commit, s.log.length)); });
    if (!quiet) this.said = `Server ${i + 1} sent its log to ${near.length} ${near.length === 1 ? 'server' : 'servers'}.`;
  }
  holders(id) { return this.servers.filter((s) => s.log.some((e) => e.id === id)).length; }

  move(i) {
    const s = this.servers[i];
    s.side = 1 - s.side;
    const n = this.reach(s).length;
    this.said = `Server ${i + 1} is now on side ${s.side ? 'B' : 'A'}, with ${n} ${n === 1 ? 'other' : 'others'}.`;
  }
  // An entry that was on a majority and is now nowhere.
  vanished() { return [...this.spread].some((id) => !this.holders(id)); }
}

export const CHALLENGES = {
  'two-leaders': {
    hint: 'Elect a leader, move it to side B, then let a timer run out on side A.',
    why: 'They lead in different terms. The old one cannot commit anything, and steps down as soon as it hears of the higher term.',
    check: (_, r) => (r.leaders().length > 1 ? '' : r.leaders().length ? 'There is only one leader. The old one must not hear of the new election.' : 'There is no leader yet.'),
  },
  uncommitted: {
    hint: 'A leader that can reach only one other server still accepts writes.',
    why: 'The leader may not answer the client. If it did, the write could vanish later, although the client was told that it is safe.',
    check: (_, r) => (r.leaders().some((l) => l.log.length > l.commit) ? '' : 'No leader has an entry that is not committed.'),
  },
  refused: {
    hint: 'Let one server miss a write. Then bring it back and let its timer run out before the leader sends anything.',
    why: 'Every majority contains a server with the committed entry, and that one refuses. So whoever wins has all committed entries.',
    check: (_, r) => (r.outdated ? '' : 'The last election was not lost because of an outdated log.'),
  },
  overwritten: {
    hint: 'Follow the story in the lesson "Raft: agreeing on a log". Servers 1 and 2 get the first entry alone. Then server 5 wins, and writes an entry that nobody else gets.',
    why: 'The entry was on a majority, but it came from an earlier term, so it was never committed. This is why a leader counts only entries of its own term.',
    check: (_, r) => (r.vanished() ? '' : r.spread.size ? 'An entry is on a majority. Now a server with a newer last term has to win and replace it.' : 'No entry has been on a majority yet.'),
  },
};

export default function (el) {
  let r = new Raft();
  el.innerHTML = `<p>Five servers. A cable can break between side A and side B. Messages on the same side arrive at once.</p>
    <p class="big" data-r="status" aria-live="polite"></p>
    <div class="raft" data-r="servers"></div>
    <div class="row"><button type="button" class="btn quiet" data-r="reset">Start again</button></div>
    <p class="hint">Each box in a log is one entry with its term. A solid box is committed, as far as that server knows.</p>`;
  const at = refs(el);
  const act = (s, name, text) => `<button type="button" class="btn quiet" data-act="${name}" data-i="${s.i}" aria-label="${text}, server ${s.i + 1}">${text}</button>`;
  const server = (s) => `<section class="peer ${s.role}"><h4>Server ${s.i + 1}<small>side ${s.side ? 'B' : 'A'}</small></h4>
      <p><strong>${s.role[0].toUpperCase()}${s.role.slice(1)}</strong>, term ${s.term}</p>
      <ol class="entries" aria-label="Log">${s.log.map((e, k) => `<li class="${k < s.commit ? 'kept' : ''}">${e.term}<span class="sr">${k < s.commit ? ', committed' : ', not committed'}</span></li>`).join('') || '<li class="none">empty</li>'}</ol>
      ${s.role === 'leader' ? act(s, 'write', 'Client writes') + act(s, 'beat', 'Send log') : act(s, 'timeout', 'Timer runs out')}
      ${act(s, 'move', 'Change side')}</section>`;
  const draw = () => {
    const { act: a, i } = document.activeElement.dataset;
    const inside = at('servers').contains(document.activeElement);
    at('status').textContent = r.said;
    at('servers').innerHTML = r.servers.map(server).join('');
    // A role change swaps the buttons, so stay on the same server at least.
    if (inside) (el.querySelector(`[data-act="${a}"][data-i="${i}"]`) ?? el.querySelector(`[data-i="${i}"]`)).focus();
  };
  at('servers').addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    r[b.dataset.act](Number(b.dataset.i));
    draw();
  });
  at('reset').addEventListener('click', () => { r = new Raft(); draw(); });
  draw();
  return challenges(el, { lab: 'raft', specs: CHALLENGES, state: () => r, onOpen: () => { r = new Raft(); draw(); } }).stop;
}
