:::predict
You add up 16 million numbers in a big table, once row by row and once column by column. Same numbers, same additions. How different are the times?
---
Anywhere from nothing to more than ten times. Row by row walks memory in order, which the CPU is built for. Column by column jumps thousands of bytes at each step. Whether you see the difference depends on the size of the table and on whether the compiler quietly swaps your loops, which [it can do](lesson:benchmarks).
:::

## The gap

A CPU can do several additions in a nanosecond. Fetching a value from RAM takes around a hundred. To hide that gap, the CPU keeps copies of recently used memory in *caches*. Each level is larger and slower than the one before.

This is a chain of dependent loads measured on one cloud server, where each load must finish before the next address is known:

| Data that fits in | Size used | Time per load |
|---|---|---|
| L1 cache | 16 KB | 1.5 ns |
| L2 cache | 256 KB | 4 ns |
| L3 cache | 4 MB | 24 ns |
| RAM | 256 MB | 165 ns |

Your numbers will differ. The shape will not: each step out costs several times more.

## Cache lines

Memory moves between RAM and cache in *lines*, which are 64 bytes on x86 and most ARM servers (128 on Apple's chips). Touch one byte and you get its 63 neighbours for free. If you use them, the first miss pays for the next seven `u64` loads. If you don't, you paid for 64 bytes to use one.

The CPU also watches for patterns. When it sees you walking forward, it fetches the next lines before you ask. This is *prefetching*, and it is why a linear scan of a huge array can be fast even though nothing was cached.

Two kinds of locality follow:

- **Spatial:** use things that are near each other.
- **Temporal:** use the same thing again soon, before it is pushed out.

:::widget cache-walk

## Data structures, seen from the cache

A linked list is a chain of dependent loads. The CPU cannot fetch the third node before the second has arrived, because the address is inside it. A `Vec` is a straight line. That is why a `Vec` beats a linked list at nearly everything in practice, including many cases where the list has the better complexity on paper.

The same thought explains other designs you will meet:

- A hash map that stores entries in one flat array, as Rust's `HashMap` does, beats one with a list per bucket.
- A [B-tree](lesson:btrees) node holds many keys side by side, so one fetch answers several comparisons.
- Column stores in [analytical databases](lesson:query-engines) keep each column together, because a query that needs two columns of fifty should not load the other 48.

The last idea works in ordinary code. If a loop reads only positions, keep positions together:

```rust
struct Particle { pos: [f32; 3], vel: [f32; 3], name: String } // 48 bytes each

struct Particles { pos: Vec<[f32; 3]>, vel: Vec<[f32; 3]>, name: Vec<String> }

fn mean_x_a(all: &[Particle]) -> f32 {
    all.iter().map(|p| p.pos[0]).sum::<f32>() / all.len() as f32 // loads 48 bytes to use 4
}
fn mean_x_b(all: &Particles) -> f32 {
    all.pos.iter().map(|p| p[0]).sum::<f32>() / all.pos.len() as f32 // loads 12 to use 4
}
```

## False sharing

Each core has its own L1 and L2. When one core writes a line, every other core's copy becomes invalid and must be fetched again. If two threads write two *different* variables on the same line, they still fight over it. Two threads each adding 50 million times, on the server above:

```text
both counters on one line    0.9 to 2.1 s
each on its own line         0.2 to 0.5 s
```

The fix is to keep them apart:

```rust
use std::sync::atomic::AtomicU64;

#[repr(align(64))] // 128 is safer: some CPUs fetch lines in pairs
struct Counter(AtomicU64);

struct Stats { reads: Counter, writes: Counter }
```

:::myth
Big O tells you which data structure is faster.
---
It tells you how the cost grows. It counts steps and treats every step alike, but a step that misses the cache can cost a hundred times more than one that hits. For small and medium sizes, the simple structure in one block of memory usually wins.
:::

:::debate is it worth designing for the cache?
**For:** in databases, game engines and parsers, the layout of data decides performance more than the choice of algorithm, and it is painful to change later.

**Against:** in a typical service, a request waits milliseconds for the network. A cache miss is a ten-thousandth of that. Clear types are worth more.

Ask what your program is waiting for. If a profile says "memory", this lesson is for you. If it says "the database", it isn't.
:::

:::try Measure your own caches
1. Run `lscpu | grep -i cache` and note the sizes.
2. Write a loop that follows a random cycle through an array: `i = next[i]`. Time ten million steps.
3. Double the array from 16 KB up to 256 MB, and plot the time per step.
4. Find the jumps in your curve, and compare them with step 1.
5. If you have `perf` on real hardware, run `perf stat -e cache-misses,instructions` on a small and a large size.
:::

:::quiz
? Why is following a linked list slow even when the CPU has plenty of spare capacity?
- Each node is larger than one cache line
+ The next address is known only after a load
- The kernel must check each pointer first
> Dependent loads cannot overlap and cannot be prefetched well, so the full latency is paid at every node.
? Two threads update two separate counters, and adding the second thread makes both slower. What is likely?
- The counters overflow and are reset
- The threads run on the same core in turns
+ The counters are on one cache line
> This is false sharing. Nothing is shared in the program, but the hardware works in lines.
? A loop reads one 4-byte field from each 48-byte struct in a large array. What is the main waste?
+ Loading bytes from memory that it never uses
- Computing the address of the field each time
- Checking that each index is within bounds
> Moving that field into its own array lets each line carry 16 useful values.
? How many bytes are in a cache line on x86-64?
= 64
= 64 bytes
> Remember this one. Alignment tricks, B-tree layouts and sharded counters all start from it.
? Explain why scanning a 1 GB array in order can be fast although it does not fit in any cache.
~ The pattern is predictable, so the CPU prefetches the next lines before they are needed. Each line also serves several values. The limit becomes memory bandwidth, not latency.
> Latency hurts when the next address is a surprise.
:::
