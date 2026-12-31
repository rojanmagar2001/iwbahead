:::predict
Each server answers 99% of requests in 10 ms, and 1% take a second. A page needs answers from 100 such servers. How many page views take a second?
---
About 63%. The page is fast only if all 100 are, and 0.99 to the power of 100 is 0.37. A rare problem on one server is the normal case for the user.
:::

## Percentiles

The *p99* is the value that 99% of requests stay below. Averages hide what you need to know: if 99 requests take 1 ms and one takes 500 ms, the mean is 6 ms, and no request took anything near that.

Two rules for working with them:

- **Never average percentiles.** The p99 of ten servers is not the mean of ten p99s. Keep a *histogram* on each, add the histograms, and calculate the percentile from the sum.
- **Measure where the user is.** The server's own number leaves out the queue in front of it, and [coordinated omission](lesson:benchmarks) can hide the rest.

A histogram with exponential buckets costs a few hundred counters and gives any percentile within a known error. HdrHistogram is the classic implementation, and this is the idea:

```rust
/// Buckets that grow by powers of two, each split in 16: at most about 6% error.
struct Histogram { counts: Vec<u64>, total: u64 }

impl Histogram {
    fn new() -> Self { Histogram { counts: vec![0; 64 * 16], total: 0 } }

    fn slot(v: u64) -> usize {
        if v < 16 { return v as usize; }
        let shift = v.ilog2() as usize - 4;
        (shift + 1) * 16 + ((v >> shift) as usize - 16)
    }
    /// The smallest value that lands in a slot.
    fn low(slot: usize) -> u64 {
        if slot < 16 { return slot as u64; }
        ((slot % 16 + 16) as u64) << (slot / 16 - 1)
    }
    fn record(&mut self, v: u64) { self.counts[Self::slot(v)] += 1; self.total += 1; }

    fn percentile(&self, p: f64) -> u64 {
        let want = (self.total as f64 * p / 100.0).ceil() as u64;
        let mut seen = 0;
        for (i, n) in self.counts.iter().enumerate() {
            seen += n;
            if seen >= want { return Self::low(i); }
        }
        0
    }
}

fn main() {
    let mut h = Histogram::new();
    for us in 1..=10_000 { h.record(us); }
    let p99 = h.percentile(99.0);
    assert!((9_300..=9_900).contains(&p99), "{p99}");
}
```

## Queues make tails

A request waits if the server is busy when it arrives. How long depends on how busy it is, and the relation isn't a straight line. For random arrivals at one worker, with service times that vary randomly:

> time in the system = service time / (1 − utilisation)

| Utilisation | Average time, for 1 ms of work |
|---|---|
| 50% | 2 ms |
| 80% | 5 ms |
| 90% | 10 ms |
| 95% | 20 ms |
| 99% | 100 ms |

The last 10% of capacity costs you everything. That's why systems with latency goals run at 50 to 70%.

*Little's law* connects three numbers for any stable system: **requests inside = arrival rate × time inside**. At 5,000 requests a second and 20 ms each, 100 are inside at any moment. If your pool has 50 workers, you already know that a queue is growing.

## Where a slow request comes from

When the p50 is fine and the p99 isn't, something happens *sometimes*:

| Cause | What it looks like |
|---|---|
| Queueing | grows with load, disappears when idle |
| One big request blocks small ones | latency of cheap calls follows expensive ones |
| [fsync](lesson:fsync) or a flush | regular spikes, a few to tens of milliseconds |
| Memory: page faults, a growing hash table | at certain sizes, or after start |
| Lock held by a paused thread | multiples of the scheduler's time slice |
| TCP retransmission | jumps of 200 ms and more |
| Garbage collection in a client | the server is innocent |

The method: record slow requests **one by one** with the time of each phase: read, waited, executed, written. A histogram tells you that there is a problem. A trace of twenty slow requests tells you what it is.

## Making tails shorter

- **Limit the queue.** When it's full, refuse at once. A quick "no" is better than an answer after the client has given up, and it stops overload from feeding itself.
- **Cut large work into pieces.** `KEYS *` in Redis blocks everyone, `SCAN` doesn't. Resizing a hash table a few buckets at a time removes the pause.
- **Hedge.** If a replica hasn't answered by the p95, ask a second one and take the first answer. This adds about 5% more load and can cut the tail drastically. It's only safe for requests that can run twice.
- **Move the slow part away.** Flush in the background, and keep the hot thread free of I/O.

:::myth
p99 only concerns 1% of users.
---
A user who loads 50 things in a session sees the p99 of a single request with a probability of about 40%. And your heaviest users, with the most data and the most requests, meet it most often.
:::

:::debate optimise the median or the tail?
**The tail:** it's what users complain about, what breaks timeouts upstream, and what fan-out multiplies.

**The median:** it is most of the CPU and so most of the bill. A lower median also reduces utilisation, which shortens the queue and thereby the tail.

Look at the shape. If p99 is three times the p50, work on the median. If it is a hundred times, something specific is wrong, so find that.
:::

This is the **gate for phase 2**: explain your own [Redis server's](guide:build-redis) p99. You need to be able to say what happens during a slow request, and prove it with a trace.

:::try Explain a tail
1. Put the histogram into your server. Report p50, p99 and p99.9 every second.
2. Load it at 20%, 50%, 80% and 95% of its maximum rate, with `wrk2` or your own client at a *fixed* rate. Plot p99 against load.
3. Compare your curve with the table above. Where does it differ, and why?
4. Add a command that takes 50 ms. Send one a second. What happens to all the others?
5. Log the ten slowest requests of each minute, with phases. Fix the largest cause, and measure again.
:::

:::quiz
? Ten servers report their p99. How do you get the p99 of all requests?
- Take the average of the ten values
- Take the largest of the ten values
+ Add up the histograms, then compute it
> Percentiles cannot be combined after the fact. Counts can.
? Utilisation goes from 80% to 95%, with random arrivals. What happens to the average time?
+ It becomes about four times as long
- It grows by about 15%, like the load
- It stays the same until 100% is reached
> 1/(1−0.8) is 5 and 1/(1−0.95) is 20.
? 2,000 requests a second arrive, and each takes 50 ms. How many are in the system on average?
= 100
> Little's law: 2,000 × 0.05.
? The p50 is 1 ms and the p99 is 200 ms at low load. What does this suggest?
- The machine needs a few more CPU cores
+ Something specific is happening now and then
- The work of each request should be optimised
> Queueing is unlikely at low load. A value near 200 ms suggests TCP retransmission. Trace the slow ones.
? Why is refusing requests when the queue is full better than accepting them all?
~ In an overload, a growing queue makes every request late. Clients time out and retry, and the server spends its capacity on answers nobody waits for. A short limit keeps the accepted requests fast and tells the others at once to back off.
> This is called load shedding.
:::
