:::predict
Your shell runs `ls > out.txt`. The `ls` program has no idea that its output goes to a file. How does that work?
---
The shell creates a copy of itself, and the copy opens `out.txt` and puts it in place of standard output. Only then does it turn itself into `ls`. Open files survive that change, so `ls` writes to descriptor 1 as always.
:::

## Two calls instead of one

Most systems have one call that means "start this program". Unix splits it:

- `fork()` creates a copy of the calling process. It returns twice: 0 in the child, and the child's PID in the parent.
- `execve()` replaces the program in the current process with another. It keeps the PID and the open files. On success it never returns, because the code that called it is gone.

The gap between the two is the useful part. There the child can change its own surroundings with ordinary code: redirect files, change directory, drop privileges. No giant "start process" call with forty options is needed.

This is what a shell does for `cat n.txt | wc -c`, recorded with `strace -f` and shortened:

```text
pipe2([3, 4], 0)                       a pipe: read end 3, write end 4
clone(...)  = 11051                    first child
[11051] dup2(4, 1)                     its standard output is now the pipe
[11051] execve("/usr/bin/cat", ...)
clone(...)  = 11052                    second child
[11052] dup2(3, 0)                     its standard input is now the pipe
[11052] execve("/usr/bin/wc", ...)
wait4(-1, ...)                         the shell waits for both
```

(`fork` is implemented with the more general `clone` on Linux, which also creates threads.)

## The pipe that never ends

A reader sees the end of a pipe only when **every** copy of the write end is closed. The parent has a copy too, and so does each child forked while it was open. Forget to close one, and `wc` waits forever for data that nobody will send.

This is the bug everyone has in their first shell. The rule: after `dup2`, close both original ends in the child, and close each end in the parent as soon as the children that need it exist.

```c
#include <stdio.h>
#include <stdlib.h>
#include <sys/wait.h>
#include <unistd.h>

int main(void) {
    int fd[2];
    if (pipe(fd) == -1) { perror("pipe"); exit(1); }

    if (fork() == 0) {            // child: echo hello
        dup2(fd[1], STDOUT_FILENO);
        close(fd[0]);
        close(fd[1]);
        execlp("echo", "echo", "hello", (char *)NULL);
        _exit(127);               // reached only if exec failed
    }
    if (fork() == 0) {            // child: wc -c
        dup2(fd[0], STDIN_FILENO);
        close(fd[0]);
        close(fd[1]);
        execlp("wc", "wc", "-c", (char *)NULL);
        _exit(127);
    }
    close(fd[0]);
    close(fd[1]);                 // delete this line and wc hangs
    while (wait(NULL) > 0) {}
    return 0;
}
```

Use `_exit` in a child, not `exit`. The copy also holds a copy of any unflushed output buffer, and `exit` would print it a second time.

## Waiting, and zombies

When a child ends, the kernel keeps its exit status until the parent asks with `waitpid`. Until then the child is a *zombie*: no memory, no code, just an entry in the process table. A server that starts children and never waits will eventually run out of PIDs.

If the parent dies first, the child is given to PID 1 or to a nearer process that asked for the role. That is why a container needs something as PID 1 that waits for children it did not start.

## Signals

A signal is a tiny asynchronous message: SIGINT from Ctrl-C, SIGTERM from `kill`, SIGCHLD when a child ends. A program can install a handler, which interrupts whatever the program was doing at any instruction.

"At any instruction" is the hard part. If the signal arrives inside `malloc`, while its lock is held, and your handler calls `malloc`, the thread waits for itself. Only a short list of *async-signal-safe* functions is allowed in a handler. `write` is on it. `printf`, `println!` and anything that allocates are not.

So a good handler does almost nothing. It sets a flag or writes one byte to a pipe, and the main loop does the real work:

```rust
use std::sync::atomic::{AtomicBool, Ordering};

static STOP: AtomicBool = AtomicBool::new(false);

extern "C" fn on_signal(_: libc::c_int) {
    STOP.store(true, Ordering::Relaxed); // allowed: it cannot block or allocate
}

fn main() {
    unsafe {
        let mut act: libc::sigaction = std::mem::zeroed();
        act.sa_sigaction = on_signal as *const () as usize;
        libc::sigaction(libc::SIGTERM, &act, std::ptr::null_mut());
        libc::raise(libc::SIGTERM); // send it to ourselves, to try it out
    }
    assert!(STOP.load(Ordering::Relaxed));
    println!("asked to stop: finishing work");
}
```

A signal also makes many blocking calls return early with the error `EINTR`. Rust's standard library retries for you in helpers such as `read_exact` and `write_all`. In code that calls `libc` directly, you must.

## Who gets the Ctrl-C?

The terminal sends SIGINT to the whole *foreground process group*, not to one process. A shell puts each pipeline in its own group with `setpgid` and hands it the terminal with `tcsetpgrp`. That is why Ctrl-C stops `cat | grep | wc` together and leaves the shell alive. Pausing with Ctrl-Z works the same way.

:::myth
fork copies all the memory of the process, so forking a large process is slow.
---
The memory is shared [copy-on-write](lesson:virtual-memory). But the page *table* is copied, and for a process with 50 GB resident that can take many milliseconds. For starting other programs, `posix_spawn` avoids even that, and Rust's `Command` uses it when it can.
:::

:::debate was fork a good idea?
**For:** it is tiny, it composes, and it made shells and redirection simple for fifty years.

**Against:** it copies only the calling thread, so in a threaded program a lock held by another thread stays locked in the child forever. It is only safe to exec straight away. The paper "A fork() in the road" argues it should be retired.

You need to understand it either way. In new code, prefer `Command`.
:::

:::try Take a pipeline apart
1. Compile the C program and run it. Then delete the parent's `close(fd[1])` and watch it hang.
2. While it hangs, look in `/proc/PID/fd` of `wc` and of the parent. Find the open write end.
3. Run `strace -f -e trace=process,pipe2,dup2,close sh -c 'cat /etc/passwd | wc -l'` and label each line.
4. Write a program that starts a child and never waits. Find the zombie with `ps`.
5. Start the [shell project](guide:build-shell).
:::

:::quiz
? `wc` never finishes, although the program writing to its pipe has exited. What is the likely cause?
- The pipe is full, so the last write is still blocked
+ Some process still holds a copy of the write end
- The writer became a zombie and keeps the data
> End of file means no writers are left. Often it is the parent that forgot to close its copy.
? What survives a successful `execve`?
- The heap and the values of global variables
- The signal handlers that the program installed
+ The process ID and most open file descriptors
> Descriptors marked close-on-exec are closed. Rust sets that flag on every file it opens.
? Why is `println!` not allowed in a signal handler?
+ It may wait for a lock the interrupted code holds
- It writes to a terminal that may be closed
- It is too slow and the signal would be lost
> Standard output is behind a lock, and formatting may allocate. Either can deadlock the thread against itself.
? Which call makes one descriptor a copy of another at a number you choose, such as 1?
= dup2
= dup2()
= dup3
> `dup2(pipe_write, 1)` is the core of every redirection.
? Why did Unix split starting a program into fork and exec?
~ Between the two calls the child runs ordinary code, so it can redirect files, change directory, set its group or drop privileges before the new program starts. No special option is needed for each of those.
> The new program inherits the result and does not need to know about it.
:::
