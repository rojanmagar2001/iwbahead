:::predict
Five servers have no leader. All could stand for election at once, and each would vote for itself. How do you get exactly one winner without someone to coordinate?
---
With randomness and one rule. Each waits a *random* time before it stands, so that usually one is first. And each server votes only once per term, so two can never both get a majority.
:::

## What Raft is

Raft keeps a [replicated log](lesson:replication) identical on several servers. It was designed to be understood, and it's used in etcd, CockroachDB, TiKV and Consul. It has two halves: choosing a leader, which is this lesson, and [replicating the log](lesson:raft-log), which is the next.

Keep [the paper](https://raft.github.io/raft.pdf) next to you. **Figure 2** on page 4 is the whole algorithm on one page. When you implement it, follow it literally. Each phrase that seems to be unimportant is there because of a bug.

## Terms

Time is divided into **terms**, numbered 1, 2, 3 and so on. Each term has at most one leader, and maybe none. The term acts as a clock: it is in every message, and one rule applies everywhere:

> If you see a higher term than yours, take it over and become a follower.
> If you see a lower one, refuse the message and send back your term.

This is the [fencing number](lesson:replication). An old leader that comes back from a pause learns from the first answer that its time is over.

## Three roles

```text
            silence for a random timeout            majority of votes
 FOLLOWER ───────────────────────────────▶ CANDIDATE ─────────────────▶ LEADER
    ▲                                       │  ▲  │                       │
    │            sees a leader or           │  └──┘ no result: new term   │
    ├───────────── a higher term ───────────┘                             │
    └───────────────────────── sees a higher term ────────────────────────┘
```

- A **follower** answers requests. If it hears nothing from a leader for its election timeout, it becomes a candidate.
- A **candidate** raises its term, votes for itself, and asks all others for their vote.
- A **leader** sends heartbeats at a short interval, so that nobody else stands.

## Who gets a vote

A server gives its vote if **all** of these are true:

1. The candidate's term is not lower than its own.
2. It hasn't voted for someone else in this term.
3. The candidate's log is **at least as up to date** as its own.

The third rule keeps committed data safe. "Up to date" means: compare the term of the last entry, and the higher wins. If they're equal, the longer log wins.

```rust
#[derive(Default)]
struct Server { term: u64, voted_for: Option<u32>, log: Vec<u64> } // log: the term of each entry

impl Server {
    fn last(&self) -> (u64, usize) { (self.log.last().copied().unwrap_or(0), self.log.len()) }

    /// Returns our term and whether the candidate gets the vote.
    fn request_vote(&mut self, term: u64, candidate: u32, last: (u64, usize)) -> (u64, bool) {
        if term > self.term {
            self.term = term;       // a new term: we have not voted in it yet
            self.voted_for = None;  // (a leader or candidate also becomes a follower)
        }
        let free = self.voted_for.is_none_or(|v| v == candidate);
        let yes = term == self.term && free && last >= self.last(); // compares the term first
        if yes { self.voted_for = Some(candidate); }
        // Before answering: save term and voted_for, and fsync.
        (self.term, yes)
    }
}

fn main() {
    let mut s = Server { term: 3, voted_for: None, log: vec![1, 1, 3] };
    assert_eq!(s.request_vote(2, 1, (9, 9)), (3, false)); // from an old term
    assert_eq!(s.request_vote(4, 1, (2, 50)), (4, false)); // long log, but an older last term
    assert_eq!(s.request_vote(4, 2, (3, 3)), (4, true));
    assert_eq!(s.request_vote(4, 5, (3, 9)), (4, false)); // only one vote for each term
    assert_eq!(s.request_vote(4, 2, (3, 3)), (4, true));  // the same one asks again: same answer
}
```

Rust compares tuples from left to right, which happens to be exactly the rule.

## What must be on disk

`term` and `voted_for` must be saved and [synced](lesson:fsync) **before answering**. Otherwise: a server votes for A, crashes, restarts without memory of it, and votes for B in the same term. Now two leaders are possible, and the whole algorithm is worthless.

This is the most common way in which home-made Raft is wrong, and no test without crashes will reveal it.

## Timeouts

The election timeout is chosen at random *each time* from a range, such as 150 to 300 ms. If two candidates split the vote, both draw again, and probably one is first.

Three times must be clearly separated:

> time for a message ≪ election timeout ≪ time between failures

Heartbeats need to be several times more frequent than the timeout. A sync that takes 200 ms at the [p99](lesson:tail-latency) can cause elections for no reason. It's a popular mystery in production: "etcd loses its leader when the disk is busy".

:::widget raft

## The server that was away

A server cut off from the others keeps timing out, and raises its term every time. When it returns with term 57, everybody has to accept that term, and the healthy leader steps down. Then there's an election, for nothing.

The remedy is **PreVote**: before raising its term, a server asks "would you vote for me?". Those who hear from a leader say no. It's in Ongaro's dissertation, and every serious implementation has it.

:::myth
There is never more than one leader.
---
There is never more than one **per term**. An old leader that hasn't noticed can exist beside a new one for a while. It can't commit anything, since it has no majority. But it could answer *reads* with old data, unless you prevent that. The [next lesson](lesson:raft-log) shows how.
:::

:::debate Raft or Paxos?
**Raft:** a complete recipe including leader, log and membership. There are many implementations to compare with, and tests to borrow.

**Paxos:** older and more general. Variants do without a fixed leader or combine smaller quorums, and some large systems profit from it.

To learn, and for nearly every product: Raft. Read "Paxos Made Simple" afterwards. It will seem familiar.
:::

:::try Elect a leader
1. In the lab above, cut a leader off from all others. Predict the terms before you continue.
2. Write the state machine as a **pure function**: state and event go in, a new state and messages come out. No threads, no clock, no network.
3. Write a simulator that delivers messages in random order, drops some, and moves a fake clock. Seed it, so that a failure can be repeated.
4. Check after every step: at most one leader per term.
5. Run ten thousand seeds. Then remove the line that saves `voted_for`, and confirm that your test finds it.
:::

:::quiz
? What makes it impossible for two leaders to win in one term?
- The random timeouts, which never coincide
+ One vote per server, and a majority to win
- The heartbeat, which stops other candidates
> Timeouts only make elections quick. Safety comes from counting votes.
? A candidate has a longer log, but its last entry has a lower term than the voter's. What happens?
- It gets the vote, as its log is longer
- It gets the vote if it asks a second time
+ It is refused, as the last term counts first
> A long log can consist of entries that were never committed.
? Why must a server sync its vote before it answers?
+ After a restart it could vote again in that term
- The candidate reads the vote from its disk
- The leader needs it to replay the election
> Two votes in one term can lead to two leaders.
? A server sees a message with a higher term than its own. Which role does it take on?
= follower
= Follower
> It also adopts the term, and has not voted in it yet.
? A server returns after an hour of isolation, and the healthy leader loses its position. Why, and what prevents it?
~ While isolated, it kept starting elections and raised its term each time. Its higher term forces the leader to step down. PreVote prevents this: a server first asks whether it could win, and raises its term only if a majority says yes.
> The new election is safe, but clients notice the pause.
:::
