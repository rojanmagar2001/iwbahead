:::predict
A server handles a request in 100 ms, and has 8 workers that each take one request at a time. How many requests per second can it serve at most?
---
80. Each worker finishes 10 a second, and there are 8. In practice, plan for 50 or 60. As you approach the limit, requests arrive while all workers are busy and have to queue.
:::

## Three useful sums

**Little's law.** Requests in progress = arrival rate × time each one takes.
200 requests a second × 0.25 seconds = 50 in progress. If your pool has 20 connections and each request holds one all the time, you have found the bottleneck on paper.

**Peak.** A million requests a day is only 12 a second on average. Traffic is not even, so take 3 to 5 times that for a daily peak, and more for a sale. Design for the peak.

**Storage.** 500 bytes a row × 2 million rows a day × 365 days is about 365 GB a year. Double it for indexes. Add replicas and backups.

These are rough, and that is enough to tell "one machine" from "a hundred".

## Why 80% feels full

Waiting time does not grow evenly with load. In the simplest queue model, average time in the system is service time ÷ (1 − utilisation):

| Busy | 100 ms of work takes about |
|---|---|
| 50% | 200 ms |
| 80% | 500 ms |
| 90% | 1 second |
| 95% | 2 seconds |

Real systems with many workers do better than this, but the shape is the same: flat for a long time, then a wall. That is why teams scale at 60 to 70%.

## Find the bottleneck

At any moment one resource limits the whole system. Improving anything else changes nothing. The **USE method** asks three questions for each resource:

- **Utilisation:** how busy is it?
- **Saturation:** is work queueing for it?
- **Errors:** is it failing?

Go through CPU, memory, disk and network, then the soft ones: connection pools, worker threads, file descriptors. In web systems the soft limits often come first.

:::myth
We can add servers when we need them.
---
That helps only if servers are the bottleneck. If the database is, more web servers send it more work and make things worse. Automatic scaling also takes minutes, and a spike takes seconds.
:::

## Test it

Use a tool such as `k6`, `wrk` or `vegeta` against a copy of production, with realistic data. Raise the load in steps and note where latency bends. Then find *what* ran out. Write that number down as your known limit, and test again after large changes.

## Paying less

Look in this order. The first items save most and risk least.

1. **Delete what nobody uses:** old disks, snapshots, test environments.
2. **Switch off** development machines at night. A week has 168 hours, and people work about 50 of them.
3. **Use smaller sizes.** Compare what is reserved with what is used over two weeks, including the peak.
4. **Commit** to one or three years for the steady part, for a large discount.
5. **Watch data transfer.** Traffic between zones and out to the internet is billed, and hard to spot in advance.

Put a team name on every resource. A cost that belongs to nobody never shrinks.

:::try Find a limit
1. Start `python3 -m http.server 8000` and install `wrk` or `k6`.
2. Run `wrk -t2 -c10 -d10s --latency http://localhost:8000/`, then with `-c50` and `-c200`.
3. Write down requests per second and the 99% latency each time. Where does throughput stop growing while latency keeps rising?
4. Watch `top` as you do it. Which resource ran out?
:::

:::quiz
? 300 requests per second, 0.2 seconds each. How many are in progress on average?
- 1,500
+ 60
- 300
> Little's law: 300 times 0.2.
? CPU is 30%, the database pool is always full, and requests queue. What do you do first?
- Add web servers to share the queue
+ Find what holds connections so long
- Wait, because the CPU still has plenty of room
> The pool is the bottleneck. More web servers only make the queue longer.
? Why plan to run at 65% and not 95%?
+ Waiting time rises steeply near full load, and you need room for a failure
- Above 80%, the operating system starts to turn requests away
- Response time grows evenly with load, so 65% is about a third faster
> At 95%, one small burst creates a long queue.
? In the simplest queue model, a request needs 20 ms of work and the server is 90% busy. How many milliseconds does the request take on average, with waiting?
= 200
= 200 ms
= 200ms
= 200 milliseconds
= 0.2 s
= 0.2 seconds
> 20 ÷ (1 − 0.9) = 200. At 50% busy it would be 40 ms.
? A big sale is in two weeks. How do you find out whether your service can take the traffic?
~ Estimate the peak and not the average. Load test a copy of production with realistic data, raising the load in steps until latency bends. Find which resource ran out, and compare that limit with the peak you expect.
> Key points: design for the peak, raise load in steps, and name the bottleneck.
:::

