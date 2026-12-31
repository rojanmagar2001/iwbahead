You will turn the 60 lines from the [async lesson](lesson:async) into a runtime that can carry a server. Expect about 800 lines and three weeks.

**Read first:** [Async](lesson:async) and [epoll](lesson:epoll).

**Rule for this project:** only `libc` and `std`. Read Tokio's and smol's source as much as you like, after you've tried it yourself.

## Stage 1: the executor

Start with the lesson's code. Add:

- `spawn(future)`, which returns a `JoinHandle` that is itself a future
- `block_on(future)` for the main task
- a flag on each task, "is already in the queue". Without it, a task that is woken five times is polled five times.

That flag is subtler than it looks. A wake-up *during* a poll must not get lost: clear the flag **before** you poll, not after.

**Done when** 100,000 tasks that each yield ten times finish in under a second.

## Stage 2: timers

One heap of deadlines, with the waker for each. The executor asks: what is the next deadline? It sleeps at most until then.

Handle the case where a `Sleep` is polled with a new waker, and the case where it's dropped before it fires.

**Done when** 100,000 sleeping tasks need no additional thread, and `timeout(50 ms, sleep(10 s))` returns after 50 ms and leaves nothing in the heap.

## Stage 3: the reactor

Now `epoll`. The loop becomes:

```text
repeat:
    run every task in the queue
    timeout = next deadline, or none
    epoll_wait(timeout)
    for each event:  wake the task that waits for this socket
    for each expired timer:  wake its task
```

For each socket, store two wakers: one for reading and one for writing. A read looks like this:

```rust
use std::io::{self, ErrorKind};
use std::task::{Context, Poll, Waker};

#[derive(Default)]
struct Interest { reader: Option<Waker>, writer: Option<Waker> }

/// Tries `op`. If the socket is not ready, remembers who to wake.
fn poll_op<T>(slot: &mut Option<Waker>, cx: &mut Context<'_>,
              mut op: impl FnMut() -> io::Result<T>) -> Poll<io::Result<T>> {
    match op() {
        Err(e) if e.kind() == ErrorKind::WouldBlock => {
            *slot = Some(cx.waker().clone()); // always the newest one
            Poll::Pending
        }
        Err(e) if e.kind() == ErrorKind::Interrupted => { cx.waker().wake_by_ref(); Poll::Pending }
        done => Poll::Ready(done),
    }
}
```

With several threads there is a gap between "not ready" and "waker stored" in which the event can arrive. On one thread there isn't. With `EPOLLET`, remember in the socket's state that an event came.

**Done when** `TcpListener::accept`, `read` and `write` work as futures, an echo server handles 10,000 connections, and it uses 0% CPU when they're idle.

## Stage 4: waking from outside

If another thread calls `wake()` while the loop sleeps in `epoll_wait`, nothing happens until some socket gets busy. Add an `eventfd` to the epoll set. A wake-up from another thread writes to it.

Then you can build `spawn_blocking`: a small pool of threads for file access and computation.

**Done when** a task that waits for `spawn_blocking` continues immediately, with no other traffic.

## Stage 5: more threads

You have two choices:

| | One loop per core | Work stealing |
|---|---|---|
| Tasks | stay where they started | move to idle threads |
| Futures | needn't be `Send` | must be `Send` |
| Effort | small: start N loops with `SO_REUSEPORT` | large: a queue per thread, stealing, sleeping and waking |

Take the first. If you're curious, try the second with `crossbeam-deque`.

**Done when** the throughput with four cores is at least three times that of one.

## Stage 6: compare

The same echo server on your runtime and on Tokio. Requests per second, p50 and p99, at 100 and 10,000 connections, at a [fixed rate](lesson:benchmarks). Use `strace -c -f` to count the system calls per request for both. That number explains most of the difference.

## Mistakes that everyone makes

| Symptom | Cause |
|---|---|
| hangs, 0% CPU | `Pending` without a stored waker, or a lost wake-up |
| hangs, 100% CPU | `EPOLLOUT` is never removed, or a task wakes itself |
| works in tests, hangs under load | edge-triggered, and not read until `EAGAIN` |
| the wrong connection gets the data | a descriptor was closed and reused, and an old event arrived |

For the last one, put a generation number into the event's 64 bits, beside the index.

## What to write about

Follow one request from the network card to `.await` returning, with the file and line in your code for each step.
