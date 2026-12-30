:::predict
A company has backed up its database every night for three years. The database is lost, and the backup will not restore. What was missing?
---
A test. The job wrote files each night, and maybe reported success, but nobody had ever turned one back into a database. A backup you have not restored is a hope.
:::

## Two questions first

- **RPO, recovery point:** how much data can you lose? With nightly backups, up to a day.
- **RTO, recovery time:** how long can you be down? That includes noticing, deciding, getting machines and copying data.

Ask the people who own the service, not the engineers. Then do the sum: 2 TB at 200 MB per second takes almost three hours, before the database has even started. If the answer was "one hour", restoring from a file is not your plan. You need a replica.

## 3-2-1

Keep **three** copies, on **two** different kinds of storage, with **one** somewhere else. Today, add one more: a copy that **cannot be changed**, even by an administrator. Ransomware looks for backups first.

| Threat | RAID | Replica | Snapshot, same account | Copy elsewhere, locked |
|---|---|---|---|---|
| A disk dies | yes | yes | yes | yes |
| Someone drops a table | no | no | yes | yes |
| Stolen admin account | no | no | no | yes |
| Data centre fire | no | if elsewhere | maybe | yes |

:::myth
We have a replica, so a deleted table is no problem.
---
The replica carries out the delete too, usually within a second. Replicas help when a machine fails. Backups help when a person or a program does.
:::

## Databases need care

Do not copy the files of a running database. You get a mix of old and new pages. Use its own tools:

```bash
# A logical copy: portable, slow on large data
pg_dump -Fc shop > shop-$(date +%F).dump

# Check that it can be read, then restore for real somewhere else
pg_restore --list shop-2026-03-04.dump | head
createdb shop_test && pg_restore -d shop_test shop-2026-03-04.dump
```

For large databases, take a full copy now and then and **keep the write-ahead log** all the time. You can then return to any moment, such as 14:01:59, one second before the mistake. This is point-in-time recovery. `pgBackRest` is a common tool for it.

For files, `restic` encrypts, stores only what changed, and checks itself:

```bash
export RESTIC_REPOSITORY=s3:s3.amazonaws.com/shop-backup
export RESTIC_PASSWORD_FILE=/root/.restic-pass
restic backup /etc /srv
restic forget --keep-daily 7 --keep-weekly 5 --keep-monthly 12 --prune
restic check --read-data-subset=5%
```

Keep a copy of that password somewhere other than the server you are backing up.

## Make restoring normal

- **Each week, automatically:** restore the newest backup to a scratch machine, count rows in an important table, report the time taken.
- **Twice a year, by hand:** a person who did not build it follows the instructions and gets the service running.
- **Always:** alert when the last good backup is older than expected.

:::debate back up servers, or rebuild them?
If your servers come from code, you need to back up only data, and can rebuild the rest. That is cleaner, and every restore is tested by daily work. But a full machine image brings back the odd system nobody understands, quickly.

Most places have both kinds. Which of your machines would you *not* know how to rebuild? Take an image tonight, and write the instructions this month.
:::

:::try Lose something and get it back
1. Install `restic` and create a repository in another folder: `restic -r /tmp/repo init`
2. Back up a folder. Change a file and back up again. Compare the snapshots with `restic -r /tmp/repo snapshots`.
3. Delete the folder.
4. Restore it: `restic -r /tmp/repo restore latest --target /tmp/back`
5. Now restore the *older* version of the file. Time yourself. Write down the steps, because next time you will be under pressure.
:::

:::quiz
? The business can lose at most 15 minutes of data. Are nightly backups fine?
- Yes, with 3-2-1
+ No, you could lose up to 24 hours
- Yes, if they are encrypted
> You need continuous log archiving or something like it.
? An attacker gets your cloud administrator's login. Which backup survives?
- The snapshots in the same account
- The replica
+ A locked copy in a separate account
> Anything the administrator can delete, the attacker can delete.
? How do you know a backup works?
- The job returned 0
- The file is the right size
+ You restored it and checked the data
> The other two are good signs and nothing more.
:::

