:::predict
A server lost power and came back. It answers ping, but you cannot log in over SSH. How far did the boot get?
---
The kernel and network are up, because something answered the ping. The SSH service is not, or not yet. So the fault is late in the boot: a service that failed, or a filesystem check or mount that is still blocking. You have ruled out the power supply, the bootloader and the network card with one command.
:::

## The stages

1. **Firmware.** UEFI (or BIOS on old machines) tests the hardware and looks for something to boot.
2. **Bootloader.** Usually GRUB. It loads the kernel and a small starter filesystem, the *initramfs*, into memory.
3. **Kernel.** Linux takes over the hardware, starts drivers and mounts the root filesystem, with help from the initramfs.
4. **Init.** The kernel starts one program as process 1. On most distributions that is **systemd**.
5. **Services.** systemd starts everything else, in parallel where it can, until it reaches a target such as `multi-user.target`.
6. **Login.** You get a prompt on the console, and SSH accepts connections.

Each stage hands over to the next, so where it stops tells you what to look at.

| What you see | Where it stopped | Look at |
|---|---|---|
| No display, beeps | Firmware | memory, power, cables |
| "No bootable device" | Firmware to bootloader | boot order, disk |
| `grub rescue>` | Bootloader | missing or moved boot partition |
| "Kernel panic: unable to mount root fs" | Kernel | initramfs, disk driver, wrong root device |
| "You are in emergency mode" | Init | a bad line in `/etc/fstab` |
| Login works, app does not | Services | `systemctl --failed` |

## Read the evidence

```console
$ systemd-analyze
Startup finished in 3.1s (firmware) + 1.9s (loader) + 2.4s (kernel) + 41.8s (userspace)
$ systemd-analyze blame | head -3
38.2s systemd-networkd-wait-online.service
 1.1s nginx.service
 0.6s ssh.service
```

Here one unit waited 38 seconds for a network that never came. To read messages from the boot *before* this one, which is what you want after a crash:

```console
$ journalctl -b -1 -p err
```

`-b -1` means one boot ago, and `-p err` keeps errors and worse. It only works if the journal is kept on disk, which needs the folder `/var/log/journal` on some systems.

:::myth
Rebooting is a harmless way to fix a problem.
---
A reboot often clears the symptom and destroys the evidence with it. It can also fail for a new reason: a change someone made months ago, never tested by a restart. Capture logs and process state first, then restart.
:::

:::try Break a boot on purpose
Use a virtual machine you can throw away, and take a snapshot first.

1. Add a line for a disk that does not exist to `/etc/fstab`:
```
UUID=does-not-exist  /data  ext4  defaults  0  2
```
2. Reboot and watch the console. After about 90 seconds you land in emergency mode.
3. Log in, run `mount -o remount,rw /`, remove the line and reboot.
4. Repeat with `defaults,nofail` and see the difference. Use `nofail` for any disk the machine can live without.
:::

:::quiz
? A machine drops to emergency mode after someone added a disk. What do you check first?
- The firmware boot order
+ /etc/fstab
- The GRUB configuration
> systemd waits for every filesystem in fstab. A missing one without nofail stops the boot. Firmware and GRUB had already done their part.
? What is process 1 on most Linux servers?
- The kernel
- GRUB
+ systemd
> The kernel starts it, and it starts everything else. If process 1 dies, the kernel panics.
? You want the errors from before last night's crash. Which command?
+ journalctl -b -1 -p err
- journalctl -b 0 -p err
- dmesg --level=err
> -b -1 is one boot ago. -b 0 is the current boot, and dmesg only covers the current boot too.
? A server took 50 seconds to start. Which command lists its units by how long each took to start, slowest first?
= systemd-analyze blame
= sudo systemd-analyze blame
= systemd-analyze blame --no-pager
> Plain systemd-analyze gives the total for each stage. Adding blame shows which unit used the time.
? A server stops at a `grub rescue>` prompt. Which stages worked, which did not, and where do you look?
~ The firmware worked, because it found the disk and started the bootloader. GRUB cannot find the rest of its files, so the kernel never loaded. Look for a missing or moved boot partition, and not at services or /etc/fstab.
> Each stage hands over to the next, so the place where the boot stops rules out everything before and after it.
:::
