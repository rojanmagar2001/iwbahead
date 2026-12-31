:::predict
Your server sends a 5-byte header with one `write`, then a 100-byte body with another. On the local network, every request takes 40 ms. The CPU does nothing. What is waiting?
---
Two well-meant features wait for each other. *Nagle's algorithm* holds back the small second packet until the first is acknowledged. The other side *delays its acknowledgement* by up to 40 ms, hoping to send it along with some data. Setting `TCP_NODELAY`, or sending both parts with one call, removes the wait.
:::

## A listening socket has two queues

`listen(fd, backlog)` makes the kernel do the handshakes by itself. Your program isn't involved until they are done.

- The **SYN queue** holds connections in the middle of a handshake.
- The **accept queue** holds finished ones that wait for your `accept`.

If your program calls `accept` too slowly, the accept queue fills up. By default, Linux then drops the final packet of the handshake. The client believes it is connected, sends its request, and gets no answer until retries succeed. From outside this looks like random delays of one or three seconds.

```console
$ ss -ltn
State   Recv-Q  Send-Q  Local Address:Port
LISTEN  129     128     0.0.0.0:6379
$ nstat -az TcpExtListenOverflows
TcpExtListenOverflows   3911
```

For a listening socket, `Recv-Q` is the current length and `Send-Q` the limit. This queue is full. The limit is the smaller of your `backlog` and `net.core.somaxconn`.

## Two windows

A sender may have only so many unacknowledged bytes on their way. Two limits apply, and the smaller wins:

- The **receive window**: how much room the *receiver* has left. This is flow control, and it is what makes [backpressure](lesson:epoll) work.
- The **congestion window**: how much the *network* seems to handle. The sender finds out by sending more until something is lost.

The congestion window starts at about 10 packets, some 14 KB, and doubles every round trip at first. So on a new connection with a round trip of 100 ms, sending 14 KB takes one round trip, and 200 KB takes four or more. That's *slow start*, and a strong reason to reuse connections.

The speed of a connection is at most **window / round-trip time**. To fill 1 Gbit/s over 100 ms, you need 12.5 MB in flight. This product is called the *bandwidth-delay product*.

## Closing is harder than opening

`close` says "I am done sending, and I won't read any more". If the other side then sends something, or data was still unread in your buffer, the kernel answers with a **reset** (RST). A reset can destroy data that you sent but the client hadn't read yet. That is how a server that answers "413 Too Large" and closes at once shows up as "connection reset" in the client.

The polite way: `shutdown(SHUT_WR)`, then read until 0 or until a short timeout, then `close`.

The side that closes **first** ends up in `TIME_WAIT` for 60 seconds, so late packets can't be mistaken for part of a new connection. On a server that needs to restart, this can block the port: `Address already in use`. Set `SO_REUSEADDR` before `bind`. Rust's `TcpListener` does so already on Unix.

## A dead peer is silent

If the other machine loses power, no packet tells you so. A connection that only reads will wait forever. You have two defences:

- **Your own timeouts and heartbeats.** They also catch a peer whose machine is alive but whose program is stuck. Always have these.
- **TCP keepalive.** It is off by default, and the first probe comes after two hours unless you change that.

For a peer that vanishes while you *send*, `TCP_USER_TIMEOUT` limits how long the kernel retries. The default is around 15 minutes.

## Framing

TCP delivers a [stream of bytes](lesson:syscalls), so your protocol must mark where messages end. There are two common ways: a length in front, or a delimiter. Here is the first, written to handle data that arrives in any pieces:

```rust
/// Takes one complete message from the front of `buf`, if there is one.
/// Format: a 4-byte length in network order, then that many bytes.
fn next_frame(buf: &mut Vec<u8>, max: usize) -> Result<Option<Vec<u8>>, &'static str> {
    let Some(head) = buf.first_chunk::<4>() else { return Ok(None) };
    let len = u32::from_be_bytes(*head) as usize;
    if len > max { return Err("message too large"); } // check BEFORE allocating
    if buf.len() < 4 + len { return Ok(None); }       // wait for the rest
    let frame = buf[4..4 + len].to_vec();
    buf.drain(..4 + len);
    Ok(Some(frame))
}

fn main() {
    let mut buf = Vec::new();
    let sent = [&[0, 0, 0, 2][..], b"hi", &[0, 0, 0, 3][..], b"you"].concat();
    let mut got = Vec::new();
    for byte in sent { // the worst case: one byte at a time
        buf.push(byte);
        while let Some(f) = next_frame(&mut buf, 1024).unwrap() { got.push(f); }
    }
    assert_eq!(got, [b"hi".to_vec(), b"you".to_vec()]);
    assert!(next_frame(&mut vec![255; 4], 1024).is_err());
}
```

The test feeds one byte at a time. Do that for every parser of network data you ever write. It finds most framing bugs in a second.

:::myth
If `write` succeeded, the other side received the data.
---
It is in your kernel's send buffer. The other machine may be off. Even a TCP acknowledgement says only that its *kernel* has the bytes, not that the program read them. If you need to know, the program at the other end must answer.
:::

:::debate always set TCP_NODELAY?
**For:** request and response protocols suffer from Nagle's algorithm. Go sets it on every connection by default. If you buffer your writes yourself, it has no downside.

**Against:** a program with many tiny writes then sends many tiny packets, each with 40 or more bytes of headers. Nagle was invented for exactly those programs.

Buffer each response completely, send it with one call, and set `TCP_NODELAY`.
:::

:::try Reproduce the classics
1. Write a client that sends a header and body in two writes, and a server that answers after both. Measure over a network, or with `tc qdisc add dev lo root netem delay 1ms`.
2. Set `TCP_NODELAY` and measure again. Then try it with one write and without the option.
3. Write a server that never calls `accept`. Connect 200 clients. What does each client see? What does `ss -ltn` show?
4. Add a packet loss of 1% with `tc netem`, and compare the throughput at 1 ms and 100 ms.
5. Pull the plug: drop packets with `iptables` in the middle of a connection. How long until your program notices?
:::

:::quiz
? Clients sometimes wait 1 or 3 seconds to connect, and the server's CPU is idle. What do you check first?
+ The accept queue, for overflows
- The receive window of the clients
- The number of sockets in TIME_WAIT
> `ss -ltn` shows its length and limit, and `nstat` counts the overflows.
? A server sends an error and closes while the client is still uploading. The client reports a reset. Why?
- The error message was larger than one packet
+ Closing with unread data makes the kernel send RST
- The client had not set TCP_NODELAY on its side
> Shut down the sending side, read what is left for a while, then close.
? How fast can one connection be with a window of 1 MB and a round trip of 100 ms?
- About 1 MB per second at most
- About 100 MB per second at most
+ About 10 MB per second at most
> Window divided by round-trip time. A larger window, or a closer server, raises it.
? Which socket option turns off Nagle's algorithm?
= TCP_NODELAY
= nodelay
> In Rust: `stream.set_nodelay(true)`.
? A peer loses power while your program waits in read. What happens, and what should you do about it?
~ Nothing happens. No packet arrives, so the read waits forever. The program needs its own timeout or heartbeat, because TCP keepalive is off by default and very slow, and it would not notice a program that is stuck on a healthy machine.
> Every wait on the network needs a limit.
:::
