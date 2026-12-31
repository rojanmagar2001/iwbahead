:::predict
Moving money from A to B changes two pages of a database file. The machine crashes between the two writes. How does the database avoid losing the money?
---
It doesn't touch the pages first. It writes "A −100, B +100, committed" to the end of a *log* and syncs that. If the crash comes later, it reads the log at start-up and finishes the job.
:::

## The rule

A *write-ahead log* (WAL) is a file that only grows at the end. The rule is in the name: **the log record reaches the disk before the change it describes does.**

This gives three things at once:

- **Atomicity.** Several changes count only once their commit record is on disk.
- **Durability at a low price.** One sequential write and one [sync](lesson:fsync), instead of many scattered ones.
- **History.** Replicas can follow by reading it. [Raft](lesson:raft-log) is, at heart, an agreement about a log.

## The end of the log after a crash

Records are appended, and the power fails in the middle of one. At the next start, the file ends in half a record, or in zeros, or in old garbage. You need to recognise the last good one. So every record carries its length and a *checksum*:

```rust
/// CRC-32, the version used by zlib and Ethernet. Use the `crc32fast` crate for speed.
fn crc32(data: &[u8]) -> u32 {
    !data.iter().fold(!0u32, |mut c, &b| {
        c ^= b as u32;
        for _ in 0..8 { c = (c >> 1) ^ (0xEDB8_8320 & (c & 1).wrapping_neg()); }
        c
    })
}

/// Record: checksum (4) | length (4) | payload. The checksum covers length and payload.
fn append(log: &mut Vec<u8>, payload: &[u8]) {
    let len = (payload.len() as u32).to_le_bytes();
    log.extend(crc32(&[&len[..], payload].concat()).to_le_bytes());
    log.extend(len);
    log.extend(payload);
}

/// Returns the good records, and where the good part of the log ends.
fn recover(log: &[u8]) -> (Vec<&[u8]>, usize) {
    let (mut records, mut at) = (Vec::new(), 0);
    while let Some(head) = log.get(at..at + 8) {
        let crc = u32::from_le_bytes(head[..4].try_into().unwrap());
        let len = u32::from_le_bytes(head[4..].try_into().unwrap()) as usize;
        let Some(body) = log.get(at + 4..at + 8 + len) else { break }; // cut short
        if crc32(body) != crc { break }                                // damaged
        records.push(&body[4..]);
        at += 8 + len;
    }
    (records, at)
}

fn main() {
    assert_eq!(crc32(b"123456789"), 0xCBF4_3926); // the standard check value
    let mut log = Vec::new();
    for p in ["set a 1", "set b 2", "set c 3"] { append(&mut log, p.as_bytes()); }
    let (all, end) = recover(&log);
    assert_eq!((all.len(), end), (3, log.len()));
    for cut in 0..log.len() { // a crash after ANY byte leaves a clean prefix
        let (some, end) = recover(&log[..cut]);
        assert_eq!(some, all[..some.len()]);
        assert!(end <= cut);
    }
    log[20] ^= 1; // one flipped bit in the second record
    assert_eq!(recover(&log).0.len(), 1);
}
```

Look at the loop over `cut`: it tests a crash after every single byte. It is six lines, and it's worth more than a hundred hand-written cases.

After recovery, **cut the file off** at the last good record before you append again. Otherwise new records end up behind the garbage, and the next recovery will never reach them.

:::widget crash

## Torn, or corrupt?

A bad record at the *end* is a normal crash. That write was never confirmed, so dropping it is right. A bad record with good ones after it is harder. If all of them came after the last sync, it's still a normal crash, because writes can land in any order. If the bad record had been synced, confirmed data is damaged. A careful engine tells the two apart, for example by noting how far it has synced. In the second case it refuses to start, or asks for help. Silently ignoring everything after it would lose committed data.

## What to log

- **Physical:** "page 7, offset 120: these bytes". Simple to repeat. Large.
- **Logical:** "insert row X into table T". Small, but repeating it needs a consistent state to start from.
- **Physiological:** the page is named physically, and the change inside it logically. Most databases with B-trees use this.

Repeating must be *idempotent*, since recovery itself can crash and start over. The usual trick: every record has a growing number, the **LSN** (log sequence number), and every page stores the LSN of its last change. Recovery skips records that a page already contains.

## Checkpoints

The log can't grow forever, and recovery shouldn't take an hour. A *checkpoint* writes the changed pages to their real places, syncs them, and records "everything before LSN n is done". Older log can then be deleted.

A checkpoint done all at once produces a burst of I/O, and thus a spike in your [p99](lesson:tail-latency). Good systems spread it over minutes.

## Undo

If memory is short, the engine may have to write out a page that contains changes of a transaction that hasn't committed. If that transaction never commits, recovery must *undo* them. The general solution is an algorithm called ARIES: repeat everything from the log, then roll back the unfinished transactions. PostgreSQL, which leaves [old versions](lesson:mvcc) in the table, and LSM trees avoid most of this.

:::myth
Writing everything twice makes a WAL slow.
---
It makes commits faster. The log is one short sequential write and one sync. The data pages can wait and be combined: a hundred changes to one page become a single write.
:::

:::debate one log for everything, or one per shard?
**One:** a clear order of all changes, and one sync for all clients. Replication and backups are simple.

**Several:** a single log is a bottleneck, first for its lock and then for the disk. With one per core, nothing is shared. But a transaction across shards then needs coordination.

Start with one. With group commit it carries further than you'd think.
:::

:::try Build the first piece of your database
1. Turn the code above into a file-based log: `append`, `sync`, and `open`, which recovers and truncates.
2. Put a `HashMap` on top. You now have a small durable key-value store.
3. Kill it at random while a client writes. The client notes each confirmed write. After the restart, check that all of them are there.
4. Add group commit: a writer thread that takes everything waiting, writes it, syncs once and notifies all. Measure with 1, 8 and 64 clients.
5. Read SQLite's page about its WAL format and compare it with yours.
:::

:::quiz
? When may a database tell the client that a transaction is committed?
- When all changed pages are in their final place
+ When its commit record is synced in the log
- When the log record is in the page cache
> The pages can follow at any later time, because the log can repeat the change.
? Recovery finds a damaged record at the very end of the log. What does it mean?
+ A write was cut short and was never confirmed
- A committed transaction has been lost by the disk
- The log belongs to a different database file
> Drop it, and truncate the file there. Among records that were already synced, it would be a serious problem.
? Why must repeating a log record twice be harmless?
- Two replicas may apply it at the same time
- The disk may write the same record twice
+ Recovery itself may crash and start over
> Store the LSN in each page, and skip what it already contains.
? What is it called when all changed pages are written out so that old log can be deleted?
= checkpoint
= a checkpoint
= checkpointing
> It also limits how long recovery takes.
? Why does the log end need to be truncated before appending after a crash?
~ Recovery stops at the first bad record. If new records were written behind the damaged part, the next recovery would stop before reaching them, and confirmed data would be lost.
> Sync the truncation as well, before confirming new writes.
:::
