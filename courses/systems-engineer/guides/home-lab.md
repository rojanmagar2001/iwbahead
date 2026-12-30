You need a machine you can destroy without fear. A virtual machine on your laptop is the best start: it is free, offline and quick to reset.

## Pick one

| Option | Cost | Good for |
|---|---|---|
| Virtual machine on your laptop | free | everything in this course |
| Old laptop or mini PC | free to about 150 dollars | something that runs all day |
| Small cloud server | about 5 dollars a month | DNS, HTTPS and real visitors |
| Browser sandbox, such as [Killercoda](https://killercoda.com/) | free | a quick try, gone after an hour |

You want 8 GB of memory in your laptop at least. With 16 GB you can run several machines.

## The quick way: Multipass

[Multipass](https://multipass.run/) runs on Windows, macOS and Linux, and gives you Ubuntu with one command.

```bash
multipass launch --name lab --cpus 2 --memory 2G --disk 20G
multipass shell lab
```

You are now on a Linux server. Try `uname -a`, `df -h` and `systemctl --failed`.

Windows users can also use WSL 2 (`wsl --install`). It is good for the shell lessons. Boot, disks and firewalls behave differently there, so use a full virtual machine for those.

## Snapshots

Take one before each experiment. This is what lets you be brave.

```bash
multipass stop lab
multipass snapshot lab --name clean
# ... break everything ...
multipass stop lab
multipass restore lab.clean
multipass start lab
```

Snapshots need Multipass 1.13 or newer. In VirtualBox or VMware, use the Snapshots menu.

## A small network

Some lessons need two or three machines.

```bash
for n in web1 web2 db; do multipass launch --name $n --memory 1G --disk 10G; done
multipass list
```

Log in to `web1` and ping the address of `db`. You have a data centre.

## Habits that pay off

- **Keep a log.** One text file, with the date, what you did, and what surprised you.
- **Rebuild often.** Once a week, delete the machine and set it up again. Script the parts that bore you.
- **Type the commands.** Pasting teaches your clipboard.
- **Never expose it to the internet** until you have done [Hardening](lesson:hardening).

## Check that you are ready

:::try Your first hour
1. Launch the machine and log in.
2. Install something: `sudo apt update && sudo apt install -y nginx`
3. Find the address with `ip addr` and open it in your laptop's browser.
4. Take a snapshot.
5. **Inside the lab machine only,** check that the prompt says `lab`, then run `sudo rm -rf /usr/bin`. See how it behaves without its programs.
6. Restore the snapshot. Notice how little that worried you.
:::

