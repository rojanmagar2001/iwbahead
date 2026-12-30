:::predict
Two ways to install a tool: `sudo apt install jq`, or `curl https://example.com/install.sh | sudo bash`. What do you lose with the second?
---
You lose the record. Nothing knows which files were installed, which version you have, how to update it for a security fix, or how to remove it. You also ran a stranger's script as root without reading it. Sometimes it is still the practical choice, but then download it, read it, and write down that you did.
:::

## What a package manager does

A package is an archive of files with a description: version, dependencies, and scripts to run on install. The package manager downloads it from a repository, checks its signature, installs what it depends on, and records every file.

| Task | Debian, Ubuntu | Fedora, RHEL |
|---|---|---|
| Refresh the list | `apt update` | (automatic) |
| Install | `apt install nginx` | `dnf install nginx` |
| Update everything | `apt upgrade` | `dnf upgrade` |
| Which version? | `apt policy nginx` | `dnf info nginx` |
| Which package owns this file? | `dpkg -S /usr/bin/ssh` | `rpm -qf /usr/bin/ssh` |
| List a package's files | `dpkg -L nginx` | `rpm -ql nginx` |

:::myth
`apt update` updates your software.
---
It only downloads the current list of packages. `apt upgrade` installs the new versions. Running `install` on an old list gives "404 Not Found" errors, which is why the two often appear together.
:::

## Old versions with new fixes

Stable distributions keep the same version for years and add security fixes to it. This is *backporting*. Debian may ship a version number that a scanner calls vulnerable, although the fix is in. Compare the full package version with the distribution's security tracker before you panic.

If you need a newer version, prefer in this order: the distribution's backports, the vendor's signed repository, a container. Each added repository can replace any package on the machine, so add few.

## Updating servers

1. **Read** what will change: `apt list --upgradable`
2. **Try** it on a test machine or one server out of several.
3. **Watch** your graphs for a while.
4. **Continue** in batches.
5. **Restart** what needs it. A running program keeps using the old library until it restarts. `needrestart` lists them, and `/var/run/reboot-required` appears on Ubuntu and Debian when a new kernel is waiting.

To stop one package changing under you: `sudo apt-mark hold postgresql-16`. Write down why, and when to remove the hold.

:::debate update servers automatically?
**For:** most attacks use holes that already have a fix. Machines that wait for a person wait too long.

**Against:** an update can break a service at 6 am with nobody watching.

A common middle way is automatic *security* updates only, spread over days so not all servers change at once, with health checks that would notice. For a single database server you may choose differently.
:::

:::try Trace a command to its package
1. `which ssh`, then `dpkg -S "$(readlink -f "$(which ssh)")"`
2. `apt policy openssh-client` shows the installed version and where it came from.
3. `apt changelog openssh-client | head -30` shows the recent fixes.
4. `dpkg --verify` lists packaged files that have been changed since installation. Can you explain each one?
:::

:::quiz
? A scanner says your OpenSSH version is vulnerable. The server is a patched Debian stable. What first?
- Compile the newest version yourself, since Debian's is too old
+ Check whether Debian backported the fix to your package version
- Add the testing repository, since stable gets no security fixes
> Distributions fix old versions in place, so the upstream version number misleads.
? You upgraded OpenSSL. Are running services now safe?
- Yes, because the new library replaces the one in memory
+ Not until they restart, because they still hold the old library
- Not until each one is reinstalled against the new library
> The old library stays in memory. needrestart shows who is using it.
? On Debian or Ubuntu, which `dpkg` command tells you which package owns the file `/usr/bin/ssh`?
= dpkg -S /usr/bin/ssh
= dpkg --search /usr/bin/ssh
= sudo dpkg -S /usr/bin/ssh
= sudo dpkg --search /usr/bin/ssh
= dpkg-query -S /usr/bin/ssh
= dpkg-query --search /usr/bin/ssh
> -S goes from a file to its package. -L goes the other way and lists the files in a package. On Fedora and RHEL, use rpm -qf.
? Twenty web servers need this month's updates. How do you roll them out without taking the site down?
~ Read what will change, and try it on a test machine or one server. Watch the graphs for a while, then continue in batches. Restart the services or machines that still use old libraries or an old kernel.
> A bad update then hurts one server and not twenty. Without the restarts, the fix is on disk but not in use.
:::
