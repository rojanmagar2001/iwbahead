:::predict
You need to give a database password to an app. Name two places where it should not go.
---
In the code and in the image, for a start. Also not in a chat, a ticket, a wiki, a shell command (it stays in your history, and other users may see it in `ps`), or a log. A secret should be in one store, and be handed to the app when it starts.
:::

## Levels of care

1. **In Git.** Never. Assume that everyone will have it.
2. **In a file on the server,** mode 600, owned by the service. Fine for one or two machines.
3. **Encrypted in Git,** with SOPS or Ansible Vault. You get history and review, and you must protect only one key.
4. **In a secrets manager,** such as HashiCorp Vault or your cloud's own. You get access rules, a record of who read what, and automatic change.
5. **No stored secret.** The app proves who it is through its role and gets a credential that lasts an hour.

Aim one level above where you are now. For systemd services, `LoadCredential=` hands over a file only that service can read, which is safer than environment variables. Those are inherited by child processes and tend to turn up in crash reports.

## Change them

A secret that has never changed is known to everyone who ever worked there. If changing it is frightening, it will not happen on the day it must. To rotate without downtime you need two that work at once:

1. Create the new one next to the old one.
2. Move all apps to the new one.
3. Check the logs until nobody uses the old one.
4. Delete the old one.

:::myth
Changing passwords every 90 days makes people safer.
---
For people, it leads to `Summer2026!`. NIST now advises against forced changes without a reason. Long passwords, a password manager and two-factor login do more. For secrets used by *machines*, frequent automatic change is good, because no one has to remember them.
:::

## Certificates

A TLS certificate is a secret key plus a public statement with an end date. Let's Encrypt gives them away for free, and they are short-lived on purpose, so renewal has to be automatic.

```bash
sudo certbot --nginx -d shop.example -d www.shop.example
sudo certbot renew --dry-run
systemctl list-timers | grep certbot
```

The authority checks that you control the name in one of two ways. **HTTP-01:** it fetches a file from port 80. **DNS-01:** you publish a TXT record. The second also works for internal machines and wildcard names such as `*.shop.example`.

Why certificates still expire, although it is automated:

- It renewed the file, but nobody reloaded the web server. Use `--deploy-hook "systemctl reload nginx"`.
- Port 80 was closed by a new firewall rule.
- The site moved, and the new server never had the timer.
- An internal certificate was made by hand, for ten years, nine years and eleven months ago.

So watch it from outside, as a visitor would, and alert at 21 days for a 90-day certificate:

```bash
echo | openssl s_client -connect shop.example:443 -servername shop.example 2>/dev/null \
  | openssl x509 -noout -checkend $((21*86400)) || echo "expires within 21 days"
```

:::debate environment variables or files?
**Variables:** simple, work everywhere, and are widely recommended. **Files:** do not leak into child processes or error reports, and can be updated without a restart.

If your error reporting sends the environment along, that decides it. Does yours?
:::

:::try Find what you have leaked
1. Install `gitleaks` and run `gitleaks detect` in an old repository. It looks through all of its history.
2. Search your shell history: `grep -iE 'passw|token|secret' ~/.bash_history`
3. For anything real: change it first, then clean up.
4. Add a check to Git, so it stops you before you commit.
5. Check the end date of three certificates you depend on, and put a reminder on each.
:::

:::quiz
? You committed a password an hour ago to a private repository. What do you do first?
- Remove it from the history and force-push
+ Change the password
- Check who has cloned the repository
> Copies, forks and backups may exist. A changed password makes all of them worthless.
? Certbot renewed the certificate, but visitors see an expired one. Why?
+ The web server still has the old one in memory
- The new one has not spread through DNS yet
- Browsers keep the old one until they are restarted
> Reload it with a deploy hook.
? What is the strongest option for an app in the cloud?
- A key in an environment variable
- A key in an encrypted file, with the password elsewhere
+ A role that gives short-lived credentials
> There is no lasting secret to steal.
? Write the Certbot command that tests whether renewal works, without replacing any certificate.
= sudo certbot renew --dry-run
= certbot renew --dry-run
= sudo certbot --dry-run renew
= certbot --dry-run renew
> Run it after each change to the firewall or the web server. It does not test whether the web server is reloaded afterwards.
? Two apps use the same database password, and it has to change without downtime. How do you do it?
~ Create a second login next to the old one, so that both work. Move both apps to the new one, and check the logs until nobody uses the old one. Then delete the old one.
> Key points: two secrets that work at the same time, and proof that the old one is unused before you delete it.
:::
