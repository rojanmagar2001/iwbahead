:::predict
Does `unsafe { }` turn off the borrow checker?
---
No. Every check stays on. The block lets you do five extra things, and the main one is to dereference a raw pointer. It means: "the compiler can't prove that this is right, so I did."
:::

## What it allows

Inside `unsafe` you may:

1. dereference a raw pointer
2. call an `unsafe` function, including C functions
3. implement an `unsafe` trait, such as `Send`
4. read or write a `static mut`
5. read a field of a `union`

That is all. The point isn't that unsafe code is bad. The standard library is full of it, because somebody has to turn raw memory into a `Vec`. The point is that when memory is corrupted, you know which blocks to read.

## Undefined behaviour

The compiler relies on certain things never happening. If one does, the program has no meaning at all, and it may misbehave far away from the cause. The list for Rust includes:

- dereferencing a pointer that is null, dangling or misaligned
- a data race
- creating a value that its type doesn't allow: a `bool` of 3, a null reference, a `char` above `char::MAX`
- having a `&mut T` to something while any other pointer or reference uses it
- calling a function with the wrong signature

The third and fourth surprise people who come from C. In Rust, **merely creating** an invalid reference is enough, even if you never use it. Memory without contents yet must therefore be handled as `MaybeUninit<T>` or through raw pointers, never as `&mut T`.

## A safe wrapper

The skill is not writing unsafe code. It is drawing a border around it, so that no safe caller can cause undefined behaviour, whatever they do. Here is a stack with a fixed capacity and no heap allocation:

```rust
use std::mem::MaybeUninit;

pub struct Stack<T, const N: usize> {
    // Invariant: the first `len` slots hold values. The others hold garbage.
    slots: [MaybeUninit<T>; N],
    len: usize,
}

impl<T, const N: usize> Stack<T, N> {
    pub fn new() -> Self {
        Stack { slots: [const { MaybeUninit::uninit() }; N], len: 0 }
    }
    pub fn push(&mut self, value: T) -> Result<(), T> {
        if self.len == N { return Err(value); }
        self.slots[self.len].write(value);
        self.len += 1;
        Ok(())
    }
    pub fn pop(&mut self) -> Option<T> {
        self.len = self.len.checked_sub(1)?;
        // SAFETY: the slot was below `len`, so it holds a value. `len` is already
        // smaller, so nobody will read this slot again before it is written.
        Some(unsafe { self.slots[self.len].assume_init_read() })
    }
}

impl<T, const N: usize> Drop for Stack<T, N> {
    fn drop(&mut self) { while self.pop().is_some() {} }
}

fn main() {
    let mut s: Stack<String, 2> = Stack::new();
    s.push("a".into()).unwrap();
    s.push("b".into()).unwrap();
    assert_eq!(s.push("c".into()), Err("c".to_string()));
    assert_eq!(s.pop().as_deref(), Some("b"));
} // "a" is freed here
```

Only one line is unsafe, but the safety depends on `len`, and all code in the module can change that. So **the unit you must review is the module**, not the block. Keep such fields private and such modules small.

## Write down why

Two habits make unsafe code reviewable, and most serious projects require both:

- Every `unsafe fn` has a `# Safety` section that lists what the caller must guarantee.
- Every `unsafe` block has a `// SAFETY:` comment that says why those guarantees hold *here*.

If you can't write the comment, you have found the bug. Clippy can enforce this with `undocumented_unsafe_blocks`.

## Panics count as exits

Suppose you set `len` first and then run code that can panic, such as the user's `clone`. The panic unwinds, `drop` runs, and it frees slots that were never filled. Every call to code you don't control may be the last line of your function. Order the steps so that the invariant holds before each such call. This is called *exception safety*. It is the same kind of thinking that you will need for [crashes](lesson:wal), where the program can stop at any line.

## Miri, and its limits

`cargo miri test` runs your tests in an interpreter that tracks every byte and every borrow. It finds use after free, reads of uninitialised memory, misalignment, broken aliasing and many data races. It is slow, and it can't call most C code. It also only sees the paths that your tests take, so clean output is evidence and not proof. For more paths, add [fuzzing](lesson:fault-testing).

:::myth
The unsafe code passed all tests and has run for months, so it is fine.
---
Undefined behaviour often works until something changes: a new compiler version, another inlining decision, a different CPU. Tests check what happened in this build. Miri checks whether the rules were followed.
:::

:::debate when is unsafe justified?
**Rarely:** first find a crate that does it. `bytemuck`, `zerocopy` and `crossbeam` have had many more eyes on them than your version will.

**Sometimes:** to call the kernel or C, to build a data structure that ownership can't express, or to remove a check that a *profile* shows to be expensive.

"It will be faster" without a measurement is not a reason. Modern compilers remove most bounds checks in simple loops already.
:::

:::try Build something with sharp edges
1. Write a `MyVec<T>` with `alloc::alloc`, `realloc` and raw pointers: `push`, `pop`, `Deref` to a slice, and `Drop`.
2. Handle zero-sized types. `alloc` with size 0 is undefined behaviour, so what will you do instead?
3. Run your tests under Miri and fix what it finds.
4. Put a value into it whose `Drop` prints. Make sure each one prints exactly once, in every test.
5. Compare your version with the chapter "Implementing Vec" in [the Rustonomicon](https://doc.rust-lang.org/nomicon/).
:::

:::quiz
? Which of these is undefined behaviour even if the value is never used?
- Creating a raw pointer to address zero
+ Creating a `&mut T` that points to nothing valid
- Creating a `MaybeUninit<T>` without a value
> Raw pointers may hold anything. References must be valid from the moment they exist.
? In the `Stack` above, why must reviewers read the safe methods too?
- Safe methods run faster and hide the errors
- The compiler skips checks in the whole module
+ They can change `len`, which the unsafe line trusts
> An unsafe block relies on an invariant, and any code with access to the fields can break it.
? You call a user's `clone` in the middle of an unsafe operation. What must be true at that point?
+ The structure is valid, in case the call panics
- The structure is locked, in case it is shared
- The structure is empty, so nothing can leak
> A panic unwinds through your function and runs destructors on whatever state you left.
? Which tool interprets a Rust program and reports undefined behaviour?
= miri
= cargo miri
= cargo miri test
> Run it in CI on any crate that contains `unsafe`.
? What should a `// SAFETY:` comment say, and why is it useful even if nobody else reads it?
~ It says why every requirement of the unsafe operation holds at this place. Writing it forces you to list the requirements and check each one, and if you cannot justify one, you have found the bug.
> "This is safe" is not a reason. "The index was checked two lines above" is.
:::
