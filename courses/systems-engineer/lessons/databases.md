:::predict
A query on a table of 10 million orders takes 9 seconds: `SELECT * FROM orders WHERE customer_id = 42`. The server has plenty of CPU and memory. What would you add?
---
An index on `customer_id`. Without one, the database reads all 10 million rows to find perhaps 20. With one, it goes nearly straight to them, in about a millisecond. Hardware would not have come close.
:::

## Promises

A relational database such as PostgreSQL or MySQL groups work in **transactions**. Either all of it happens or none does.

```
BEGIN;
UPDATE accounts SET balance = balance - 50 WHERE id = 1;
UPDATE accounts SET balance = balance + 50 WHERE id = 2;
COMMIT;
```

If the power fails between the two updates, neither counts. The database writes each change to a log on disk (the *write-ahead log*) before it says "done". Replicas and point-in-time recovery use that same log.

## Indexes

An index is a sorted copy of some columns, with pointers to the rows. It makes reads fast. Every write must also update it, so do not index everything. Ask the database what it does:

```
EXPLAIN ANALYZE SELECT * FROM orders WHERE customer_id = 42;

 Seq Scan on orders  (actual time=0.02..9120.4 rows=18 loops=1)
   Rows Removed by Filter: 9999982

CREATE INDEX CONCURRENTLY ON orders (customer_id);

 Index Scan using orders_customer_id_idx on orders  (actual time=0.03..0.07 rows=18 loops=1)
```

A `Seq Scan` that removes millions of rows is asking for an index. `CONCURRENTLY` builds it without blocking writes, which matters on a live system.

## Connections

Each PostgreSQL connection is a separate process with its own memory. A few hundred is a lot. Apps keep a **pool** and lend connections to requests. When it is empty, requests queue, and everything looks slow while the database is nearly idle.

Do the sum before you scale: 20 app servers with pools of 20 is 400 connections. The default PostgreSQL limit is 100. A pooler such as PgBouncer sits between them and shares a small number.

:::myth
If the database is slow, allow more connections.
---
Past a point, more connections make it slower, because they compete for the same CPU, locks and disk. A small pool with a short queue usually finishes the same work sooner. Look for slow queries and long transactions first.
:::

## Replicas

A **replica** receives the log and stays a copy. It gives you a standby to fail over to, and a place to send reads.

- **Asynchronous:** fast, but the replica is a little behind. If the main server dies, the last moments are lost.
- **Synchronous:** a write waits until a replica has it. Nothing is lost, and every write is slower. If the only replica stops, writes stop too.

Replica lag causes a familiar bug: you save your profile, the page reloads from a replica, and shows the old name. Read from the main server just after a write.

## Things that page people at night

| Symptom | Likely cause |
|---|---|
| Everything waits, CPU is low | a long transaction holds a lock |
| Disk grows quickly | a replication slot with no reader keeps old logs |
| Slow after a big import | statistics are out of date, run `ANALYZE` |
| `too many clients` | pools add up to more than the limit |

```
-- Who has been busy longest?
SELECT pid, now() - xact_start AS age, state, left(query, 60)
FROM pg_stat_activity WHERE xact_start IS NOT NULL ORDER BY age DESC LIMIT 5;
```

:::debate run it yourself or rent it?
A managed database costs perhaps twice the price of the raw machine. In return someone else handles patches, backups and failover. Running your own gives you control, every extension, and a skill worth having.

For a small team, one avoided outage often pays the difference. For a large one, the bill may pay for a specialist. What does an hour of downtime cost you?
:::

:::try Make a query 1,000 times faster
1. `docker run --rm -d --name pg -e POSTGRES_PASSWORD=x postgres:16`, wait a few seconds, then `docker exec -it pg psql -U postgres`
2. Create data:
```
CREATE TABLE orders AS SELECT g AS id, (random()*100000)::int AS customer_id, now() AS at FROM generate_series(1, 5000000) g;
```
3. Run `EXPLAIN ANALYZE SELECT * FROM orders WHERE customer_id = 42;` and note the time.
4. Create the index and run it again.
5. Open a second `psql`. In the first: `BEGIN; UPDATE orders SET at = now() WHERE id = 1;`. In the second, update the same row. It waits. Find the culprit with the query above.
:::

:::quiz
? EXPLAIN shows Seq Scan, with "Rows Removed by Filter: 8,000,000". What do you do?
- Allow more connections, so that the work is shared
+ Consider an index on the filtered column
- Move the query to a replica
> The database read 8 million rows to throw them away. A replica would do the same.
? 30 servers with a pool of 10 each, and a limit of 200 connections. What happens under load?
+ Some servers cannot connect
- PostgreSQL queues the extra connections until others close
- PostgreSQL raises the limit as long as it has free memory
> 30 times 10 is 300. Shrink the pools or add a pooler.
? What is the cost of synchronous replication?
- The newest data is lost if the main server dies
+ Every write waits until a replica has confirmed it
- The replica can no longer answer reads
> You pay in write latency for not losing committed data.
? In PostgreSQL, what do you write in front of a `SELECT` to run it and see the plan with the time each step really took?
= explain analyze
= explain (analyze)
= explain analyse
= explain (analyze, buffers)
= explain (analyze true)
= explain (analyze on)
> Without `ANALYZE`, `EXPLAIN` only shows estimates and does not run the query.
? Someone changes their profile name and the page reloads with the old one. A few seconds later it is right. The app reads from an asynchronous replica. Explain the bug and give a fix.
~ The write went to the main server, and the replica had not received it yet when the page was read. This is replica lag. Read from the main server just after a write.
> Key points: an asynchronous replica is always a little behind, and a user's own fresh writes need the main server.
:::

