:::predict
A container starts in under a second. A virtual machine takes 20 seconds or more. What is the container not doing?
---
Booting an operating system. A virtual machine starts its own kernel on pretend hardware. A container is an ordinary process on the host's kernel, with walls around it.
:::

## Two kinds of wall

A **virtual machine** gets virtual hardware from a *hypervisor*. It runs its own kernel, so a Linux host can run Windows. The wall is thick, and the cost is memory, disk and start time.

A **container** uses features of the Linux kernel:

- **Namespaces** limit what a process can *see*: its own process list, network, mounts and host name.
- **Cgroups** limit what it can *use*: CPU, memory, I/O.
- A **layered filesystem** gives it its own files.

You can see that a container is only a process:

```console
$ docker run -d --name web nginx
$ ps -ef | grep 'nginx: master'
root   48213  48190  0 14:02 ?  00:00:00 nginx: master process nginx -g daemon off;
$ docker exec web cat /proc/1/comm
nginx
```

On the host it is process 48213. Inside, it is process 1. It is the same process, seen from two sides.

## Compare

| | Virtual machine | Container |
|---|---|---|
| Kernel | its own | the host's |
| Starts in | tens of seconds | under a second |
| Size | gigabytes | megabytes |
| Isolation | strong | good, but shares a kernel |
| Best for | other systems, untrusted code, long-lived servers | packaging and running apps |

In practice they are stacked. Cloud servers are virtual machines, and containers run inside them.

:::myth
A container is a lightweight virtual machine.
---
Treat it as a packaged process and it makes sense. It ends when its main program ends. Changes to its files are lost when it is removed. You replace it and do not patch it. People who treat it as a small server install SSH in it and wonder where their data went.
:::

## Limits matter more than you think

Without a memory limit, one container can use everything and make the kernel kill its neighbours. With one, only the greedy container is killed.

```bash
docker run -d --memory 512m --cpus 1.5 my-app
```

A program may not notice its limit. A runtime that counts the host's 64 cores may start 64 threads inside a container that is allowed one and a half. Modern Java and Go versions read the limit. Check yours.

:::debate are containers a security boundary?
**Not enough alone:** all containers share one kernel, and a kernel bug can let one out. For code from strangers, cloud providers add a small virtual machine around each container (Firecracker, Kata) or a filter in between (gVisor).

**Good enough for your own code:** if you run as a normal user, drop privileges and patch the kernel, escaping is hard.

The question is whose code you run. What would you do with a plugin that customers upload?
:::

:::try Build a container without Docker
1. `sudo unshare --pid --fork --mount-proc --uts bash`
2. Run `ps aux`. You are process 1, and the host's processes are gone.
3. Run `hostname inside`, then compare `hostname` in another terminal.
4. Type `exit`. You just used the same kernel calls Docker uses.
:::

:::quiz
? What do all containers on a host share?
- The process list
+ The host's kernel
- One IP address
> That is why they start quickly, and why a kernel bug affects all of them.
? Which feature stops one container from using all the memory?
- Namespaces
+ Cgroups
- Layers
> Namespaces hide things. Cgroups limit them.
? You need to run Windows software on a Linux server. Use:
+ A virtual machine
- A container with a Windows base image
- A container with full privileges on the host
> It needs a Windows kernel, and containers use the host's.
? You start a container with `docker run -d nginx`. Seen from inside the container, what is the process ID of its main program?
= 1
= pid 1
= process 1
= one
> On the host, the same process has an ordinary, higher number. When process 1 ends, the container ends.
? A colleague opens a shell in a running container, installs a tool and edits a config file to fix a fault. Why will this cause trouble, and what should they do?
~ The changes live only in that container and are lost when it is removed or replaced. Change the image or its settings and start a new container from it. A container is a packaged process that you replace and do not patch.
> Key points: changes are lost with the container, and the fix belongs in what you build it from.
:::

