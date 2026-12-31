:::predict
You want to show that walking a table by column is slower than by row. You write both loops for a table of 4096 by 4096 numbers, compile with `-O`, and get 5.9 ms and 5.9 ms. The theory is sound. What happened?
---
The compiler noticed that the order doesn't change the sum, and swapped your loops. Both versions ran by row. This is a real result from preparing this course. The benchmark was fine. It just didn't measure what it said.
:::

## The optimiser is your opponent

A benchmark is a program whose result nobody needs. An optimiser removes work whose result nobody needs. So the first question for any surprising number is: *did the work happen?*

`std::hint::black_box` returns its argument, but the compiler must assume that it could do anything with it:

```rust
use std::hint::black_box;
use std::time::Instant;

fn main() {
    let n = 4096usize;
    let table = vec![1u32; n * n];

    let t = Instant::now();
    let mut sum = 0u64;
    for r in 0..n { for c in 0..n { sum += table[r * n + c] as u64; } }
    black_box(sum); // someone "uses" the result, so the loop must run
    println!("by row    {:?}", t.elapsed());

    let t = Instant::now();
    let mut sum = 0u64;
    for c in 0..n { for r in 0..n { sum += table[black_box(r * n + c)] as u64; } }
    black_box(sum); // the box inside keeps the order as written
    println!("by column {:?}", t.elapsed());
}
```

Now the difference appears. But the box inside the loop also costs time and prevents vector instructions, so the two loops are no longer comparable in every respect. Every fix to a benchmark changes what it measures. When it matters, look at the machine code with `cargo asm` or on godbolt.org.

## One number is no number

Run anything twice and you get two results. The spread comes from other processes, CPU frequency, interrupts, cache state, even the memory addresses your program happened to get. So:

- **Repeat**, and look at the distribution. The minimum or median says something about the code. The mean mixes in everything else.
- **Interleave** the versions: A B A B, not A A B B. The machine drifts, for example when it gets warm.
- **Check your noise.** Compare a version with itself. If that shows 4%, a 3% improvement means nothing.

`criterion` does the statistics for you in Rust. It also stores the last run and tells you if a change is significant.

:::myth
A faster microbenchmark means a faster program.
---
In isolation, a function has the whole cache and a perfectly trained branch predictor. In the program it competes with everything else. A lookup table can win the microbenchmark and slow down the application, because it pushes other data out of the cache. Always confirm with the real workload.
:::

## Latency needs different care

Say you test a server with ten clients. Each sends a request, waits for the answer, then sends the next. The server freezes for one second. How many slow requests do you record?

Ten: one for each client. But in reality, users would have kept arriving during that second, and hundreds would have waited. Your test stopped asking at exactly the moment when the server was in trouble. This is **coordinated omission**, and it makes bad tails look excellent.

The fix is to send at a fixed rate, and to measure from the time each request *should have* been sent. Tools that do this include `wrk2`, `oha` with `-q` and its latency correction, and `k6` with an arrival-rate executor. [Tail latency](lesson:tail-latency) builds on this.

## Compare like with like

Before you publish "my server beats Redis", check:

- Do both do the same work? Is persistence on in one and off in the other?
- Is the load generator the bottleneck? Watch its CPU.
- Is the data larger than RAM, or is this a test of the [page cache](lesson:read-path)?
- Is it a debug build? It happens to everybody once.
- Would you believe this result if it went the other way?

The last one is the best filter. People check the numbers they don't like and publish the ones they do.

## Write it down so it can be repeated

A result without its conditions is a rumour. Record the commit, the exact command, the CPU, the kernel, the size of the data, and how many runs you made. In your projects, put it in a script. In six months you will want to know if it got slower.

:::debate should benchmarks run in CI?
**For:** slowdowns arrive as fifty changes of 1%, and only a machine that checks every commit will notice.

**Against:** shared CI runners vary by 10% or more from run to run. Alarms that are mostly false get ignored.

A middle way: in CI, count *instructions* with a tool based on Valgrind, because they hardly vary. Measure time on a quiet machine, nightly.
:::

:::try Get fooled, then stop getting fooled
1. Run the program above without either `black_box`. Then try the column loop with only the outer one. What do you see, and why?
2. Benchmark a `Vec<u64>` lookup against a `HashMap` for 10, 1000 and 1,000,000 items, with `criterion`.
3. Compare the same function with itself, 20 times. What is your noise?
4. Write a server that sleeps for 500 ms once every 10 seconds. Test it with `wrk` and with `wrk2` at a fixed rate, and compare the p99.
5. Take a benchmark from a project's README and list what it doesn't tell you.
:::

:::quiz
? A benchmark reports that adding up a million numbers takes 0 ns. What is the likely reason?
- The numbers were already in the cache
+ The compiler removed a sum nobody used
- The clock is too coarse for such a test
> Pass the result to `black_box`. Then check that the time grows when the input does.
? You compare a function with itself and get a difference of 5%. What does this tell you?
- The function is affected by random input
- The benchmark needs a faster computer
+ Differences below about 5% are noise here
> Reduce the noise, or accept only larger improvements.
? A closed-loop load test shows an excellent p99, but users complain about pauses. Why could both be true?
+ The test sent almost nothing during each pause
- The test ran from a location nearer the server
- The test measured the median and not the tail
> This is coordinated omission. Use a fixed arrival rate and count from the intended start.
? Which Rust function stops the optimiser from seeing through a value?
= black_box
= std::hint::black_box
= hint::black_box
= black_box()
> Use it on inputs, so nothing is computed in advance, and on results, so nothing is thrown away.
? Why confirm a microbenchmark win with the whole application?
~ In isolation the function has the caches and the branch predictor to itself. In the real program it shares them, and it may be a small part of the total time. The change can gain nothing or even make things slower.
> A microbenchmark is good for explaining a result, and poor at predicting one.
:::
