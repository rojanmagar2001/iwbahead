:::predict
In Rust, `struct A { a: u8, b: u64, c: u8 }` holds 10 bytes of data. How big is it? And would the same struct in C be the same size?
---
In Rust it is usually **16 bytes**: the compiler reorders the fields to waste less. In C it is **24**, because C must keep the order you wrote. Neither is 10, because of alignment.
:::

## Memory is an array of bytes

A program sees memory as one long array of bytes, each with a number: its address. A `u64` is eight of those bytes. A pointer is an address, so on a 64-bit machine it is eight bytes too. Types exist only in the compiler. At run time there are just bytes and instructions that treat them one way or another.

On x86-64 and nearly all ARM machines, the smallest part of a number comes first. This is called *little-endian*:

```rust
fn main() {
    let n: u32 = 0x0A0B0C0D;
    assert_eq!(n.to_ne_bytes(), [0x0D, 0x0C, 0x0B, 0x0A]); // on a little-endian machine
    assert_eq!(n.to_be_bytes(), [0x0A, 0x0B, 0x0C, 0x0D]); // network order
}
```

It matters whenever bytes leave the process. A file or protocol format must say which order it uses, or it will break on the first machine that differs.

## Alignment and padding

The CPU loads memory in chunks, and a value that straddles two chunks costs extra or, on some machines and instructions, faults. So each type has an *alignment*: its address must be a multiple of that number. A `u64` has alignment 8.

The compiler inserts unused bytes, called *padding*, to make that true. A struct's size is also rounded up to its own alignment, so that the second element of an array is aligned too.

```rust
use std::mem::{align_of, size_of};

#[repr(C)] // keep my order, as C would
struct InC { a: u8, b: u64, c: u8 } // 1 + 7 padding + 8 + 1 + 7 padding

struct InRust { a: u8, b: u64, c: u8 } // the compiler may reorder

fn main() {
    println!("repr(C): {} bytes, alignment {}", size_of::<InC>(), align_of::<InC>());
    println!("Rust:    {} bytes", size_of::<InRust>());
}
```

```text
repr(C): 24 bytes, alignment 8
Rust:    16 bytes
```

Rust promises nothing about field order in an ordinary struct. Whenever layout matters to someone else, such as C code, a file or shared memory, write `#[repr(C)]`.

## Types that carry no extra byte

An `Option<u64>` takes 16 bytes, because every bit pattern of the number is already in use and a separate flag needs room. An `Option<Box<u64>>` takes 8. A `Box` can never be null, so the compiler uses the null address to mean `None`. This is called a *niche*.

The common containers are small headers that point somewhere else:

| Type | Size | Contents |
|---|---|---|
| `&T`, `Box<T>` | 8 | an address |
| `&[T]`, `&str` | 16 | address and length |
| `&dyn Trait` | 16 | address and a table of methods |
| `Vec<T>`, `String` | 24 | address, length and capacity |

Moving a `Vec` copies those 24 bytes, whether it holds three items or three million.

## The stack and the heap

Every thread has a *stack*. Calling a function moves the stack pointer down to make room for its local variables, and returning moves it back. That is one instruction, which makes the stack the cheapest memory there is. It has two limits: the data dies when the function returns, and the space is fixed. Linux gives the main thread 8 MB by default, and Rust gives spawned threads 2 MB.

The *heap* is for data that outlives the function or whose size is not known in advance. Someone has to find a free block and remember that it is taken. That someone is the [allocator](lesson:allocators). A small allocation typically costs tens of nanoseconds, and the block may be far from your other data, which often [costs more](lesson:caches).

:::myth
The stack is faster memory than the heap.
---
It is the same RAM. The stack wins because allocating is one instruction, and because its top was used a moment ago, so it is almost certainly in the CPU's cache.
:::

:::debate should you shrink your structs?
**For:** smaller structs mean more of them per cache line. In a table with millions of rows, 16 bytes instead of 24 is a third less memory to move.

**Against:** most structs exist a few dozen times. Packing them with bit fields and index tricks makes code harder to read and gains nothing you can measure.

A fair rule: think about layout for anything you store by the million, and use `size_of` in a test so it cannot grow by accident.
:::

:::try Look at real bytes
1. Print the size of ten types you use at work: an enum, a `Result`, a struct with a `String` in it.
2. Take the largest and find where the bytes go. `cargo +nightly rustc -- -Zprint-type-sizes` lists the padding.
3. In an enum, `Box` the largest variant and measure again.
4. Compile a program with a local array of 10 MB and use it. Run it, and explain the crash.
5. Run it in a thread made with `std::thread::Builder::new().stack_size(...)` large enough to work.
:::

:::quiz
? A `#[repr(C)]` struct has the fields u8, u32, u8. How many bytes is it?
- 6 bytes, because the fields add up to that
- 8 bytes, with the two small fields together
+ 12 bytes, because of padding in two places
> One byte, three of padding, four bytes, one byte, then three more so that the size is a multiple of 4.
? Why does `Option<Box<T>>` take no more space than `Box<T>`?
+ A Box is never null, so null can stand for None
- The compiler stores the flag in the heap block
- Option is removed when the program is optimised
> Any type with unused bit patterns offers such a niche. References and `NonZeroU32` do too.
? You write a struct straight to a file and read it back with a newer build. What can go wrong?
- Nothing, as long as both builds use Rust
+ The compiler may have ordered the fields differently
- The file will be larger than the struct in memory
> Layout without `repr(C)` is not stable between compiler versions. Real formats define each byte, including the byte order.
? What is the size in bytes of a `Vec<u8>` value itself, on a 64-bit machine, however many items it holds?
= 24
= 24 bytes
> Address, length and capacity, eight bytes each. The items are elsewhere.
? Why does an array of structs force the size of each struct to be a multiple of its alignment?
~ Elements sit directly next to each other. If the size were not a multiple of the alignment, the second element would start at a misaligned address.
> This is where the padding at the end of a struct comes from.
:::
