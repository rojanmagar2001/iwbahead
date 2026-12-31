Now you make [your store](guide:build-lsm) survive the loss of a machine. Expect about 1,500 lines for Raft and as many for tests, in five to six weeks. It is the hardest project here.

**Read first:** [Replication](lesson:replication), [Elections](lesson:raft-elections), [The Raft log](lesson:raft-log), [Fault testing](lesson:fault-testing), and the [Raft paper](https://raft.github.io/raft.pdf). Print Figure 2.

## The design decision that saves you

Write Raft as a **pure state machine**. It has no threads, no clock, no sockets and no files:

```rust
pub enum Input {
    Tick,                                    // some time has passed
    Message { from: u64, msg: Vec<u8> },     // from another server
    Propose { command: Vec<u8> },            // from a client
}

#[derive(Default)]
pub struct Output {
    pub persist: Vec<Vec<u8>>,               // 1. write this to disk and sync it
    pub send: Vec<(u64, Vec<u8>)>,           // 2. only then send these
    pub apply: Vec<Vec<u8>>,                 // 3. committed: apply to the store, in order
}

pub trait Raft {
    fn step(&mut self, input: Input) -> Output;
}
```

Around it you put a thin shell that does the real work. The order in `Output` is a requirement: whoever sends before syncing breaks the algorithm.

With this design, the same code runs in the simulator and in production. etcd's Raft library and `raft-rs` from TiKV are built this way as well.

## Stage 1: the simulator

One thread, five servers, one queue of events sorted by simulated time, and one random number generator with a seed. For each message it decides: when does it arrive, does it get lost, does it come twice? In addition there are crashes with loss of memory, and splits of the network.

After **every** event, check:

- at most one leader per term
- if two logs have the same index and term, everything before is the same too
- no server ever applies a different command at the same index than another did

Print the seed when something fails.

**Done when** the simulator runs with an empty `step` that does nothing, and the same seed gives exactly the same run twice.

## Stage 2: elections

Follow Figure 2 literally. Random timeouts come from the simulator's generator.

**Done when** 10,000 seeds pass, and after each split heals, there's a leader again within a few seconds of simulated time.

## Stage 3: the log

`AppendEntries`, the check of the previous entry, moving the commit index. Pay attention to these four, which are wrong in almost every first version:

1. Truncate only when there's a real conflict.
2. Commit only entries of the current term by counting.
3. An answer to an *old* request may arrive late. Use what the request contained, and not the present state, to calculate `match_index`.
4. The election timer is reset by a message from the *current* leader, by *granting* a vote, and by starting an election yourself. Nothing else resets it.

**Done when** commands arrive in the same order everywhere, with 20% of messages lost and constant crashes.

## Stage 4: connect your store

Put it together: Raft's log on disk with your WAL, and `apply` writes to your LSM tree. Save the index of the last applied command **in the same write** as its effect. Otherwise a command is applied twice after a restart.

Clients: a request goes to the leader, and others answer with who that is. Each client has an id and a counter, and the store remembers the last answer for each. Without this, a retry after a timeout executes twice.

**Done when** `INCR` with constant retries and changes of leader counts correctly.

## Stage 5: reads, snapshots, members

- Reads first through the log. Then with ReadIndex, but only after the new leader has committed an entry of its own term. Measure both.
- Snapshots, so that the log doesn't grow without limit, and `InstallSnapshot` for servers that were away for a long time.
- PreVote, so that a returning server doesn't disturb anyone.
- Optional: change the members one at a time.

**Done when** a server that was off for a million commands catches up while the others keep working.

## Stage 6: the gate

1. Record the history of all clients and check it for [linearisability](lesson:fault-testing), with your own checker or with Porcupine.
2. Run 10,000 seeds with crashes, splits, losses, duplicates and slow disks.
3. Plant three bugs: answer before the sync, forget the vote after a restart, read from a leader that has been replaced. Note after how many seeds each one is found.
4. Then the real thing: five processes, `kill -9`, `kill -STOP`, and splits with `iptables`, for an hour.

**Done when** everything passes and all three bugs are found.

## Measure

| Question | How |
|---|---|
| How long is the pause when the leader dies? | time without a successful write |
| What does replication cost? | the same load on one server and on three |
| How much does batching bring? | 1, 8 and 64 clients |

## If you are stuck

The [Students' Guide to Raft](https://thesquareplanet.com/blog/students-guide-to-raft/) collects the mistakes of hundreds of students. Almost certainly yours is among them. Read it after your first failed week, and not before.

## What to write about

How long it took your simulator to find each of the planted bugs, and what a normal test would have said. Along with the store, this is the strongest thing you can show in an interview.
