:::predict
You put a new server on the internet and do nothing. How long until someone tries to log in?
---
Usually minutes. Automated scanners go through every IPv4 address all day. They do not care who you are. The good news is that they try easy things: default passwords, known old holes, open databases. Closing those stops most of it.
:::

## In order of value

**1. Expose less.** What is not reachable cannot be attacked from outside.

```console
$ sudo ss -tulnp | grep -v 127.0.0
tcp LISTEN 0 511  0.0.0.0:443   users:(("nginx",pid=911,fd=7))
tcp LISTEN 0 128  0.0.0.0:22    users:(("sshd",pid=702,fd=3))
tcp LISTEN 0 511  0.0.0.0:6379  users:(("redis-server",pid=845,fd=6))
```

That last line is a problem. Redis open to the internet with no password is how many servers end up mining cryptocurrency. Bind it to `127.0.0.1`, remove what you do not need, and put a firewall in front.

**2. Patch.** Turn on automatic security updates, and restart when needed.

**3. Fix logins.** Keys only, no root, two-factor for anything on the web. See [SSH](lesson:ssh).

**4. Give programs less.** Each service has its own user. systemd can take away much more:

```
[Service]
User=shop
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes
ReadWritePaths=/srv/shop/data
```

With this, someone who breaks into the app cannot change system files, read home folders or gain more rights. `systemd-analyze security shop` scores the result.

**5. Notice.** Send logs to another machine, because an attacker deletes the local ones. Alert on new administrators, logins from unusual places, and changes to `sudoers`.

## Think like an attacker

They rarely do it all in one step. They get in through something small, look around, find a password in a config file, and use it to move on. Each layer should make the next step harder. This is **defence in depth**. For every machine, ask: *if this one is taken, what can it reach?*

:::myth
We are too small to be a target.
---
Scanners do not look at your size. Your server is useful for sending spam, mining, attacking others, and as a way to your customers.
:::

## If it happens

1. **Isolate** it from the network. Do not switch it off, because memory holds evidence.
2. **Take a snapshot** of the disk.
3. **Change every secret** it had access to.
4. **Rebuild** from a clean image. You cannot be sure you found everything.
5. **Find the way in** before you go back online.
6. **Ask who must be told.** Under the GDPR, some personal data breaches must be reported within 72 hours.

:::debate follow a benchmark?
The CIS Benchmarks list hundreds of settings. **For:** someone has thought of what you forgot, and auditors accept it. **Against:** you can spend weeks on rules that stop no real attack, and break your apps, while the open Redis stays open.

Start with the five points above. Then use the benchmark as a list of questions, and write down why you skip a rule.
:::

:::try Look at yourself from outside
Only scan machines that belong to you.

1. On your server: `sudo ss -tulnp`. Explain each line, or stop the service.
2. From another machine: `nmap -Pn YOUR_SERVER`. Does it agree?
3. Run `systemd-analyze security` and choose the worst service you wrote. Add the settings above one at a time and test it.
4. Install and run `lynis audit system`. Pick three findings that matter, and be able to say why the others do not.
:::

:::quiz
? Which gives the most protection for the least effort?
- Renaming the root account
+ Closing ports that need not be open
- A longer login banner
> A service nobody can reach cannot be attacked directly.
? Why send logs to another machine?
- It saves disk space
+ An attacker with control of the server can erase local logs
- They are easier to read
> It also helps when the server is simply dead.
? A server has been broken into. You found and deleted the malware. Is that enough?
- Yes
+ No. Rebuild it and change its secrets
- Yes, after a reboot
> You found what you found. There may be another way back in.
:::

