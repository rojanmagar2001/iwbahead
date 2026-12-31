:::predict
How can a database accept a million random inserts a second on one disk, if a random page write costs a hundred microseconds?
---
By not writing randomly. It collects inserts in memory, sorted, and writes them out as one large sequential file. The work of merging is postponed and done in bulk. That is an LSM tree, a *log-structured merge tree*.
:::

## The write path

1. Append the change to a [write-ahead log](lesson:wal).
2. Insert it into a sorted structure in memory, the **memtable**. The write is done.
3. When the memtable reaches some size, such as 64 MB, freeze it and start a new one.
4. In the background, write the frozen one to disk as a sorted file, an **SSTable**. Then delete its log.

SSTables are never changed. An update is just a newer entry in a newer file. A deletion is an entry as well, a **tombstone** that says "gone". It can't simply be left out, or an older file would bring the key back to life.

## The read path

The newest version could be anywhere, so a read looks from new to old: memtable, frozen memtables, then the files. It stops at the first hit, and a tombstone counts as a hit.

With twenty files, a key that doesn't exist would cost twenty reads. Two things prevent it:

- **A sparse index.** Each file is divided into blocks of about 4 KB, with an index of the first key of each. The index stays in memory, so a lookup in one file costs at most one block.
- **A Bloom filter.** A small bitmap for each file that answers "is the key in here?" with *no* or *maybe*. It is never wrong about *no*.

```rust
struct Bloom { bits: Vec<u64>, hashes: u32 }

impl Bloom {
    /// 10 bits per key and 7 hashes give about 1% false positives.
    fn new(keys: usize) -> Self {
        Bloom { bits: vec![0; (keys * 10).div_ceil(64).max(1)], hashes: 7 }
    }
    fn places(&self, key: &[u8]) -> impl Iterator<Item = usize> + use<> {
        // FNV-1a, then two halves combined: one hash does the work of seven.
        let h = key.iter().fold(0xcbf2_9ce4_8422_2325u64,
            |h, b| (h ^ *b as u64).wrapping_mul(0x100_0000_01b3));
        let h = (h ^ h >> 32).wrapping_mul(0x9E37_79B9_7F4A_7C15); // mix the bits well
        let (a, b, n) = (h >> 32, h & 0xffff_ffff | 1, self.bits.len() as u64 * 64);
        (0..self.hashes as u64).map(move |i| (a.wrapping_add(i.wrapping_mul(b)) % n) as usize)
    }
    fn add(&mut self, key: &[u8]) {
        for p in self.places(key) { self.bits[p / 64] |= 1 << (p % 64); }
    }
    fn may_contain(&self, key: &[u8]) -> bool {
        self.places(key).all(|p| self.bits[p / 64] >> (p % 64) & 1 == 1)
    }
}

fn main() {
    let mut f = Bloom::new(10_000);
    for i in 0..10_000 { f.add(format!("user:{i}").as_bytes()); }
    assert!((0..10_000).all(|i| f.may_contain(format!("user:{i}").as_bytes())));
    let wrong = (0..10_000).filter(|i| f.may_contain(format!("item:{i}").as_bytes())).count();
    println!("{:.2}% false positives", wrong as f64 / 100.0);
    assert!(wrong < 200);
}
```

:::widget lsm

## Compaction

Without tidying up, files pile up: reads get slower, and old versions waste space. *Compaction* merges several sorted files into one and keeps only the newest version of each key. Merging sorted files is sequential and needs little memory.

Two strategies stand at the ends of a scale:

| | Leveled | Tiered |
|---|---|---|
| Idea | each level is one sorted run, 10 times the size of the one above | collect several files of similar size, then merge |
| Write amplification | high, often 10 to 30 | low, often 4 to 10 |
| Files per read | few | many |
| Wasted space | about 10% | can reach 100% while merging |
| Used by | LevelDB, RocksDB by default | Cassandra by default |

You can't have all three: cheap writes, cheap reads and compact storage. This is sometimes called the *RUM conjecture*, for read, update and memory. Every design chooses which one suffers.

A **tombstone** can be dropped only when no older file can still contain the key, which means when it reaches the oldest level.

## Changing the set of files

A compaction deletes three files and adds one. If the program crashes in between, which files are valid? A **manifest** answers that. It is a small log of its own: "added 17, removed 12, 13, 14". The new file is written and [synced](lesson:fsync) first, together with its directory, then the manifest record. Only after that may the old files go. Files that the manifest doesn't mention are leftovers, and are deleted at start-up.

## What goes wrong in practice

- **Write stalls.** If inserts arrive faster than compaction can merge, files pile up, and the engine has to slow down or stop writers. The p99 of writes jumps from microseconds to seconds.
- **Scans over tombstones.** A queue built on an LSM tree deletes at the front. Finding the first live entry means reading past a million tombstones.
- **Range scans.** Bloom filters don't help them. Every file whose key range overlaps has to be asked.

:::myth
LSM trees write less than B-trees.
---
They write *sequentially*, and defer the work. With leveled compaction, each byte may be rewritten 10 to 30 times during its life. Compared with a B-tree that writes an 8 KB page for a 100-byte row, that is often still less, but it is not free.
:::

:::debate leveled or tiered?
**Leveled:** predictable reads and little wasted space. A good default for general use.

**Tiered:** far fewer writes. Good for time series and logs, where data arrives fast and old files are dropped whole.

RocksDB lets you mix: tiered at the top, leveled below. For your project, begin with "merge everything when there are four files". It is correct, and it's 30 lines.
:::

:::try Follow a key through its life
1. Play with the lab above until you can predict the number of files a read touches.
2. Write an SSTable: sorted blocks, an index, a footer with the index's position and a checksum. Read a key back with two reads.
3. Write a merge of N sorted iterators with a `BinaryHeap`. When keys are equal, the newer file wins.
4. Measure lookups of missing keys with and without the Bloom filter.
5. Continue with the [storage project](guide:build-lsm).
:::

:::quiz
? Why is a deletion stored as a tombstone?
- So that the deletion can be undone by the user
+ So that older versions in other files stay hidden
- So that the file does not have to be compressed
> Files never change, so the older entry still exists until compaction.
? A Bloom filter says that a key may be in a file. What do you know?
- The key is in the file, possibly outdated
- The key was in the file before a compaction
+ Nothing certain, so the file must be read
> Only "no" is certain. With 10 bits per key, about 1 in 100 absent keys gets a "maybe".
? Writes are fast for an hour, then take seconds. What is a likely cause?
+ Compaction cannot keep up with the inserts
- The memtable has become too large to sort
- The write-ahead log has reached its maximum
> The engine slows writers down on purpose. Give compaction more I/O, or accept fewer writes.
? What is the sorted structure in memory that takes the writes called?
= memtable
= the memtable
= mem table
> Often a skip list, because it allows several writers and ordered reads.
? In which order must a compaction sync its new file, record the change and delete the old files, and why?
~ First write and sync the new file and its directory, then add the record to the manifest and sync that, then delete the old files. A crash at any point leaves either the old set or the new set complete. In another order the manifest could name a missing file.
> Leftover files that the manifest does not list are removed at the next start.
:::
