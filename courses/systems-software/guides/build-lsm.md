You will build a storage engine that loses nothing, and prove it. This is the heart of the course. Expect 1,500 to 2,500 lines and six weeks. The tests take as long as the code.

**Read first:** [fsync](lesson:fsync), [Logs](lesson:wal) and [LSM trees](lesson:lsm).

The interface stays small:

```text
open(dir) → Store
put(key, value)      delete(key)      get(key) → Option<value>
scan(from, to) → sorted iterator      snapshot() → Snapshot
```

**The promise:** when `put` returns, the value survives a power failure. After a crash, everything confirmed is there. What wasn't confirmed is there completely or not at all.

## Stage 1: a disk that can fail

Before the first line of the engine, build the thing you'll test it with. All access to files goes through a trait. There is a real version, and a simulated one that forgets.

```rust
use std::cell::RefCell;
use std::collections::BTreeMap;
use std::io;
use std::rc::Rc;

pub trait Disk {
    fn append(&self, file: &str, data: &[u8]) -> io::Result<()>;
    fn sync(&self, file: &str) -> io::Result<()>;
    fn read(&self, file: &str) -> io::Result<Vec<u8>>;
}

#[derive(Clone, Default)]
struct File { data: Vec<u8>, synced: usize }

/// Keeps files in memory. After a crash, only a part of the unsynced data is left.
#[derive(Clone, Default)]
pub struct SimDisk { files: Rc<RefCell<BTreeMap<String, File>>>, seed: Rc<RefCell<u64>> }

impl SimDisk {
    pub fn new(seed: u64) -> Self {
        SimDisk { seed: Rc::new(RefCell::new(seed | 1)), ..Default::default() }
    }
    fn random(&self, below: usize) -> usize { // xorshift: small, and repeatable
        let mut s = self.seed.borrow_mut();
        *s ^= *s << 13; *s ^= *s >> 7; *s ^= *s << 17;
        (*s % below as u64) as usize
    }
    pub fn crash(&self) {
        for f in self.files.borrow_mut().values_mut() {
            let lost = f.data.len() - f.synced;
            let kept = self.random(lost + 1);
            f.data.truncate(f.synced + kept);
            if kept > 0 && self.random(2) == 0 { // sometimes the end is damaged as well
                *f.data.last_mut().unwrap() ^= 0xff;
            }
            f.synced = f.data.len();
        }
    }
}

impl Disk for SimDisk {
    fn append(&self, file: &str, data: &[u8]) -> io::Result<()> {
        self.files.borrow_mut().entry(file.into()).or_default().data.extend(data);
        Ok(())
    }
    fn sync(&self, file: &str) -> io::Result<()> {
        let mut files = self.files.borrow_mut();
        let f = files.get_mut(file).ok_or(io::ErrorKind::NotFound)?;
        f.synced = f.data.len();
        Ok(())
    }
    fn read(&self, file: &str) -> io::Result<Vec<u8>> {
        Ok(self.files.borrow().get(file).ok_or(io::ErrorKind::NotFound)?.data.clone())
    }
}

fn main() {
    for seed in 0..1000 {
        let disk = SimDisk::new(seed * 7919);
        disk.append("log", b"safe").unwrap();
        disk.sync("log").unwrap();
        disk.append("log", b"maybe").unwrap();
        disk.crash();
        assert!(disk.read("log").unwrap().starts_with(b"safe")); // the synced part always stays
    }
}
```

Extend it step by step: creating and renaming files must also be able to get lost without `sync_dir`, the disk can be full, and `sync` can fail.

**Done when** a test shows that your simulated disk loses unsynced data, and never synced data.

## Stage 2: log and memtable

A `BTreeMap` in memory, with the [WAL](lesson:wal) before it. `open` reads the log and truncates the bad end.

Now write the most important test of the project:

```text
for each seed:
    model = empty BTreeMap
    repeat 200 times:
        a random put or delete, on the store and on the model
        with a probability of 5%: crash inside the operation, open again
        the store must equal the model before or after the last operation
```

A crash "inside" means that the simulated disk returns an error after a random number of calls. From then on nothing is written.

**Done when** 10,000 seeds pass, **and** the test fails within seconds when you remove the `sync`.

## Stage 3: SSTables

If the memtable exceeds 4 MB, write it out sorted: blocks of 4 KB with a checksum each, then the index, a [Bloom filter](lesson:lsm) and a footer. Record it in the manifest. Only then delete the log.

Decide on the order of these steps on paper, with the question "and if it crashes here?" after each one.

**Done when** the test from stage 2 passes with a memtable of 1 KB, so that there are many flushes, and for a missing key, each file's filter saves the read about 99% of the time.

## Stage 4: compaction

Merge all files into one as soon as there are four. Drop old versions, and drop tombstones if the oldest file takes part. Then move the work to a background thread. Readers that are using an old file must be able to finish: `Arc` on the list of files, and delete the file when the last one is done.

**Done when** after each merge the files are hardly larger than the live data, even under constant overwriting (*during* a merge they need a bit more than twice that), and the crash test passes with compactions.

## Stage 5: scans and snapshots

Give each entry a sequence number. A scan merges all sources with a heap. [Snapshots](lesson:mvcc) ignore newer entries, and compaction keeps what an open snapshot needs.

**Done when** a scan during heavy writing returns exactly the state at its beginning.

## Stage 6: speed and truth

Add group commit. Then measure, with 10 GB of data, so more than your RAM or with a memory limit through cgroups:

| Load | Report |
|---|---|
| loading in random order | rate, and write amplification |
| random reads, warm and cold | p50, p99, blocks per read |
| half reads, half writes, for 30 minutes | p99 over **time**: do you see compactions? |

Compare with RocksDB and with `sled` or `redb`, all with the same sync setting.

Then test with real faults: a hundred times `kill -9`, and a virtual machine that you power off in the middle of a load.

**Done when** you have the table and the diagram over time, and can explain each dip.

## Going further

- Leveled compaction. How much does the write amplification change?
- A block cache of your own and `O_DIRECT`
- Compression per block with LZ4 or zstd
- Keep large values outside the tree, as in the WiscKey paper

## What to write about

The best bug that the simulator found, with its seed, the order of events, and the line that fixed it. Every storage engineer enjoys reading that.
