:::predict
Two variables start at 0. Thread 1 sets `x = 1`, then reads `y`. Thread 2 sets `y = 1`, then reads `x`. Can **both** threads read 0?
---
Yes. No order of the four steps allows it, and it happens on the CPU in your laptop. Each core puts its store in a private queue and reads before the store is visible to others. On an ordinary Intel server, this happened 10,777 times in a million attempts.
:::

## Two things reorder your code

- **The compiler** moves loads and stores around when a single thread couldn't tell the difference.
- **The CPU** does it as well. A *store buffer* lets a core continue before its write reaches the cache. ARM cores also reorder loads with loads and stores with stores.

Within one thread you never notice. Between threads you do. A memory *ordering* says which movement is forbidden, for the compiler and the CPU together.

## Happens-before

Forget caches for a moment. The language defines this through one relation: A **happens before** B. If it holds, B sees everything that A did. If neither happens before the other, there are no promises.

It comes from two sources: the order of code within a thread, and *synchronisation* between threads. The most common form of that is a pair:

> A **release** store publishes everything the thread did before it. An **acquire** load that reads that value sees all of it.

```rust
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering::*};
use std::thread;

static DATA: AtomicU64 = AtomicU64::new(0);
static READY: AtomicBool = AtomicBool::new(false);

fn main() {
    thread::spawn(|| {
        DATA.store(42, Relaxed);
        READY.store(true, Release); // publish: nothing above may move below this line
    });
    while !READY.load(Acquire) {    // nothing below may move above this line
        std::hint::spin_loop();
    }
    assert_eq!(DATA.load(Relaxed), 42); // always
}
```

Make both `READY` operations `Relaxed`, and the assertion may fail. On x86 it probably won't, unless the compiler reorders. On ARM it can. So "it passed on my machine" is worth even less here than usual.

A mutex is the same pair in disguise. Unlock is a release, and lock is an acquire. That is why data behind a mutex needs no atomics.

## The five orderings

| Ordering | Promise | Typical use |
|---|---|---|
| `Relaxed` | the operation is atomic, nothing else | counters, statistics |
| `Release` (stores) | what I did before is visible to whoever acquires | unlock, "data is ready" |
| `Acquire` (loads) | I see what the releaser did before | lock, "is it ready?" |
| `AcqRel` | both, for read-modify-write | the last decrement of a count |
| `SeqCst` | also one total order of all SeqCst operations | the store-then-load case above |

`Relaxed` does promise one thing: all threads agree on the order of changes to **that one variable**. It says nothing about any other.

The opening puzzle needs `SeqCst` on all four operations. Release and acquire don't help there, because each thread *stores first and then loads something else*, and that is the one movement they allow. With `SeqCst`, the same server gave 0 cases in a million.

:::widget interleave

## Worked example: dropping an Arc

The standard library's `Arc` uses three different orderings:

```rust
use std::sync::atomic::{AtomicUsize, Ordering::*, fence};

fn clone_count(count: &AtomicUsize) {
    count.fetch_add(1, Relaxed); // we hold a reference already, so nothing to synchronise
}

/// Returns true if this was the last owner, who must now free the value.
fn drop_count(count: &AtomicUsize) -> bool {
    if count.fetch_sub(1, Release) != 1 { return false; }
    fence(Acquire); // see everything that every other owner did before letting go
    true
}
```

Why `Release` on the decrement? Another owner may have written to the value just before dropping its reference. Whoever frees the memory has to see those writes as finished. If the free could move before another thread's last use, that would be a use after free. The `Acquire` is needed only by the last owner, so it is a separate *fence* that the others don't pay for.

If you can explain this example without looking, you understand orderings.

## How to choose

1. Use a mutex or a channel. Really.
2. For a counter that nobody bases a decision on, use `Relaxed`.
3. For "I prepared something, now you may look", use `Release` and `Acquire`.
4. If a thread writes one variable and then reads another to decide something, use `SeqCst`, and write a comment.
5. If you're not sure, use `SeqCst`, and look for someone who is sure.

The comment should name the partner: "Acquire: pairs with the Release in `push`". An ordering without a partner is nearly always a bug.

:::myth
On x86, orderings make no difference, because the hardware is strong.
---
x86 does keep most orders by itself. The *compiler* still doesn't. And your code will run on ARM servers and laptops sooner than you think. The ordering is part of the program, not a hint about the CPU.
:::

:::debate just use SeqCst everywhere?
**For:** it is the easiest to reason about. On x86, only stores cost more. A bug from a weak ordering costs weeks.

**Against:** it hides the intent. `Release` tells the reader "this publishes something". And SeqCst everywhere doesn't repair a wrong algorithm. It only makes the failure rarer.

Mara Bos, in *Rust Atomics and Locks*, suggests treating SeqCst as a warning sign in review: either something subtle is happening, or the author wasn't sure.
:::

:::try See reordering with your own eyes
1. Write the opening puzzle with two threads and a million rounds. Use `Release` stores and `Acquire` loads, and count how often both read 0.
2. Change all four to `SeqCst` and run it again.
3. Compile both versions with `cargo asm`. Which instruction appears?
4. Run the publish example under Miri with `Relaxed` instead. Try different seeds with `-Zmiri-many-seeds`.
5. Test your ring buffer from the last lesson with `loom`. (It treats `SeqCst` loads and stores as acquire and release, so it can report a failure that real `SeqCst` would prevent.) Then weaken the orderings one at a time, until it fails.
:::

:::quiz
? A producer writes data, then sets a flag with a Relaxed store. What can a consumer see?
- The flag is never seen, as it is not published
+ The flag is set, but the data is still old
- Half of the flag's bits, then the other half
> Relaxed orders nothing between different variables. It needs Release here and Acquire on the other side.
? What does an Acquire load synchronise with?
- Every store that was made earlier in real time
- The latest SeqCst operation in the program
+ A Release store whose value it reads
> If it reads an older value, there is no relation and no promise.
? Both threads store to one variable and then load the other. Which ordering forbids both from reading the old value?
+ SeqCst on all four of the operations
- Release on the stores, Acquire on the loads
- AcqRel on the stores, Relaxed on the loads
> This is the store buffer case. Release and acquire allow a later load to pass an earlier store.
? Which ordering is right for a counter of handled requests that is only shown on a dashboard?
= Relaxed
= Ordering::Relaxed
> No other data depends on it, so atomicity is enough.
? Why does the last owner of an Arc need an acquire fence before freeing the value?
~ Other owners may have used or changed the value just before they released their references. The fence pairs with their Release decrements, so all of those accesses happen before the memory is freed.
> Without it, freeing could overlap with another thread's last write.
:::
