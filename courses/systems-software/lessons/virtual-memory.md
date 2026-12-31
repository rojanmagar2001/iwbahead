:::predict
A program allocates 10 GB in blocks of 1 GB, on a machine with 4 GB of RAM, and every call succeeds. How is that possible?
---
It received *addresses*, not memory. Linux finds real memory for a page only when the program first touches it. If it touches more than the machine can provide, trouble comes then, not at the allocations. (By default, Linux refuses only a single block larger than RAM and swap together.)
:::

## Every process has its own map

The addresses in your program are *virtual*. For each access, the CPU translates them to a physical address using a table that the kernel maintains for the process. Two processes can both use address `0x5000` and reach different memory, or be pointed at the same memory on purpose.

The table works in *pages*, normally 4 KB. For each page it records where the page is, and what is allowed: read, write, execute.

That one level of indirection gives you isolation, shared libraries, lazy allocation, memory-mapped files and copy-on-write. Most of the clever things an operating system does are tricks with this table.

```console
$ head -4 /proc/self/maps
5a0c3f1c4000-5a0c3f1c6000 r--p 00000000 fd:00 1573  /usr/bin/head
5a0c3f1c6000-5a0c3f1cb000 r-xp 00002000 fd:00 1573  /usr/bin/head
5a0c3f1cb000-5a0c3f1ce000 r--p 00007000 fd:00 1573  /usr/bin/head
5a0c3f1ce000-5a0c3f1cf000 r--p 00009000 fd:00 1573  /usr/bin/head
```

Each line is one region: its addresses, its permissions, and the file behind it, if there is one. Code is `r-x`. Nothing should be both writable and executable.

## Page faults

When the table has no usable entry for an address, the CPU stops and calls the kernel. This is a *page fault*, and it is usually normal:

- **Minor fault:** no disk involved. The page is new and needs a zeroed frame, or it is already in memory and only the entry is missing. Typically well under a microsecond to a few.
- **Major fault:** the page must come from disk. That takes from tens of microseconds to milliseconds.
- **Not allowed:** there is no such region, or it is read-only. The process gets SIGSEGV, the *segmentation fault*.

You can watch the first kind happen:

```rust
fn resident_kb() -> usize {
    let s = std::fs::read_to_string("/proc/self/statm").unwrap();
    s.split(' ').nth(1).unwrap().parse::<usize>().unwrap() * 4 // pages of 4 KB
}

fn main() {
    let size = 256 << 20;
    let start = resident_kb();
    let mut big: Vec<u8> = Vec::with_capacity(size);
    println!("reserved: +{} KB", resident_kb() - start); // almost nothing
    big.resize(size, 1); // now write to every page
    std::hint::black_box(&big); // or the optimiser removes a Vec that nobody reads
    println!("touched:  +{} KB", resident_kb() - start); // all of it
}
```

The two numbers have names you will see in every tool. *Virtual size* (VSZ) is what was reserved. *Resident size* (RSS) is what is in RAM.

## The TLB

Looking up a table for every access would be slow, so the CPU caches recent translations in the *TLB*. It holds a couple of thousand entries. With 4 KB pages, that covers only a few megabytes. A program that jumps around in a large heap misses the TLB as well as the cache.

*Huge pages* of 2 MB let one entry cover 512 times more. Databases often use them. They can also waste memory, and the kernel's attempts to create them automatically have caused enough pauses that several databases tell you to turn that off.

## mmap

`mmap` adds a region to the map. It has two main uses:

- **Anonymous:** plain memory. This is where [allocators](lesson:allocators) get large blocks.
- **File-backed:** a file appears as memory. Reading an address reads the file, one page fault at a time.

```rust
use std::ptr;

fn main() {
    let len = 4096;
    unsafe {
        let p = libc::mmap(ptr::null_mut(), len, libc::PROT_READ | libc::PROT_WRITE,
            libc::MAP_PRIVATE | libc::MAP_ANONYMOUS, -1, 0);
        assert_ne!(p, libc::MAP_FAILED);
        *(p as *mut u64) = 42; // the first touch: a minor fault
        assert_eq!(*(p as *mut u64), 42);
        libc::munmap(p, len);
    }
}
```

## Copy-on-write

When a process calls [fork](lesson:fork-exec), the kernel doesn't copy its memory. It gives the child the same pages and marks them read-only in both. The first write to a page faults, and only then is that page copied. Redis takes snapshots this way: a child writes a frozen view to disk while the parent carries on. The cost is one page copied for each page the parent changes meanwhile.

:::myth
If memory use grows, there is a leak.
---
RSS also grows because pages were touched and then kept for reuse. Allocators hold on to freed memory. What points to a leak is growth that continues under a steady load.
:::

:::debate should a database read its files with mmap?
**For:** the kernel handles caching, there is no copy into your buffer, and the code is short. LMDB is built on it and is very good.

**Against:** any memory access may now block on disk, and you cannot see or control it. The kernel may write a dirty page back before you wanted it on disk. An I/O error arrives as a signal instead of a return value.

Most new storage engines manage their own cache and use explicit reads. The CMU paper "Are You Sure You Want to Use MMAP in Your Database Management System?" makes the case against at length.
:::

:::try Watch the map change
1. Run the program that reserves and then touches memory. Add a pause and look at `/proc/PID/smaps_rollup`.
2. Count its page faults with `/usr/bin/time -v`. Divide 256 MB by the page size and compare.
3. Run `cat /proc/self/maps` twice. The addresses differ. Find out what ASLR protects against.
4. Map a file read-only with `mmap`, then write to it. Which signal arrives?
5. Read a 1 GB file with `read` and then with `mmap`, with a cold cache each time, and compare. `sync; echo 3 | sudo tee /proc/sys/vm/drop_caches` empties the cache.
:::

:::quiz
? A process has a VSZ of 20 GB and an RSS of 300 MB. What does that tell you?
- It leaks address space and will soon be killed
+ It reserved far more memory than it has touched
- It has 19.7 GB of its data in the swap file
> Large reservations are common and cheap. Watch RSS for real use.
? What is a minor page fault?
- An access to memory that the process does not own
- A read that has to wait for the disk to respond
+ A missing table entry the kernel fixes without disk
> Allocating and touching memory causes one for each new page. Thousands per second are normal.
? Redis forks to save a snapshot, and memory use climbs while it runs. Why?
+ Each page the parent changes must be copied
- The child loads the whole data set again
- The kernel keeps the snapshot in memory
> Copy-on-write shares pages until someone writes. With many writes, memory can almost double.
? Which system call maps a file, or fresh memory, into a process?
= mmap
= mmap()
> `munmap` removes the region. `mprotect` changes its permissions.
? Why can a program that jumps around in a 50 GB heap be slow even when all of it is in RAM?
~ The TLB covers only a small part of the heap with 4 KB pages, so most accesses miss it and need a walk through the page table. Most of them miss the data caches as well. Huge pages reduce the first cost.
> Translation has its own cache, and its own misses.
:::
