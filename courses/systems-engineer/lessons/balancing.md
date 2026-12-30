:::predict
Four servers share traffic in strict turn. One becomes four times slower but still answers. What happens to visitors?
---
A quarter of them have a bad day. The balancer keeps giving the slow server its full share, and requests pile up there. Sending each request to the server with the fewest *open* requests avoids most of this without anyone noticing a fault. Try it below.
:::

:::widget balancer

## Choosing a server

- **Round robin** takes turns. Fine when servers and requests are alike.
- **Least connections** picks the least busy. Better when some requests are slow.
- **Hashing** sends the same user or key to the same server, which keeps its cache warm.

One trap with least connections: a broken server that fails *instantly* always looks the least busy, so it attracts all the traffic. Health checks must catch it.

## Layer 4 or layer 7

A **layer 4** balancer forwards TCP connections and does not look inside. It is fast and works for anything. A **layer 7** balancer reads HTTP, so it can route `/api` elsewhere, retry failed requests and add headers. It must decrypt the traffic to do that.

## Health checks

The balancer calls each server every few seconds and removes the ones that fail.

```
backend web
    balance leastconn
    option httpchk GET /ready
    server web1 10.0.1.11:8080 check inter 3s fall 3 rise 2
    server web2 10.0.1.12:8080 check inter 3s fall 3 rise 2
```

With these numbers, a dead server receives traffic for up to about nine seconds. Checking more often finds faults sooner, but one slow answer may then remove a healthy server.

:::myth
A good health check tests everything, including the database.
---
If the database has a five-second pause, **every** server fails its check together, and the balancer removes them all. A slow site becomes no site. Check what belongs to this server alone. Many balancers send traffic to everyone when all checks fail, for this reason.
:::

## Taking a server out

To deploy without errors, **drain** first: stop sending new requests, let the open ones finish, then stop the app. On start, wait until the app is ready before you add it back.

## State

If server A stores your login in its own memory, server B does not know you. *Sticky sessions* tie you to A, but you are logged out when A dies. It is better to keep sessions in a shared store such as Redis, or in a signed cookie. Then any server can answer any request, and you can add or remove them freely.

## Do the sums for failure

If three servers each run at 60%, losing one leaves two at 90%. If each runs at 70%, two would need 105%, and they fail as well. This is a *cascading failure*. Leave enough room for one to be missing.

:::try Watch traffic move
1. Start three copies: `python3 -m http.server 8001`, `8002` and `8003`, each in a folder whose `index.html` says its number.
2. Add an `upstream` block with all three to Nginx, and `proxy_pass` to it.
3. Run `for i in $(seq 9); do curl -s localhost; done`
4. Stop one and repeat. Nginx marks it as failed and moves on. Which log line tells you?
:::

:::quiz
? Four servers run at 80% each. One dies. What load would the others need to carry?
- 80%
- 93%
+ 107%
> 4 times 80 is 320, shared by 3. They cannot, so they fail too.
? Why keep the database out of the load balancer's health check?
- It is slower to code
+ One shared fault would remove every server at once
- Databases have no health
> Watch the database separately, and alert on it.
? Users are logged out whenever a server restarts. Best fix?
+ Store sessions outside the web servers
- Never restart
- Use round robin
> Stateless servers can come and go without anyone noticing.
:::

