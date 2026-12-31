:::predict
`thread::spawn` accepts a closure with an `Arc` inside and rejects one with an `Rc`. The compiler has no special knowledge of either type. How does it know?
---
Through two traits, `Send` and `Sync`. `spawn` demands `Send`. The compiler derives both traits from the parts a type is made of, and the author of `Rc` opted out. No rule about `Rc` exists in the compiler.
:::

## Two words

- **`Send`**: a value may be *moved* to another thread.
- **`Sync`**: a value may be *shared* between threads by reference. Formally, `T` is `Sync` exactly when `&T` is `Send`.

Both are *auto traits*. A struct is `Send` if all its fields are, and nobody has to write anything. They have no methods. They are facts the compiler keeps track of.

| Type | Send | Sync | Why |
|---|---|---|---|
| `i32`, `String`, `Vec<i32>` | yes | yes | no hidden sharing |
| `Rc<T>` | no | no | clones share a plain counter |
| `Cell<i32>`, `RefCell<i32>` | yes | no | moving is fine, but `&` allows changes |
| `Mutex<i32>` | yes | yes | the lock makes sharing safe |
| `MutexGuard<i32>` | no | yes | must be unlocked by the thread that locked it |
| `*mut T` | no | no | the compiler can't know, so it assumes the worst |

The row for `Cell` separates the two ideas best. One thread can hand over a `Cell` completely. Two threads with a reference to the same one would race.

## Data races, exactly

A *data race* is two threads accessing the same location at the same time, at least one writing, and at least one not using an atomic operation. It is undefined behaviour in Rust, C and C++. That means more than "you may read an old value". The compiler assumed it couldn't happen and optimised accordingly. A loop waiting for a plain `bool` to change can legally be compiled into an infinite loop.

`Send` and `Sync` together make data races impossible in safe Rust. They don't prevent *race conditions* in general. This has no data race, and is still wrong:

```rust
use std::sync::Mutex;

fn withdraw(balance: &Mutex<i64>, amount: i64) -> bool {
    if *balance.lock().unwrap() >= amount {   // unlocked again after this line
        *balance.lock().unwrap() -= amount;   // someone else may have been here
        return true;
    }
    false
}
```

Two threads can both pass the check and then both withdraw. The fix is to take the guard once and hold it for both steps. The compiler can't see that these steps belong together. Only you know.

## Making the promise yourself

Sometimes you build a type from a raw pointer, and know that it is safe to send. Then you say so:

```rust
use std::ptr::NonNull;

/// A block of memory that only this value can reach.
pub struct Buffer { ptr: NonNull<u8>, len: usize }

// SAFETY: Buffer is the only owner of its block, so moving it moves all access.
unsafe impl Send for Buffer {}
// SAFETY: `&Buffer` only allows reading, and nothing changes the block through it.
unsafe impl Sync for Buffer {}
```

`unsafe impl` means that you checked what the compiler can't. A wrong one here is among the worst bugs you can write, because the crash appears in someone else's safe code. For generic types, take care with the bounds: `unsafe impl<T: Send> Send for MyBox<T> {}`. Leave out `T: Send`, and a user can smuggle an `Rc` across threads inside your type.

## Threads that borrow

A thread from `thread::spawn` may live forever, so it cannot borrow local variables: the closure must be `'static`. *Scoped* threads end before the scope does, so they can:

```rust
use std::thread;

fn sum(data: &[u64], threads: usize) -> u64 {
    let size = data.len().div_ceil(threads).max(1);
    thread::scope(|s| {
        let parts: Vec<_> = data.chunks(size)
            .map(|part| s.spawn(move || part.iter().sum::<u64>()))
            .collect();
        parts.into_iter().map(|p| p.join().unwrap()).sum()
    })
}

fn main() {
    let data: Vec<u64> = (1..=1_000_000).collect();
    assert_eq!(sum(&data, 4), 500_000_500_000);
}
```

No `Arc` and no copy. This is the simplest way to use all cores for one calculation.

## Share or send?

There are two styles for threads that work together. Either they share memory behind a lock, or each owns its data and they pass messages through channels. A useful question is who should *own* the state. If one part of the program clearly owns it, give it a thread and a channel. If all of them need quick access to it, share it.

Many fast systems go further: one thread per core, each with its own slice of the data, and messages between them. Nothing is shared, so nothing waits. Redis, ScyllaDB and several proxies are variations on this.

:::myth
If it compiles, Rust's concurrency is correct.
---
It is free of data races. It can still deadlock, starve, or break a rule that spans two locks, as in `withdraw` above. Rust removes the least reproducible class of bug, which leaves you more time for the others.
:::

:::debate channels or locks?
**Channels:** ownership is clear, and each thread can be read on its own. But an unbounded channel hides overload until memory runs out, and asking for a reply takes a second channel.

**Locks:** direct, and usually faster for short access to a shared table. But they don't compose: two correct functions that each take two locks can deadlock together.

Most large systems use both. Decide for each piece of state, not for the whole program.
:::

:::try Convince the compiler
1. Try to send an `Rc` to a thread. Read the whole error, including which bound failed and where it came from.
2. Write `fn assert_send<T: Send>() {}` and check ten types with it. Guess each one first.
3. Fix `withdraw`. Then write a test that failed before the fix, with eight threads and a small balance.
4. Take `MyRc` from the last lesson. Why is it not `Send` already? Which field decides that?
5. Compute the sum of a large array with 1, 2, 4 and 8 threads. Plot the speedup, and find what limits it.
:::

:::quiz
? `Cell<i32>` is `Send` but not `Sync`. What does that allow?
- Sharing a reference to it between two threads
+ Moving it to another thread, but not sharing it
- Reading it from any thread, but not writing it
> After a move, only one thread can reach it. A shared `&Cell` would let two threads write at once.
? A program with only safe Rust gives a wrong total when threads run together. What is possible?
- A data race on one of the shared counters
- A torn write that mixes two different values
+ A check and an update under separate locks
> Safe Rust rules out the first two. A gap between two correct steps is still a bug.
? You write `unsafe impl<T> Send for Holder<T> {}` with no bound on T. What have you broken?
+ An Rc can now cross threads inside a Holder
- Holder can no longer be used in one thread
- T is dropped twice when the thread finishes
> The bound `T: Send` passes the requirement on. Without it your promise covers types it should not.
? Which function lets threads borrow local variables, because they all end before it returns?
= thread::scope
= std::thread::scope
= scope
> It joins every thread that is still running before it returns.
? Explain why a data race is worse than reading a slightly old value.
~ It is undefined behaviour. The compiler assumes no other thread changes the data, so it may keep a value in a register, reorder accesses or remove a check completely. The result need not match any order of the steps you wrote.
> The hardware is only half of the story. The optimiser is the other.
:::
