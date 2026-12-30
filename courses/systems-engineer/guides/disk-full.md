A full disk breaks things in odd ways. Databases stop, logins fail, files end up empty. First make some room, then find the cause.

## 1. Which disk, and what kind of full?

```console
$ df -h
Filesystem      Size  Used Avail Use% Mounted on
/dev/nvme0n1p2   80G   80G     0 100% /
$ df -i /
Filesystem      Inodes  IUsed   IFree IUse% Mounted on
/dev/nvme0n1p2 5242880 412906 4829974    8% /
```

If `IUse%` is 100, you have too many small files. Go to step 5.

## 2. Quick, safe space

These delete nothing you need:

```bash
sudo journalctl --vacuum-size=200M     # old system logs
sudo apt clean                         # downloaded packages
docker image prune                     # untagged images, if you use Docker
```

:::myth
`docker system prune -a --volumes` is a quick clean-up.
---
It can delete volumes with data, along with every image no container is using. Read what it lists before you say yes, and leave out `--volumes` on a server.
:::

## 3. Find what is big

```bash
sudo du -xh --max-depth=1 / | sort -rh | head
sudo du -xh --max-depth=1 /var | sort -rh | head    # follow the largest
sudo find / -xdev -type f -size +500M -exec ls -lh {} +
```

`-x` keeps to one filesystem, so you do not count other disks. `ncdu -x /` does the same with a menu.

## 4. df says full, du finds nothing

A deleted file is still open:

```bash
sudo lsof +L1 | sort -k7 -rn | head
```

Restart that program, or empty the file through its descriptor: `sudo truncate -s 0 /proc/PID/fd/N`.

Another cause is files hidden *under* a mount point, written while the other disk was not mounted. Look with `sudo mount --bind / /mnt && sudo du -sh /mnt/data`.

## 5. Too many files

```bash
sudo du --inodes -x / | sort -rn | head
```

Look for sessions, mail queues and temporary folders. `rm *` fails there with "Argument list too long". Use `find`, and list before you delete:

```bash
sudo find /srv/uploads/tmp -type f -mtime +7 | head
sudo find /srv/uploads/tmp -type f -mtime +7 -delete
```

## 6. Deleting a live log

Do not `rm` it. Empty it: `sudo truncate -s 0 /var/log/app/app.log`

Never delete files inside a database's folder, whatever they are called. PostgreSQL's `pg_wal` looks like old logs and is not. Free space elsewhere, then ask why it grows. An unused replication slot or failing archiving are the usual reasons.

## 7. So it does not return

- **Rotate** logs. A file in `/etc/logrotate.d/app`:
```
/var/log/app/*.log {
    daily
    rotate 14
    compress
    missingok
    notifempty
    copytruncate
}
```
- **Alert early,** on "full within 24 hours". See [Monitoring](lesson:monitoring)
- **Separate** data from the system, so that uploads cannot stop logins.
- **Schedule** the clean-up you just did by hand.

