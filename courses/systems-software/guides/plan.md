This plan assumes 10 to 12 hours a week for 48 weeks, with a few left over for life. If a topic is familiar, take the check for its track, on the home page, and skip ahead. If you fall behind, move the dates and keep the gates.

## How to spend a week

- **2 hours:** lessons and [reviews](page:review)
- **3 hours:** the book for this phase
- **6 hours:** the project

If you only have four hours in some week, spend them all on the project.

## Phase 1, weeks 1 to 12: the machine

| Weeks | Lessons | Read | Build |
|---|---|---|---|
| 1 to 2 | [The year](lesson:the-year), [Layout](lesson:layout), [Caches](lesson:caches) | CS:APP chapters 1, 2 and 6 | a program that finds your cache sizes |
| 3 to 4 | [Virtual memory](lesson:virtual-memory), [fork and exec](lesson:fork-exec), [System calls](lesson:syscalls) | OSTEP on processes, then CS:APP chapters 8 and 10 | [shell](guide:build-shell), stages 1 to 3 |
| 5 to 6 | [The read path](lesson:read-path), [Lifetimes](lesson:lifetimes) | CS:APP chapter 9 | [shell](guide:build-shell), stages 4 to 6 |
| 7 to 8 | [Smart pointers](lesson:smart-pointers), [Send and Sync](lesson:send-sync), [Unsafe](lesson:unsafe) | Rust for Rustaceans, chapters 1, 2 and 9 | a `Vec` of your own that passes Miri |
| 9 to 10 | [C and FFI](lesson:ffi), [Allocators](lesson:allocators) | Rust for Rustaceans, chapter 11 | [allocator](guide:build-allocator), stages 1 to 3 |
| 11 to 12 | [Benchmarks](lesson:benchmarks), [Profiling](lesson:profiling), [Debugging](lesson:debugging) | Systems Performance, chapters 2 and 6 | [allocator](guide:build-allocator), stages 4 and 5 |

**Gate 1.** Explain, without notes and in under four minutes, what happens from calling `read()` until the bytes are in your buffer. Record it. Then answer: where can it block, where is data copied, and what changes for a socket?

## Phase 2, weeks 13 to 24: concurrency and I/O

| Weeks | Lessons | Read | Build |
|---|---|---|---|
| 13 to 14 | [Atomics](lesson:atomics), [Memory ordering](lesson:ordering) | Rust Atomics and Locks, chapters 1 to 3 | a queue between two threads |
| 15 to 16 | [Locks](lesson:locks) | Rust Atomics and Locks, chapters 4 to 9 | a mutex on futex |
| 17 to 19 | [Async](lesson:async), [epoll](lesson:epoll) | the Tokio tutorial, then TLPI chapter 63 | [runtime](guide:build-runtime) |
| 20 to 22 | [TCP](lesson:tcp-servers), [io_uring](lesson:uring) | TLPI chapters 56 to 61 | [Redis server](guide:build-redis), stages 1 to 4 |
| 23 to 24 | [Tail latency](lesson:tail-latency) | "The Tail at Scale" by Dean and Barroso | [Redis server](guide:build-redis), stages 5 and 6 |

**Gate 2.** Show the p99 of your server at 70% of its maximum load. Take three slow requests from a trace, and say for each what it waited for. "Probably the scheduler" doesn't count.

## Phase 3, weeks 25 to 36: storage and distribution

| Weeks | Lessons | Read | Build |
|---|---|---|---|
| 25 to 26 | [fsync](lesson:fsync), [Logs](lesson:wal) | Database Internals, chapters 3 and 5 | [store](guide:build-lsm), stages 1 and 2 |
| 27 to 28 | [B-trees](lesson:btrees), [LSM trees](lesson:lsm) | Database Internals, chapters 2, 4 and 7 | [store](guide:build-lsm), stages 3 and 4 |
| 29 to 30 | [MVCC](lesson:mvcc) | CMU 15-445 on concurrency control | [store](guide:build-lsm), stages 5 and 6 |
| 31 to 32 | [Replication](lesson:replication), [Elections](lesson:raft-elections) | the Raft paper, twice | [Raft](guide:build-raft), stages 1 and 2 |
| 33 to 36 | [The log](lesson:raft-log), [Fault testing](lesson:fault-testing) | Designing Data-Intensive Applications, on replication and consensus | [Raft](guide:build-raft), stages 3 to 6 |

If you have more time, do the MIT 6.5840 labs in Go alongside. Their tests are excellent.

**Gate 3.** Your replicated store passes 10,000 simulated runs with crashes and network splits. You have planted three bugs, and the tests found all three.

## Phase 4, weeks 37 to 48: one field

| Weeks | Do |
|---|---|
| 37 to 38 | Read all four: [query engines](lesson:query-engines), [runtimes](lesson:runtimes), [proxies](lesson:proxies), [eBPF](lesson:ebpf). Choose one. |
| 39 to 40 | [Choose a project](lesson:upstream), build it, trace one operation through its code |
| 41 to 48 | three to five pull requests, and one [post](guide:write-up) |

**Gate 4.** Three merged pull requests in one project, and at least one changes behaviour.

Start [applying](guide:job-hunt) around **week 32**, not at the end.

## Which field?

| | Databases | Networking | Runtimes and tools | Kernel |
|---|---|---|---|---|
| You enjoy | data layout, algorithms | protocols, hostile input | languages, compilers | how it really works |
| A head start | experience with scaling | experience operating services | deep knowledge of one language | C, patience |
| Jobs | many | many | fewer, and visible | fewer, and lasting |
| Projects | DataFusion, TiKV | Pingora, hyper, Quinn | Deno, SWC, Wasmtime | Aya, Rust for Linux |

If you can't decide, take databases. They touch everything else in this course.

## When you are stuck

1. Write down what you expected and what happened instead.
2. [Look underneath](lesson:debugging) with `strace`, `gdb` or `perf`.
3. Make it smaller: the shortest program that still shows it.
4. After two evenings, read how someone else solved this one part. Close the page, then write your own.

## If you miss a month

Don't start over. Do your due [reviews](page:review), read your lab book, and continue with the next stage of the project.
