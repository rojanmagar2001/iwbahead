:::predict
Production broke at 14:00. Three people changed the configuration this week, by hand, on the server. How long to find out what changed?
---
Too long. You compare memories, chat messages and file dates. With the configuration in Git, `git log --since="2 days ago" -p` answers in seconds, with names and reasons. Undoing it is one more command.
:::

## The model

A **commit** is a snapshot of all your files, with an author, a message and a pointer to the commit before it. A **branch** is a movable label on a commit. That is nearly all of it.

Your files pass through three places:

1. The **working folder**, where you edit
2. The **staging area**, where `git add` collects what goes in the next commit
3. The **repository**, where `git commit` stores it

```bash
git switch -c raise-worker-limit      # new branch
vim nginx.conf
git diff                              # what did I change?
git add nginx.conf
git commit -m "Raise worker_connections to 4096

We hit the limit of 1024 during Monday's sale and dropped requests."
git push -u origin raise-worker-limit # then open a pull request
```

The first line of the message says what. The rest says **why**. The diff already shows what changed. In a year, the reason is the only part nobody can work out.

## Undoing

| Situation | Command |
|---|---|
| Throw away edits to a file | `git restore file` |
| Unstage a file | `git restore --staged file` |
| Fix the last commit, not pushed yet | `git commit --amend` |
| Undo a commit others already have | `git revert COMMIT` |
| Find a commit you lost | `git reflog` |

`revert` adds a new commit that does the opposite. History stays true, and nobody else's copy breaks. Rewriting shared history with `reset` and a force push is how teams lose an afternoon.

:::myth
I removed the password in the next commit, so it is safe.
---
It is still in the history, and in every copy. Bots scan public repositories within minutes. **Change the password first**, then clean the history if you must. Next time, see [Secrets](lesson:secrets).
:::

## Find the bad change

When you know it worked in January and fails now, let Git search:

```console
$ git bisect start
$ git bisect bad HEAD
$ git bisect good v2.3
Bisecting: 64 revisions left to test after this (roughly 6 steps)
```

Test each version it offers and answer `git bisect good` or `git bisect bad`. It halves the range each time, so 1,000 commits need about 10 tests.

## Git for infrastructure

Put these in a repository: server configuration, Terraform and Ansible code, DNS zones, dashboards, alert rules, runbooks. Leave out: passwords and keys, Terraform state, and large binaries.

Then changes go through review like code. A second person reads a firewall rule before it is live, and the pull request becomes the change record that auditors ask for.

:::debate merge or rebase?
**Merge** keeps what really happened, including the messy parts. **Rebase** rewrites your branch to look as if you started from the newest version, which gives a straight, readable history.

Teams argue about this more than it deserves. One rule covers the danger: never rebase commits that others have already pulled. Beyond that, follow the team.
:::

:::try Rescue lost work
1. In a new folder: `git init`, then make three commits to one file.
2. Throw away the last two: `git reset --hard HEAD~2`. They seem gone.
3. Run `git reflog`, find the newest one, and bring it back with `git reset --hard HASH`.
4. Now revert the middle commit with `git revert HASH`. If there is a conflict, open the file, choose what stays, `git add` it, and run `git revert --continue`.
:::

:::quiz
? A bad commit is already on the shared main branch. Best undo?
- git reset --hard and force push
+ git revert
- git commit --amend and push
> Revert adds a commit, so everyone else's history still fits. The other two rewrite history that people already have.
? You pushed an API key by mistake. First step?
+ Revoke the key and issue a new one
- Remove it in a new commit
- Make the repository private
> Assume it has been copied. Only revoking makes it worthless.
? About how many tests does git bisect need for 500 commits?
- 250
- 50
+ 9
> Each test halves the range, and 2 to the power 9 is 512.
? You ran `git reset --hard HEAD~2` and want those two commits back. Which command lists where HEAD has been, so you can find the lost commit?
= git reflog
= git reflog show
= git reflog show HEAD
= git reflog HEAD
= git log -g
= git log --walk-reflogs
> The commits still exist, but no branch points to them. Find the hash, then `git reset --hard HASH` brings them back.
? A commit message says only "Change timeout to 30". What is missing, and why will it matter in a year?
~ The reason is missing: what problem was seen, and why 30 fixes it. The diff already shows what changed. In a year nobody can work out the reason, so nobody will know whether the value is safe to change or undo.
> The first line says what. The rest of the message says why.
:::
