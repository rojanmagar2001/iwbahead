:::predict
What happens if `BUILD_DIR` is not set when this runs? `rm -rf "$BUILD_DIR/"*`
---
The variable becomes nothing, so the command is `rm -rf /*`. It deletes the machine. Bash does not treat an unset variable as an error unless you tell it to. The rest of this lesson is about telling it to.
:::

## A safe start

```bash
#!/usr/bin/env bash
set -euo pipefail
```

- `-e` stops at the first command that fails
- `-u` treats an unset variable as an error
- `-o pipefail` makes a pipeline fail if any part of it fails, and not only the last

These catch most accidents. They have gaps: `-e` does nothing inside an `if` condition, or in a function called from one. Check the important steps yourself.

## A complete example

This script backs up a folder. Read it once for what it does, and again for what happens when each line fails.

```bash
#!/usr/bin/env bash
set -euo pipefail

usage() { echo "Usage: $0 SOURCE DEST" >&2; exit 2; }
[[ $# -eq 2 ]] || usage

src=$1
dest=$2
stamp=$(date +%Y-%m-%d)

[[ -d $src ]] || { echo "No such folder: $src" >&2; exit 1; }
mkdir -p "$dest"

tmp=$(mktemp "$dest/.backup.XXXXXX")
trap 'rm -f "$tmp"' EXIT

tar -czf "$tmp" -C "$src" .
tar -tzf "$tmp" > /dev/null          # can it be read back?
mv "$tmp" "$dest/backup-$stamp.tar.gz"
echo "Saved $dest/backup-$stamp.tar.gz"
```

- It checks its arguments before it touches anything.
- It writes to a temporary file, then renames it. A rename on the same filesystem happens all at once, so nobody sees half a backup.
- `trap ... EXIT` cleans up whether it succeeds or fails.
- Errors go to stream 2, and the exit code is not zero, so other tools notice.

:::myth
If the script printed no error, it worked.
---
Printing and failing are separate things. Other programs only see the **exit code**, in `$?`. `curl` returns 0 for a 500 error page unless you add `-f`. Without `pipefail`, `failing-command | tee log` returns 0 as well.
:::

## Safe to run twice

Scripts get interrupted and run again. Write steps that ask "is it already done?"

```bash
# Fails the second time
mkdir /srv/app
echo "vm.swappiness=10" >> /etc/sysctl.d/90-app.conf

# Fine every time
mkdir -p /srv/app
echo "vm.swappiness=10" > /etc/sysctl.d/90-app.conf
```

This property is called being **idempotent**. The word returns in Ansible, Terraform and Kubernetes, because all of them depend on it.

## Loops over files

```bash
for f in ./*.log; do
  [[ -e $f ]] || continue     # no matches: the pattern stays as text
  gzip -- "$f"
done
```

Do not loop over `$(ls)`. It breaks on names with spaces. The `--` tells `gzip` that whatever follows is a file name, even if it begins with a dash.

:::debate when should a script stop being Bash?
Some teams set a limit of 50 or 100 lines, then move to Python. Others keep long, well-tested shell scripts, because they need nothing installed.

Good reasons to move: you need arrays of records, you parse JSON in several places, or you want unit tests. Good reasons to stay: the script mostly runs other programs. Length alone is a weak reason.
:::

:::try Break the backup script
1. Save it as `backup.sh`, run `chmod +x backup.sh`, and back up a small folder.
2. Paste it into [ShellCheck](https://www.shellcheck.net/). Then remove the quotes around `"$dest"` and see what it says.
3. Make it fail: point it at a folder you cannot read. Check `echo $?` and look for a leftover temporary file.
4. Add a step that keeps only the newest seven backups. Test it on a copy.
:::

:::quiz
? What does set -u protect you from?
- Using a variable without quotes
+ Using a variable that was never set
- Using a file that does not exist
> With -u, rm -rf "$BUILD_DIR/"* stops with "unbound variable".
? Why write to a temp file and then mv it?
+ Readers see the old file or the complete new one, never half
- mv checks the new file and keeps the old one if it is damaged
- mv waits until every program has closed the old file
> It must be on the same filesystem. Across filesystems, mv copies, and the guarantee is lost.
? A script should be safe to run twice. Which line is not?
- mkdir -p /srv/app
- echo "server=x" > /etc/app.d/server.conf
+ echo "server=x" >> /etc/app.conf
> Each run appends another copy. A single > writes the same file each time.
? Which option, used with `set -o`, makes a pipeline fail when any command in it fails and not only the last?
= pipefail
= set -o pipefail
= -o pipefail
= set -euo pipefail
> Without it, `failing-command | tee log` returns 0, because tee worked.
? A script with `set -e` runs `curl -s https://example.com/app.conf > /etc/app.conf`. It finishes without an error, but the file holds a "500" error page. Why, and how do you fix the script?
~ curl returns exit code 0 for an HTTP error page, so set -e sees no failure. Add -f so that curl fails on errors. Also write to a temporary file on the same filesystem and mv it into place only if that worked, so a failed download never damages the real file.
> Other programs only see the exit code. Check that each important step can really fail.
:::
