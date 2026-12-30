:::predict
`free -h` on a healthy server shows 15 GB total and only 300 MB "free". Is it short of memory?
---
Probably not. Linux uses spare memory to cache files, and gives it back the moment a program needs it. Look at the **available** column instead. It estimates how much new programs could use without swapping.
:::

## What a process is

A process is a running program with its own private memory, an owner, and a number called a PID. It has at least one *thread*, which is the thing the CPU runs. The kernel switches between threads many times a second, so eight cores can keep hundreds of processes moving.

Every process has a parent. When you run `ls`, your shell creates a copy of itself (`fork`) and that copy becomes `ls` (`exec`).

```console
$ ps -eo pid,ppid,user,stat,%cpu,%mem,cmd --sort=-%cpu | head -4
    PID    PPID USER     STAT %CPU %MEM CMD
   4121       1 app      Ssl  88.0 12.4 /usr/bin/node server.js
    931       1 postgres Ss    2.1  6.0 /usr/lib/postgresql/16/bin/postgres
   5519    5502 you      R+    0.3  0.0 ps -eo pid,ppid,user,stat
```

The first letter of `STAT` is the state:

- **R** running, or ready to run
- **S** sleeping, waiting for something. Most processes, most of the time
- **D** stuck in an uninterruptible wait, usually on a disk or network filesystem. You cannot kill it until the wait ends
- **Z** zombie: finished, but its parent has not collected the exit code. It uses no memory, so fix the parent

## Asking a process to stop

```console
$ kill 4121
$ kill -9 4121
```

The first sends SIGTERM, which means "please stop". The program can finish its work and close its files. The second sends SIGKILL, and the kernel removes the process at once. Use it when the polite version has been ignored for a while, because a database killed this way has to repair itself at the next start.

## Reading load

`uptime` prints three load averages, for the last 1, 5 and 15 minutes. On Linux they count threads that are running, waiting for a CPU, **or** in state D.

Compare the number with your core count. A load of 8 on 8 cores is busy. A load of 40 on 8 cores with idle CPUs means threads are stuck on disk.

:::myth
High load average means the CPU is overloaded.
---
It can also mean slow storage. Check with `vmstat 1`: a high `r` column means a queue for CPU, and a high `b` column means threads blocked on I/O.
:::

## Running out of memory

When programs ask for more than exists, the kernel first drops file cache, then uses swap if there is any. If that fails, the **OOM killer** picks a process, usually the largest, and kills it. The application log simply stops. The evidence is in the kernel log:

```console
$ journalctl -k | grep -i 'out of memory'
Mar 04 03:12:44 web-01 kernel: Out of memory: Killed process 4121 (node) total-vm:9120332kB
```

If a program "just disappears" at random times, look here first.

:::debate should servers have swap?
**Against:** a server that swaps becomes so slow that a clean crash and restart would be kinder. Kubernetes nodes ran without swap for years for this reason.

**For:** a small amount lets the kernel move out memory nobody touches, which leaves more for file cache and gives you warning time before the OOM killer acts.

Most people land on a small swap plus an alert when it is in active use. A laptop, a database and a cluster node may deserve different answers.
:::

:::try Watch a process live and die
1. Start something that sleeps, in the background: `sleep 500 &`
2. Find it with `ps aux | grep sleep`, and note its PID.
3. Look inside: `ls -l /proc/PID/fd` shows its open files, and `cat /proc/PID/status` its memory.
4. End it with `kill PID`, then check it has gone.
5. Run `yes > /dev/null &` twice, watch `top`, press `1` to see each core, then clean up with `kill %1 %2`.
:::

:::quiz
? Load average is 30 on 8 cores, and CPUs are 90% idle. What is likely?
- One busy process that needs more CPU time
+ Threads waiting on slow disk or network storage
- Hundreds of sleeping processes that add to the load
> Linux counts uninterruptible waits in the load. Ordinary sleeping processes are not counted.
? A service vanished overnight and its log has no error. Where next?
+ The kernel log, for the OOM killer
- The unit file, for a wrong path in ExecStart
- The list of zombies, for the lost process
> SIGKILL gives a program no chance to log anything. The kernel records it.
? Why try plain kill before kill -9?
- kill -9 leaves a zombie that stays until a reboot
+ The program can finish writing and close its files
- Plain kill frees the memory and kill -9 does not
> SIGTERM can be handled by the program. SIGKILL cannot.
? Which column of `free -h` estimates how much memory new programs could use without swapping?
= available
= the available column
= avail
> A low "free" number is normal, because Linux uses spare memory as file cache. It gives that back when programs need it.
? `ps` shows one process in state D and another in state Z. `kill -9` removes neither. Why, and what do you fix in each case?
~ D is an uninterruptible wait, usually on a disk or network filesystem, so the kill only takes effect when the wait ends: fix the storage. Z has already finished, and only its entry is left until its parent collects the exit code: fix or restart the parent.
> The state letter tells you where the real problem is. In both cases it is outside the process you tried to kill.
:::
