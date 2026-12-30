:::predict
An app fails with "No space left on device". `df -h` says the disk is 33% full. How can both be true?
---
The filesystem ran out of **inodes**. Each file needs one, and ext4 fixes the number when it is created. Millions of tiny files can use them all while most of the space is free. `df -i` shows it.
:::

## From disk to file

1. A **block device**, such as `/dev/nvme0n1` or `/dev/sda`, is a long row of numbered blocks.
2. **Partitions**, or logical volumes from LVM, divide it.
3. A **filesystem**, such as ext4 or XFS, organises blocks into files and directories.
4. **Mounting** attaches it to a directory, so `/data` might be a different disk from `/`.

```console
$ lsblk -f
NAME        FSTYPE FSVER LABEL UUID                                 FSAVAIL FSUSE% MOUNTPOINTS
nvme0n1
├─nvme0n1p1 vfat   FAT32       7B1C-22F0                               505M     1% /boot/efi
└─nvme0n1p2 ext4   1.0         2f0a77f1-6a0b-4f7e-9d0e-3c1f0a1b2c3d   71.2G    33% /
```

## Inodes and names

An inode stores a file's owner, mode, size and where its blocks are. It does not store the name. A directory is a list that maps names to inode numbers.

This explains some odd behaviour:

- A **hard link** is a second name for the same inode. The data goes when the last name goes.
- Moving a file within one filesystem is instant, because only the directory changes.
- Deleting a file that a program still has open frees **no space** until the program closes it.

That last one catches everyone. You delete a 40 GB log and `df` does not move:

```console
$ sudo lsof +L1
COMMAND  PID USER   FD   TYPE DEVICE   SIZE/OFF NLINK NODE NAME
java    2210  app    5w   REG  259,2 42949672960     0 1311 /var/log/app/app.log (deleted)
```

Restart the program, or have it reopen its logs. Next time, empty the file with `truncate -s 0 app.log` instead of deleting it.

## Has the data reached the disk?

When a program writes, the data normally lands in memory first and the kernel writes it out some seconds later. A power cut can lose it. Programs that care, such as databases, call `fsync` and wait. That wait is why databases want fast disks, and why "it was saved" can be untrue.

Storage speed has two parts. **Throughput** (MB per second) matters for large files. **IOPS**, the number of operations per second, matters for databases. A spinning disk manages 100 to 200 random operations a second. An NVMe drive manages hundreds of thousands.

## RAID

RAID combines disks so that one can fail without losing data. Choose a layout and start failing disks.

:::widget raid

:::myth
We have RAID, so we have backups.
---
RAID protects against a dead disk. It copies your mistakes faithfully: a deleted table, ransomware or a bad script reaches every disk at once. You need both. See [Backups](lesson:backups).
:::

:::try Run a disk out of inodes
1. Make a fake disk from a file: `truncate -s 200M disk.img`, then `mkfs.ext4 disk.img`
2. Mount it: `sudo mkdir -p /mnt/t && sudo mount -o loop disk.img /mnt/t`
3. Compare `df -h /mnt/t` with `df -i /mnt/t`.
4. Use up the inodes:
```
sudo bash -c 'for i in $(seq 1 60000); do : > /mnt/t/$i || break; done'
```
5. Run both `df` commands again, then clean up with `sudo umount /mnt/t`.
:::

:::quiz
? You deleted a huge log but df shows no change. Why?
- df is cached for an hour
+ A process still has the file open
- The file moved to the trash
> The blocks are freed when the last name and the last open handle are both gone.
? Which failure does RAID 1 protect you from?
+ One disk dying
- Someone running DROP TABLE
- A fire in the building
> Mirroring copies every write, good or bad, to disks in the same machine.
? A database is slow but moves only 20 MB per second. What should you check?
- The size of the disk
+ IOPS and latency, since its reads are small and random
- The network cable
> Thousands of tiny reads can saturate a disk at a low MB per second figure.
:::

