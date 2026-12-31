:::predict
You want to know which process causes the most disk latency on a production server. You can't restart it, can't change the kernel, and mustn't slow it down. What can you do?
---
Load a small program *into the running kernel*. It runs whenever a disk request starts and ends, and adds the time to a histogram. The kernel checks beforehand that it can't crash or loop forever. This is eBPF.
:::

## A safe virtual machine in the kernel

An eBPF program is a small function attached to an event. When the event happens, the kernel runs it.

| Attached to | Used for |
|---|---|
| kprobe, fentry | the start or end of nearly any kernel function |
| tracepoint | places that the kernel developers keep stable |
| uprobe | functions in ordinary programs, without changing them |
| XDP, TC | network packets |
| LSM hooks | security decisions |
| sched_ext | your own CPU scheduler |

The route from source to running code:

```text
C or Rust ─▶ BPF bytecode ─▶ verifier ─▶ JIT ─▶ machine code in the kernel
                               │
                               └─▶ refused, with a long explanation
```

The **verifier** goes through all possible paths before loading. It demands that every memory access is provably in bounds, every pointer is checked for null, and every loop ends. It *simulates* and rejects what it can't prove, including programs that are correct. A lot of eBPF experience consists of writing code so that the verifier understands it.

Programs and user space share data through **maps**: hash tables, arrays, ring buffers. The program in the kernel counts, and yours reads the result.

## Start with bpftrace

`bpftrace` is to eBPF what awk is to text. One line is often enough:

```console
$ sudo bpftrace -e 'tracepoint:raw_syscalls:sys_enter { @[comm] = count(); }'
$ sudo bpftrace -e 'tracepoint:syscalls:sys_enter_openat { printf("%s %s\n", comm, str(args.filename)); }'
$ sudo bpftrace -e 'kprobe:vfs_fsync_range { @t[tid] = nsecs; }
    kretprobe:vfs_fsync_range /@t[tid]/ { @us[comm] = hist((nsecs - @t[tid]) / 1000); delete(@t[tid]); }'
```

The third measures how long each [fsync](lesson:fsync) takes, as a histogram for each program, across the whole machine. Keep the pattern in mind: note the time at the start, calculate the difference at the end, collect in a map. Most tools are variations of it.

Compared with [strace](lesson:debugging), which stops the process at each call, this costs well under a microsecond per event, because nothing leaves the kernel until you ask for the result.

Ready-made tools from the BCC collection answer the usual questions: `biolatency` (disk), `runqlat` (waiting for a CPU), `tcpretrans` (lost packets), `offcputime` (what threads wait for), `execsnoop` (short-lived processes).

## Containers are not a thing

The kernel has no object called "container". There are ordinary processes with three restrictions, and you could write a small Docker in an afternoon:

- **Namespaces** limit what a process *sees*: its own PIDs, mounts, network, host name.
- **cgroups** limit what it *uses*: memory, CPU, I/O.
- **Capabilities, seccomp and LSM** limit what it *may do*: which privileges and which [system calls](lesson:syscalls).

```c
#define _GNU_SOURCE
#include <sched.h>
#include <stdio.h>
#include <stdlib.h>
#include <sys/wait.h>
#include <unistd.h>

int main(void) {
    // Needs root, or CLONE_NEWUSER as well.
    if (unshare(CLONE_NEWPID | CLONE_NEWUTS) == -1) { perror("unshare"); return 0; }
    pid_t child = fork();                 // the first process in the new PID namespace
    if (child == 0) {
        sethostname("box", 3);            // only visible in here
        printf("I am process %d\n", getpid());
        exit(0);
    }
    waitpid(child, NULL, 0);
    return 0;
}
```

It prints "I am process 1". The host sees the same process with an ordinary number.

A useful consequence: a container shares the kernel with its host. An error in the kernel is a way out. That's why providers that run code from strangers use small virtual machines, such as Firecracker, which is written in Rust.

## The kernel itself

Writing for the kernel follows different rules: no standard library, a stack of only 16 KB, no floating point, and an error takes down the machine. You must know in which *context* you're running. In an interrupt handler you may not sleep, so no ordinary lock and no allocation that might wait.

Rust has been in the Linux kernel since version 6.1. Drivers in Rust, among them for graphics, are being developed in the open. Contributions go by e-mail to mailing lists, in small patches with careful explanations, and review is thorough. A good start is documentation, or the `rust/` directory's abstractions.

:::myth
eBPF programs can't do any harm, because the verifier checks them.
---
It prevents crashes and endless loops. It doesn't prevent *wrong* or *expensive* programs: a probe on a function that runs ten million times a second slows down the machine. And errors in the verifier itself have led to serious holes, so loading programs normally requires root.
:::

:::debate eBPF or a kernel module?
**eBPF:** safe to load, no reboot, and with CO-RE one binary runs on many kernel versions.

**Module:** can do everything, including new device drivers and filesystems. But an error crashes the machine, and the internal interfaces change with every version.

Take eBPF for observing, filtering and policy. Take a module for hardware.
:::

**Is this your field?** You want to know what is *really* happening, and don't mind a tool that says no. Study next: *Learning eBPF* by Liz Rice, then *Linux Kernel Development*. Projects: Aya (eBPF in Rust), Cilium, Rust for Linux, Firecracker, youki.

:::try Take the tour
1. Install bpftrace and run the three lines above. On your storage project, what does the third one show?
2. Use `runqlat` while the machine is idle, and then with twice as many busy threads as cores.
3. Extend the C program: mount namespace, `pivot_root` into an Alpine directory, a memory limit with cgroups. You've written a container runtime.
4. Write a program with Aya that counts packets by source address in XDP.
5. Give the verifier something it refuses: read behind a packet's end without a check. Read the whole message.
:::

:::quiz
? The verifier refuses a program that you know is correct. Why can this happen?
+ It accepts only what it is able to prove
- It accepts only programs from the distribution
- It checks the program while it is running
> Add an explicit bounds check, even if you know that it is redundant.
? Why does eBPF measure system calls with much less overhead than strace?
- It looks only at a small sample of the calls
+ It runs in the kernel and does not stop the process
- It reads the calls from a log that exists anyway
> strace needs several context switches for each call.
? What does the kernel see when you start a container?
- A lightweight virtual machine with its own kernel
- A special process type with a container number
+ Ordinary processes with restrictions attached
> Namespaces, cgroups and security filters. Docker combines them.
? Which kernel feature limits how much memory a group of processes may use?
= cgroups
= cgroup
= control groups
> Namespaces limit what they see. The two are independent.
? Describe the pattern most latency tools with eBPF follow.
~ One probe at the start of an operation stores the time in a map, with the thread or request as the key. A second probe at the end looks it up, calculates the difference and adds it to a histogram in another map. User space reads only the histogram.
> Little data leaves the kernel, so it stays cheap.
:::
