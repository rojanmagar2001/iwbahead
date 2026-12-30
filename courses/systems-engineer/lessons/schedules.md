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

Keep servers on UTC. In a zone with daylight saving, a job at 02:30 can be skipped on one night of the year and run twice on another.

:::try Prove the overlap
1. Write a script that logs "start", sleeps 90 seconds, and logs "end".
2. Run it from cron each minute and watch the log. Count the starts between ends.
3. Add `flock -n` and compare.
4. Convert it to a systemd timer, and find its output with `journalctl -u`.
:::

:::quiz
? When does 0 9 * * 1-5 run?
- At 09:00, on the 1st to 5th of each month
+ At 09:00, Monday to Friday
- At 09:00, January to May
> The last field is the day of the week.
? The best alarm for a nightly backup is:
- An email from the job each time it ends with an error
+ An alert when no success has been reported for 26 hours
- A weekly check that the log holds no error lines
> It also catches the job that never started.
? A script runs by hand but cron says "command not found". Why?
+ Cron uses a much shorter PATH
- Cron runs jobs without any user
- The script is not executable
> Use full paths, or set PATH at the top of the script. A script that is not executable gives "Permission denied".
? Write the five cron fields for a job that runs at 03:45 every day. Give only the five fields.
= 45 3 * * *
= 45 03 * * *
> Minute comes first, then hour. The three stars mean every day of the month, every month and every day of the week.
? A cleanup job runs from cron every five minutes, and sometimes takes twelve. What goes wrong, and how do you prevent it?
~ Cron starts the next run anyway, so two or three copies run at once and slow each other down. Put `flock -n` in front of the command, so a new run gives up while the old one holds the lock. A systemd timer also works, because it does not start a service that is still running.
> Decide what should happen when a job runs long, before it does.
:::
