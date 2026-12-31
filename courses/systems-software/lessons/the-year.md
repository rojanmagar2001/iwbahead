:::predict
You can build a web service that serves millions of requests. What would you have to learn to build the database underneath it?
---
Mostly four things that a runtime or a framework normally hides: how memory is laid out, what the kernel does for you, how threads share data safely, and how to measure all of it. The rest of this course is those four, then the systems people build out of them.
:::

## What systems software is

Systems software is the code other programs stand on: databases, language runtimes, proxies, filesystems, container engines. Its users are programmers, and its bugs become everyone's bugs.

The work differs from application work in three ways:

- **The hardware shows through.** Two loops that do the same arithmetic can differ by a factor of twenty, because one of them waits for memory.
- **Failure is part of the interface.** "What happens if the power goes out between these two lines?" is a normal review comment.
- **You need evidence.** Intuition about performance is wrong often enough that nobody accepts it. A claim comes with a profile or a benchmark.

This is a different job from *systems engineering*, which means running servers, networks and clouds well. That is the [other course on this site](course:systems-engineer). Knowing it helps here, but it is not required.

## What you should already have

You can program well in at least one language, and you have written some Rust: you have met the borrow checker and `Result`, and you can use Cargo. You are comfortable in a Linux terminal. If Rust is new, spend three weeks with [the Rust book](https://doc.rust-lang.org/book/) first and then come back.

Everything here targets Linux. On macOS or Windows, use a virtual machine, WSL 2 or a small cloud server. `epoll`, `io_uring`, `perf` and `strace` exist only there.

## The shape of the year

| Phase | Months | You learn | You build |
|---|---|---|---|
| 1 | 1 to 3 | memory, processes, system calls, unsafe Rust, measuring | a [shell](guide:build-shell), an [allocator](guide:build-allocator) |
| 2 | 4 to 6 | atomics, locks, epoll, io_uring, TCP, tail latency | an [async runtime](guide:build-runtime), a [Redis-compatible server](guide:build-redis) |
| 3 | 7 to 9 | fsync, logs, B-trees, LSM trees, MVCC, Raft | a [key-value store](guide:build-lsm) that survives kill -9, then [replicates](guide:build-raft) |
| 4 | 10 to 12 | one field in depth | 3 to 5 [merged pull requests](lesson:upstream) in one project |

That assumes 10 to 12 hours a week. The [week-by-week plan](guide:plan) has the reading for each part.

## How to use a week

The lessons are the smallest part. A good week is about two hours of lessons and reviews, three hours with a book, and six hours on the project.

Each phase ends with a **gate**: one thing you must be able to explain or demonstrate. The gates are strict on purpose. Phase 3 assumes you can reason about what the kernel has and has not promised, and if that is shaky, your database will lose data and you will not know why.

:::myth
You should read the big books first and build once you understand them.
---
Books like CS:APP and *The Linux Programming Interface* make sense after you have hit the problem they describe. Build until you are stuck, read the chapter that covers it, then go back. You will remember far more of it.
:::

## Three habits to start now

**Keep a lab book.** One text file per project. Write down what you expected before each experiment, then what happened. The gaps are where you learn.

**Look underneath.** When something puzzles you, the next step is a tool, not a search engine. `strace` shows system calls, `perf` shows where time goes, `gdb` shows memory. The [measuring track](lesson:benchmarks) teaches all three.

**Read code by people who are better at it.** Half an hour a week in the source of something you use. Start with Rust's standard library: every item in the docs has a "source" link.

:::debate should you learn systems programming in Rust or in C?
**For C:** the kernel, most databases and nearly every classic text are in C. It hides almost nothing, so you see the machine clearly.

**For Rust:** the compiler rejects whole families of bugs that take beginners weeks to find in C. New projects in storage, proxies and tooling often pick it, and that is where newcomers can get a change merged.

This course builds in Rust and [teaches enough C to read it](lesson:ffi). If you already write C or C++, you can follow along in those. The ideas do not change.
:::

:::try Prepare your machine
1. Get a Linux machine you can break. Install the tools: `sudo apt install build-essential gdb strace linux-tools-generic` on Ubuntu.
2. Check your toolchain with `rustc --version`. Anything from 1.85 on works with the 2024 edition used here.
3. Create one repository for the year, with a folder for each project and a `LAB.md` in it.
4. Run `strace -c ls`. Write in your lab book how many system calls you think it takes, before you look.
5. Skim the [plan](guide:plan) and put the first four weeks in your calendar.
:::

:::quiz
? A colleague says a rewrite "will be faster because it avoids allocation". What should come next?
- An agreement, because allocation is always slow
+ A profile showing that allocation takes the time
- A rewrite of the hot path in C, then a comparison
> It may well be true. But if allocation is 2% of the time, removing all of it gains 2%.
? Which question is typical for systems software and rare in application code?
- Which HTTP status should this handler return?
+ What is on disk if we crash between these lines?
- How should this module be split into functions?
> Failure in the middle of an operation is part of the design, and other programs depend on the answer.
? Phase 1 ends with a gate. What must you be able to explain?
- How the borrow checker decides which lifetimes overlap
- Why a B-tree has a higher fan-out than a binary tree
+ How bytes get from a device into the buffer you gave read()
> The read path touches system calls, virtual memory, the page cache and interrupts. [One lesson](lesson:read-path) is about nothing else.
? You are stuck on why your program pauses for a second at startup. Which tool on this page shows the system calls it makes?
= strace
> With `strace -r` you also see the time between calls, so a one-second pause stands out.
? Why does this course ask you to write down what you expect before running an experiment?
~ A surprise is only visible if you committed to an expectation first. The difference between the two shows exactly which part of your mental model is wrong.
> Without a prediction, almost any result looks reasonable afterwards.
:::
