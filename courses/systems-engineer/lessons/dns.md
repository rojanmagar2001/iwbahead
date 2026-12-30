:::predict
You change a DNS record to point to a new server. You see the new one straight away. A colleague still sees the old one an hour later. Who is right?
---
Both. Nothing "propagates" through DNS. Your colleague's resolver stored the old answer and will keep it until its TTL runs out. Yours had nothing stored, so it asked and got the new one.
:::

## A lookup

1. Your program asks the system. It checks `/etc/hosts` and maybe a local cache.
2. The question goes to a **recursive resolver**, such as your provider's, your company's, or `1.1.1.1`.
3. If the resolver has no stored answer, it asks a **root** server who handles `.com`.
4. It asks a `.com` server who handles `example.com`.
5. It asks that **authoritative** server for the record, stores the answer for its TTL, and returns it.

```console
$ dig +noall +answer www.example.org
www.example.org.   3600  IN  CNAME  example.org.
example.org.        300  IN  A      203.0.113.20
```

The number is the seconds left before the answer expires. Run it again and watch it count down.

## Record types

| Type | Holds | Note |
|---|---|---|
| A / AAAA | IPv4 / IPv6 address | |
| CNAME | another name | cannot sit beside other records, so not allowed at the top of a domain |
| MX | mail server names, with priority | lowest number first |
| TXT | free text | proves domain ownership, holds SPF and DKIM for mail |
| NS | the name servers for a zone | |
| CAA | who may issue certificates | |

## Move a site without a gap

1. A day or more before, lower the TTL to 60 seconds. Wait until the **old** TTL has passed.
2. Set up the new server and test it without DNS: `curl --resolve shop.example:443:203.0.113.50 https://shop.example/`
3. Change the record.
4. Keep the old server running until its log goes quiet. Some clients ignore TTLs.
5. Raise the TTL again.

:::myth
A low TTL is always better, because changes are quick.
---
A low TTL means more lookups, and it also means that when your DNS provider has an outage, stored answers run out within a minute. Records that rarely change, such as NS and MX, are better off with hours.
:::

## Debugging

```bash
dig shop.example                       # what my resolver says
dig @1.1.1.1 shop.example              # what another resolver says
dig +trace shop.example                # walk down from the root
dig @ns1.provider.example shop.example # what the source says
getent hosts shop.example              # what programs on this machine get
```

Compare them. If the source is right and the resolver is old, wait. If the source is wrong, fix the record. If both are right and your program is wrong, look at `/etc/hosts`, or at a program that stores answers forever, as some do.

`NXDOMAIN` means the name does not exist. `SERVFAIL` means the resolver tried and failed, often because of broken DNSSEC or name servers that do not answer. A "does not exist" answer is stored too, so looking up a name just *before* you create it can hide it from you for a while.

:::try Watch a cache work
1. Run `dig example.com | grep -A1 'ANSWER SECTION'` twice, ten seconds apart. Compare the TTLs.
2. Run `dig +trace example.com` and name each server that answered.
3. Add `127.0.0.1 example.com` to `/etc/hosts`. Compare `getent hosts example.com` with `dig +short example.com`. Why do they differ? (`dig` asks a DNS server directly and skips the file.)
4. Remove the line.
:::

:::quiz
? You must switch servers on Friday. The TTL is 86400. When do you lower it?
- Friday, just before the switch
+ Thursday at the latest, a full day ahead
- Friday, after the switch, so that caches reload
> 86400 seconds is a day. Resolvers may hold the old record, with its old TTL, for that long.
? dig shows the right address, but the app connects to the old one. What is likely?
- The resolver still holds the old record until its TTL ends
+ The app or /etc/hosts holds an old answer
- The change has not reached the root servers yet
> dig bypasses the local lookup path. Use getent to see what programs get.
? Which record cannot exist at the top of a domain, such as example.com itself?
- A or AAAA
- MX
+ CNAME
> The top must hold NS and SOA records, and a CNAME cannot share a name. Some providers offer ALIAS or flattening instead.
? Which `dig` command follows the lookup of `shop.example` step by step, starting at the root servers?
= dig +trace shop.example
= dig shop.example +trace
= dig +trace shop.example.
= dig shop.example. +trace
= dig +trace shop.example A
= dig +trace A shop.example
= dig shop.example A +trace
= dig A shop.example +trace
> It asks each level in turn and skips your resolver's stored answer, so you see where the chain breaks.
? A colleague says a DNS change "has not propagated yet". What is really happening, and how can you check?
~ Nothing is pushed out. Resolvers that stored the old answer keep it until its TTL runs out, and others already get the new one. Ask the authoritative server with `dig @`, then ask the resolver, and compare the answers and the TTL left.
> If the source is right, you only have to wait. If the source is wrong, waiting will not help.
:::
