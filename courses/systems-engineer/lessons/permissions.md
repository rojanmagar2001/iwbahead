:::predict
A web page returns 403. The file is mode 644, so anyone can read it. The web server runs as `www-data`. What else could block it?
---
A directory above the file. To reach `/home/you/site/index.html`, the server needs **execute** permission on `/home`, `/home/you` and `/home/you/site`. Home directories are often mode 700 or 750. `namei -l /home/you/site/index.html` prints every step of the path.
:::

## Three questions

Each file has an owner, a group and a mode. The kernel asks three questions in order and stops at the first yes:

1. Are you the owner? Use the owner bits.
2. Are you in the group? Use the group bits.
3. Otherwise, use the bits for everyone else.

```console
$ ls -l deploy.sh
-rwxr-x--- 1 ana ops 812 Mar  4 14:02 deploy.sh
```

Ana can read, change and run it. Members of `ops` can read and run it. Nobody else can do anything. The first character is the type: `-` for a file, `d` for a directory, `l` for a link.

:::widget chmod

## Directories are different

| Bit | On a file | On a directory |
|---|---|---|
| read | see the content | list the names inside |
| write | change the content | create, rename and **delete** entries |
| execute | run it | pass through it to reach what is inside |

So you can delete a file you cannot write to, if you can write to its directory. Shared places such as `/tmp` set the *sticky bit* to prevent this: only a file's owner may delete it.

## Fixing "Permission denied"

```console
$ id www-data
uid=33(www-data) gid=33(www-data) groups=33(www-data)
$ sudo chown -R deploy:www-data /srv/site
$ sudo find /srv/site -type d -exec chmod 750 {} +
$ sudo find /srv/site -type f -exec chmod 640 {} +
```

Work through it: who is the process running as, who owns the file, and which directory in the path stops it? Fix ownership first. Change the mode second.

If ownership and modes look right and access still fails, a security module may be refusing. Check `sudo ausearch -m avc -ts recent` on systems with SELinux, or `journalctl -k | grep -i apparmor` on Ubuntu.

:::myth
chmod 777 fixes permission problems.
---
It hides the wrong owner and lets every account on the machine rewrite the file. If your web app has a hole, the attacker can now edit your code. SSH goes further and refuses to use a key file that others can read.
:::

## Root and sudo

Root (user ID 0) skips these checks. Log in as yourself and use `sudo` for single commands. You get a record of who did what, and a moment to think. Edit its rules with `visudo`, which checks the syntax before saving. A broken sudoers file can lock everyone out.

:::try Build a shared team folder
1. `sudo groupadd ops && sudo usermod -aG ops $USER`. Leave out the `-a` and you would be removed from your other groups.
2. Log out and in again so the group takes effect. Check with `id`.
3. `sudo mkdir /srv/team && sudo chgrp ops /srv/team && sudo chmod 2770 /srv/team`
4. Create a file inside. The leading `2` (setgid) makes it belong to `ops` automatically.
:::

:::quiz
? Which permission lets you delete a file?
- Write on the file itself
+ Write and execute on its directory
- Write on the file and on its directory
> Deleting removes a name from the directory, so the directory's permissions decide. A sticky bit adds an owner check.
? What is 640 in letters?
- rwxr-----
+ rw-r-----
- rw-rw----
> 6 is read plus write, 4 is read, 0 is nothing.
? You own a file with mode 077. Can you read it?
- Yes, through the group bits, which allow it
+ No. The owner bits apply to you and they are 0
- Yes, owners can always read their own files
> The kernel stops at the first match. You can still chmod it, because you own it.
? A web server runs as `www-data`. Which one permission does it need on every directory in the path to reach a file it can read?
= execute
= x
= +x
= execute permission
= the execute permission
= execute bit
= the execute bit
= execute (x)
= x permission
= exec
> On a directory, execute means "pass through". `namei -l` prints every step of the path so you can see which one stops it.
? A colleague fixes "Permission denied" in a web app with `chmod -R 777`. Why is that a problem, and what should they do?
~ It lets every account rewrite the code, so a hole in the app lets an attacker change it, and it hides the wrong owner. Find out which user the process runs as and which file or directory stops it, fix the ownership, then set the smallest mode that works.
> Ownership first, mode second. Typical modes for a site are 750 for directories and 640 for files.
:::
