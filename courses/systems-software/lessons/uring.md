:::predict
With epoll, receiving one message takes two system calls: `epoll_wait` says that the socket is ready, and `read` fetches the data. Could it be fewer?
---
Yes. Tell the kernel in advance where to put the data, and let it say when it's *done*. With `io_uring`, requests and results travel through shared memory, so one call can submit and collect dozens of operations, and sometimes none is needed.
:::

## Readiness and completion

- **Readiness (epoll):** "You can read now." You then do the read.
- **Completion (io_uring):** "Your read is finished. The bytes are in your buffer."

Completion fits files too, because "ready" never made sense for them. Windows has worked this way for decades.

## Two rings

At setup, the kernel and the program share two ring buffers:

- the **submission queue** (SQ): you write entries, the kernel reads them
- the **completion queue** (CQ): the kernel writes results, you read them

A *submission entry* holds the operation, the descriptor, the buffer address, the length, and a 64-bit `user_data`. A *completion entry* holds your `user_data` and a result, which is what the plain call would have returned, with a negative error code on failure.

```text
you:     fill SQ entries  ──▶  advance the tail (Release)
         io_uring_enter(submit 8, wait for 1)
kernel:  does the work    ──▶  fills CQ entries, advances its tail
you:     read CQ entries (Acquire)  ──▶  advance the head
```

The heads and tails are [atomics with release and acquire](lesson:ordering), exactly like the ring buffer you built between two threads. One of the two threads just happens to be the kernel.

Results come back **in any order**. That is what `user_data` is for: put an index or a pointer to your operation in it.

In Rust, the `io-uring` crate gives you the raw queues. It looks like this:

```text
let read = opcode::Read::new(types::Fd(fd), buf.as_mut_ptr(), len)
    .offset(0).build().user_data(42);
unsafe { ring.submission().push(&read)?; }
ring.submit_and_wait(1)?;
let done = ring.completion().next().unwrap();
assert_eq!(done.user_data(), 42);
let n = done.result(); // bytes, or a negative errno
```

## What it can do beyond reading

- **Batches.** Sixty-four operations with one system call.
- **Links.** "Write, and then fsync, but only if the write worked", without coming back to you in between.
- **Multishot.** One `accept` or `recv` request that keeps producing completions.
- **Registered files and buffers.** The kernel checks and pins them once, not for each operation.
- **SQPOLL.** A kernel thread watches the queue, so that submitting needs no system call. It uses a core for that.

## The buffer belongs to the kernel

Between submitting and completing, the kernel may write to your buffer at any moment. In C, you must remember not to free it. In Rust, this meets the [async](lesson:async) rule that a future can be dropped at any time. If a read's future is dropped and the buffer with it, the kernel writes into freed memory.

So a safe interface can't take `&mut [u8]`. It takes **ownership** of the buffer and gives it back with the result:

```text
let (result, buf) = file.read_at(buf, 0).await;
```

This is why io_uring didn't simply become the engine inside existing runtimes. `tokio-uring`, `monoio` and `compio` are built around owned buffers from the start.

## When it pays off

For **files**, the gain is clear: real asynchronous I/O without a pool of threads. NVMe drives need many requests in flight to reach full speed. One thread that waits for each 80 µs read gets about 12,000 a second. The same thread with 64 in flight can reach hundreds of thousands.

For **sockets**, it depends. With many small messages and good batching, it does better than epoll. With few busy connections, the difference is small, and epoll is simpler to debug.

:::myth
io_uring is always faster because it avoids system calls.
---
Submitting one operation and waiting for it costs one call, just like `read`, plus the work on the rings. The gain comes from *batches* and from *many requests in flight*. If your program does one thing at a time, nothing improves.
:::

:::debate is it safe to depend on?
**For:** it's in every current distribution, it develops quickly, and databases and runtimes are adopting it.

**Against:** a large share of the kernel exploits reported to Google's bug programme in 2022 went through it. Google limited its use in Android, ChromeOS and its servers, and Docker's default profile blocks it. Your program may run where it isn't allowed.

So detect it at start-up and have a fallback. Hide it behind your own small I/O interface, so that either can sit beneath.
:::

:::try Feel the queue depth
1. Check that it works on your machine: `cat /proc/sys/kernel/io_uring_disabled` should show 0.
2. Create a 4 GB file. Read 4 KB blocks at random with `pread` and `O_DIRECT` on one thread. Count reads per second.
3. Do the same with `io_uring` at queue depths 1, 8, 32 and 128. Plot them.
4. Compare with `fio --name=t --filename=big --size=1g --bs=4k --ioengine=io_uring --iodepth=32 --rw=randread --direct=1`. How close are you?
5. Link a write and an fsync, and measure against two separate calls.
:::

:::quiz
? What is the difference between epoll and io_uring?
- epoll works with threads and io_uring without them
+ epoll reports readiness and io_uring reports results
- epoll is for reading and io_uring is for writing
> With readiness you still have to do the read yourself.
? Completions can arrive in a different order than submissions. How do you match them?
+ With the user_data value of each entry
- With the file offset in each result
- By waiting for one before submitting more
> The kernel copies it from the submission into the completion, unchanged.
? Why can a safe Rust API for io_uring not accept `&mut [u8]` for reads?
- The kernel cannot write to memory on the stack
- Slices have no fixed address during the call
+ The borrow can end while the kernel still writes
> A dropped future ends the borrow, but not the operation. Passing ownership solves it.
? One thread reads an NVMe drive with one request at a time and gets 12,000 reads a second. What do you increase to get more from the same thread?
= queue depth
= the queue depth
= iodepth
= io depth
> The drive works on many requests in parallel. A single waiting thread leaves it idle.
? When does io_uring give little or no benefit over plain read calls?
~ When the program submits one operation and waits for it before the next one. Then there is still a system call per operation and nothing to batch. It also helps little when all the data comes from the page cache and calls are large.
> The two sources of gain are batching and many requests in flight.
:::
