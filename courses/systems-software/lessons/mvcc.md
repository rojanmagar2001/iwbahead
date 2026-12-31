:::predict
A report reads a large table for ten minutes. Meanwhile, others change rows all the time. The report sees a consistent picture from the moment it started, and nobody waits. How?
---
The database keeps **old versions** of changed rows. The report reads the versions that were current when it began. This is *MVCC*, multi-version concurrency control.
:::

## Isolation is a scale

A transaction should behave as if it ran alone. That's called *serialisable*, and it costs something, so databases offer weaker levels. Each level is defined by what can go wrong:

| Anomaly | What happens |
|---|---|
| Dirty read | you see another transaction's change before it commits |
| Non-repeatable read | you read a row twice and get different values |
| Phantom | you repeat a search and new rows appear |
| Lost update | two read 10, both write 11 |
| Write skew | two read the same data, change *different* rows, and break a rule together |

The names of the levels are a mess. PostgreSQL's default is "read committed", and its "repeatable read" is really snapshot isolation. Oracle's "serializable" is snapshot isolation as well. Read what the manual says that it *does*.

## Snapshots

Every transaction gets a number. Each version of a row stores who created it and who replaced it:

```rust
#[derive(Clone)]
struct Version { value: &'static str, created: u64, replaced: Option<u64> }

/// What a transaction may see: everything committed before it started.
struct Snapshot { me: u64, running: Vec<u64> } // ids below `me` that had not finished

impl Snapshot {
    fn sees(&self, tx: u64) -> bool {
        tx == self.me || (tx < self.me && !self.running.contains(&tx))
    }
    fn read<'a>(&self, versions: &'a [Version]) -> Option<&'a Version> {
        versions.iter().rev().find(|v|
            self.sees(v.created) && !v.replaced.is_some_and(|tx| self.sees(tx)))
    }
}

fn main() {
    let row = [
        Version { value: "old", created: 3, replaced: Some(8) },
        Version { value: "new", created: 8, replaced: None },
    ];
    let early = Snapshot { me: 7, running: vec![] };   // began before 8
    let during = Snapshot { me: 9, running: vec![8] }; // began while 8 was running
    let late = Snapshot { me: 9, running: vec![] };    // began after 8 had committed
    assert_eq!(early.read(&row).unwrap().value, "old");
    assert_eq!(during.read(&row).unwrap().value, "old");
    assert_eq!(late.read(&row).unwrap().value, "new");
}
```

(This leaves out aborted transactions. A real system also checks that the creator committed.)

A read takes no locks. So **readers don't block writers, and writers don't block readers**. Two writers of the same row still have to sort it out: the second waits or fails.

In an [LSM tree](lesson:lsm) this comes almost free. Add a sequence number to each key, and a snapshot is simply "ignore everything above n". In your storage project it's one extra field.

## Where snapshots aren't enough

A hospital demands at least one doctor on call. Two are. Both ask to leave at the same time:

```text
T1: count doctors on call → 2     T2: count doctors on call → 2
T1: take myself off               T2: take myself off
T1: commit                        T2: commit      → nobody is on call
```

Each saw a consistent snapshot, and they changed different rows, so there was no conflict to detect. This is *write skew*. Three solutions:

- **Serialisable isolation.** PostgreSQL tracks what each transaction read, and aborts one of them (*SSI*). Your code must be ready to retry.
- **Lock what you read:** `SELECT ... FOR UPDATE`.
- **Make the conflict real:** have both update one common row.

## The bill

Old versions need space, and somebody has to clean them up. A version can go when no running transaction can still see it. In PostgreSQL that's `VACUUM`. In MySQL it is the purge thread.

So **one forgotten transaction** can hurt the entire database. While it is open, nothing newer can be cleaned. Tables grow, and scans read more and more dead rows. A connection that changed one row on Friday and never committed is a classic Monday morning. In PostgreSQL, a transaction holds back cleaning once it has written something, or while it keeps a snapshot, as at `REPEATABLE READ`. A bare `BEGIN` does no harm.

PostgreSQL also has 32-bit transaction numbers, compared in a circle. After about two billion more, an old row would seem to come from the future. It must mark old rows as "visible to all" in time. If that is blocked for too long, it refuses new transactions to protect the data.

:::myth
Inside a transaction, read-then-write is safe.
---
At PostgreSQL's default level, two transactions can both read 10 and both write 11. Use `UPDATE t SET n = n + 1`, or `FOR UPDATE`, or a higher level with retries.
:::

:::debate optimistic or pessimistic?
**Optimistic:** carry on without locks, and check at commit. Excellent if conflicts are rare. If they're common, most work is thrown away and repeated.

**Pessimistic:** lock first. Predictable under contention, but it can deadlock, and a slow client holds locks.

Ask how often two transactions want the same row. For a counter that everyone updates, take a lock. For users who edit their own data, be optimistic.
:::

:::try See the anomalies
1. Open two `psql` sessions. Produce a lost update at the default level. Then prevent it in two ways.
2. Reproduce the doctors, at `REPEATABLE READ` and at `SERIALIZABLE`. What does the error say?
3. Run `BEGIN ISOLATION LEVEL REPEATABLE READ; SELECT * FROM t;` and leave it open. Update a row 100,000 times in the other session, and watch the table's size. Repeat with a plain `BEGIN`. What changes?
4. Show `xmin` and `xmax` with `SELECT xmin, xmax, * FROM t`. Match them with the code above.
5. Add sequence numbers and `snapshot()` to your own store.
:::

:::quiz
? Why does a long report not block writers under MVCC?
- It reads a copy of the table made at the start
+ It reads old versions, which writers leave in place
- It takes shared locks, which writers may ignore
> Nothing is copied at the start. Versions are kept as they are replaced.
? Two transactions read the same rows and then change different ones, which breaks a rule. What is this?
- A dirty read of data that was not committed
- A lost update of one and the same row
+ Write skew, which snapshots do not prevent
> There is no common written row, so snapshot isolation sees no conflict.
? One idle transaction that changed a row has been open for three days. What is the damage?
+ Old versions since then cannot be cleaned up
- All other transactions wait until it ends
- Its locks make every table read-only
> Set `idle_in_transaction_session_timeout`, and alert on old transactions.
? Which SQL clause locks the rows that a SELECT returns, so that others must wait to change them?
= FOR UPDATE
= SELECT FOR UPDATE
= SELECT ... FOR UPDATE
> `SKIP LOCKED` next to it is the basis of job queues in PostgreSQL.
? How does an LSM tree support snapshots with almost no extra work?
~ It never overwrites entries, so older versions exist anyway. With a sequence number in each key, a snapshot is just a number, and reads ignore entries above it. Compaction must keep the versions that an open snapshot can still see.
> The clean-up problem is the same as everywhere: an old snapshot stops it.
:::
