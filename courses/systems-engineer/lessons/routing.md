:::predict
Your laptop is `192.168.1.23`, a private address nobody on the internet can reach. How does a web page find its way back to you?
---
Your router rewrites each outgoing packet to use its own public address and notes which laptop and port it came from. When the reply arrives, it looks up the note and sends the packet on. This is network address translation, or NAT.
:::

## Routes

A router compares the destination with its table and picks the **most specific** match. A `/24` beats a `/16`, and `/0`, the default, matches anything.

```
10.0.0.0/16      local
10.8.0.0/16      via the VPN
0.0.0.0/0        via the internet gateway
```

A packet for `10.8.3.4` goes to the VPN. One for `1.1.1.1` goes to the internet. Every hop decides again for itself, and **the reply is routed separately**. Half of all "I can send but get nothing back" problems are a missing return route.

## NAT

- **Source NAT** changes the sender. Homes, offices and private cloud subnets use it to reach out through one public address.
- **Destination NAT**, or port forwarding, changes the receiver. It lets port 443 on a public address reach a machine inside.

The router must remember every connection, and that table has a limit. Under heavy load it can fill, and new connections fail at random while old ones carry on. On Linux, look for `nf_conntrack: table full, dropping packet` in the kernel log.

:::myth
We are behind NAT, so we do not need a firewall.
---
NAT hides machines as a side effect. It does not inspect anything, it does nothing about connections that start from inside, and with IPv6 it is usually absent. Set real rules.
:::

## Firewalls

A firewall checks each packet against rules. A **stateful** one also remembers connections, so the reply to a permitted request is let through automatically.

Start with "deny everything coming in" and add what you need:

```bash
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow from 10.0.0.0/16 to any port 22 proto tcp
sudo ufw allow 443/tcp
sudo ufw enable
sudo ufw status numbered
```

Before you enable a firewall on a remote machine, make sure your own SSH rule is in it. If not, you have locked yourself out. A safety net is to schedule an undo first, and cancel it once you are sure:

```bash
echo 'ufw disable' | sudo at now + 5 minutes
```

In the cloud you meet two kinds. In AWS terms, *security groups* are stateful and attach to a machine. *Network ACLs* are stateless and attach to a subnet, so you must allow the replies too.

## Trace the path

1. `ip addr`: do I have an address?
2. `ping GATEWAY`: can I reach my router?
3. `ping 1.1.1.1`: can I reach the internet?
4. `dig example.com`: does DNS work?
5. `nc -vz host 443`: does the port open?
6. `mtr host`: where on the way is it lost?

Many hosts ignore ping, so a silent ping alone proves little. In `mtr`, loss at one middle hop that disappears later is only a router that will not answer you. Loss that continues to the end is real.

:::debate one strong wall or many small ones?
The traditional design trusts the inside network and guards the edge. The *zero trust* design trusts no network, and checks identity on every request. The first is simple, and one stolen laptop can defeat it. The second limits the damage, and needs good identity systems and a lot of care.

Most companies are somewhere between. If you had one week, which internal service would you put behind a login first?
:::

:::try Draw your own path
1. `ip route`: find your default gateway.
2. `mtr -rwc 20 example.com`: list the hops. Which ones belong to your provider?
3. Compare `ip addr` with `curl -s https://ifconfig.me`. The difference is NAT.
4. Draw it, with an address on each side of each box. Keep the drawing. You will need it one day.
:::

:::quiz
? Routes exist for 10.0.0.0/8 and 10.1.2.0/24. Which one does 10.1.2.9 use?
- The /8, because it covers more addresses
+ The /24, because it is more specific
- Both in turn, to share the load
> The longest matching prefix wins.
? Machine A sends to B. B receives it, but A never gets the answer. Check:
- A's route to B, since the reply uses the same path
+ B's route back to A, and firewalls on the return path
- A's DNS, since B's name has to match its address
> Replies are routed on their own. tcpdump on B shows whether it answers.
? mtr shows 60% loss at hop 4 and 0% at hops 5 to 9. What does it mean?
+ Hop 4 limits its own replies. Traffic is fine
- Hop 4 drops 60% of all traffic passing through it
- Hops 5 to 9 resend what was lost at hop 4
> If hop 4 really dropped packets, everything behind it would show loss as well.
? One word: what do you call a firewall that remembers connections, so replies to a permitted request are let through automatically?
= stateful
= a stateful firewall
= stateful firewall
> AWS security groups work this way. Network ACLs are stateless, so there you must allow the replies too.
? You are connected over SSH and about to run `ufw enable` on a remote server with "deny incoming" as the default. What do you do first, and why?
~ Add a rule that allows SSH from your own address, or you may be cut off at once, and cannot log in again after this session ends. Also schedule an undo, such as `ufw disable` in five minutes with at, and cancel it once a new login works.
> Test with a second connection before you close the first one or cancel the undo.
:::
