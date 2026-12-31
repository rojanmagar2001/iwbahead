A server that speaks Redis's protocol can be tested with the real tools: `redis-cli`, `redis-benchmark` and existing client libraries. That makes this the best first server to build. Expect 1,000 to 1,500 lines and five weeks.

**Read first:** [TCP for servers](lesson:tcp-servers), [epoll](lesson:epoll) and [Tail latency](lesson:tail-latency).

Build it on [your own runtime](guide:build-runtime). If that isn't stable yet, use Tokio and switch later. Keep the code that touches sockets in one module, so that you can.

## Stage 1: the protocol

RESP is simple text with lengths. The client sends `GET name` like this:

```text
*2\r\n$3\r\nGET\r\n$4\r\nname\r\n
```

An array of two, then a string of three bytes, then one of four. Answers begin with `+` (short text), `-` (error), `:` (number), `$` (bytes) or `*` (array). A missing value is `$-1\r\n`.

```rust
/// Reads one command from the front of `buf`.
/// Ok(None) means "incomplete, wait for more". The number is how many bytes were used.
fn parse(buf: &[u8]) -> Result<Option<(Vec<&[u8]>, usize)>, &'static str> {
    fn number(buf: &[u8], at: usize, mark: u8) -> Result<Option<(usize, usize)>, &'static str> {
        let Some(rest) = buf.get(at..).filter(|r| !r.is_empty()) else { return Ok(None) };
        if rest[0] != mark { return Err("unexpected byte"); }
        let Some(end) = rest.windows(2).position(|w| w == b"\r\n") else {
            return if rest.len() > 32 { Err("number too long") } else { Ok(None) };
        };
        let text = std::str::from_utf8(&rest[1..end]).map_err(|_| "not a number")?;
        Ok(Some((text.parse().map_err(|_| "not a number")?, at + end + 2)))
    }
    let Some((count, mut at)) = number(buf, 0, b'*')? else { return Ok(None) };
    if count > 1024 * 1024 { return Err("too many parts"); }
    let mut parts = Vec::new(); // not with_capacity(count): the client chose that number
    for _ in 0..count {
        let Some((len, start)) = number(buf, at, b'$')? else { return Ok(None) };
        if len > 512 << 20 { return Err("too long"); }
        let Some(part) = buf.get(start..start + len + 2) else { return Ok(None) };
        if !part.ends_with(b"\r\n") { return Err("missing line end"); }
        parts.push(&part[..len]);
        at = start + len + 2;
    }
    Ok(Some((parts, at)))
}

fn main() {
    let whole = b"*2\r\n$3\r\nGET\r\n$4\r\nname\r\n";
    for cut in 0..whole.len() { assert_eq!(parse(&whole[..cut]), Ok(None)); }
    let (parts, used) = parse(whole).unwrap().unwrap();
    assert_eq!((parts, used), (vec![&b"GET"[..], b"name"], whole.len()));
    assert!(parse(b"*1\r\n$-5\r\n").is_err());
}
```

**Done when** `cargo fuzz` runs for ten minutes without a panic.

## Stage 2: commands

`PING`, `ECHO`, `GET`, `SET` (with `EX`, `PX`, `NX`, `XX`), `DEL`, `EXISTS`, `INCR`, `EXPIRE`, `TTL`. Everything in a `HashMap<Vec<u8>, Entry>` on one thread. `redis-cli` asks for `COMMAND` when it starts. An empty array is enough as an answer.

Expiring has two halves. **Lazy:** check at access. **Active:** a timer takes a small random sample ten times a second, and deletes what has expired. Without the second, keys that nobody reads stay forever.

**Done when** `redis-cli` works, and a client library in your favourite language can't tell the difference.

## Stage 3: pipelining

Clients send many commands without waiting for answers. Process everything that's complete in the buffer, collect the answers, and send them with **one** write.

```console
$ redis-benchmark -p 7000 -t set,get -n 1000000 -c 50 -P 16
```

**Done when** `-P 16` gives at least five times the throughput of `-P 1`. Explain with `strace -c` why.

## Stage 4: hostile clients

- One sends commands and never reads the answers. Your memory has to stay limited.
- One sends one byte per second.
- One claims that a gigabyte is coming.
- 20,000 connect at once. What happens at the descriptor limit? A loop that fails in `accept` and immediately tries again uses 100% CPU.

**Done when** each case has a test, and a normal client doesn't notice any of them.

## Stage 5: durability

Write each changing command to an *append-only file*, with the checksum from the [WAL lesson](lesson:wal), and read it back at the start. Log an expiry as an absolute time, or every restart will extend it. Offer the same three choices as Redis: sync always, once a second, or never.

With "always", use group commit: process all commands from one round of the event loop, sync once, and send the answers only **then**.

**Done when** `kill -9` during a benchmark with "always" loses no confirmed write. Check this with a client that keeps a list of them.

## Stage 6: explain your p99

This is the gate. Put in the [histogram](lesson:tail-latency), and trace slow requests with a time for each phase. Then measure at 20%, 50%, 70% and 90% of the maximum, at a fixed rate.

Provoke and explain at least these:

1. a `DEL` of a key with 100 MB
2. the growth of the hash table at some power of two
3. an fsync that takes 20 ms
4. one client with `-P 1000` beside many with `-P 1`

**Done when** you can show a diagram of p99 against load, and say for each bump where it comes from.

## Going further

- Sorted sets with a skip list. It's a wonderful data structure.
- `SUBSCRIBE` and `PUBLISH`: what do you do with a slow subscriber?
- Replication: `REPLICAOF`, and a follower that catches up
- Several cores, each with its own share of the keys

## What to write about

"I built a Redis, and here's where the p99 comes from", with the diagram. Compare with Redis itself honestly, and say what yours doesn't do.
