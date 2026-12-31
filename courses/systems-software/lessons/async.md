:::predict
An `async fn` in Rust is called, and its result is dropped without `.await`. How much of the function runs?
---
None. Calling it only builds a value, called a *future*. Nothing happens until someone *polls* it. This differs from a JavaScript promise, which starts to work at once.
:::

## The problem

A thread that waits for a socket does nothing, but it still costs a stack, an entry in the scheduler and a switch of context each time it wakes. For a few hundred connections that is fine. For fifty thousand mostly idle ones, you want a few threads that switch between tasks themselves. That's all async is: **cooperative tasks, scheduled in user space**.

## A future is a state machine

```rust
use std::pin::Pin;
use std::task::{Context, Poll};

pub trait MyFuture { // the same as std::future::Future
    type Output;
    fn poll(self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<Self::Output>;
}
```

`poll` means "get on with it as far as you can, but don't wait". It returns `Ready(value)` or `Pending`.

The compiler turns an `async fn` into an enum. Each `.await` is a variant, and holds the variables that are still needed after it. Polling continues from the current variant. So a task needs no stack of its own, just one struct as large as its biggest variant. A few hundred bytes is common, compared with kilobytes for a thread.

The variables may refer to each other: a local buffer, and a slice of it. If the struct moved in memory, that reference would dangle. `Pin` is the promise that it won't move again. You meet it whenever you write a future by hand, and seldom otherwise.

## Wakers

If a future returns `Pending`, who polls it again, and when? Polling in a loop would burn a core. So `poll` gets a `Context` with a **waker**. Before returning `Pending`, the future must make sure that somebody will call `wake()` when things have changed.

That's the whole contract, and breaking it is the classic bug: **return Pending without arranging a wake-up, and the task sleeps forever.** No error, no CPU use, nothing in the log.

## A whole runtime in 60 lines

This one is complete. It has tasks, a queue, wakers and a timer:

```rust
use std::collections::VecDeque;
use std::future::Future;
use std::pin::Pin;
use std::sync::{Arc, Condvar, Mutex};
use std::task::{Context, Poll, Wake, Waker};
use std::thread;
use std::time::{Duration, Instant};

type Job = Pin<Box<dyn Future<Output = ()> + Send>>;

struct Task { job: Mutex<Option<Job>>, queue: Arc<Queue> }
#[derive(Default)]
struct Queue { ready: Mutex<VecDeque<Arc<Task>>>, some: Condvar }

impl Wake for Task {
    fn wake(self: Arc<Self>) { // "this task can continue": put it back in the queue
        let queue = self.queue.clone();
        queue.ready.lock().unwrap().push_back(self);
        queue.some.notify_one();
    }
}

fn run(jobs: Vec<Job>) {
    let queue = Arc::new(Queue::default());
    let mut left = jobs.len();
    for job in jobs {
        Arc::new(Task { job: Mutex::new(Some(job)), queue: queue.clone() }).wake();
    }
    while left > 0 {
        let mut ready = queue.ready.lock().unwrap();
        while ready.is_empty() { ready = queue.some.wait(ready).unwrap(); }
        let task = ready.pop_front().unwrap();
        drop(ready);

        let waker = Waker::from(task.clone());
        let mut slot = task.job.lock().unwrap();
        let Some(job) = slot.as_mut() else { continue }; // woken after it finished
        if job.as_mut().poll(&mut Context::from_waker(&waker)).is_ready() {
            *slot = None;
            left -= 1;
        }
    }
}

struct Sleep { until: Instant, started: bool }
impl Future for Sleep {
    type Output = ();
    fn poll(mut self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<()> {
        if Instant::now() >= self.until { return Poll::Ready(()); }
        if !self.started { // a thread per timer is silly, but it shows the contract
            self.started = true;
            let (until, waker) = (self.until, cx.waker().clone());
            thread::spawn(move || {
                thread::sleep(until.saturating_duration_since(Instant::now()));
                waker.wake();
            });
        }
        Poll::Pending
    }
}
fn sleep(ms: u64) -> Sleep { Sleep { until: Instant::now() + Duration::from_millis(ms), started: false } }

fn main() {
    let start = Instant::now();
    let job = |name: &'static str, ms| -> Job { Box::pin(async move {
        sleep(ms).await;
        println!("{name} after {} ms", start.elapsed().as_millis());
    }) };
    run(vec![job("slow", 200), job("fast", 100)]);
    assert!(start.elapsed() < Duration::from_millis(290)); // together, not one after the other
}
```

Real runtimes replace the timer thread with a *timer wheel* and add a *reactor* that waits for sockets with [epoll](lesson:epoll). Then they run the queue on several threads. The [runtime project](guide:build-runtime) takes this code there step by step.

(This `Sleep` keeps the first waker it gets. A correct one must store the newest, because a future may be moved to a different task between polls. It's one of the first things to fix.)

## The rule of cooperation

A task runs until an `.await` that has to wait. One whose result is already there doesn't stop it, and nobody can interrupt it. If it computes for 200 ms, or calls a blocking function, every other task on that thread waits for 200 ms. If you know Node, this is the same as blocking the event loop. Move long computation to `spawn_blocking` or a thread pool.

Aim for less than about 100 microseconds between two awaits.

## Cancellation

To cancel a future, you drop it. It simply never continues after its current `.await`. That's elegant and dangerous. Everything before that point has happened, and nothing after it will:

```text
let n = socket.read(&mut buf).await?;   // bytes are taken from the socket
file.write_all(&buf[..n]).await?;       // dropped here: those bytes are gone
```

If this future is one branch of a `select!` in a loop, and another branch wins, data is lost. A function that loses nothing when dropped at any await is called *cancel safe*. Tokio's documentation says for each function whether it is.

:::myth
Async makes a program faster.
---
Each request takes the same time or slightly longer. Async lets one machine hold more *waiting* requests at once. For work that computes, or for fifty connections, threads are simpler and often quicker.
:::

:::debate async Rust or threads?
**Async:** tens of thousands of connections, timeouts and cancellation that compose, and most of the network libraries.

**Threads:** ordinary stack traces, no `Pin`, no function colouring, and the kernel takes care of fairness. Linux handles ten thousand threads well.

For a proxy or a chat server, use async. For a database's storage threads or a batch job, use threads. Many systems use async at the edge and threads in the core.
:::

:::try Extend the runtime
1. Run the program. Add ten thousand jobs that sleep for a second. What happens to the number of threads?
2. Replace the timer threads with one thread and a `BinaryHeap` of deadlines.
3. Break the contract: remove `waker.wake()`. How does the failure look from the outside? How would you find it?
4. Write `yield_now()`: it returns `Pending` once and wakes itself immediately. Use it in a job that computes.
5. Write `join(a, b)`, which polls two futures and finishes when both have.
:::

:::quiz
? A future returns `Pending`, but nobody will call its waker. What happens?
- The runtime polls it again after a short time
- The program ends with an error about the task
+ The task never runs again, without any error
> The waker is the only way back into the queue.
? What does the compiler produce from an `async fn`?
+ A struct that stores its progress between polls
- A thread with a small stack that can be paused
- A callback for each line that contains an await
> The state holds the variables that are needed after each await.
? A handler hashes a password for 300 ms on the runtime's thread. What do others notice?
- Nothing, as the runtime switches tasks by time
+ All tasks on that thread wait for 300 ms
- Only tasks that use the same socket must wait
> Tasks switch only at an await. Use `spawn_blocking` for this.
? How do you cancel a Rust future?
= drop it
= drop
= by dropping it
= dropping it
> It then stops at its current await. Think about what was half done at that point.
? Why is a `read` in one branch of a `select!` loop dangerous unless it is cancel safe?
~ If another branch finishes first, the read future is dropped. If it had already taken bytes from the socket into a buffer it owned, those bytes are lost and the next read continues after them.
> `read_exact` is a typical example that is not cancel safe. Keep the partial buffer outside the future.
:::
