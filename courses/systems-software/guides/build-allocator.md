You will write a memory allocator and run real programs on it. Expect 300 to 500 lines, a lot of drawing on paper, and three weeks.

**Read first:** [Allocators](lesson:allocators), [Unsafe Rust](lesson:unsafe) and [Virtual memory](lesson:virtual-memory).

## Stage 1: a bump allocator

One region from `mmap`, a pointer to the next free byte, and no freeing.

```rust
use std::alloc::{GlobalAlloc, Layout};
use std::sync::atomic::{AtomicUsize, Ordering::*};

const SIZE: usize = 64 << 20;
struct Bump { base: AtomicUsize, used: AtomicUsize }

// SAFETY: each byte range is handed out at most once, and is aligned as asked.
unsafe impl GlobalAlloc for Bump {
    unsafe fn alloc(&self, l: Layout) -> *mut u8 {
        let mut base = self.base.load(Acquire);
        if base == 0 {
            let p = unsafe { libc::mmap(std::ptr::null_mut(), SIZE, libc::PROT_READ | libc::PROT_WRITE,
                libc::MAP_PRIVATE | libc::MAP_ANONYMOUS, -1, 0) };
            if p == libc::MAP_FAILED { return std::ptr::null_mut(); }
            base = match self.base.compare_exchange(0, p as usize, AcqRel, Acquire) {
                Ok(_) => p as usize,
                Err(other) => { unsafe { libc::munmap(p, SIZE); } other } // someone was faster
            };
        }
        let mut used = self.used.load(Relaxed);
        loop {
            let start = (base + used).next_multiple_of(l.align()) - base;
            let Some(end) = start.checked_add(l.size()).filter(|e| *e <= SIZE)
                else { return std::ptr::null_mut() };
            match self.used.compare_exchange_weak(used, end, Relaxed, Relaxed) {
                Ok(_) => return (base + start) as *mut u8,
                Err(now) => used = now,
            }
        }
    }
    unsafe fn dealloc(&self, _: *mut u8, _: Layout) {}
}

#[global_allocator]
static A: Bump = Bump { base: AtomicUsize::new(0), used: AtomicUsize::new(0) };

fn main() {
    let v: Vec<String> = (0..1000).map(|i| format!("item {i}")).collect();
    assert_eq!(v[999], "item 999");
    println!("used {} KB", A.used.load(Relaxed) / 1024);
}
```

**Done when** it runs, and you can explain each line, including what the CAS loop protects.

A trap to know about: inside `alloc` you may not allocate. `println!` in there leads to endless recursion. Write to descriptor 2 with `libc::write` instead.

## Stage 2: a free list

Now with freeing. Each block has a header with its size and a bit for "in use". Free blocks also hold a link to the next one. Search for the first that fits, and split it if it's much too large.

Draw it first:

```text
┌──────┬──────────────┬──────┬──────┬───────┬──────┐
│ size │ your data    │ size │ size │ next ▶│ size │
│  |1  │              │  |1  │  |0  │       │  |0  │
└──────┴──────────────┴──────┴──────┴───────┴──────┘
  in use                       free
```

The size at the *end* lets the block behind it look back. Sizes are multiples of 16, so the lowest bits are free for flags.

**Done when** a loop that allocates and frees ten million times doesn't grow.

## Stage 3: coalescing, and a checker

Merge a freed block with free neighbours on both sides. That's four cases, and one of them will be wrong at first.

So write `check()`, which walks through the entire heap and stops if any rule is broken:

- the blocks fill the heap without a gap
- the size in front equals the size behind
- no two free neighbours exist
- every free block is in the list exactly once, and every one in the list is free

Then run a random test: allocate and free a million times, fill each block with a pattern and check the pattern before freeing. Call `check()` after every step for the first 10,000.

**Done when** it survives a hundred different seeds.

## Stage 4: size classes and threads

Put blocks up to 1 KB into slabs: pages with slots of equal size, a list for each class. Give larger ones to stage 3, and anything above 128 KB directly to `mmap`.

Then give each thread its own cache of up to 64 blocks per class. Refill and empty it in halves. Careful: thread-local storage with a destructor may itself allocate. Use a `const` initialiser and a type without `Drop`, or read how mimalloc solves it.

**Done when** the throughput with four threads is at least three times that with one.

## Stage 5: measure it honestly

Compare with the system allocator, jemalloc and mimalloc, in three loads:

| Load | Shows |
|---|---|
| the same size, freed at once | the quickest path |
| random sizes and lifetimes | search and fragmentation |
| one thread allocates, another frees | what happens to your caches |

For each, record the time **and** the highest RSS. Then run something real with it: a JSON parser on a 100 MB file, or `ripgrep` built with your allocator.

You'll lose against mimalloc. What matters is to say *why*, with a [profile](lesson:profiling).

**Done when** you have a table with your allocator, three others and three loads, and one paragraph for each row.

## Going further

- Build it as a C library, and run existing programs on it with `LD_PRELOAD`. `git` first, then Firefox if you're brave.
- Return empty slabs to the kernel with `madvise`. When is that worth it?
- Put a guard page behind each large block, to catch overflows

## What to write about

The fragmentation plot over time, and the one design decision that you reversed after measuring.
