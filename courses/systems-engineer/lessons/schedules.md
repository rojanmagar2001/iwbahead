:::predict
A cleanup job runs every five minutes. One day the disk is slow and it takes twelve. What happens?
---
Cron starts the next one anyway. Now two run at once, then three, each slowing the others. Many "mysterious" overnight failures are a job tripping over itself.
:::

## Cron

Five fields, then a command: minute, hour, day of month, month, day of week.

:::widget cron

Edit yours with `crontab -e`, and list it with `crontab -l`. Files in `/etc/cron.d` have an extra field for the user.

:::myth
`0 3 13 * 5` runs on Friday the 13th.
---
It runs on **every** 13th and **every** Friday. When both day fields are set, cron takes either one. Try it above and look at the next runs.
:::

## Why it works by hand and not in cron

- Cron's `PATH` is short. Use full paths: `/usr/local/bin/backup`.
- Your `.bashrc` is not read, so your variables are missing.
- The working directory is your home folder.
- A `%` in the command means a new line. Write `\%`, or move the command to a script.
- Output goes to local mail, which often nobody reads.

A line that avoids all of these:

```
MAILTO=""
15 2 * * * /usr/bin/flock -n /run/lock/backup.lock /usr/local/bin/backup.sh >> /var/log/backup.log 2>&1
```

`flock -n` takes a lock or gives up at once, so runs never overlap.

## systemd timers

A timer starts a service. It takes two files, and gives you logs, limits, and no overlap by design.

```
# /etc/systemd/system/backup.service
[Service]
Type=oneshot
User=backup
ExecStart=/usr/local/bin/backup.sh

# /etc/systemd/system/backup.timer
[Timer]
OnCalendar=*-*-* 02:15
RandomizedDelaySec=10m
Persistent=true

[Install]
WantedBy=timers.target
```

`Persistent` runs a missed job after the machine comes back. `RandomizedDelaySec` stops fifty servers hitting the backup host in the same second. Check your work with `systemd-analyze calendar '*-*-* 02:15'` and `systemctl list-timers`.

## Notice silence

A job that fails loudly is easy. The dangerous one stops running, because the server was replaced or the line was lost. Nobody gets an error from a job that never started.

So turn it around: have the job report **success**, and alert when the report is late.

```bash
/usr/local/bin/backup.sh && curl -fsS -m 10 --retry 3 https://monitor.example/ping/backup
```

Services for this are called *dead man's switches* or heartbeat checks.

## Clocks

Keep servers on UTC. In a zone with daylight saving, a job at 02:30 is skipped once a year and may run twice on another night.

:::try Prove the overlap
1. Write a script that logs "start", sleeps 90 seconds, and logs "end".
2. Run it from cron each minute and watch the log. Count the starts between ends.
3. Add `flock -n` and compare.
4. Convert it to a systemd timer, and find its output with `journalctl -u`.
:::

:::quiz
? When does 0 9 * * 1-5 run?
- Every hour from 1 to 5
+ At 09:00, Monday to Friday
- On the 1st to 5th of each month
> The last field is the day of the week.
? The best alarm for a nightly backup is:
- An email when it fails
+ An alert when no success has been reported for 26 hours
- A person checking on Fridays
> It also catches the job that never started.
? A script runs by hand but cron says "command not found". Why?
+ Cron uses a much shorter PATH
- Cron cannot run scripts
- The script is too long
> Use full paths, or set PATH at the top of the script.
:::

