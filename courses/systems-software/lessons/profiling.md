:::predict
A request takes 200 ms. A CPU profile of the server is almost empty: the process used 3 ms of CPU for it. Is the profiler broken?
---
No. The server was *waiting*: for a disk, a lock, a database, or a turn on the CPU. A CPU profiler shows only code that is running. For the other 197 ms you need a different view, called *off-CPU* analysis.
:::

## How a sampling profiler works

`perf` interrupts the CPU at a fixed rate, for example 99 times a second on each core, and notes which function is running and who called it. After 30 seconds you have a few thousand samples. A function in 40% of the samples used about 40% of the CPU time.

This costs very little, so you can use it on a live server. It is also statistical: with ten samples in a function, you know almost nothing about it. (99 and not 100, so that it doesn't fall into step with something that happens every 10 ms.)

```console
$ perf record -F 99 -g -p 4121 -- sleep 30
$ perf report
```

The profiler needs help to turn addresses into names and to follow the callers. In Rust, put this in `Cargo.toml`:

```text
[profile.release]
debug = "line-tables-only"
```

and build with `RUSTFLAGS="-C force-frame-pointers=yes"`. Always profile an optimised build. A debug build is slow in entirely different places.

## Reading a flame graph

A flame graph draws all samples at once:

- **Width is time.** A box twice as wide was in twice as many samples.
- **Height is call depth.** The box below is the caller.
- **The horizontal order means nothing.** It is alphabetical. This isn't a timeline.

Look for wide boxes at the **top edge**. Those functions were running themselves, not waiting for something they called. A wide box low down, such as `main`, is not news. Then ask of each wide top: is this work necessary, is it done too often, or is it just slow? The first two bring far more than the third.

```console
$ cargo install flamegraph
$ cargo flamegraph --bin server
```

A tower that appears in many separate places, like `malloc` under fifty callers, looks small each time. Use the search in the SVG to add them up.

## Below the function

When one function dominates and looks fine, ask the CPU why it is slow:

```console
$ perf stat -d ./server-bench

  12,041,223,410   cycles
   6,020,113,902   instructions     #  0.50  insn per cycle
     310,442,120   L1-dcache-load-misses
      12,003,341   branch-misses    #  1.02% of all branches
```

*Instructions per cycle* is the first thing to read. A modern core can finish four or more. A result around 0.5 means it mostly waits, usually for [memory](lesson:caches). Around 3, it is busy with real work, and you need fewer instructions, not better memory layout. Many virtual machines don't offer these counters. On those, `perf` says `<not supported>`.

## When it isn't the CPU

If threads are waiting, find out for what:

| Waiting for | Look with |
|---|---|
| disk | `iostat -x 1`, `strace -T` on the calls |
| another service | tracing, or timestamps around the call |
| a lock | `perf lock`, or `strace -f -e futex` |
| a free core | `vmstat 1`: column `r` above the number of cores |
| anything | `offcputime` from the BCC tools, which works [with eBPF](lesson:ebpf) |

Before you start, spend a minute on the **USE method**: for each resource (CPU, memory, disk, network), check its utilisation, saturation and errors. It takes a few commands, and it stops you from optimising code on a machine whose disk is full.

:::myth
Optimise the slowest function first.
---
Optimise what the *total* depends on. If a function takes 10% of the time, making it infinitely fast gains 10%. This is Amdahl's law. Calculate the best possible gain before you start, and stop if it isn't worth it.
:::

## A method that works

1. State the goal as a number: "p99 below 10 ms at 5,000 requests a second".
2. Build a load that shows the problem every time.
3. Profile. Write down what you expect to see first.
4. Change **one** thing.
5. Measure again with the same load. Keep the change only if it helped.

Step 5 is where discipline counts. About half of the clever changes do nothing, and each one you keep anyway makes the code worse for free.

:::debate profile in production or on a test system?
**Production:** only it has the real data, the real load and the real mix of requests. Sampling at 99 Hz costs around 1% or less. Several companies profile every server all the time.

**Test system:** repeatable, safe, and you can try changes in minutes. It also needs no access to customers' machines.

Find the problem in production, and fix it on a test system.
:::

:::try Find something you didn't expect
1. Write a program that reads a 200 MB log and counts the words in a `HashMap<String, u64>`. Guess where the time goes.
2. Make a flame graph. Compare it with your guess.
3. Fix the widest box you can. Good candidates: hashing, allocation for each word, UTF-8 checks.
4. Repeat until you are three times as fast. Keep a table of what each change brought.
5. Run `perf stat` on the first and last versions. How did the instructions per cycle change?
:::

:::quiz
? In a flame graph, one box is to the left of another. What does this mean?
- It ran earlier than the box on the right
- It was called by the box on the right
+ Nothing, as the order is alphabetical
> Width is time and height is depth. There is no time axis.
? A thread is slow, but it hardly appears in the CPU profile. What next?
+ Find out what it is waiting for while off the CPU
- Raise the sampling rate until it shows up
- Rebuild without optimisation to see more names
> A CPU profile cannot show waiting. Check locks, disks, other services and the run queue.
? `perf stat` shows 0.4 instructions per cycle. What is the best guess?
- The code has too many instructions
+ The core is mostly waiting for memory
- The program runs on too many threads
> Check the cache misses, then the layout of the data.
? A function takes 20% of the run time. What is the largest possible reduction in total time from optimising it, in percent?
= 20
= 20%
> Amdahl's law. The other 80% does not change.
? Why should you build with optimisation when profiling, although names and lines are harder to see?
~ Without optimisation the time goes to other places: small functions are not inlined and simple loops are many times slower. You would be fixing problems that do not exist in the program people run. Debug information can be added to an optimised build.
> `debug = "line-tables-only"` in the release profile gives you both.
:::
