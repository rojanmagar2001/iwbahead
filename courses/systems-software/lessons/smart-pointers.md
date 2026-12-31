:::predict
`Rc::clone` and `Arc::clone` both add one to a counter. Why does Rust have two types for this?
---
`Rc` uses an ordinary addition, and two threads doing that at once would lose counts. `Arc` uses an atomic one, which is safe but slower, especially when several cores do it to the same counter. Rust lets you pay only when you need to, and the compiler stops you from choosing wrong.
:::

## What a smart pointer adds

A `Box<T>` is an address plus a promise: when the box is dropped, the memory is freed. Each other pointer type changes one thing about that.

| Type | Adds | Costs |
|---|---|---|
| `Box<T>` | one owner on the heap | the allocation |
| `Rc<T>` | many owners, one thread | two counters beside the value |
| `Arc<T>` | many owners, many threads | the same, updated atomically |
| `Cell<T>` | changing through `&T`, by copying in and out | nothing |
| `RefCell<T>` | borrowing rules checked at run time | a flag, and a possible panic |
| `Mutex<T>` | the same across threads, by waiting | a [lock](lesson:locks) |

## Building Rc

The best way to understand it is to write it. This version leaves out weak references:

```rust
use std::cell::Cell;
use std::marker::PhantomData;
use std::ops::Deref;
use std::ptr::NonNull;

struct Inner<T> { count: Cell<usize>, value: T }

pub struct MyRc<T> {
    ptr: NonNull<Inner<T>>,
    _owns: PhantomData<Inner<T>>, // tells the compiler that we may drop a T
}

impl<T> MyRc<T> {
    pub fn new(value: T) -> Self {
        let boxed = Box::new(Inner { count: Cell::new(1), value });
        // SAFETY: Box::into_raw never returns null.
        let ptr = unsafe { NonNull::new_unchecked(Box::into_raw(boxed)) };
        MyRc { ptr, _owns: PhantomData }
    }
    fn inner(&self) -> &Inner<T> {
        // SAFETY: the block is freed only when the last MyRc is dropped, and we hold one.
        unsafe { self.ptr.as_ref() }
    }
}

impl<T> Clone for MyRc<T> {
    fn clone(&self) -> Self {
        let c = &self.inner().count;
        c.set(c.get().checked_add(1).expect("too many owners"));
        MyRc { ptr: self.ptr, _owns: PhantomData }
    }
}

impl<T> Deref for MyRc<T> {
    type Target = T;
    fn deref(&self) -> &T { &self.inner().value }
}

impl<T> Drop for MyRc<T> {
    fn drop(&mut self) {
        let left = self.inner().count.get() - 1;
        self.inner().count.set(left);
        if left == 0 {
            // SAFETY: we were the last owner, so nobody can reach the block any more.
            drop(unsafe { Box::from_raw(self.ptr.as_ptr()) });
        }
    }
}

fn main() {
    let a = MyRc::new(String::from("shared"));
    let b = a.clone();
    drop(a);
    assert_eq!(&**b, "shared");
}
```

Three things in there return throughout the course. The count lives **beside the value** in one block, so there is one allocation. `clone` never touches the value. And `deref` hands out only `&T`: with several owners, exclusive access would break the rule that there is only one.

## Interior mutability

`count` changes although we have only a shared reference. That is *interior mutability*. All of it is built on one type, `UnsafeCell`. Changing data behind a `&T` is undefined behaviour anywhere else, because the compiler assumes that such data stays the same and may read it only once.

The safe wrappers differ in how they keep the promise that nobody has a conflicting reference:

- `Cell` never gives you a reference to the inside. You can only take or replace the whole value.
- `RefCell` counts borrows as the program runs, and panics if you break the rule.
- `Mutex` makes the second thread wait.
- Atomics let the hardware do it for small values.

A panic from `RefCell` in production is as bad as any crash. Keep each borrow short, and never call a callback while holding one: it might come back and borrow again.

## Cycles and Weak

If A holds an `Rc` to B, and B holds one to A, neither count reaches zero and both leak. `Weak` is a reference that doesn't keep the value alive. To use it, call `upgrade`, which returns `None` if the value has gone. The usual design: parents own their children with `Rc`, and children point back with `Weak`.

## What Arc costs

An uncontended atomic increment takes a few nanoseconds. That is fine at the start of a request, and terrible in a loop that sixteen cores run on the same `Arc`: the cache line with the counter has to [travel between them](lesson:caches). When a profile shows `Arc::clone` near the top, the usual fixes are to pass `&T` where a borrow is enough, or to clone once per thread instead of once per operation.

:::myth
An Arc makes its contents safe to change from several threads.
---
It makes the *ownership* safe to share. You get only `&T` from it. To change what is inside, you need a `Mutex`, an atomic or something similar as well. That is why `Arc<Mutex<T>>` is such a common sight.
:::

:::debate is Rc<RefCell<T>> a warning sign?
**Yes:** it moves the borrow checker's work to run time. You lose the compile-time guarantee and gain panics. Often it means that nobody decided who owns the data.

**No:** some graphs, caches and callbacks have shared, changing state by nature. An honest `RefCell` is better than clever unsafe code.

Use it to get a first version running. Then ask whether an index or a clear owner would do.
:::

:::try Finish the pointer
1. Run `MyRc` under Miri: `rustup +nightly component add miri`, then `cargo +nightly miri run`. It detects undefined behaviour.
2. Break it: free the block one drop too early. What does Miri say? What does the normal program do?
3. Add `strong_count` and `get_mut`, which returns `Some` only when there is one owner.
4. Add `Weak`. You need a second counter. When may the value be dropped, and when may the block be freed?
5. Read the source of `Arc` in the standard library, and compare it with yours.
:::

:::quiz
? Why does `Rc` place the counter next to the value and not in each `Rc`?
- It keeps the counter in the same cache line as the stack
+ All owners must see and change the same count
- It lets the compiler check the count when building
> Each clone is just another pointer to the one shared block.
? You hold a `RefCell` borrow while calling a user's callback. What is the risk?
- The callback may run on a different thread
- The value may be moved while it is borrowed
+ The callback may borrow it again and panic
> Copy out what the callback needs, end the borrow, then call it.
? What is special about `UnsafeCell`?
+ It is the only legal way to change data behind `&T`
- It is the only type that may hold raw pointers
- It is a faster Mutex for programs with one thread
> Without it, the compiler may assume that shared data does not change, and optimise on that basis.
? Which type refers to a value owned by an `Rc` without keeping it alive?
= Weak
= std::rc::Weak
= Weak<T>
> `Rc::downgrade` makes one. `upgrade` turns it back into an `Rc` if the value still exists.
? A profile shows `Arc::clone` taking 15% of the time on a 32-core server. What happens there, and what would you change?
~ All cores update one counter, so its cache line moves from core to core and they wait for each other. Pass a plain reference where a borrow is enough, or clone once per thread or task instead of on every operation.
> The cost comes from sharing the counter, not from the addition.
:::
