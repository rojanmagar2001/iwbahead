:::predict
The site is down. A colleague says "it is always the database" and restarts it. What is wrong with that, even if the site comes back?
---
You do not know if the restart fixed it or if it was a coincidence. The evidence is gone, the cause is still there, and "restart the database" has now become the team's habit. A guess is fine as a starting point, as long as you test it before you act on it.
:::

## A method

1. **Say what is wrong, exactly.** "Checkout returns 502 for everyone since 14:02" beats "the site is broken". Who, what, where, since when?
2. **Reduce the harm.** Roll back, switch over, or turn off a feature. You may do this before you know the cause.
3. **Ask what changed.** Deploys, settings, traffic, certificates, dates. Most outages follow a change.
4. **Cut the problem in half.** Test in the middle. Does the app answer directly, without the proxy? One test removes half of the system.
5. **Form a theory, and find a test that could prove it wrong.**
6. **Change one thing at a time.** Undo it if it did not help.
7. **Write as you go,** with times. You will need it, and so will whoever takes over.

## Your turn

:::widget incident

Try to spend few minutes, but look before you answer. For each check, ask what each result would tell you. If every result leads to the same next step, skip it.

## First minute on a slow server

```bash
uptime                      # load: rising or falling?
dmesg -T | tail             # disk errors? OOM kills?
vmstat 1 5                  # r: waiting for CPU, b: blocked on disk
free -h                     # look at "available"
df -h; df -i                # full? out of inodes?
iostat -xz 1 3              # %util and await per disk
ss -s                       # number of connections
top                         # who is using it?
journalctl -p err --since "-1h"
```

The order goes from cheap and broad to detailed. You are looking for something that stands out.

:::myth
The first error in the log is the cause.
---
Logs from different machines use different clocks, and many programs log errors on a good day too. Compare with a healthy time or a healthy server. An error that also appears yesterday is not today's cause.
:::

## Traps for the mind

- **Anchoring:** the first idea sticks. Say it aloud: "What else would look like this?"
- **Looking only for proof:** look for what would *disprove* it.
- **"It cannot be the network":** a feeling is not a test. Run `nc`.
- **Two problems at once:** when the facts will not fit one story, maybe there are two.

After 15 minutes without progress, tell someone what you know. Explaining it often gives you the answer. If not, you now have help.

:::debate cause first, or service first?
**Service first:** users are waiting. Roll back and investigate later. **Cause first:** a restart destroys evidence, and the problem returns tonight.

You can often do both: take one broken server out of the pool, keep it for study, and restart the others. If you have to pick, users come first. Take 30 seconds to save logs and process state before you do.
:::

:::try Let someone break your lab
1. Ask a friend to break your virtual machine in one way and write it on paper. Ideas: fill the disk, stop a service, change a port, remove a route, wrong DNS server, wrong permissions.
2. Set a timer for 20 minutes. Write down each theory and each test.
3. Compare with the paper. Which test could you have run first?
4. On your own? [SadServers](https://sadservers.com/) has broken machines ready.
:::

:::quiz
? Which is the most useful problem statement?
- The API has been slow since the deploy, so the new version must have a bug
+ POST /orders has taken over 5 s for EU users since 09:10. GET is fine
- The API is slow for many customers, and support gets more calls every hour
> It already tells you where not to look, and does not mix in a theory.
? You have three theories. What do you do first?
- Apply all three fixes, then undo them one at a time
+ Run the cheap check that separates them
- Test the one that was right last time
> A good test gives a different result for each theory.
? The proxy returns 502. curl to the app on its own port works. Where is the fault?
- In the app, because a 502 means it has crashed
+ Between the proxy and the app, or in the proxy's settings
- Between the visitor and the proxy
> You cut the system in half and cleared one side.
? A program disappeared overnight, and its own log says nothing. Write a command that prints the kernel's messages, where an OOM kill would show up.
= dmesg -T
= sudo dmesg -T
= dmesg
= sudo dmesg
= dmesg -T | tail
= sudo dmesg -T | tail
= dmesg | tail
= sudo dmesg | tail
= dmesg --ctime
= sudo dmesg --ctime
= journalctl -k
= sudo journalctl -k
= journalctl --dmesg
= sudo journalctl --dmesg
= journalctl -k -b
= sudo journalctl -k -b
= journalctl -k | grep -i 'out of memory'
= sudo journalctl -k | grep -i 'out of memory'
> The kernel kills with SIGKILL, so the program gets no chance to log anything. `-T` prints readable times.
? You deployed at 13:55. Since 14:02, checkout returns 502 for everyone. You do not know the cause yet. What do you do first, and what do you do about the evidence?
~ Roll back, because users are waiting and most outages follow a change. Before that, take 30 seconds to save logs and process state, or keep one broken server out of the pool. Then look for the cause.
> Key points: reduce the harm before you know the cause, suspect the latest change, and keep evidence.
:::

