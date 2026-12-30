:::predict
You run `curl http://10.0.2.15:8080` twice on two servers. One fails at once with "Connection refused". The other hangs, then says "timed out". What is different?
---
**Refused** means the machine answered: "nothing is listening on that port". You reached it. **Timed out** means nothing answered at all: a firewall dropped the packet, the machine is off, or the route is wrong. Two words halve the search.
:::

## Ports

An IP address gets a packet to a machine. A port gets it to a program. A connection is identified by four values: source address, source port, destination address, destination port. That is why thousands of clients can use port 443 on one server at once.

```console
$ sudo ss -tlnp
State   Recv-Q Send-Q Local Address:Port  Peer Address:Port Process
LISTEN  0      511          0.0.0.0:80         0.0.0.0:*     users:(("nginx",pid=911,fd=6))
LISTEN  0      244        127.0.0.1:5432       0.0.0.0:*     users:(("postgres",pid=931,fd=5))
```

The **local address** matters as much as the port. `0.0.0.0` listens on every interface. `127.0.0.1` accepts connections only from the same machine. A database that "is running but unreachable" is often listening on `127.0.0.1`. Check that before you touch the firewall.

Ports to recognise: 22 SSH, 53 DNS, 80 HTTP, 443 HTTPS, 3306 MySQL, 5432 PostgreSQL, 6379 Redis.

## TCP

TCP gives you a reliable, ordered stream of bytes on a network that loses and reorders packets.

1. The client sends **SYN**.
2. The server replies **SYN-ACK**.
3. The client sends **ACK**, and data can flow.

This costs one round trip before the first byte. If the server is 100 ms away, every new connection starts 100 ms late. Reusing connections is one of the cheapest speed-ups there is.

After that, each side acknowledges what it received, and lost pieces are sent again. TCP also slows down when it sees loss, so a link that drops 1% of its packets feels far more than 1% slower.

## UDP

UDP sends a packet and forgets it. No handshake, no order, no resending. It suits DNS lookups, where one question fits in one packet, and live video, where a late packet is useless. QUIC, which carries HTTP/3, builds its own reliability on top of UDP.

:::myth
Closed TCP connections in TIME_WAIT are a leak.
---
`TIME_WAIT` is normal. The side that closes first waits a minute so that stray packets do not confuse a new connection. `CLOSE_WAIT` is the one to worry about: the other side hung up and your program never closed its end. A growing number of those is a bug in the program.
:::

## Test a connection

```bash
nc -vz 10.0.2.15 5432            # does the port open?
ss -tn state established         # who is connected now?
sudo tcpdump -ni eth0 port 5432  # are packets arriving at all?
```

Run `tcpdump` on the server while you connect from the client. If you see SYN arrive and no reply, the server's firewall dropped it. If you see nothing, the packet died on the way.

:::try See a handshake
1. In one terminal: `sudo tcpdump -ni any port 80`
2. In another: `curl -s http://example.com > /dev/null`
3. Find `[S]`, `[S.]` and `[.]`. Those are SYN, SYN-ACK and ACK.
4. Find the `[F.]` packets at the end. Who closed first?
5. Restart the capture with `port 9`, run `curl http://localhost:9` and look for `[R.]`, the reset that means "refused".
:::

:::quiz
? "Connection refused" tells you:
- A firewall on the way is silently dropping your packets
+ The machine is reachable and nothing accepts on that port
- The name could not be turned into an address
> A silent drop gives a timeout. Some firewalls are set to reject with a reset, but the usual cause is that nothing is listening there.
? A database listens on 127.0.0.1:5432. Another server tries to connect. Result?
+ Refused, because it only accepts local connections
- It connects, as long as the user and password are right
- It hangs, because the database ignores unknown addresses
> Nothing is listening on the machine's outside address. Change listen_addresses, then restrict access with a firewall.
? Why does DNS mostly use UDP?
- UDP resends a lost question faster than TCP
+ One small question and one small answer do not need a connection
- UDP checks that the answer comes from the real server
> DNS falls back to TCP when an answer is too large.
? The number of connections in one TCP state keeps growing. The other side has hung up, and your program never closed its end. Which state is it?
= CLOSE_WAIT
= CLOSE-WAIT
= CLOSE WAIT
= close_wait
= close-wait
= close wait
> It is a bug in the program. TIME_WAIT is different: it is normal, and it goes away after about a minute.
? A client times out. You run `tcpdump` on the server while it tries again. What do you conclude if you see SYN packets with no reply, and what if you see nothing?
~ SYN with no reply means the packets reach the server, so look there first: its own firewall is probably dropping them. Seeing nothing means the packets die on the way, so check routes, the address and any firewall in between.
> One capture on the server splits the problem in half: the path to it, or the server itself.
:::
