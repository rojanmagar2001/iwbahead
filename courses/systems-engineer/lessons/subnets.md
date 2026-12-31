:::predict
Two machines are plugged into the same switch. One is `192.168.1.10/24`, the other `192.168.2.10/24`. Can they ping each other?
---
Not without a router. Each compares the other's address with its own subnet, decides it is elsewhere, and sends the packet to its gateway. The cable does not matter. The subnet setting does.
:::

## An address is 32 bits

`192.168.1.10` is a friendly way to write 32 bits, eight per number. The **prefix length**, the `/24`, says how many bits from the left name the network. The rest name the host.

With `/24`, 24 bits are fixed and 8 are free. Eight bits give 256 combinations. The first names the network and the last is broadcast, so 254 are usable.

:::widget subnet

Move the slider and watch the numbers. Each step to the right halves the subnet.

## Sizes to remember

| Prefix | Addresses | Typical use |
|---|---|---|
| /32 | 1 | a single host in a firewall rule |
| /30 | 4 | a link between two routers |
| /28 | 16 | a small public range |
| /24 | 256 | one office or one cloud subnet |
| /16 | 65,536 | a whole cloud network |
| /8 | 16,777,216 | all of 10.x.x.x |

From any row you can work out the others: one less in the prefix doubles the size. Cloud providers keep a few addresses in each subnet for themselves. AWS keeps five.

## Private ranges

Three ranges are free for anyone to use inside their own network, and are not routed on the internet: `10.0.0.0/8`, `172.16.0.0/12` and `192.168.0.0/16`. Everyone reuses them, which causes a real problem. If your office and a company you buy both use `10.0.0.0/16`, connecting them means renumbering or translating addresses.

:::myth
172.anything is a private address.
---
Only `172.16.0.0` to `172.31.255.255` is private. `172.32.0.1` is a public address that belongs to someone. A firewall rule for `172.0.0.0/8` trusts strangers.
:::

## How a machine decides

1. Is the target in my subnet? Then ask on the local network who owns that address (ARP) and send it straight there.
2. If not, look for the most specific matching route. Usually only the default route matches, so send it to the gateway.

```console
$ ip route
default via 10.20.36.1 dev eth0
10.20.36.0/22 dev eth0 proto kernel scope link src 10.20.37.140
$ ip route get 10.20.38.9
10.20.38.9 dev eth0 src 10.20.37.140
```

`ip route get` tells you exactly what would happen to one packet. Use it before you guess.

## IPv6 in one minute

IPv6 addresses have 128 bits, written in hex: `2001:db8:12::5/64`. Networks are almost always `/64`. There are enough addresses that you stop counting hosts and need no NAT. Addresses starting with `fe80:` work only on the local link. If your firewall rules cover only IPv4, check that you have not left the IPv6 side open.

:::try Plan a network on paper
You have `10.50.0.0/16`. You need three zones, each with a public subnet for about 200 machines and a private one for about 1,000.

1. Choose a prefix for each size. (Think before looking: 256 is close to 200, but how much room do you want?)
2. Write six ranges that do not overlap. Check each one with the calculator.
3. Mark what you left free. Networks grow, and renumbering is miserable.
4. One answer: `/22` private at `10.50.0.0`, `10.50.4.0`, `10.50.8.0`, and `/24` public at `10.50.100.0`, `10.50.101.0`, `10.50.102.0`.
:::

:::quiz
? How many usable hosts in a /26?
- 64
+ 62
- 30
> 32 minus 26 leaves 6 bits, so 64 addresses, minus network and broadcast.
? Is 10.0.5.20 inside 10.0.4.0/23?
+ Yes, the range is 10.0.4.0 to 10.0.5.255
- No, the range ends at 10.0.4.255
- No, the third number has to match
> A /23 is two /24s side by side, starting at an even number.
? A host can reach its own subnet but nothing else. What do you suspect?
- The cable or the switch port
+ The default route or gateway
- ARP on the local network
> Local traffic needs no gateway. Everything else does.
? What is the longest prefix (the smallest subnet) that holds 1,000 usable hosts? Answer in the form /24.
= /22
= 22
= a /22
> A /22 has 1,024 addresses, so 1,022 are usable. A /23 has only 512. Each step down in the prefix doubles the size.
? A machine has the address 10.20.37.140/22 and one default gateway. What does it do with a packet for 10.20.38.9, and with one for 1.1.1.1?
~ The /22 covers 10.20.36.0 to 10.20.39.255, so 10.20.38.9 is in its own subnet: it uses ARP to find the owner and sends the packet straight there. 1.1.1.1 is outside, so the packet goes to the default gateway.
> "Is it in my subnet?" is the first decision for every packet. `ip route get` shows the result for one address.
:::
