:::predict
Your server stops answering. It uses no CPU, and the log says nothing. You have a shell on the machine and may not restart it yet. What would you run first?
---
Something that shows what each thread is doing *right now*. `strace -f -p PID` shows the system call each thread is stuck in. `gdb -p PID` shows every stack. Two minutes with these beat an hour of reading the code.
:::

## strace: the conversation with the kernel

`strace` prints each [system call](lesson:syscalls) with its arguments and result. A program can't open a file, send a byte or wait for anything without one, so little can hide.

```console
$ strace -f -T -e trace=network,desc -p 4121
[pid 4125] epoll_wait(5, [], 1024, 1000) = 0 <1.001>
[pid 4126] connect(9, {sa_family=AF_INET, sin_port=htons(5432),
           sin_addr=inet_addr("10.0.2.8")}, 16) = -1 ETIMEDOUT <130.8>
```

The second line is the whole diagnosis: a thread waited 130 seconds for a database at an address that doesn't answer.

| Option | Use |
|---|---|
| `-f` | follow threads and child processes, almost always needed |
| `-p PID` | attach to a running process |
| `-T` | how long each call took |
| `-e trace=file` | only calls with a file name: "which config is it reading?" |
| `-c` | a table of counts instead of the calls |
| `-y` | show the path or socket behind each descriptor |

Typical finds: a config file looked for in the wrong place, a thousand one-byte writes, a retry loop without a pause, an fsync after every line.

`strace` stops the process twice for each call. A program that makes many calls can become a hundred times slower. Think before you attach it to a busy production server. The [eBPF tools](lesson:ebpf) do a similar job for much less.

## gdb: the state of memory

For a process that hangs:

```console
$ gdb -p 4121 --batch -ex 'thread apply all backtrace' > stacks.txt
```

Read the stacks from the top down. Two threads in `lock`, each called from a function that already holds the other's lock: that's a deadlock, and you are done.

For a crash, use a *core dump*, a copy of the process's memory at the moment it died:

```console
$ coredumpctl debug myserver
(gdb) bt
(gdb) frame 3
(gdb) info locals
(gdb) print *self
```

Once you're at the right frame, `x/16xb ptr` prints sixteen raw bytes. A pointer like `0x6f6c6c6568` isn't an address. It is the text "hello", so somebody wrote a string over your pointer. Learn to recognise ASCII in addresses.

The most powerful command is the **watchpoint**: `watch *(int*)0x7f...` stops the program at the exact instruction that changes this memory. The CPU does it in hardware, so it is fast. It answers "who overwrites this?", which no amount of `println!` can.

`rust-gdb` comes with Rust and prints `Vec` and `String` readably. And `rr record ./prog` followed by `rr replay` lets you run *backwards* from a crash to its cause, on CPUs and machines that support it.

## Sanitizers find what you can't see

Memory bugs crash far from their cause. These tools stop at the cause:

| Tool | Finds | Slowdown |
|---|---|---|
| AddressSanitizer | use after free, overflow | about 2 times |
| ThreadSanitizer | data races | 5 to 15 times |
| [Miri](lesson:unsafe) | those and more, Rust only | often 100 times or more |
| Valgrind | similar, without recompiling | 20 to 50 times |

Run your tests with the first two in CI for anything with `unsafe` or C in it.

## A bug that appears once a week

1. **Record more before trying to fix.** What was different: load, time of day, version, machine?
2. **Make it happen more often.** Smaller buffers, more threads, random sleeps in suspicious places, one core with `taskset -c 0`. If you can make it fail once a minute, you have almost won.
3. **Halve the space.** `git bisect` between a good and a bad version. Or remove half of the program and see if it still fails.
4. **Predict, then test.** "If it is the cache, it disappears when I turn that off." A theory that forbids nothing is no use.
5. **Explain all of it.** If the fix works and you don't know why, the bug has moved, not died.

:::myth
Adding a print statement can't change the bug.
---
Printing takes a lock and makes a system call, so it changes the timing. Races often vanish when you add logging. That itself is a clue. Write to a ring buffer in memory instead, and dump it after the failure.
:::

:::debate debugger or print statements?
**Prints:** work everywhere, show order over time, and survive in the code as logs. Many excellent engineers rarely use anything else.

**Debugger:** shows things you didn't think to print, works on a process that is already stuck, and needs no rebuild.

For logic errors, prints are often quicker. For hangs, crashes and corrupted memory, the debugger wins clearly. Learn enough for those three.
:::

:::try Break things on purpose
1. Write a program with a deadlock: two mutexes, two threads, opposite order. Find it with `gdb -p` alone, as if you didn't know.
2. Use `strace -e trace=file` on three programs, and list which configuration files each one looks for.
3. Write a C program that writes past the end of a heap block. Run it plainly, then with `-fsanitize=address`.
4. Corrupt a struct field from an unrelated function. Find the culprit with a watchpoint.
5. Set up core dumps on your machine, crash a Rust program with `std::process::abort()`, and look at its stack.
:::

:::quiz
? A program ignores your config file. Which command shows where it looks?
- `gdb -p PID` with a list of all threads
+ `strace -e trace=file` on its start
- `perf record -g` for thirty seconds
> Look for `openat` calls that end in ENOENT.
? Some memory is changed, and you do not know by whom. What finds the exact instruction?
+ A hardware watchpoint on that address
- A breakpoint on every function in the module
- A core dump taken after the program ends
> `watch` in gdb stops at the write itself, not at the crash that follows.
? A race disappears as soon as you add logging. What should you conclude?
- The logging fixed the cause of the race
- The bug was in the compiler's optimiser
+ The logging changed the timing of the threads
> Keep looking. Record events in memory instead, or use ThreadSanitizer.
? Which strace option follows child processes and threads?
= -f
> Without it, you often watch only a main thread that sleeps.
? A process hangs with no CPU use. How do you find out if it is a deadlock?
~ Attach gdb and print the backtrace of every thread. In a deadlock, two or more threads wait for a lock, and their stacks show that each holds one the other wants. If they wait in a read or connect call instead, the problem is outside the process.
> `thread apply all backtrace` is worth remembering word for word.
:::
