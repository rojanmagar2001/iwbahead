:::predict
What do you think this prints? `ls /etc | grep ssh | wc -l`
---
The number of entries in `/etc` whose name contains "ssh". Each `|` passes the output of one command to the next. `ls` lists, `grep` filters, `wc -l` counts lines. Three small tools answered a question none of them was written for.
:::

## Where you are

The shell is a program that reads a line, runs it and prints the result. It always has a current directory. A path that starts with `/` is absolute. Any other path is relative to where you are.

| Type | To |
|---|---|
| `pwd` | see where you are |
| `ls -la` | list files with details, including hidden ones |
| `cd /var/log` | go somewhere |
| `cd ..` / `cd -` | go up one level / back to the last place |
| `cat`, `less` | print a file / page through it (`q` quits) |
| `man ls` | read the manual |

The directories worth knowing on a server: `/etc` holds configuration, `/var/log` holds logs, `/home` holds people's files, `/tmp` is scratch space, and `/proc` is a live view of the kernel that only looks like files.

## Practise here

This terminal runs in your browser. It has a small filesystem and seven missions. Press Tab to complete names, and the up arrow to recall commands.

:::widget terminal

## Joining commands

Every program starts with three streams: input (0), output (1) and errors (2).

```bash
# send output to a file, replacing it
ls > files.txt
# add to the end instead
date >> files.txt
# send errors to a different place
find / -name '*.pem' 2> /dev/null
# output and errors to the same file (order matters)
./build.sh > build.log 2>&1
# run the second only if the first worked
mkdir site && cd site
```

:::myth
`sudo echo "x" > /etc/file` writes as root.
---
Your own shell opens the file before `sudo` starts, so you get "Permission denied". Use `echo "x" | sudo tee /etc/file`, which runs the writing part as root.
:::

## Quoting

The shell rewrites your line before the command sees it. It expands `*`, replaces `$NAME`, and splits on spaces. Quotes control that:

- `'single'` leaves everything exactly as typed
- `"double"` still replaces `$NAME`, but keeps spaces together

A file called `my file.txt` breaks `rm $f` and works with `rm "$f"`. Put double quotes around every variable until you have a reason not to.

:::try Play a real game over SSH
1. Read the first page of [Bandit](https://overthewire.org/wargames/bandit/).
2. Connect to level 0: `ssh bandit0@bandit.labs.overthewire.org -p 2220`
3. Get to level 10. It takes most people an evening or two, and covers everything above.
:::

:::quiz
? What does cmd1 && cmd2 do?
- Runs cmd2 after cmd1, whatever the result
+ Runs cmd2 only if cmd1 succeeded
- Sends the output of cmd1 to cmd2
> Success means exit code 0. Use ; to run both whatever happens, | to send output, and & to run in the background.
? Which one keeps errors out of the file but shows them on screen?
+ cmd > out.txt
- cmd > out.txt 2>&1
- cmd 2> out.txt
> A plain > only redirects stream 1. Errors on stream 2 still reach the terminal.
? f="my file.txt". Why is rm $f dangerous?
- The space ends the command, so f is never read
+ The shell splits it into two names: my and file.txt
- The shell expands it to every name that starts with my
> It would delete a file called "my" if there were one. Quote it: rm "$f".
? Which operator sends a command's output to the end of a file, and keeps what the file already holds?
= >>
= 1>>
> A single > empties the file before the command even starts. That is an easy way to lose a log.
? `sudo echo "x" > /etc/file` fails with "Permission denied". Explain why, and give a version that works.
~ Your own shell opens /etc/file for the redirect before sudo starts, so the write is done without root rights. Only echo runs as root. Use `echo "x" | sudo tee /etc/file`, where the program that opens the file runs as root.
> The shell handles redirects, quotes and patterns before the command sees anything. Many shell surprises come from that order.
:::
