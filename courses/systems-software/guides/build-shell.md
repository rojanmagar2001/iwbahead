A shell is small, and it touches processes, files, pipes, signals and terminals all at once. When it works, most of Unix will make sense. Expect about 400 to 600 lines of Rust and three weeks.

**Read first:** [fork, exec and signals](lesson:fork-exec) and [System calls](lesson:syscalls).

**Rule for this project:** use the `libc` crate and call `fork`, `execvp`, `pipe2`, `dup2` and `waitpid` yourself. `std::process::Command` would do the interesting part for you.

## Stage 1: run one command

Print a prompt, read a line, split it at spaces, fork, exec, wait. End at Ctrl-D.

```rust build
use std::ffi::CString;
use std::io::{self, Write};

fn run(words: &[&str]) -> i32 {
    let args: Vec<CString> = words.iter().map(|w| CString::new(*w).unwrap()).collect();
    let mut ptrs: Vec<_> = args.iter().map(|a| a.as_ptr()).collect();
    ptrs.push(std::ptr::null()); // exec needs a null at the end
    unsafe {
        match libc::fork() {
            -1 => { eprintln!("fork: {}", io::Error::last_os_error()); 1 }
            0 => { // prepare everything BEFORE the fork: here, only exec and exit
                libc::execvp(ptrs[0], ptrs.as_ptr());
                libc::_exit(127); // "command not found"
            }
            child => {
                let mut status = 0;
                libc::waitpid(child, &mut status, 0);
                if libc::WIFEXITED(status) { libc::WEXITSTATUS(status) } else { 128 + libc::WTERMSIG(status) }
            }
        }
    }
}

fn main() {
    let mut line = String::new();
    loop {
        print!("$ ");
        io::stdout().flush().unwrap();
        line.clear();
        if io::stdin().read_line(&mut line).unwrap() == 0 { break; }
        let words: Vec<&str> = line.split_whitespace().collect();
        if !words.is_empty() { run(&words); }
    }
}
```

**Done when** `ls -l /tmp` works, an unknown command prints a message, and `ps` shows no zombies.

## Stage 2: built-in commands

`cd`, `exit`, `export`, and `$?` for the last status. Before you write `cd`, answer this: why can't it be a program of its own?

**Done when** `cd /tmp` followed by `pwd` shows `/tmp`.

## Stage 3: a real parser

Splitting at spaces fails for `echo "a b"`. Write a lexer with tokens for words, `|`, `<`, `>`, `>>`, `&&`, `||`, `;` and `&`. Support both kinds of quotes and the backslash. The parser returns a tree. Keep it free of system calls, so that you can test it without running anything.

**Done when** ten test cases pass, including `echo 'a|b'` and an unclosed quote, which has to produce an error and not a panic.

## Stage 4: redirection and pipes

For `a | b | c` you need two pipes and three children. All of them run at the *same time*. If you wait for the first before starting the second, a full pipe (64 KB) blocks forever.

**Done when** all of these work:

```console
$ cat /etc/passwd | grep root | wc -l
$ yes | head -1
$ sort < in.txt > out.txt
$ seq 1000000 | cat | cat | tail -1
```

`yes | head -1` must end by itself. If it hangs, someone still holds the *read* end of the pipe. If `yes` ends with a message about a "broken pipe", look up what Rust does with SIGPIPE before `main`, and what you have to restore before `exec`.

## Stage 5: signals and jobs

- Ctrl-C ends the running command, not the shell.
- Give each pipeline its own process group with `setpgid`. Call it in the parent *and* in the child, because you can't know who runs first.
- Hand over the terminal with `tcsetpgrp`, and take it back afterwards. The shell must ignore SIGTTOU, or it will stop itself here.
- Before `exec`, the child must reset the signals the shell ignores.

**Done when** you can stop `sleep 100 | cat` with Ctrl-C, pause it with Ctrl-Z, list it with `jobs`, and continue it with `fg`.

## Stage 6: prove it

Write a script that runs 50 lines in your shell and in `dash`, then compares output and exit status. Then look for leaks: after a thousand pipelines, `/proc/PID/fd` of the shell should show the same few entries as at the start.

## Going further

- `$(command)` and globs such as `*.rs`
- Line editing with arrow keys: put the terminal in raw mode with `tcsetattr`
- Start a pipeline of ten commands 1000 times. How far are you from `dash`, and what does `perf` say?

## What to write about

"What happens when you press Ctrl-C" makes a good [first post](guide:write-up). You'll be surprised how few people can explain it.
