:::predict
```c
#include <string.h>

char *name(void) {
    char buf[32];
    strcpy(buf, "worker-1");
    return buf;
}
```

What is wrong with this C function?
---
It returns the address of a local variable. The [stack frame](lesson:layout) is gone when the function returns, and the next call writes over it. Rust would refuse to compile this. In C you get at most a warning.
:::

## Enough C to read it

You need to *read* C, because the kernel, SQLite, PostgreSQL, Redis and most manual pages are written in it. If you know Rust, that takes days and not months. These are the pieces that look unfamiliar:

| C | Rust |
|---|---|
| `T *p` | `*mut T`, and who owns it is in a comment |
| `*p`, `p->x` | `*p`, `(*p).x` |
| `p + 3` | `p.add(3)`: steps of `sizeof(T)`, not bytes |
| `void *` | a pointer to something, with no type |
| `char *s` | bytes up to a zero byte, with no length |
| `#define MAX 10` | text replaced before compiling |
| `static` before a function | private to this file |
| `goto out;` | the clean-up path: what `Drop` does for you |

The `goto` one surprises people. In C, a function that acquires three things needs to release them in reverse from any point of failure, and jumping to labels at the end is the accepted way:

```c
#include <fcntl.h>
#include <stdlib.h>
#include <unistd.h>

int load(const char *path, char **out, size_t len) {
    int rc = -1;
    int fd = open(path, O_RDONLY | O_CLOEXEC);
    if (fd < 0) return -1;

    char *buf = malloc(len);
    if (!buf) goto close_fd;

    // simplified: a short read counts as a failure
    if (read(fd, buf, len) != (ssize_t)len) goto free_buf;
    *out = buf;      // the caller now owns it, and must free it
    buf = NULL;
    rc = 0;

free_buf:
    free(buf);       // free(NULL) does nothing
close_fd:
    close(fd);
    return rc;
}
```

When reading C, ask of every pointer: who owns this, how long does it live, how many items does it point to, and can it be null? In Rust the type answers all four.

## Calling C from Rust

*FFI* stands for foreign function interface. Rust can call any C function when it is told the signature:

```rust
use std::ffi::{CStr, CString, c_char};

unsafe extern "C" {
    fn getenv(name: *const c_char) -> *const c_char;
}

/// Reads an environment variable through C.
fn env(name: &str) -> Option<String> {
    let name = CString::new(name).ok()?; // adds the zero byte, refuses one inside
    // SAFETY: `name` is a valid C string that lives until the end of this function.
    let value = unsafe { getenv(name.as_ptr()) };
    if value.is_null() { return None; }
    // SAFETY: getenv returned a C string. It is copied at once, because a later
    // setenv could change it.
    Some(unsafe { CStr::from_ptr(value) }.to_string_lossy().into_owned())
}

fn main() {
    assert!(env("PATH").is_some());
    assert!(env("SURELY_NOT_SET").is_none());
}
```

Nothing checks that your declaration matches the real function. A wrong type is undefined behaviour. For more than a handful of functions, generate the declarations from the header with `bindgen`.

## The classic mistakes

**A temporary that dies too early.** `CString::new("x").unwrap().as_ptr()` gives a pointer to memory that is freed at the end of that same statement. Keep the `CString` in a variable.

**Mixed allocators.** Memory from `malloc` must go back to `free`, and a `Box` back to Rust. If you hand out a pointer, hand out a matching function to release it.

**Panics crossing the border.** Unwinding out of an `extern "C"` function used to be undefined behaviour. Now it aborts the process. If neither is acceptable, use `catch_unwind` and return an error code.

**Structs without `repr(C)`.** Rust may [reorder the fields](lesson:layout), so C reads the wrong bytes.

## Offering Rust to others

The other direction is how Rust gets into existing systems, one function at a time:

```rust
use std::slice;

/// Counts the newlines in a buffer. Returns 0 for a null pointer.
///
/// # Safety
/// `data` must be null or point to `len` readable bytes that nobody changes meanwhile.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn count_lines(data: *const u8, len: usize) -> usize {
    if data.is_null() { return 0; }
    // SAFETY: guaranteed by the caller, see above.
    let bytes = unsafe { slice::from_raw_parts(data, len) };
    bytes.iter().filter(|&&b| b == b'\n').count()
}
```

For JavaScript, `napi-rs` generates a native Node module with types. For Python, `PyO3` does the same. Moving one hot function of a real service into Rust this way is the easiest systems work to find in an ordinary job.

Keep the calls few and large. Each crossing has a cost: tens of nanoseconds in Node, and more when strings must be converted. Passing one buffer with ten thousand records beats ten thousand calls.

:::myth
Rewriting a function in Rust makes it faster.
---
If it spends its time waiting for a database, nothing changes. If it handles many small objects, converting them at the border can cost more than you save. It pays for real computation on flat data: parsing, compressing, hashing, image work.
:::

:::debate wrap the C library or rewrite it?
**Wrap:** SQLite and OpenSSL embody decades of bug reports. Your rewrite would start with the bugs they have already fixed.

**Rewrite:** every call is unsafe, the build needs a C toolchain, and memory bugs remain possible. rustls shows that a replacement can succeed.

Wrap first. Rewrite when the wrapper itself is what hurts.
:::

:::try Cross the border both ways
1. Call `strlen` and `qsort` from Rust. For `qsort` you need to pass a Rust function to C.
2. Build `count_lines` as a `cdylib`, and call it from a small C program.
3. Call the same library from Node with `napi-rs`, or from Python with `ctypes`.
4. Compare it with a version in plain JavaScript or Python, for 100 bytes and for 100 MB. Where do they cross over?
5. Read `anet.c` in the Redis source. It is about 700 lines of socket code, and you will want something like it in [phase 2](guide:build-redis).
:::

:::quiz
? In C, `int *p` points to an array. How many bytes does `p + 1` move?
- One byte, as with any address
+ The size of one int, usually 4 bytes
- The size of one pointer, usually 8 bytes
> Pointer arithmetic counts in elements. Cast to `char *` to move by bytes.
? What is wrong with `f(CString::new("x").unwrap().as_ptr())` when f keeps the pointer?
- The string has no zero byte at its end
- The pointer has the wrong type for C
+ The string is freed when the statement ends
> During the call itself it is valid. If C stores the pointer, it dangles afterwards.
? A native module makes a function slower than the JavaScript it replaced. What is a likely cause?
+ Many small calls with values converted each time
- The module runs outside of the event loop
- Native code cannot use the CPU's caches well
> Batch the work: one call, one buffer, one result.
? Which attribute gives a struct the layout that C expects?
= #[repr(C)]
= repr(C)
> It keeps the field order and uses C's rules for padding.
? Why does C code often use `goto` for errors, and what replaces it in Rust?
~ A function that acquires several resources must release them in reverse order from any failure. Labels at the end give one copy of that clean-up code. In Rust, Drop releases each resource automatically on every way out, including the question mark operator.
> Reading the labels bottom to top shows you in which order things were acquired.
:::
