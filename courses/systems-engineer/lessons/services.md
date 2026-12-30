:::predict
You start your app with `./server &` and close your laptop. An hour later the site is down. What went wrong, and what is missing?
---
The program belonged to your login session, so it could end when the session did. Even if it survived, nothing would restart it after a crash or a reboot, and its output went nowhere. A service manager handles all of that. On most Linux systems, that is systemd.
:::

## A unit file

Describe the program in a file, and systemd looks after it.

```
# /etc/systemd/system/shop.service
[Unit]
Description=Shop API
After=network-online.target
Wants=network-online.target

[Service]
User=shop
WorkingDirectory=/srv/shop
EnvironmentFile=/etc/shop/env
ExecStart=/srv/shop/bin/server --port 8080
Restart=on-failure
RestartSec=2
MemoryMax=1G

[Install]
WantedBy=multi-user.target
```

- `User` runs it without root rights. Do this every time.
- `Restart=on-failure` brings it back after a crash, but not after you stop it.
- `MemoryMax` means a leak hurts this service and not the whole machine.
- `WantedBy` is what `enable` uses to start it at boot.

## Daily commands

```bash
sudo systemctl daemon-reload        # after editing a unit file
sudo systemctl enable --now shop    # start now, and at every boot
systemctl status shop               # is it running? last few log lines
sudo systemctl reload nginx         # reread config, keep connections
systemctl --failed                  # anything broken on this machine?
systemctl cat shop                  # the unit as systemd sees it
```

:::myth
If `systemctl start` worked, it will be there after a reboot.
---
`start` is for now and `enable` is for boot. They are separate. Many services have been "fixed" with `start` and then vanished at the next reboot, months later.
:::

## Reading the journal

systemd captures everything a service prints.

```bash
journalctl -u shop -f                       # follow live
journalctl -u shop --since "10 min ago"
journalctl -u shop -p warning --since today
journalctl -u shop -b                       # since this boot
```

So an app can log to standard output and leave storage and rotation to the system. Limit the size with `SystemMaxUse=` in `/etc/systemd/journald.conf`.

## When it will not start

The status line usually names the reason. Look for the `code=` part:

| You see | Meaning |
|---|---|
| `status=203/EXEC` | The program could not run: wrong path, no execute bit, or a bad first line |
| `status=217/USER` | The user in `User=` does not exist |
| `status=200/CHDIR` | `WorkingDirectory` is missing |
| `code=killed, signal=KILL` | Killed, often for using too much memory |
| `start request repeated too quickly` | It crashed several times and systemd gave up. Fix the cause, then `systemctl reset-failed shop` |

:::try Run something as a service
1. Create `/etc/systemd/system/hello.service` with `ExecStart=/usr/bin/python3 -m http.server 8000`, `User=nobody`, `WorkingDirectory=/usr/share` and `Restart=on-failure`.
2. `sudo systemctl daemon-reload && sudo systemctl enable --now hello`
3. Open `http://localhost:8000` or run `curl localhost:8000`.
4. Kill it hard: `sudo systemctl kill -s KILL hello`. Check `systemctl status hello` and watch it return.
5. Break the path in `ExecStart`, reload, restart, and read the error. Then remove the unit.
:::

:::quiz
? What does systemctl enable do on its own?
- Starts the service now, but not at boot
+ Makes it start at boot, but does not start it now
- Starts the service now and at every boot
> Add --now to do both.
? status=203/EXEC means:
- The program started but its port was in use
+ systemd could not run the program file
- The program ran and returned an error
> Check the path, the execute permission and the #! line.
? Why set User= on a service?
+ A break-in through the service gets that user's rights and not root's
- Only that user is then able to start, stop or restart the service
- systemd refuses to start a service at boot unless it names a user
> Without it, a system service runs as root.
? You edited `/etc/systemd/system/shop.service`. Which command makes systemd read the changed unit file, before you restart the service?
= systemctl daemon-reload
= sudo systemctl daemon-reload
> Without it, a restart uses the old version of the unit. `systemctl reload` is different: it asks the program to reread its own config.
? A service is down, and its status says "start request repeated too quickly". What happened, and what do you do?
~ The service failed several times in a short time, so systemd stopped trying. Find the real cause first, with `journalctl -u` and the `code=` part of the status, and fix it. Then run `systemctl reset-failed` and start it again.
> The message describes systemd giving up. The reason for the crashes is further up in the journal.
:::
