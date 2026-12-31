:::predict
A table has a billion rows. How many disk reads does it take to find one row by its key, using an index?
---
Usually one, or two. The tree is only about four levels deep, because each node has hundreds of children. The upper levels are small enough to stay in memory.
:::

## Why not a binary tree?

A balanced binary tree over a billion keys has 30 levels. If each step is a read from an SSD at 80 µs, a lookup takes over two milliseconds.

Storage delivers whole *pages*, commonly 4 to 16 KB. So make each node one page and fill it with keys. With 8 KB pages and 16 bytes for a key and a child pointer, about 500 fit. The number of children is called the *fan-out*:

| Levels | Keys reached, with a fan-out of 500 |
|---|---|
| 1 | 500 |
| 2 | 250,000 |
| 3 | 125 million |
| 4 | 62 billion |

In a tree with four levels, the top two take 4 MB together, and the third takes 2 GB. With the top two in memory, a lookup costs two reads. With the third as well, it costs one.

The same thought works in RAM, with [cache lines](lesson:caches) in place of pages. Rust's `BTreeMap` has up to 11 keys per node for that reason.

## The B+ tree

Databases use a variant in which **all values are in the leaves**, and inner nodes hold only keys to steer by. That gives inner nodes a higher fan-out. The leaves are linked to their neighbours, so a range scan walks along the bottom and never goes back up.

A *search* starts at the root, does a binary search within the page, follows the child pointer, and repeats.

An *insert* finds the leaf and adds the entry. If the page is full, it **splits**: half goes to a new page, and the first key of the new page is added to the parent. If that is full too, it splits as well. If the root splits, the tree gets one level taller. So a B-tree grows at the *top*, and all leaves stay at the same depth.

```rust
/// Splits a full leaf. Returns the key to give the parent, and the new right page.
fn split_leaf(left: &mut Vec<(u64, String)>) -> (u64, Vec<(u64, String)>) {
    let right = left.split_off(left.len() / 2);
    (right[0].0, right)
}

fn main() {
    let mut left: Vec<_> = (0..6).map(|k| (k, k.to_string())).collect();
    let (separator, right) = split_leaf(&mut left);
    assert_eq!(separator, 3);
    assert!(left.iter().all(|(k, _)| *k < separator));
    assert!(right.iter().all(|(k, _)| *k >= separator));
}
```

*Deleting* should merge pages that are too empty. Many real engines hardly bother. They mark the space as free and reuse it later.

## Inside a page

Rows have different lengths, so a page can't be an array. The standard answer is the **slotted page**:

```text
┌────────┬────┬────┬────┬──────────────┬───────┬─────┬────────┐
│ header │ s0 │ s1 │ s2 │  free space  │ row 2 │row 0│ row 1  │
└────────┴────┴────┴────┴──────────────┴───────┴─────┴────────┘
           slots grow ▶                ◀ rows grow
```

Slots are fixed in size and sorted by key. Each one holds the offset of its row. To insert in sorted order, you shift a few two-byte slots, not the rows. In pages that aren't sorted, such as those of PostgreSQL's tables, slots never shift. There, others refer to a row as (page, slot), and the row can move inside the page without anyone noticing.

## Random keys hurt

If keys arrive in order, each insert goes to the last leaf, which is in memory. If they are random, such as version 4 UUIDs, each goes to a different leaf. Once the leaves no longer fit in RAM, each insert reads a page and later writes one. Throughput falls off a cliff at exactly that size.

Changing one 100-byte row also writes a full 8 KB page, plus the log. This is *write amplification*: bytes written to disk divided by bytes the user changed. Here it is around 80. For loads with many writes, that is the reason to look at [LSM trees](lesson:lsm).

UUID version 7 begins with a timestamp, so new keys land next to each other. That single change has rescued many systems.

## Crashes in the middle of a split

A split changes three pages. A crash between them leaves a tree with a hole. There are two ways out:

- **Log first:** the [WAL](lesson:wal) holds the whole change, and recovery completes it. PostgreSQL and InnoDB do this.
- **Copy on write:** never change a page in place. Write new copies of the leaf and all its ancestors, then switch the root with one atomic write. LMDB does this. Readers need no locks, because their old root stays valid.

:::myth
An index makes queries faster, so add one for each column.
---
Every insert must update every index, each one with its own random page. Ten indexes can mean ten times the writes. And for a query that returns a third of the table, reading it from start to end is quicker than jumping around.
:::

:::debate is the B-tree still right for SSDs?
**For replacing it:** SSDs wear out with writes and dislike small random ones. LSM trees write sequentially and compress better.

**For keeping it:** reads are faster and predictable, with no compaction in the background. Most databases still read far more than they write.

PostgreSQL, MySQL and SQLite are B-trees. RocksDB, Cassandra and most newer distributed databases are LSM trees. Both will stay.
:::

:::try Grow a tree
1. Write a B+ tree in memory: search, insert, split. Use 4 keys per node, so that splits happen early.
2. Test it against `BTreeMap` with a million random operations. After each batch, check all the rules: order, depth, how full.
3. Use 512-byte, 4 KB and 16 KB nodes. Measure lookups for 10 million keys. Which is best in RAM?
4. Insert 10 million keys in order, then in random order. Compare time and the fullness of the pages.
5. Look at a real one: `pageinspect` in PostgreSQL, or the file format page of SQLite.
:::

:::quiz
? Why do B-tree nodes have hundreds of children and not two?
+ Each level costs one page read, so fewer is better
- Binary search is slower than checking all the keys
- A node with two children cannot be stored on disk
> A page is read as a whole anyway, so use all of it.
? Inserts with random UUID keys slow down suddenly as the table grows. Why?
- The tree becomes unbalanced and must be rebuilt
+ The leaves no longer fit in memory
- Comparing long keys takes more CPU time
> From then on, each insert needs a random read and a random write. Keys in time order avoid it.
? Why does a slotted page keep an array of offsets at the front?
- To find out quickly whether the page is full
- To store a checksum for each of the rows
+ To sort and move rows without touching the others
> Only the small offsets move. The rows stay where they are.
? What is the ratio of bytes written to disk to bytes changed by the user called?
= write amplification
> Read and space amplification are its two siblings. Every storage engine trades one for another.
? How does a copy-on-write B-tree survive a crash in the middle of an update without a log?
~ It never overwrites a live page. The changed leaf and all pages above it are written to new places and synced. The last step replaces the pointer to the root in one atomic write. A crash before that leaves the old tree complete.
> The cost is writing a page for each level on every change.
:::
