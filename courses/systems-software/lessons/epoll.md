:::predict
One thread serves 10,000 connections. If it calls `read` on the first, and that client sends nothing, the other 9,999 wait. How can one thread know which ones have data?
---
It asks the kernel. `epoll` keeps a list of descriptors you care about, and `epoll_wait` returns those that are ready. The thread sleeps in that one call and nowhere else.
:::

## Two changes

An event loop needs both:

1. **Non-blocking sockets.** With `O_NONBLOCK`, `read` on an empty socket returns `EAGAIN` and doesn't sleep.
2. **Readiness.** Some call that says which sockets are worth trying.

The older `select` and `poll` need the full list of descriptors on every call, so each call takes time in proportion to *all* connections. `epoll` keeps the list in the kernel, and returns only the ready ones. With 10,000 connections and 20 of them active, that is the difference between 10,000 checks and 20.

## Three calls

- `epoll_create1` makes an instance, which is itself a descriptor.
- `epoll_ctl` adds, changes or removes a descriptor, with the events you want and 64 bits of your own data.
- `epoll_wait` sleeps until something is ready, and fills an array with events.

Here is an echo server on one thread. It is complete, and it tests itself:

```rust
use std::collections::HashMap;
use std::io::{self, ErrorKind, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::os::fd::{AsRawFd, RawFd};

fn check(n: libc::c_int) -> io::Result<libc::c_int> {
    if n < 0 { Err(io::Error::last_os_error()) } else { Ok(n) }
}
fn watch(ep: RawFd, fd: RawFd) -> io::Result<()> {
    let mut ev = libc::epoll_event { events: libc::EPOLLIN as u32, u64: fd as u64 };
    check(unsafe { libc::epoll_ctl(ep, libc::EPOLL_CTL_ADD, fd, &mut ev) }).map(drop)
}

/// Copies what has arrived. Returns false when the client is gone.
fn echo(c: &mut TcpStream) -> io::Result<bool> {
    let mut buf = [0; 4096];
    match c.read(&mut buf) {
        Ok(0) => Ok(false),
        Ok(n) => c.write_all(&buf[..n]).map(|_| true), // wrong for large data: see below
        Err(e) if e.kind() == ErrorKind::WouldBlock => Ok(true),
        Err(e) => Err(e),
    }
}

fn serve(listener: TcpListener) -> io::Result<()> {
    listener.set_nonblocking(true)?;
    let ep = check(unsafe { libc::epoll_create1(libc::EPOLL_CLOEXEC) })?;
    watch(ep, listener.as_raw_fd())?;
    let mut clients: HashMap<RawFd, TcpStream> = HashMap::new();
    let mut events = [libc::epoll_event { events: 0, u64: 0 }; 64];
    loop {
        let n = check(unsafe { libc::epoll_wait(ep, events.as_mut_ptr(), 64, -1) })?;
        for i in 0..n as usize {
            let fd = events[i].u64 as RawFd;
            if fd == listener.as_raw_fd() {
                if let Ok((c, _)) = listener.accept() {
                    c.set_nonblocking(true)?;
                    watch(ep, c.as_raw_fd())?;
                    clients.insert(c.as_raw_fd(), c);
                }
            } else if let Some(c) = clients.get_mut(&fd) {
                if !echo(c).unwrap_or(false) { clients.remove(&fd); } // closing also unregisters
            }
        }
    }
}

fn main() -> io::Result<()> {
    let listener = TcpListener::bind("127.0.0.1:0")?;
    let addr = listener.local_addr()?;
    std::thread::spawn(move || serve(listener));
    let mut idle = Vec::new();
    for _ in 0..50 { idle.push(TcpStream::connect(addr)?); } // these say nothing
    let mut c = TcpStream::connect(addr)?;
    c.write_all(b"hello")?;
    let mut back = [0; 5];
    c.read_exact(&mut back)?;
    assert_eq!(&back, b"hello");
    Ok(())
}
```

(A real loop retries `epoll_wait` on `EINTR`. This one would stop at the first signal.)

## The write that blocks

The comment "wrong for large data" marks the most common design error. If a client reads slowly, the socket's send buffer fills up and `write` returns `EAGAIN`. `write_all` on a non-blocking socket then fails, and you have sent half of the answer.

The right way: each connection has its own **output buffer**. Try to write. Keep what remains, and add `EPOLLOUT` to the watched events. When the socket is writable, continue. When the buffer is empty, *remove* `EPOLLOUT` again. A socket is writable nearly all the time, so otherwise the loop would never sleep.

And put a limit on that buffer. A client that sends requests and never reads the answers will otherwise fill your memory. At the limit, stop reading from that client. This is *backpressure*, and it works because TCP passes it on: your receive buffer fills, and the client's own `write` blocks.

## Level and edge

| Mode | You are told | You must |
|---|---|---|
| Level-triggered (default) | whenever there is data | nothing special: leftovers are reported again |
| Edge-triggered (`EPOLLET`) | when *new* data arrives | read until `EAGAIN`, every time |

With edge-triggered mode, reading only once can strand data in the buffer. No new event comes, and the connection hangs. It saves some calls, and it makes one loud connection able to keep the thread busy. Start level-triggered.

## Files are always ready

epoll doesn't work for ordinary files. `epoll_ctl` refuses them, and a read that misses the [page cache](lesson:read-path) blocks the thread, non-blocking flag or not. That is why Node and Tokio do file work on a pool of threads, and one of the reasons why [io_uring](lesson:uring) exists.

:::myth
The Node event loop is a JavaScript feature.
---
It's this loop, in a C library called libuv: `epoll_wait` on Linux, then run the callbacks of whatever is ready. Nginx and Redis have the same one. Once you've written it, all three look familiar.
:::

:::debate one event loop, or one per core?
**One:** no locks, and every command is atomic by nature. Redis runs commands on a single thread and does over 100,000 per second.

**One per core:** uses the machine. `SO_REUSEPORT` gives each its own listening socket, and the kernel spreads connections. But a busy connection can't move to an idle core, and shared state needs care.

Begin with one. It will take you further than you expect.
:::

:::try Break the echo server
1. Run it and connect with `nc`. Watch the calls with `strace -f`.
2. Send 10 MB without reading the answer. What happens? Now add the output buffer and `EPOLLOUT`.
3. Forget to remove `EPOLLOUT` and look at `top`.
4. Switch to `EPOLLET` with a 10-byte read buffer, and send 100 bytes. Explain what you get back.
5. Open 10,000 connections. Which limits do you hit first?
:::

:::quiz
? A server registers EPOLLOUT for every socket all the time. What is the result?
- Writes are sent earlier than they would be
+ The loop wakes constantly and uses a full core
- Reads are blocked until all writes are done
> An idle socket is always writable. Watch for it only while you have something left to send.
? With EPOLLET, a handler reads once and returns with data still in the buffer. What happens?
+ No event comes until more data arrives
- The event is repeated on the next call
- The kernel discards the part left over
> Read until EAGAIN, or use level-triggered mode.
? A client sends requests but never reads the answers. What protects the server's memory?
- A larger send buffer for this one client
- Edge-triggered events for its socket
+ A limit on its output, then no more reading
> TCP then slows the client down for you.
? What does a read on a non-blocking socket return when there is no data yet?
= EAGAIN
= EWOULDBLOCK
> It means "not now". Zero bytes would mean that the other side has closed.
? Why does Node use a thread pool for files but not for sockets?
~ Sockets can report readiness through epoll, so one thread can wait for all of them. Regular files always count as ready, and a read that misses the page cache blocks the calling thread, so it must happen on another thread.
> io_uring gives both kinds one asynchronous interface.
:::
