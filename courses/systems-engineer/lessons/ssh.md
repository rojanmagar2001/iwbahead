:::predict
You copy your public key to a server. An attacker steals the file from that server. What can they do with it?
---
Nothing useful. A public key is meant to be shared. It lets a server check that you hold the matching private key, which never leaves your machine. If they had stolen the *private* key, they could log in wherever the public one is accepted.
:::

## Keys

```bash
ssh-keygen -t ed25519 -C "laptop-2026"    # choose a passphrase
ssh-copy-id you@server.example            # install the public half
ssh you@server.example
```

The passphrase encrypts the private key on your disk, so a stolen laptop is not a stolen server. `ssh-agent` remembers it for the session. Use one key per device. When a laptop is lost, you remove one line.

If it still asks for a password, run `ssh -v` and check permissions on the server: `~/.ssh` must be 700 and `authorized_keys` 600. The server's own log gives the true reason, because the client is told very little: `journalctl -u ssh`.

## Is it really my server?

The first time, SSH shows a fingerprint and asks if you trust it. Later it compares. If you see **REMOTE HOST IDENTIFICATION HAS CHANGED**, either the server was rebuilt or someone is in between. Find out which before you remove the old line.

## Your config file

```
# ~/.ssh/config
Host bastion
    HostName bastion.shop.example
    User ana

Host 10.50.*
    User ana
    ProxyJump bastion

Host *
    IdentityFile ~/.ssh/id_ed25519
    IdentitiesOnly yes
    ServerAliveInterval 30
```

Now `ssh 10.50.0.12` goes through the bastion by itself. `ProxyJump` keeps your key on your laptop. Older instructions use *agent forwarding* (`-A`), which lets an administrator of the bastion use your key while you are connected. Avoid it.

Tunnels are useful too. This makes a private database available on your own port 5433:

```bash
ssh -N -L 5433:db.internal:5432 bastion
```

## Lock the server

```
# /etc/ssh/sshd_config.d/10-hardening.conf
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
AllowGroups ops
```

Before you reload: make sure your key works, you are in `ops`, and you can use `sudo`. Test the file with `sudo sshd -t`. **Keep your current session open**, and try a new login from a second window. Only then close the first.

:::myth
Moving SSH to port 2222 makes it secure.
---
It makes the logs quieter, because simple bots try only port 22. Anyone who is looking will find it in seconds. With passwords off, those bots cannot get in anyway. Better still, do not expose SSH to the internet: use a VPN or your cloud's session tool.
:::

## When people leave

Keys copied to 50 servers must be removed from 50 servers. Somebody forgets one. Better ways, from good to best:

1. Configuration management owns `authorized_keys`, and removes everything not listed.
2. **SSH certificates:** servers trust an authority, which signs keys for a few hours. Access ends by itself.
3. No direct SSH. People go through a system that checks their company login and records the session.

:::debate should anyone SSH to production?
**No:** every login is a chance for drift and mistakes, and if you need to, your tools are missing something. **Yes:** some faults can only be found on the machine, and learning that during an outage is too late.

Many teams allow it but treat each login as a signal: recorded, rare, and followed by "what would have made this unnecessary?"
:::

:::try Set it up properly
1. Create a key with a passphrase and install it on your lab machine.
2. Turn off passwords, with a second window open. Test from the second window.
3. Add a `Host` entry so you can type `ssh lab`.
4. Start `python3 -m http.server 9000 --bind 127.0.0.1` on the server. Reach it from your laptop with `ssh -L 9000:localhost:9000 lab`.
5. Run `sudo sshd -T | grep -iE 'password|root'` to see the settings that really apply.
:::

:::quiz
? Which file must never leave your laptop?
+ id_ed25519
- id_ed25519.pub
- known_hosts
> The one without .pub is the private key.
? You changed sshd_config on a remote server. What next?
- Reload, then log out and in again to see if it works
+ Test with sshd -t, reload, then log in from a second window
- Reboot, because open sessions block the new settings
> Keep the first window open until the new login works. Existing sessions survive a reload, so you can still repair a mistake.
? Why is ProxyJump safer than agent forwarding?
- It stores your key on the bastion in encrypted form
+ The bastion never gets the use of your key
- The bastion checks your key for you
> With forwarding, root on the bastion can use your agent while you are connected.
? The web page on port 80 of `web.internal` can be reached only from `bastion`. Write the `ssh` command that makes it available on port 8080 of your own laptop.
= ssh -N -L 8080:web.internal:80 bastion
= ssh -L 8080:web.internal:80 bastion
= ssh -L 8080:web.internal:80 -N bastion
= ssh -NL 8080:web.internal:80 bastion
= ssh bastion -L 8080:web.internal:80
= ssh bastion -N -L 8080:web.internal:80
= ssh bastion -L 8080:web.internal:80 -N
= ssh -fN -L 8080:web.internal:80 bastion
= ssh -f -N -L 8080:web.internal:80 bastion
= ssh -fNL 8080:web.internal:80 bastion
= ssh -N -L localhost:8080:web.internal:80 bastion
= ssh -L localhost:8080:web.internal:80 bastion
= ssh -N -L 127.0.0.1:8080:web.internal:80 bastion
= ssh -L 127.0.0.1:8080:web.internal:80 bastion
= ssh -L 8080:web.internal:80 bastion -N
= ssh -NL localhost:8080:web.internal:80 bastion
= ssh -NL 127.0.0.1:8080:web.internal:80 bastion
> The order is your port, then the target as the bastion sees it. `-N` means no shell, only the tunnel.
? You connect to a server you use every day, and SSH says REMOTE HOST IDENTIFICATION HAS CHANGED. What could it mean, and what do you do?
~ Either the server was rebuilt and has a new host key, or someone is in between and pretends to be it. Do not go on yet. Ask whoever runs the server or compare the fingerprint another way, and only then remove the old line.
> Key points: two possible reasons, and you find out which before you remove the old line.
:::

