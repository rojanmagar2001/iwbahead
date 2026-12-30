For a fresh Ubuntu or Debian machine that will be reachable from the internet. Do it by hand once or twice, then turn it into [Ansible](lesson:ansible).

:::myth
I will set up security once it is running.
---
Scanners find new addresses within minutes. The steps below take half an hour, and are much harder to add once people depend on the machine.
:::

## 1. Update

```bash
sudo apt update && sudo apt full-upgrade -y
[ -f /var/run/reboot-required ] && sudo reboot
```

## 2. Your own user

Skip this if your provider already made one for you.

```bash
adduser ana
usermod -aG sudo ana
install -d -m 700 -o ana -g ana /home/ana/.ssh
install -m 600 -o ana -g ana ~/.ssh/authorized_keys /home/ana/.ssh/authorized_keys
```

Open a **second window** and check that `ssh ana@server` and `sudo -v` both work. Go on only if they do.

## 3. Lock SSH

```bash
sudo tee /etc/ssh/sshd_config.d/00-local.conf > /dev/null <<'EOF'
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
EOF
sudo sshd -t && sudo systemctl reload ssh
sudo sshd -T | grep -E '^(permitrootlogin|passwordauthentication)'
```

The file name begins with `00` because the first value SSH reads wins, and some cloud images bring their own file. The last command shows what really applies. Try a new login before you close this one.

## 4. Firewall

```bash
sudo apt install -y ufw
sudo ufw default deny incoming
sudo ufw allow OpenSSH
sudo ufw allow 80,443/tcp        # only if it serves web pages
sudo ufw enable
sudo ufw status
```

## 5. Automatic security updates

```bash
sudo apt install -y unattended-upgrades
sudo dpkg-reconfigure -plow unattended-upgrades
```

## 6. Name and time

```bash
sudo hostnamectl set-hostname web-01
sudo timedatectl set-timezone UTC
timedatectl | grep synchronized
```

A wrong clock breaks TLS, two-factor codes and every timeline you will ever write.

## 7. Limit the logs

```bash
sudo mkdir -p /etc/systemd/journald.conf.d
printf '[Journal]\nStorage=persistent\nSystemMaxUse=1G\n' | sudo tee /etc/systemd/journald.conf.d/size.conf
sudo systemctl restart systemd-journald
```

## 8. Watch it and back it up

Before you put anything important on it:

- a check from outside that it answers
- an alert for disk space
- a backup, restored once. See [Backups](lesson:backups)

## Check your work

:::try Ten questions for your new server
1. Can root log in over SSH? (`ssh root@server` should be refused)
2. Can anyone use a password? (`ssh -o PubkeyAuthentication=no ana@server`)
3. What listens? `sudo ss -tulnp`. Explain each line.
4. What does `nmap -Pn SERVER` see from outside?
5. Reboot. Does everything come back? `systemctl --failed`
6. Did you write down what this machine is for, and who owns it?
:::

