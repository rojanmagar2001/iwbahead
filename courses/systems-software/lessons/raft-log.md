:::predict
A leader has stored an entry on three of five servers, so on a majority. Is it safe to tell the client that it's committed?
---
Usually, but not always. If the entry is from an **earlier term**, a later leader can still overwrite it, majority or not. This is the subtlest rule in Raft. It has a figure of its own in the paper, and this lesson explains it.
:::

## Copying the log

Each entry has a position (*index*), the *term* in which a leader created it, and a command. Clients send commands to the leader. It appends the entry to its own log, then sends it to all followers with `AppendEntries`.

Every message also names the entry **just before** the new ones, by index and term. The follower accepts only if it has exactly that one. Otherwise it refuses, and the leader tries again from one position earlier.

This small check guarantees something big, the *log matching property*: if two logs have an entry with the same index and term, then **all entries before it are the same as well**.

```rust
#[derive(Clone, Debug, PartialEq)]
struct Entry { term: u64, cmd: &'static str }

/// Handles AppendEntries for a log whose first entry has index 1.
/// Returns false if the entry before the new ones is missing or different.
fn append(log: &mut Vec<Entry>, prev_index: usize, prev_term: u64, new: &[Entry]) -> bool {
    if prev_index > 0 && log.get(prev_index - 1).map(|e| e.term) != Some(prev_term) {
        return false;
    }
    for (i, entry) in new.iter().enumerate() {
        let at = prev_index + i;
        match log.get(at) {
            Some(have) if have.term == entry.term => {} // we have it already: do nothing
            Some(_) => { log.truncate(at); log.push(entry.clone()); } // conflict: ours is wrong
            None => log.push(entry.clone()),
        }
    }
    true
}

fn main() {
    let e = |term, cmd| Entry { term, cmd };
    let mut log = vec![e(1, "a"), e(1, "b"), e(2, "x")]; // "x" came from a leader that failed
    assert!(!append(&mut log, 4, 3, &[e(3, "d")]));      // a gap: refuse
    assert!(append(&mut log, 2, 1, &[e(3, "c")]));       // replaces "x"
    assert_eq!(log, [e(1, "a"), e(1, "b"), e(3, "c")]);
    // An old message arrives late. It must not cut off what came after it:
    assert!(append(&mut log, 0, 0, &[e(1, "a")]));
    assert_eq!(log.len(), 3);
}
```

The last assertion guards against a famous mistake: truncating always, not only when there is a conflict. Messages can arrive late. An old, short one would then delete entries that the leader already counts as stored.

## Commit

An entry is **committed** when the leader *that created it* has stored it on a majority. From then on it can never be lost. (Entries from earlier terms need more care, as you'll see below.) The leader tracks how far each follower has got, and moves its `commit_index` forward. It tells followers in the next message, and each server *applies* committed entries to its own state machine, in order.

The follower syncs its log **before** saying yes. The leader counts that as "stored".

## The rule about earlier terms

> A leader commits by counting copies only for entries of **its own term**. Earlier entries are committed along with them.

Why? Follow this story with servers S1 to S5:

1. S1 leads in term 2. It stores entry *A* on S1 and S2, then crashes.
2. S5 wins term 3 with the votes of S3 and S4, who don't have *A*. It writes *B* to its own log, then crashes.
3. S1 returns, wins term 4, and copies the old *A* to S3. Now *A* is on **three of five**.
4. If S1 crashes now, S5 can win again: its last entry has term 3, which beats term 2 on S2 and S3, and S4 never received *A*. It overwrites *A* with *B*.

So *A* was on a majority and still vanished. If S1 had told a client "committed" in step 3, that would have been a lie.

The remedy: S1 first stores one entry **of term 4** on a majority. Then S5 can't win any more, because its last term of 3 is lower than 4. With that entry, everything before it is safe. For this reason, new leaders usually append an empty entry immediately.

:::widget raft

## Reading

If the leader simply answers reads from its own state, it might have been replaced without noticing, and return old data. That breaks [linearisability](lesson:fault-testing). Three ways out:

| Way | Cost |
|---|---|
| Send the read through the log | a full write for each read |
| **ReadIndex:** once an entry of your own term is committed, note the commit index, confirm leadership with one round of heartbeats, answer when applied up to there | one round trip, shared by many reads |
| **Lease:** as long as a majority confirmed recently, nobody else can be leader | none, but relies on clocks not drifting too far |

Start with the first. It is slow and correct. Then build ReadIndex.

## Snapshots

The log can't grow forever. Each server saves its state machine now and then, together with the index and term of the last entry in it, and deletes the log up to there. A follower that needs an entry which no longer exists gets the snapshot with `InstallSnapshot`.

In your project, this fits well: the [LSM store](guide:build-lsm) already writes unchangeable files, and a snapshot is a list of them.

## Changing the members

You can't just give all servers a new configuration at once. During the change, the old and the new group could each have a majority of their own, and so two leaders. The simple method: add or remove **one server at a time**. The majorities of the old and new group then always overlap. A bug in the original description was found in 2015: the leader must have committed an entry of its own term before it starts a change.

:::myth
Raft makes the database faster, because five servers share the work.
---
Every write goes through one leader, to all servers, and to a majority of disks. It's slower than a single machine. You gain survival, not speed. To scale, databases split the data into many ranges, each with a small Raft group of its own.
:::

:::debate one Raft group or thousands?
**One:** simple, and a transaction can touch any key. Limited to what one leader can do.

**Many:** TiKV and CockroachDB split data into ranges of tens to hundreds of megabytes, each with its own group. It scales, but transactions across ranges need another protocol, and ten thousand groups send a lot of heartbeats.

Build one. Then read how TiKV combines the heartbeats of many.
:::

:::try Replicate for real
1. Extend your simulator with logs. After every step, check: no committed entry ever changes, on any server.
2. Let the simulator find the story with S1 to S5. Remove the rule about terms, and count how many seeds fail.
3. When a follower refuses, let it send the term and first index of the conflict, so that the leader can skip a whole term.
4. Take a snapshot every 1000 entries, and let a server that was away for a long time catch up.
5. Do the [MIT 6.5840 labs](https://pdos.csail.mit.edu/6.824/) in Go, or at least port their tests.
:::

:::quiz
? Why does AppendEntries name the entry before the new ones?
- To tell the follower where to apply from
+ To make sure both logs agree up to that point
- To let the follower skip the new entries
> By induction, all earlier entries match as well.
? A follower gets an old, delayed AppendEntries whose entries it already has. What must it do?
+ Accept it, and keep the entries that follow
- Refuse it, because the entries are not new
- Cut its log after the last entry in it
> Truncate only at a real conflict: same index, different term.
? An entry from term 2 is on a majority, and the leader is in term 4. Is it committed?
- Yes, since a majority has stored it
- Yes, once those servers have synced it
+ Not until an entry of term 4 is on a majority
> Until then, a server with a last entry from term 3 could win and overwrite it.
? What is the method called in which a leader notes its commit index and confirms its leadership before answering a read?
= ReadIndex
= read index
> One round of heartbeats can serve all the reads that arrived in the meantime.
? Why can a leader not answer reads straight from its own state?
~ It may have been replaced without knowing, for example after a pause or a network split. The new leader may have committed newer writes, so the answer would be outdated and the system would no longer be linearisable.
> With a lease it can, as long as you trust the clocks.
:::
