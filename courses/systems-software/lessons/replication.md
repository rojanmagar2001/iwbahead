:::predict
Server A sends a write to server B and gets no answer. Did B do it?
---
You can't know. The request may have been lost, B may have crashed before or after, or only the answer was lost. No amount of waiting settles it. All of distributed systems follows from this one uncertainty.
:::

## Why keep copies

There are three reasons, and they pull in different directions: to survive the loss of a machine, to serve more reads, and to be near the users. The hard part is not the copying. It is agreeing on *what the data is* while machines and networks fail.

What you must be prepared for:

- Messages are lost, delayed, duplicated and reordered.
- A machine can be **slow** in a way that looks exactly like dead.
- A machine can come back after a minute, and believe that no time has passed.
- Clocks differ, and they jump.

## Leader and followers

The usual design: one server, the *leader*, accepts all writes, puts them in a [log](lesson:wal), and sends the log to the *followers*. All apply the same changes in the same order, so all reach the same state. This is a **replicated state machine**. It works only if applying is deterministic: `now()` and `random()` must be evaluated once, by the leader.

When does the leader tell the client "done"?

| | Answer after | If the leader dies |
|---|---|---|
| Asynchronous | its own disk | the last writes may be lost |
| Synchronous | all followers | nothing is lost, but one slow follower stops everything |
| Quorum | a **majority** | nothing is lost, and a minority may fail |

## Why a majority?

Because **any two majorities overlap**. With five servers, a write stored on three and a vote by three have at least one server in common. Whoever becomes leader next has asked a server that knows the write.

| Servers | Majority | Failures survived |
|---|---|---|
| 3 | 2 | 1 |
| 4 | 3 | 1 |
| 5 | 3 | 2 |

Four servers survive no more failures than three do. That's why clusters have an odd size.

## Two leaders

Suppose the network splits. The followers can't hear the leader, so they choose a new one. The old one still runs, and still has clients. If both accept writes, the data diverges, and nobody can merge it correctly. This is **split brain**.

A majority prevents it: only one side of a split can have one. The old leader can no longer commit anything. But it might not know that yet, and might still answer *reads* with old data, or write to a shared disk.

The defence is **fencing**. Every leader gets a number larger than the one before, called *term* or *epoch*. It goes on every message, and everyone rejects lower numbers:

```rust
struct Store { newest: u64, data: Vec<String> }

impl Store {
    fn write(&mut self, epoch: u64, item: &str) -> Result<(), &'static str> {
        if epoch < self.newest { return Err("a newer leader exists"); }
        self.newest = epoch;
        self.data.push(item.into());
        Ok(())
    }
}

fn main() {
    let mut s = Store { newest: 0, data: vec![] };
    assert!(s.write(1, "from the old leader").is_ok());
    assert!(s.write(2, "from the new leader").is_ok());
    assert!(s.write(1, "old leader wakes from a long pause").is_err());
}
```

Without that number, a lock with a timeout is not safe. The holder can pause for a minute, wake up, and act on a lock that expired long ago.

## What CAP says

If the network is split, a server that can't reach the others must either refuse (**consistent**) or answer with possibly old data (**available**). It can't do both. That's all of it. It says nothing about the time when the network works, which is most of the time. Then the choice is between *latency* and consistency: do you wait for other servers or not?

"Consistent" here means **linearisable**: the system behaves as if there were a single copy, and every operation takes effect at one moment between its request and its answer. This is the promise your Raft store will make. [Testing it](lesson:fault-testing) is a lesson of its own.

:::myth
Timeouts tell you whether a server is dead.
---
They tell you that you haven't heard from it. It could be busy, paused, or cut off from you but not from others. A short timeout means false alarms, and a long one means a slow failover. The system has to be *correct* even if every timeout is wrong. Only its speed may depend on them.
:::

## Retries need identity

A client that gets no answer will try again. If the first attempt did succeed, "add 100" now happens twice. The network can't give you *exactly once*. You build it: each request has a unique id, the server remembers the ids it has processed along with their results, and for a repeated one it returns the stored result. That memory must be part of the replicated state, or it is lost when the leader changes.

:::debate a leader, or no leader?
**Leader:** one order of writes, simple to reason about. But the leader is a bottleneck, and there is a pause of seconds when it changes.

**No leader:** Dynamo and Cassandra write to several copies at once and always accept. The price is conflicts, which someone must resolve, and "last write wins" quietly discards data.

For most state where being wrong costs money, use a leader and a majority.
:::

:::try Make two machines disagree
1. Write a leader and a follower over TCP: the leader sends its log and answers without waiting. Kill it at a bad moment, and show a lost write.
2. Wait for the follower before you answer. Now stop the follower with `kill -STOP`. What do clients see?
3. Let the follower take over after 2 seconds of silence. Pause the leader with `kill -STOP` for 5 seconds, then `kill -CONT`. You now have two leaders.
4. Add an epoch to every message, and show that the old one is refused.
5. Set up PostgreSQL with streaming replication, and find the setting for each row of the table above.
:::

:::quiz
? Why does a cluster of four servers make little sense?
- Four servers cannot elect a leader at all
+ It survives one failure, the same as three do
- Two pairs would each have a majority
> The majority of four is three. You pay for a machine and gain nothing.
? What guarantees that a new leader knows about every committed write?
+ Any two majorities share at least one server
- All followers confirm each write before it counts
- The old leader sends its log before it stops
> The writers and the voters overlap in at least one machine.
? A leader pauses for 30 seconds and then continues to write. What stops it from doing damage?
- Its lease, which it checks before each write
- The other servers, which have closed its files
+ A higher epoch, which makes others refuse it
> It could pause again right after checking the lease. The receiver has to check.
? What is it called when two servers both believe they are the leader?
= split brain
= split-brain
> Majorities stop both from committing. Fencing stops the old one from doing harm elsewhere.
? A client gets no answer to "add 100". How can it retry safely?
~ It sends the same request with the same unique id. The server stores the ids it has handled together with the results, as part of the replicated state. If the id is known, it returns the stored result and does not add again.
> Operations that can be repeated without harm, such as "set to 500", need less care.
:::
