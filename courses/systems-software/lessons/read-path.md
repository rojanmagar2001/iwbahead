:::predict
You call `read(fd, buf, 4096)` on a file. Name every place those bytes exist on their way from the disk to `buf`.
---
At least three: the device, the kernel's **page cache**, and your buffer. The device copies them into the page cache by itself, without the CPU. Then the CPU copies them to you. Direct I/O skips the middle one.
:::

This lesson is the gate for phase 1. When you can tell this story without notes, including the parts that can go wrong, you are ready for phase 2.

## The story, one step at a time

**1. Your program makes the call.** The number for `read` and three arguments go into registers. The [`syscall` instruction](lesson:syscalls) switches the CPU to kernel mode.

**2. The kernel finds the file.** It looks up the descriptor in your process's table, and checks that it is open for reading. The entry leads to an open file description with the current offset, and from there to an inode. The file could be a socket or a pipe instead, so the kernel calls through a table of functions. This layer is the *VFS*, the virtual filesystem.

**3. It asks the page cache.** Linux keeps file contents in memory, in pages, indexed by file and offset. If the page is there, skip to step 7. On a busy server most reads end here, and the disk is never involved.

**4. On a miss, it asks the filesystem.** The kernel takes a free page and asks ext4 or XFS where on the device this part of the file is. If you seem to be reading in order, it also requests the next pages. This is *readahead*, and it is why the second read of a sequential scan is often a hit.

**5. The request goes to the device.** The block layer may merge it with others. The driver writes a command into a queue in memory and tells the device it is there. Your thread has nothing to do, so the scheduler marks it as sleeping (state D) and runs something else.

**6. The device answers.** It writes the data directly into the page with *DMA*, with no help from the CPU. Then it raises an *interrupt*. The CPU stops what it was doing, runs the driver's handler, marks the page as up to date, and wakes your thread. It becomes *runnable*, which isn't the same as running: with every core busy, it waits in a queue.

**7. The bytes are copied to you.** The kernel copies from the page cache into `buf`. If your buffer is fresh from the allocator, touching it may cause a [page fault](lesson:virtual-memory) right here, inside the read. The offset moves forward.

**8. Back to user mode.** The return value is the number of bytes copied. That may be fewer than you asked for, and 0 means the end of the file.

## What each step costs

Rough numbers for a modern server. Learn the order of magnitude, not the digits.

| Step | Time |
|---|---|
| Entering and leaving the kernel | 0.1 to 1 µs |
| Copying 4 KB from the page cache | under 1 µs |
| Reading 4 KB from an NVMe drive | 50 to 100 µs |
| Reading 4 KB from a cloud network disk | 0.5 to several ms |
| Reading 4 KB from a spinning disk | 5 to 10 ms |

So a read that hits the cache is about a hundred times faster than one that reaches a good SSD. That is why benchmarks of storage engines are worthless until they say how the data compares in size to RAM.

## The way back out

`write` is the same story with a crucial difference: it **returns after step 7**. The bytes are in the page cache, the page is marked *dirty*, and the kernel writes it to the device later, typically within 30 seconds.

If the process is killed, nothing is lost, because the page cache belongs to the kernel. If the power fails, the data is gone, even though `write` said it succeeded. To wait for the device you need [fsync](lesson:fsync), and all of phase 3 depends on this distinction.

:::myth
When write returns without an error, the data is on the disk.
---
It is in memory. On an ordinary server, `write` returns in a microsecond or two, and an SSD cannot store anything durably that fast. The speed gives it away.
:::

## The same path for a socket

Swap the device for a network card. Packets arrive by DMA into kernel buffers and raise an interrupt. The TCP code checks the order and acknowledges them, then puts the bytes in the socket's *receive buffer*. If that is empty, `read` puts your thread to sleep. So a hundred blocked connections need a hundred sleeping threads, unless you [ask which are ready](lesson:epoll) first.

Unlike a file, a socket's data is gone from the kernel once you have read it, and readahead has no meaning. Nobody knows what the client will send.

:::debate should a database skip the page cache?
**For (direct I/O):** the engine knows better than the kernel what will be needed next. With its own cache as well as the page cache, everything is stored twice, and the second copy takes CPU time. Most commercial databases, and many modern engines, use `O_DIRECT`.

**Against:** you must then write your own cache, readahead and alignment rules, and get them right. PostgreSQL has used the page cache for decades and does well.

For your phase 3 project, use the page cache. Try direct I/O as an extension.
:::

:::try Prove each step
1. Create a 1 GB file and run `sync`, because pages that are not on disk yet cannot be dropped. Drop the caches with `echo 3 | sudo tee /proc/sys/vm/drop_caches`, then `time cat big > /dev/null` twice. Explain both numbers.
2. Run `vmstat 1` during a cold read. Find the thread in state D (`b`) and the blocks read (`bi`).
3. Run `strace -T -e read cat big 2>&1 >/dev/null | head` on a cold cache. Which reads are slow? What did readahead do for the others?
4. Write 500 MB with `dd`, and watch `Dirty` in `/proc/meminfo` while it drains.
5. **The gate:** record yourself explaining the eight steps, from memory, in under four minutes. Listen for the places where you wave your hands.
:::

:::quiz
? A program reads the same file twice. The second time is 100 times faster. Why?
- The filesystem remembers where the blocks are
+ The data is still in the kernel's page cache
- The first buffer is reused by the allocator
> The cache belongs to the kernel, so it even works across different processes.
? The process is killed with `kill -9` right after `write` returned. Is the data lost?
+ No, it is in the page cache, which outlives the process
- Yes, because nothing had reached the disk by then
- Yes, unless the file was closed before the signal
> A power cut would lose it. A dead process does not. Data in a buffer inside your program is lost in both cases.
? What does the CPU do while the SSD fetches a page for your thread?
- It waits in a loop until the device is ready
- It copies the blocks from the device's memory
+ It runs other threads until an interrupt comes
> The device moves the data itself with DMA. Your thread sleeps in state D meanwhile.
? What is the name of the mechanism that loads the next parts of a file before you ask for them?
= readahead
= read-ahead
= read ahead
> `posix_fadvise` lets you tell the kernel that access will be random, so that it does not bother.
? A storage benchmark reports 20 million reads a second from one SSD. What would you ask first?
~ How large the data is compared with RAM, and whether the cache was cold. At that rate most reads probably come from memory, so the result says little about the disk or the engine's disk path.
> Then ask about the latency at p99, not only the rate.
:::
