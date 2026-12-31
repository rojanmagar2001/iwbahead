:::predict
A program frees half of its memory, spread evenly over the heap. Its size as seen by the operating system doesn't change at all. Why?
---
Memory goes back to the kernel in whole pages. If each page still has one live object, none can be returned. The holes can be reused by this program, but only for objects that fit. This is *fragmentation*.
:::

## The job

An allocator sits between your program and the kernel. The kernel deals in pages of 4 KB, and asking it costs a system call. Programs want 24 bytes, millions of times. So the allocator takes large regions from the kernel with [mmap](lesson:virtual-memory) and cuts them up.

The interface is tiny. In Rust:

```rust
use std::alloc::{GlobalAlloc, Layout, System};
use std::sync::atomic::{AtomicUsize, Ordering::Relaxed};

/// Counts allocations and passes them on. Useful in tests.
struct Counting;
static CALLS: AtomicUsize = AtomicUsize::new(0);

// SAFETY: every call goes to the system allocator unchanged.
unsafe impl GlobalAlloc for Counting {
    unsafe fn alloc(&self, layout: Layout) -> *mut u8 {
        CALLS.fetch_add(1, Relaxed);
        unsafe { System.alloc(layout) }
    }
    unsafe fn dealloc(&self, ptr: *mut u8, layout: Layout) {
        unsafe { System.dealloc(ptr, layout) }
    }
}

#[global_allocator]
static A: Counting = Counting;

fn main() {
    let before = CALLS.load(Relaxed);
    let v: Vec<u64> = (0..1000).collect(); // knows its length, so it allocates once
    let after = CALLS.load(Relaxed);
    assert_eq!(after - before, 1);
    assert_eq!(v.len(), 1000);
}
```

A `Layout` is a size and an alignment. Notice that Rust gives the layout back when it frees. C's `free(ptr)` receives only the address, so a C allocator must store the size somewhere. A test like the one in `main` is a good way to protect a hot path from slow growth in allocations.

## Four designs

**Bump.** Keep a pointer to the next free byte. To allocate, round it up for alignment and move it forward. Nothing is freed individually. The whole block is reset at once. It takes a nanosecond or so, and is ideal when everything dies together: one request, one frame, one compilation. Such a block is often called an *arena*.

**Free list.** Each free block stores the address of the next free block *inside itself*, since nobody else is using that memory. To allocate, walk the list until something fits. To free, put the block back. It is flexible, but walking is slow, and the heap fragments.

**Size classes.** Round each request up to one of a few dozen sizes, and keep a list for each. Every block in a list fits, so allocating means taking the first one. Up to about a fifth of the memory is lost to rounding.

**Slabs.** Give each size class its own pages, divided into equal slots. Neighbours have the same size, so freed slots always fit the next request. A small header per page describes all of it. The Linux kernel works this way for its own objects.

General allocators combine these. jemalloc and mimalloc use slabs with size classes for small requests. glibc's malloc cuts blocks of mixed sizes from one heap, and keeps the free ones in lists by size. Very large requests get a mapping of their own.

## Coalescing

If you free two neighbouring 32-byte blocks, you have 64 bytes, but only if the allocator merges them. This is *coalescing*. To find the neighbour *before* a block, classic allocators store the size at both ends, so that a block can look just in front of itself. You will build this in the [allocator project](guide:build-allocator).

## Threads

One lock around the heap would make every allocation a meeting point. So each thread gets a cache of free blocks for each size class. The common path takes no lock at all, and only refilling the cache does.

That creates a new problem: thread A allocates and thread B frees. B's cache fills up, and A's runs dry. In a pipeline where one thread produces and another consumes, this happens to every message. Good allocators send blocks back to their owner in batches. It is worth knowing when memory grows for no visible reason.

## Three ways to lose memory

| Name | What it is |
|---|---|
| Internal fragmentation | you asked for 33 bytes and got 48 |
| External fragmentation | enough is free in total, but not in one piece |
| Retention | freed, but kept by the allocator for later |

All three look like a leak from the outside. The allocator's own statistics tell them apart. jemalloc's are the most detailed, and that is one reason why databases like it.

:::myth
Allocation is slow, so avoid it everywhere.
---
A thread-cached `malloc` of a small block takes about 20 nanoseconds. A few per request are invisible. It matters in loops that run millions of times, and there the [cache misses](lesson:caches) of scattered objects often cost more than the calls.
:::

:::debate should you replace the default allocator?
**For:** switching to jemalloc or mimalloc takes two lines in Rust. For programs with many threads it often gives 5 to 20% more throughput and less memory growth.

**Against:** it is one more dependency to build and debug. The gain may be nothing. And it can hide a design that allocates too much.

Try it early, because it is so cheap to try. Measure with your real load, and look at memory as well as speed.
:::

:::try See what your program asks for
1. Put the counting allocator into a program you wrote. How many allocations does it make per operation?
2. Remove half of them with `Vec::with_capacity`, reused buffers and `&str`. Measure the time before and after.
3. Write a bump allocator over a `Vec<u8>` that hands out `&mut [u8]` slices. What lifetime do they have?
4. Allocate a million 64-byte boxes, drop every second one, and look at the RSS. Then drop them all.
5. Start the [allocator project](guide:build-allocator).
:::

:::quiz
? When is a bump allocator the best choice?
- When objects have many different lifetimes
+ When all the objects can be freed together
- When most objects are larger than a page
> A web request or one run of a compiler pass is a good example.
? Where does a free-list allocator keep the links between free blocks?
- In a table at the start of the heap
- In the thread-local storage of each thread
+ In the free blocks themselves
> Free memory is unused by definition, so the bookkeeping costs nothing. It also sets the minimum block size.
? One thread allocates messages and another frees them. Memory keeps growing. What could it be?
+ Freed blocks pile up in the second thread's cache
- The messages are too large for a size class
- The second thread cannot free foreign memory
> Look at the allocator's statistics for each thread or arena before searching for a leak.
? What is merging neighbouring free blocks into one larger block called?
= coalescing
= coalesce
= merging
> Without it, a heap slowly turns into pieces that are too small to use.
? Rust passes the size to `dealloc`, and C does not pass it to `free`. What does that change for the allocator?
~ A C allocator has to find the size from the address alone, so it stores a header in front of each block or looks it up in data about the page. With the size given, a small block needs no header at all.
> C23 added `free_sized` for exactly this reason.
:::
