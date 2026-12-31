:::predict
A proxy receives a request and passes it to a server behind it. That sounds like copying bytes from one socket to another. Why do people spend their careers on it?
---
Because it sits in front of everything. It handles hostile clients, slow servers, broken protocols, certificates, retries and restarts without losing a connection. At a million requests a second, even a rare mistake happens constantly.
:::

## The life of a request in a proxy

1. Accept the connection, and do the TLS handshake.
2. Parse the request, defensively.
3. Choose a server: by route, by health, by load.
4. Take a connection from the **pool**, or open one.
5. Stream the body there and the answer back, at the speed of the slower side.
6. Return the connection to the pool, if it's still clean.

Points 4 to 6 hold most of the difficulty. A handshake with a remote server costs several round trips, so good reuse is most of the performance. When Cloudflare replaced Nginx with its own Pingora in Rust, sharing the pool between *threads* rather than keeping one per process raised the reuse for one large customer from 87.1% to 99.92%.

## Three versions of HTTP

| | Transport | Many requests at once | Weakness |
|---|---|---|---|
| HTTP/1.1 | TCP | one after the other per connection | browsers open six connections |
| HTTP/2 | TCP | streams, mixed on one connection | one lost packet stops all streams |
| HTTP/3 | QUIC over UDP | independent streams | more CPU, sometimes blocked |

The weakness of HTTP/2 is called **head-of-line blocking**. TCP delivers in order, so everything after a lost packet waits, including data for other streams. HTTP/2 solved it at its own level and left it in the one below. That is why QUIC exists: it has streams, encryption and loss recovery of its own, in user space, on top of UDP.

QUIC also identifies a connection by an *ID* and not by addresses. Your phone changes from Wi-Fi to mobile, and the download carries on.

## Backpressure across two sockets

The server behind you is fast, and the client is on a train. If you read as fast as the server sends, the rest piles up in your memory. With ten thousand such clients, you are out of it. So read from one side only as much as the other can take: a fixed buffer for each direction, and stop reading when it's full. [TCP](lesson:tcp-servers) passes that on to the server. HTTP/2 needs its own windows per stream, because all of them share the connection.

## Where the bugs are

**Request smuggling.** A request has both `Content-Length` and `Transfer-Encoding`. Your proxy believes one, the server behind believes the other. They disagree about where the request ends, and the rest of an attacker's request becomes the beginning of someone else's. The rule: if anything is ambiguous, reject it.

```rust
/// How the body's length is given. An ambiguous request is refused.
#[derive(Debug, PartialEq)]
enum Body { None, Length(u64), Chunked }

fn body(headers: &[(&str, &str)]) -> Result<Body, &'static str> {
    let all = |name: &str| headers.iter()
        .filter(|(n, _)| n.eq_ignore_ascii_case(name)).map(|(_, v)| *v).collect::<Vec<_>>();
    let (lengths, encodings) = (all("content-length"), all("transfer-encoding"));
    match (&lengths[..], &encodings[..]) {
        ([], []) => Ok(Body::None),
        ([], [e]) if e.eq_ignore_ascii_case("chunked") => Ok(Body::Chunked),
        // Digits only: `parse` alone would also accept "+5".
        ([n], []) if n.bytes().all(|b| b.is_ascii_digit()) =>
            n.parse().map(Body::Length).map_err(|_| "bad length"),
        _ => Err("ambiguous or unsupported framing"),
    }
}

fn main() {
    assert_eq!(body(&[("Content-Length", "5")]), Ok(Body::Length(5)));
    assert!(body(&[("Content-Length", "5"), ("Transfer-Encoding", "chunked")]).is_err());
    assert!(body(&[("Content-Length", "5"), ("content-length", "6")]).is_err());
    assert!(body(&[("Content-Length", "+5")]).is_err());
}
```

**Slow clients.** One sends a header with one byte every ten seconds and holds a slot. Every phase needs a timeout: headers, body, idle, total.

**Retries.** A request that failed on a *reused* connection may have reached the server or not. Repeat only those that are safe to repeat, or that you know were never sent. And limit retries to a share of the traffic, such as 10%. Otherwise, a struggling server gets three times the load exactly when it can't take it.

## Restarting without anyone noticing

A proxy is updated every week, and has connections that last for hours. The new process must take over the **listening socket**. It gets the descriptor from the old one, over a Unix socket with `SCM_RIGHTS`. The new one accepts, and the old one finishes what it has and exits. The [accept queue](lesson:tcp-servers) belongs to the socket and not to the process, so no connection is lost.

## Below the socket

For the highest rates, the kernel's network stack itself is the bottleneck. `sendfile` and `splice` avoid copies through user space. *kTLS* encrypts in the kernel or the network card. [XDP](lesson:ebpf) handles packets before the kernel builds its structures. Facebook's Katran and Cloudflare's Unimog balance load that way.

:::myth
HTTP/3 is always faster than HTTP/2.
---
It's faster with packet loss and for first connections, so on mobile networks. In a data centre with almost no loss, TCP has decades of optimisation and hardware support. QUIC often needs noticeably more CPU there for the same throughput.
:::

:::debate write a proxy with async or with a loop per core?
**Async with a shared pool (Pingora, Tokio):** any thread can use any connection. More reuse, less code.

**One loop per core (Nginx, Envoy):** no locks between cores. But each has its own pool, and one busy client can overload a core while the others are idle.

If the servers behind are far away, reuse matters more. If they're in the same rack, the second is attractive.
:::

**Is this your field?** You like protocols and precise specifications, and enjoy defending against bad input. Study next: [*High Performance Browser Networking*](https://hpbn.co/), then RFC 9110 and 9000. Projects: Pingora, hyper, Quinn, rustls, Linkerd's proxy.

:::try Take the tour
1. Write a TCP proxy with your own runtime: copy in both directions, with fixed buffers and correct closing of each half.
2. Make the client slow with `curl --limit-rate 10k` and the server fast. Does your memory grow?
3. Add a pool for HTTP/1.1. Measure with and without it, with `tc netem delay 20ms`.
4. Compare HTTP/2 and HTTP/3 at 0% and 2% packet loss.
5. Read how `hyper` decides whether it can reuse a connection.
:::

:::quiz
? One TCP packet is lost on an HTTP/2 connection with 20 streams. What happens?
- Only the stream that the packet belongs to waits
+ All 20 streams wait until it is sent again
- The connection is closed and opened again
> TCP hands data over in order and knows nothing about streams. QUIC does.
? A request has both Content-Length and Transfer-Encoding. What is the safest thing for a proxy to do?
+ Reject the request with an error
- Use whichever header came first
- Forward it and let the server decide
> Two parsers that disagree are the basis of request smuggling. RFC 9112 allows other handling, but rejecting is simplest.
? Why do proxies limit how many retries they send?
- To keep the size of the access log small
- To follow the limits in the HTTP standard
+ To avoid adding load to a server in trouble
> Without a limit, retries turn a small problem into an outage.
? Over which transport protocol does QUIC run?
= UDP
= udp
> New transport protocols do not get through many firewalls, so it hides in an old one.
? How can a proxy restart without refusing a single connection?
~ The old process passes the listening socket to the new one as a file descriptor. The new process starts to accept while the old one finishes its open requests. The queue of waiting connections belongs to the socket, so it is not lost.
> For very long connections the old process needs a deadline.
:::
