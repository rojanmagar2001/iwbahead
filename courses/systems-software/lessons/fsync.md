:::predict
To replace a config file safely, a program writes `config.tmp` and then renames it over `config`. After a power failure, `config` exists but is empty. What was missing?
---
An `fsync` of the temporary file before the rename. The rename reached the disk and the data didn't. The kernel is free to write them in either order unless you make it wait.
:::

## What the kernel has promised

[write](lesson:read-path) copies your bytes into the page cache and returns. From there, the kernel writes them out when it likes. Two different failures treat them differently:

| Failure | Data after `write` | Data after `fsync` |
|---|---|---|
| Your process is killed | safe | safe |
| The kernel crashes or power fails | **lost** | safe |

`fsync(fd)` returns when the file's data *and* metadata are on stable storage. `fdatasync(fd)` skips metadata that isn't needed to read the data, such as the time of modification. In Rust they are `File::sync_all` and `File::sync_data`.

That's why "it survives `kill -9`" is the *easy* test, and passing it doesn't prove that you call `fsync` at all.

## What it costs

On one cloud server, writing 4 KB took 1.5 µs. Adding `fdatasync` made that 134 µs at the median and 540 µs at the p99. Consumer SSDs often take a millisecond or more, and spinning disks around ten. Drives for servers have capacitors that keep power long enough to save their cache, so they can answer quickly and honestly.

So one thread that syncs after every write can do hundreds or a few thousand operations a second, not hundreds of thousands. The way out is **group commit**: collect the writes of many clients, sync once, then answer all of them.

:::widget crash

## Order

Without a sync in between, writes can reach the disk **in any order**. Two writes to one file, or to two files: after a crash you may find the second without the first. A single write of several pages may also be there only in part. This is a *torn write*. Drives usually guarantee that a sector of 512 or 4096 bytes is written completely or not at all. Nothing larger is safe.

So `fsync` has two uses. It makes data durable, and it's a *barrier* for that file: everything written to it before is on disk before anything after it begins. Other files need a sync of their own.

## Replacing a file safely

```rust
use std::fs::{self, File};
use std::io::{self, Write};
use std::path::Path;

/// After this returns, `path` holds `data`. If we crash at any point, it holds the
/// old content or the new one, never a mixture.
fn replace(path: &Path, data: &[u8]) -> io::Result<()> {
    let tmp = path.with_extension("tmp");
    let mut f = File::create(&tmp)?;
    f.write_all(data)?;
    f.sync_all()?;             // 1. the content is safe under the temporary name
    fs::rename(&tmp, path)?;   // 2. the name changes in one step
    let dir = path.parent().filter(|p| !p.as_os_str().is_empty()).unwrap_or(Path::new("."));
    File::open(dir)?.sync_all() // 3. the change of name is safe as well
}

fn main() -> io::Result<()> {
    let path = std::env::temp_dir().join(format!("iwb-{}.conf", std::process::id()));
    replace(&path, b"v1")?;
    replace(&path, b"v2")?;
    assert_eq!(fs::read(&path)?, b"v2");
    fs::remove_file(path)
}
```

Step 3 surprises everybody. A file's name lives in its *directory*, which is a file of its own. Create a file, sync it, and lose power: the data may be on disk with no name leading to it. After creating, renaming or deleting something that matters, sync the directory.

## When fsync fails

In 2018, PostgreSQL's developers discovered something that nobody had handled correctly for twenty years. If `fsync` returns an error, Linux may mark the pages as clean anyway. **Calling it again can return success, although the data was never written.** Retrying is wrong.

The only safe reaction is to assume that everything since the last successful sync is lost: stop, and recover from the log. PostgreSQL now crashes on purpose.

:::myth
O_DIRECT makes writes durable, because it bypasses the page cache.
---
It skips the kernel's cache, but not the one inside the *drive*, and not necessarily the file's metadata. You still need `fsync` or the `O_DSYNC` flag.
:::

## Testing it

You can't pull the plug a thousand times by hand. Practical ways, in order of effort:

1. **Kill the process** at random moments. This finds missing recovery code, not missing syncs.
2. **Put a layer in between.** Send all file operations through a trait. The test version keeps unsynced data in memory, and at a "crash" throws away a random part of it. This is the best return for your effort, and the [storage project](guide:build-lsm) uses it.
3. **Use a virtual machine or a device mapper target**, such as `dm-log-writes`, which records every write and replays any prefix.

:::debate should a database sync on every commit by default?
**Yes:** "committed" has to mean something. Whoever wants less can switch it off knowingly.

**No:** many applications would accept losing the last second for ten times the throughput. Redis's append-only file syncs once a second by default. MongoDB, MySQL and PostgreSQL all have a setting for it.

Both are honest as long as it's documented. The dishonest version is a benchmark with syncs off and a footnote.
:::

:::try Lose some data
1. Measure on your machine: 1000 writes of 4 KB without sync, with `sync_data` after each, and with one after every 100.
2. Run `strace -e trace=fsync,fdatasync,rename` on an editor while you save a file. Which steps does it take?
3. Write `replace` without step 1, inside a virtual machine, on ext4 mounted with `noauto_da_alloc`. (By default, ext4 hides this particular bug. Other filesystems may not.) Cut its power (`virsh destroy`) shortly after. Repeat until the file is empty.
4. Build the test layer from point 2 above for a struct with `write`, `sync` and `crash`.
5. Read the PostgreSQL wiki page on "fsync errors".
:::

:::quiz
? Data was written but not synced. In which case is it lost?
- When the program that wrote it is killed
+ When the machine loses its power
- When another program reads the file
> The page cache outlives the process, but not the kernel.
? Why sync the directory after creating a new file?
- So that other processes can see the file
- So that the file's size is written correctly
+ So that the file's name survives a crash
> The name is stored in the directory, not in the file.
? `fsync` returns an I/O error. What is the correct reaction?
+ Stop, and recover from what is known to be safe
- Call fsync again until it reports success
- Write the last block again, then sync it
> The kernel may have dropped the dirty pages, so a second call can succeed without having written them.
? What is the technique called that makes one sync serve the commits of many clients?
= group commit
> Latency for each commit stays about one sync. Throughput grows with the number of clients.
? Your store survives a thousand random kill -9 tests. Why does this not prove that it survives a power failure?
~ Killing a process leaves the page cache intact, and the kernel still writes everything out. A missing fsync therefore goes unnoticed. To test it, unsynced writes have to be dropped, with a simulated file layer or a virtual machine whose power is cut.
> The two tests find different bugs. You need both.
:::
