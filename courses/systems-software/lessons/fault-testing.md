:::predict
Your replicated store has passed every test for a week. How would you find out if it loses a write once in ten million, when a disk stalls during an election?
---
Not by waiting. You put the system in a world you control, where time, network and disk are simulated, and create that situation thousands of times a minute with random seeds. A failure comes with a number that repeats it exactly.
:::

## Linearisability

To test, you need a precise idea of "correct". For a store that acts like a single copy, that is **linearisability**: every operation seems to happen at *one instant* between its request and its answer, and the result fits that order.

```text
A: |---- set x=1 ----|
B:        |-- get x → 1 --|
C:                            |-- get x → 0 --|      ✗ impossible
```

B has read 1, so the write must have taken effect before B finished. C began afterwards, so it can't see 0. While `set` is still running, 0 and 1 are both fine.

It's a statement about a *history*: a list of requests and answers with their times. So testing consists of three parts:

1. **Generate:** several clients send random operations to a few keys, while faults happen.
2. **Record** each request and answer. If an operation got no answer, it *may* have happened, at any later time.
3. **Check** whether some valid order explains the history. Porcupine (Go) and Knossos (Clojure, part of Jepsen) do this.

Here is a checker small enough to read in one go. It tries every order, so it suits only short histories:

```rust
#[derive(Clone, Copy)]
enum Op { Set(i32), Get(i32) } // Get holds the value that was returned
#[derive(Clone, Copy)]
struct Call { start: u32, end: u32, op: Op }

/// Can these calls on one register be put in an order that explains every answer?
fn linearisable(left: &[Call], value: i32) -> bool {
    if left.is_empty() { return true; }
    let first_end = left.iter().map(|c| c.end).min().unwrap();
    (0..left.len()).any(|i| {
        let c = left[i];
        if c.start > first_end { return false; } // another call ended before this began
        let after = match c.op {
            Op::Set(v) => v,
            Op::Get(v) if v == value => value,
            Op::Get(_) => return false,
        };
        let mut rest = left.to_vec();
        rest.remove(i);
        linearisable(&rest, after)
    })
}

fn main() {
    let set = Call { start: 0, end: 10, op: Op::Set(1) };
    let sees = |start, end, v| Call { start, end, op: Op::Get(v) };
    assert!(linearisable(&[set, sees(5, 8, 0), sees(9, 12, 1)], 0));
    assert!(!linearisable(&[set, sees(5, 8, 1), sees(9, 12, 0)], 0)); // back in time
}
```

:::widget raft

## Deterministic simulation

The strongest method known for this kind of software, used by FoundationDB, TigerBeetle and others: run the **entire cluster in one thread**, with everything uncertain replaced.

| Real | Simulated |
|---|---|
| Clock | a number that the simulator moves forward |
| Network | a queue: delay, drop, duplicate, reorder, split |
| Disk | memory: forget unsynced writes at a crash, return errors, be slow |
| Threads | an order that the simulator chooses |
| Random numbers | one generator with a known seed |

Three advantages follow. A failure is **reproducible**: seed 81,331 fails every time, even in the debugger. It is **fast**: waiting for a 300 ms timeout takes no time at all, so an hour of simulated time passes in seconds. And it is **nasty**: you can set the probability of rare events to 10%.

The price is that your code must never ask for the time, start a thread or open a socket directly. Everything goes through an interface. Doing this later is painful, so **start on the first day**. That's why the [Raft project](guide:build-raft) begins with a pure state machine.

## Other tools

**Property tests.** Describe what always holds, and let the machine search for a counter-example. `proptest` also *shrinks* it to the smallest one. The best property for a data structure is comparison with a simple model: your LSM tree against a `BTreeMap`, with the same million operations.

**Fuzzing.** `cargo fuzz` changes input bytes and watches which code they reach. Use it on anything that parses data from a file or the network. It's the fastest way to find a panic in your protocol.

**Fault injection in real processes.** Kill with `kill -9`, pause with `kill -STOP`, split with `iptables`, delay with `tc netem`. This finds what the simulation leaves out: the parts that you simulated wrongly.

**Formal models.** TLA+ checks a *design* before there is code. Amazon found bugs with it in S3 and DynamoDB that no test had shown.

:::myth
High test coverage means that the code is reliable.
---
Coverage counts lines, and distributed bugs are *orders of events*. Two functions that are each fully covered can fail together in one of a million interleavings.
:::

## Test the test

A checker that never fails proves nothing. Break your system on purpose and see whether it notices: remove a sync, ignore the term, answer before the majority. If the tests still pass, they are too weak. Do that before you trust a green result.

:::debate simulation or real clusters?
**Simulation:** reproducible and incredibly fast. But it only contains the faults you thought of, and runs simulated disks and networks.

**Real:** Jepsen has found errors in dozens of databases, many of which had their own extensive tests. But a run takes minutes, and a failure is hard to repeat.

Simulation every day, real faults before each release.
:::

This is the **gate for phase 3**: your store passes tests with crashes and network splits, and you have shown that those tests catch a bug you planted.

:::try Plant three bugs
1. Extend the checker above with a `compare-and-set` operation.
2. Have five simulated clients send operations to your store, with faults. Record the history and check it.
3. Plant three bugs, one after the other: answer before the sync, read from a follower, forget the vote. How many seeds until each is found?
4. Write a `cargo fuzz` target for your WAL's `recover`. Run it for ten minutes.
5. Read a [Jepsen report](https://jepsen.io/analyses) about a database that you use.
:::

:::quiz
? A client's request timed out. How does it enter the history for the checker?
- It is removed, as there was no answer
- It counts as failed and had no effect
+ It may have taken effect at any later time
> Leaving it out would produce false alarms when its effect shows up later.
? What makes a simulated failure so much more useful than one from a real cluster?
+ The seed repeats it exactly, as often as needed
- It shows errors in the hardware as well
- It proves that the design has no more errors
> You can add logging, or use the debugger, and it still fails in the same way.
? What should you do before you trust a fault test that passes?
- Raise the number of servers in the cluster
+ Plant a known bug and check that it is found
- Run it again on a faster machine
> A test that cannot fail is worthless.
? What is the property called that makes a replicated store look like a single copy?
= linearizability
= linearisability
= linearizable
= linearisable
> It includes real time: whatever starts after an operation has finished must see its effect.
? Why is it hard to add deterministic simulation to a finished system?
~ The code calls the clock, threads, network and disk directly in many places, and each is a source of randomness the simulator does not control. All of it has to go through interfaces first, which changes the whole structure.
> Decide it at the start, when it costs almost nothing.
:::
