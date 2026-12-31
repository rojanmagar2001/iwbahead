:::predict
Two threads each run `count += 1` a million times on the same variable, in C. The result is 1,137,204. Where did the others go?
---
`count += 1` is three steps: load, add, store. If both threads load 7, both store 8, and one addition is lost. An atomic operation makes the three steps indivisible.
:::

## Read, modify, write

An *atomic* type offers operations that no other thread can see half done. Loads and stores alone aren't enough to count. For that you need a *read-modify-write* operation:

```rust
use std::sync::atomic::{AtomicU64, Ordering::Relaxed};
use std::thread;

fn main() {
    let good = AtomicU64::new(0);
    let bad = AtomicU64::new(0);
    thread::scope(|s| {
        for _ in 0..4 {
            s.spawn(|| for _ in 0..100_000 {
                good.fetch_add(1, Relaxed);
                bad.store(bad.load(Relaxed) + 1, Relaxed); // atomic steps, broken whole
            });
        }
    });
    assert_eq!(good.load(Relaxed), 400_000);
    println!("lost {} updates", 400_000 - bad.load(Relaxed));
}
```

Every operation on `bad` is atomic, and it still loses updates. Atomicity belongs to one operation, never to a sequence of them.

`fetch_add`, `fetch_or` and `swap` do one thing each and always succeed. On x86, `fetch_add` is a single instruction with a `lock` prefix, and `swap` is a single `xchg`. `fetch_or` becomes a small loop if you use the old value.

## Compare and exchange

For everything else, there is one general tool: "if the value is still what I think it is, replace it".

```rust
use std::sync::atomic::{AtomicU32, Ordering::Relaxed};

/// Hands out ids up to a limit. Returns None when they run out.
fn next_id(next: &AtomicU32, limit: u32) -> Option<u32> {
    let mut now = next.load(Relaxed);
    loop {
        if now >= limit { return None; }
        match next.compare_exchange_weak(now, now + 1, Relaxed, Relaxed) {
            Ok(id) => return Some(id),
            Err(changed) => now = changed, // someone was faster: look again
        }
    }
}

fn main() {
    let next = AtomicU32::new(0);
    assert_eq!(next_id(&next, 2), Some(0));
    assert_eq!(next_id(&next, 2), Some(1));
    assert_eq!(next_id(&next, 2), None);
}
```

This is a *CAS loop*. Read, compute, try, and repeat if somebody changed the value in between. With `fetch_add` this function would be wrong, because the counter would keep growing past the limit and could wrap around.

`compare_exchange_weak` may fail even though the value matches. On ARM that produces better code. In a loop use the weak one, because you retry anyway.

:::widget interleave

## What it costs

A core that wants to change a cache line needs to own it *exclusively*. An atomic operation holds on to the line for its duration. If the core has it already, that takes a few nanoseconds. If another core has it, the line has to travel, which takes 50 to 100 ns or more, and longer between sockets.

So the cost is in the *sharing*. A counter that sixteen cores hammer is slower than one core counting alone, and more cores make it worse. The standard solution is to give each thread its own counter [on its own line](lesson:caches), and add them all up when someone asks.

## The ABA problem

A CAS checks that the value is *the same*. That isn't the same as *unchanged*. Take a stack built from linked nodes, with an atomic pointer to the top:

1. Thread 1 wants to pop A. It reads top = A and next = B. Then it is paused.
2. Thread 2 pops A, pops B, frees both, and pushes a new node. The allocator reuses the address of A.
3. Thread 1 continues. Top is A, as expected, so the CAS succeeds and sets top to B, which was freed.

The solutions: put a version number next to the pointer and change both at once, or make sure that memory isn't reused while anyone may still look at it. The second is called *safe memory reclamation*, and it is the hard part of nearly all lock-free structures. In Rust, `crossbeam-epoch` does it for you. RCU does it in the Linux kernel.

:::myth
Lock-free means faster.
---
It means that some thread always makes progress, even if others are paused at the worst moment. Under light load, a good mutex costs one CAS to take and one atomic operation to release, about as much as a lock-free structure. Under heavy load both fight for the same cache line. Lock-free wins where a paused lock holder would be a disaster, as in an interrupt handler.
:::

:::debate should you write your own lock-free structures?
**To learn: yes.** A queue between one producer and one consumer is a wonderful exercise, and it is within reach.

**For production: almost never.** Published algorithms by experts have turned out to be wrong years later. Tests rarely catch it, because the failing order of events may need a different CPU.

Use `crossbeam` and friends. If you must write one, check it with `loom`, which tries nearly all possible orders, and read [the next lesson](lesson:ordering) twice.
:::

:::try Count without losing
1. Run the first program with 1, 2 and 4 threads. How does the number of lost updates change?
2. Measure `fetch_add` from 1, 2, 4 and 8 threads on one counter. Calculate operations per second in total.
3. Repeat it with a counter for each thread on its own cache line. Plot both.
4. Write `fetch_max` with a CAS loop, then compare it with the one in `std`.
5. Build a ring buffer for one producer and one consumer: two atomics and an array. Leave all orderings at `SeqCst` for now.
:::

:::quiz
? `x.store(x.load(Relaxed) + 1, Relaxed)` runs in two threads. Can updates be lost?
- No, because both operations are atomic
+ Yes, between the load and the store
- Only on CPUs with weak memory ordering
> Each operation is atomic, but the pair is not. Use `fetch_add`.
? Why does a CAS loop use the value returned by a failed attempt?
+ It is the current value, so no extra load is needed
- It is the value that this thread wrote before
- It tells how many threads are waiting in line
> Compute the new value again from it, then try once more.
? More cores make a shared atomic counter slower in total. Why?
- The kernel must schedule more threads for it
- Atomic operations are executed by one core only
+ The cache line keeps moving from core to core
> Split the counter by thread and add up when reading.
? What is the problem called in which a CAS succeeds although the value changed and changed back?
= ABA
= the ABA problem
= ABA problem
> Version numbers or safe memory reclamation solve it.
? Explain what "lock-free" guarantees, and what it does not.
~ At any time at least one thread makes progress, even if others are paused in the middle of an operation. It does not guarantee that a particular thread finishes soon, or that it is faster than a mutex.
> If every thread finishes in a bounded number of steps, the structure is called wait-free.
:::
