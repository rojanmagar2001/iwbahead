Write it within a few days, while people remember. Aim for two pages. The reader is a colleague who was not there.

## Template

```markdown
# Title: what failed, for whom, when

**Status:** draft / reviewed      **Author:**      **Date:**

## Summary
Three sentences: what happened, the effect, how it ended.

## Impact
Who was affected, how many, for how long. Lost orders, lost data.

## Timeline (UTC)
- 00:00 what happened, and how we know

## What caused it
Every condition that was needed, not only the last one.

## What went well
## What went badly
## Where we were lucky

## Actions
| Action | Owner | Due | Kind: prevent / detect / recover |
```

## An example

This one is made up, and typical.

> **Checkout failed for 47 minutes on 4 March**

**Summary.** From 14:02 to 14:49 UTC, 71% of checkouts failed. A clean-up job had been off since January, and temporary upload files used every inode on the disk. Deleting them restored service.

**Impact.** About 1,900 customers saw an error. 312 did not come back that day. No data was lost.

**Timeline**

- 9 January: the server is replaced. The clean-up job is not on the new one.
- 14:02: first "No space left on device" in the app log.
- 14:11: a customer reports it. No alert had fired.
- 14:15: the on-call engineer checks `df -h`, sees 33%, and rules out the disk.
- 14:38: a second engineer suggests `df -i`. It shows 100%.
- 14:49: old files are deleted and checkouts recover.

**What caused it**

- The clean-up job lived in one server's crontab and in no repository.
- We alert on disk space but not on inodes.
- The runbook said `df -h` only, so the right idea was ruled out for 23 minutes.

**Where we were lucky.** It happened in the afternoon, with two people online.

**Actions**

| Action | Owner | Due | Kind |
|---|---|---|---|
| Move the clean-up job into Ansible | Priya | 11 March | prevent |
| Alert when inodes will run out within 24 hours | Sam | 8 March | detect |
| Alert when more than 2% of checkouts fail | Sam | 8 March | detect |
| Add `df -i` to the disk runbook | Ana | 5 March | recover |

## Check it before you share it

- Could you swap a person's name for "an engineer" and lose nothing? Do so.
- Does it say why each decision made sense at the time?
- Does each action change the system, with a name and a date?
- Would someone who was not there understand it?

