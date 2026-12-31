:::predict
The lock inside a Rust mutex on Linux is a 4-byte integer, and taking it when it is free makes no system call at all. So when does the kernel get involved?
---
Only when a thread has to *sleep*. The lock itself is an atomic integer in ordinary memory. The kernel is needed to put a waiting thread to sleep and to wake it up again, through a system call named `futex`.
:::

## A spinlock first

The simplest lock is a flag:

```rust
use std::cell::UnsafeCell;
use std::sync::atomic::{AtomicBool, Ordering::*};
use std::thread;

struct Spin<T> { taken: AtomicBool, value: UnsafeCell<T> }
// SAFETY: only the thread that set `taken` reaches the value.
unsafe impl<T: Send> Sync for Spin<T> {}

impl<T> Spin<T> {
    fn with<R>(&self, f: impl FnOnce(&mut T) -> R) -> R {
        while self.taken.swap(true, Acquire) {
            while self.taken.load(Relaxed) { std::hint::spin_loop(); }
        }
        // SAFETY: we have the lock.
        let result = f(unsafe { &mut *self.value.get() });
        self.taken.store(false, Release); // a panic in f would leave it locked
        result
    }
}

fn main() {
    let lock = Spin { taken: AtomicBool::new(false), value: UnsafeCell::new(0) };
    thread::scope(|s| for _ in 0..4 {
        s.spawn(|| for _ in 0..10_000 { lock.with(|n| *n += 1); });
    });
    assert_eq!(lock.with(|n| *n), 40_000);
}
```

The inner loop only *reads* while it waits. Reading lets all waiting cores share the cache line, where a repeated `swap` would drag it back and forth.

Spinning is fine for a few nanoseconds. But suppose the kernel pauses the thread that holds the lock. Then every other thread burns its whole time slice waiting for a thread that isn't running. In user space, where you can't prevent that, a pure spinlock is almost always the wrong choice.

## The futex

`futex` gives two operations on an atomic integer in your own memory:

- `wait(addr, expected)`: sleep, but only if the value at `addr` is still `expected`.
- `wake(addr, n)`: wake up to `n` threads sleeping on `addr`.

The check in `wait` is the clever part. The kernel compares and falls asleep as one step. If the lock was released just before you went to sleep, the value has changed and `wait` returns at once. Without it, the wake-up could arrive a moment too early, and you would sleep forever. That bug has its own name: a *lost wake-up*.

A real mutex uses three states: 0 is free, 1 is locked, 2 is locked and somebody may be waiting.

- **Lock:** try to change 0 to 1. If that works, done, with no system call. If not, spin briefly. Then swap in a 2 and look at the old value. If it was 0, the lock was just released and is now yours. Otherwise call `wait(addr, 2)`, and swap again when you wake.
- **Unlock:** set it to 0. If it was 2, call `wake` for one thread.

The third state exists so that unlocking a lock nobody waits for needs no system call either.

## Contention is the cost

A lock that's free costs about 10 to 20 ns. A lock that others want costs whatever the holder takes, plus sleeping and waking at several microseconds each. So don't ask "is this lock slow?". Ask "how much of the time is it held?". If each thread spends 25% of its work holding it, no more than four threads' worth of work can ever pass through it.

From the cheapest fix to the most expensive:

1. **Do less while holding it.** Allocate, format, hash and log before or after. Never do I/O.
2. **Split it.** Sixteen maps with sixteen locks, chosen by the hash of the key.
3. **Copy on write.** Readers take an `Arc` to a snapshot, and a writer replaces it. The `arc-swap` crate does this.
4. **Give the data one owner** and [send messages](lesson:send-sync).

An `RwLock` lets readers in together, and sounds like the answer for data that is mostly read. But each reader still changes a shared counter, so the cache line moves anyway. For short sections it is often slower than a mutex. Measure before you switch.

## Deadlock

Four conditions must all be true: things can only be used by one at a time, threads hold one while waiting for another, nobody can take one away, and there is a circle. Break any of them. In practice:

- **Order:** always take locks in the same order everywhere. For two accounts, lock the one with the smaller id first.
- **One at a time:** design so that no function needs two.
- **Don't call out:** never run a callback or send on a full channel while holding a lock.

## Condition variables

To wait for a *condition*, such as "the queue isn't empty", use a `Condvar`. It releases the mutex and sleeps in one step:

```rust
use std::collections::VecDeque;
use std::sync::{Condvar, Mutex};

pub struct Queue<T> { items: Mutex<VecDeque<T>>, filled: Condvar }

impl<T> Queue<T> {
    pub fn push(&self, item: T) {
        self.items.lock().unwrap().push_back(item);
        self.filled.notify_one();
    }
    pub fn pop(&self) -> T {
        let mut items = self.items.lock().unwrap();
        loop {
            if let Some(item) = items.pop_front() { return item; }
            items = self.filled.wait(items).unwrap(); // check again: always a loop
        }
    }
}
```

It has to be a loop. A thread can wake up without a reason, and another thread may have taken the item first.

:::myth
A poisoned mutex means that the data is corrupted.
---
It means that a thread panicked while holding it, so the data *may* be halfway through a change. Whether it is depends on your code. Most programs call `unwrap` and stop, which is a reasonable choice for a state you can no longer trust.
:::

:::debate std::sync::Mutex or parking_lot?
**std:** no dependency, and since it moved to futexes in Rust 1.62 it is about as fast on Linux.

**parking_lot:** one byte per lock, no poisoning, eventual fairness, timeouts and upgradable read locks.

Start with std. Change when you need one of those features, not for speed.
:::

:::try Build a real mutex
1. Write `futex_wait` and `futex_wake` with `libc::syscall(libc::SYS_futex, ...)`.
2. Build the mutex with two states: free and locked, waking on every unlock. Count system calls with `strace -c -f`.
3. Add the third state. How many calls are left without contention?
4. Return a guard that unlocks in `Drop`. Which lifetime does it have? Should it be `Send`?
5. Compare yours with `std` for 1, 2, 4 and 8 threads, with short and long critical sections.
:::

:::quiz
? Why does `futex_wait` take the expected value as an argument?
- To know how many threads are waiting already
+ To avoid sleeping if the lock was just released
- To write that value back when it wakes up
> Checking and falling asleep are one step, so a wake-up cannot slip in between.
? A lock is held 50% of the time by one thread's work. What is the best speedup from adding threads?
+ About 2 times, as only one can hold it
- About 4 times, as half of the work is free
- Unlimited, as long as there are enough cores
> The part under the lock runs one at a time. Shrink it before you add threads.
? Why can an RwLock be slower than a Mutex, even with only readers?
- Readers must wait until all others have finished
- It makes a system call for each reader
+ Every reader still writes to a shared counter
> With very short sections, moving that cache line dominates. With long ones, RwLock wins.
? Two functions each lock A and B, in different orders. What can happen?
= deadlock
= a deadlock
> Define one global order for taking locks, and write it down.
? Why must waiting on a condition variable be in a loop that checks the condition?
~ A thread can wake up without a notification, and another thread may take the item between the notification and the moment this thread gets the lock back. After waking, the condition must be checked again.
> `Condvar::wait_while` contains this loop for you.
:::
