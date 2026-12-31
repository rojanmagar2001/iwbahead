:::predict
Writing 1 MB to a file one byte at a time with `write` is hundreds of times slower than writing it all at once. The disk is not involved in either case. What takes the time?
---
A million round trips into the kernel. Each one costs somewhere around 100 nanoseconds to a microsecond, however little it carries. Buffering turns a million trips into one.
:::

## The border

Your code runs in *user mode*, where the CPU refuses to touch devices or other processes' memory. The kernel runs in *kernel mode*. A **system call** is the controlled way across: put a number and the arguments in registers, execute the `syscall` instruction, and the CPU jumps to one fixed entry point in the kernel.

```c
#include <sys/syscall.h>
#include <unistd.h>

int main(void) {
    write(1, "hello\n", 6);              // the usual wrapper in libc
    syscall(SYS_write, 1, "hello\n", 6); // the same, by number
    return 0;
}
```

Crossing costs more than a function call. Registers are saved, protections against speculative attacks may flush state, and the kernel's code pushes yours out of the caches. That is why system software tries to cross less often: buffering, batching, and [io_uring](lesson:uring).

A few calls skip the border. The kernel maps a page of code called the *vDSO* into every process, so reading the clock with `clock_gettime` is usually an ordinary function call of some 20 ns.

## File descriptors

A descriptor is a small number: an index into a table that belongs to your process. The entry points to an *open file description* in the kernel, which holds the position and flags, and that points to the actual file, socket or pipe.

```text
process A          open file descriptions        inodes
 0 ─────────────▶  /dev/pts/0
 3 ─────────────▶  offset 120, read-only  ─────▶  data.txt
 4 ─────────────▶  offset 0, read-only    ─────▶  data.txt
process B (child of A)
 3 ─────────────▶  the same one as A's 3
```

Three facts follow from that picture:

- Opening a file twice gives two positions. `dup` and `fork` share one. A parent and child that both read descriptor 3 take turns through the file.
- The kernel always hands out the **lowest free number**. Close 3, open something else, and that is now 3. Code that keeps using the old number will quietly read or write the wrong file.
- The table has a limit, often 1024. "Too many open files" means it is full, usually because something forgets to close.

The second fact is a real source of corruption. Rust's `OwnedFd` and `File` close exactly once, when dropped, and `BorrowedFd` cannot outlive its owner. Use them instead of a raw `i32` whenever you can.

## Reads and writes are partial

`read(fd, buf, 4096)` returns *up to* 4096 bytes. Fewer is not an error. It may mean that only that much has arrived on the socket. Zero means the end. `write` can also accept less than you gave it.

```rust
use std::io::{self, Read};

/// Fills `buf` completely, or says why it could not.
fn fill(src: &mut impl Read, mut buf: &mut [u8]) -> io::Result<()> {
    while !buf.is_empty() {
        match src.read(buf) {
            Ok(0) => return Err(io::ErrorKind::UnexpectedEof.into()),
            Ok(n) => buf = &mut buf[n..],
            Err(e) if e.kind() == io::ErrorKind::Interrupted => {} // a signal: try again
            Err(e) => return Err(e),
        }
    }
    Ok(())
}
```

The standard library calls this `read_exact`. Write it once yourself, then use that one.

:::myth
One write on a socket arrives as one read on the other side.
---
TCP is a stream of bytes and keeps no message borders. Two writes may arrive as one read, and one write as three. It works on your laptop, where everything is small and fast, and breaks in production. Your protocol must say where messages end.
:::

## Errors

A raw system call reports failure as a negative number. The C wrapper turns that into `-1` and puts the reason in `errno`. In Rust, `io::Error::last_os_error()` reads it, and you must call it **immediately**, because the next call may overwrite it. The common ones are worth knowing by heart:

| Name | Meaning |
|---|---|
| EINTR | a signal interrupted the call, so try again |
| EAGAIN | nothing available now, and you asked not to wait |
| EBADF | that descriptor is not open: often a double close |
| ENOSPC | the disk is full |
| EPIPE | nobody will read this: the other end is closed |

:::debate should programs call the kernel directly, without libc?
**For:** Go does it on Linux, and gets static binaries and full control over threads. The Linux system call interface is stable for decades.

**Against:** libc knows about threads, name lookup and platform differences. On macOS and BSD only the library is stable, and bypassing it breaks programs at the next update.

In Rust you normally go through `std`, then the `rustix` or `libc` crate, and only rarely lower.
:::

:::try Count the crossings
1. Run `strace -c` on `ls`, on your Rust "hello world" and on `python3 -c ''`. Compare the totals.
2. Write 1 MB one byte at a time with `File::write_all`. Time it. Wrap the file in a `BufWriter` and time it again.
3. Check the second version with `strace`. How large is each write, and why?
4. Open a file twice and read ten bytes from each. Then `try_clone` it and do the same. Explain the difference with the diagram.
5. Open files in a loop without closing until it fails. Compare the count with `ulimit -n`.
:::

:::quiz
? `read` asks for 4096 bytes on a socket and returns 1000. What should the program do?
- Report an error, because the data was cut off
+ Use the 1000 bytes and read again if it needs more
- Repeat the same call to get all 4096 at once
> A short read is normal. Only 0 means the other side has finished.
? A thread closes descriptor 7 twice by mistake. Why is that dangerous?
- The second close always crashes the process
- The kernel leaks the entry in the table
+ Another thread may have been given number 7
> The second close then closes a file that belongs to someone else. The symptoms appear far away from the bug.
? After `fork`, parent and child both read from the same descriptor. What happens?
+ They share one position, so each gets different parts
- Each has its own position, so both read everything
- The second reader gets an error until the first ends
> `fork` copies the descriptor table, but the entries point to the same open file description.
? Which error name means "nothing is available right now, and you asked not to wait"?
= EAGAIN
= EWOULDBLOCK
> The two names have the same value on Linux. [Event loops](lesson:epoll) are built around it.
? Why does a buffered writer make a program with many small writes so much faster?
~ Every write call crosses into the kernel at a fixed cost, however few bytes it carries. The buffer collects small writes in user memory and crosses once for many of them.
> The price: data in the buffer is lost if the process dies, so flush it at the right moments.
:::
