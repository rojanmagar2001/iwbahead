:::predict
```rust fails
fn main() {
    let mut v = vec![1, 2, 3];
    let first = &v[0];
    v.push(4);
    println!("{first}");
}
```

The compiler refuses this. There is only one thread and no `unsafe`. What real problem is it preventing?
---
`push` may need more room. Then it moves all items to a new block and frees the old one. `first` would point into freed memory. In C++ the same code compiles, and usually works, until one day it doesn't.
:::

You have used the borrow checker. This lesson is about what it protects, because in systems code you will regularly be on the other side of it.

## Three bugs, one rule

Most memory corruption is one of these:

- **Use after free:** a pointer outlives the memory it points to.
- **Double free:** two owners both clean up.
- **Data race:** two threads touch the same memory without coordination, and at least one writes.

Rust prevents them with one idea: every value has one owner, and at any moment there are either many shared references or one exclusive reference, but not both. It helps to read `&T` as *shared* and `&mut T` as *exclusive*. Whether you may modify through it is a consequence of that.

Exclusivity also makes code faster. With two `&mut` arguments the compiler knows that they don't overlap, so it can keep values in registers. In C it must assume that two pointers of the same type may overlap, unless you promise otherwise with `restrict`.

## What a lifetime is

A lifetime is not how long a value lives. It is the part of the program where a **reference** must stay valid. Annotations don't extend anything. They tell the compiler how the lifetimes in a signature relate:

```rust
fn longest<'a>(a: &'a str, b: &'a str) -> &'a str {
    if a.len() >= b.len() { a } else { b }
}
```

This says that the result may come from either argument, so it is only valid while both are. The compiler checks the body against that sentence, and checks each caller against it as well, without looking inside the function.

A struct with a reference has the same kind of contract. This parser doesn't copy a single byte of its input:

```rust
#[derive(Debug, PartialEq)]
struct Header<'a> {
    name: &'a str,
    value: &'a str,
}

fn parse(line: &str) -> Option<Header<'_>> {
    let (name, value) = line.split_once(':')?;
    Some(Header { name: name.trim(), value: value.trim() })
}

fn main() {
    let packet = String::from("Host: example.com");
    let h = parse(&packet).unwrap();
    assert_eq!(h, Header { name: "Host", value: "example.com" });
    // drop(packet); // error: `h` still borrows from it
}
```

This style is called *zero-copy*. It is common in proxies and parsers, and it means the buffer must stay where it is as long as anyone holds a `Header`. Here the compiler enforces that. In C it is a comment that says "do not free".

## When the borrow checker says no

There are four usual ways out, and choosing between them is a design decision:

| Way | Cost |
|---|---|
| Shorten the borrow: copy the small thing out | almost nothing |
| Clone the data | an allocation and a copy |
| Use an index instead of a reference | a bounds check, and the index can go stale |
| Share ownership with `Rc` or `Arc` | a count to maintain, and [more](lesson:smart-pointers) |

Indices deserve attention. Graphs, trees with parent links and object pools are often a `Vec` of nodes that refer to each other by `u32`. The memory is in one block, links are half the size of pointers, and the borrow checker is happy. The compiler can no longer tell when an index refers to something that was removed and replaced, so serious versions store a *generation* number next to each slot.

## Drop is a tool

When an owner goes out of scope, its `drop` runs. Locals are dropped in reverse order of creation, and struct fields in the order they are written. This is how files close, locks unlock and memory is freed, on every path out of the function, including `?` and panics.

Two surprises are worth knowing now. The first is that `_` is not a variable:

```rust
struct Guard(&'static str);
impl Drop for Guard {
    fn drop(&mut self) { println!("released {}", self.0); }
}

fn main() {
    let _ = Guard("a");      // `_` binds nothing: released on this line
    let _guard = Guard("b"); // a real variable: held until the end of the scope
    println!("working");
}
```

This prints "released a", "working", "released b". For a mutex the first form would leave your critical section unprotected, so the compiler refuses it for the standard locks. It can't recognise a guard type of your own.

The second: `drop` is not guaranteed to run. `mem::forget` is a safe function, a cycle of `Rc` never dies, and a killed process runs nothing. So correctness, and above all [crash safety](lesson:fsync), can never depend on a destructor.

:::myth
Rust programs cannot leak memory.
---
Leaking is considered safe, because it corrupts nothing. Reference cycles leak, and so does a cache that is never emptied. Rust prevents using memory too early or too late, not keeping it forever.
:::

:::debate is fighting the borrow checker a sign of bad design?
**Yes, often:** the errors tend to point at data with no clear owner. Moving ownership to one place makes the code simpler in any language.

**No, not always:** some correct designs, such as doubly linked lists and self-referential structs, cannot be expressed with plain references. That is what [unsafe](lesson:unsafe) is for.

Try the redesign first. If the third redesign is worse than the original, wrap the unsafe version in a small safe interface.
:::

:::try Make it zero-copy
1. Write a parser for `key=value&key=value` that returns `Vec<(String, String)>`.
2. Change it to return slices of the input. Which signatures change?
3. Benchmark both on a 10 MB input. Count the allocations with `heaptrack`.
4. Now support `%20` decoding. Some values can no longer borrow. Solve it with `Cow<str>`.
5. Write a tree with parent links twice: with `Rc<RefCell<Node>>` and with indices into a `Vec`. Keep the one you would like to maintain.
:::

:::quiz
? What does `'a` in `fn f<'a>(x: &'a str) -> &'a str` promise?
- The string stays alive until the program ends
+ The result is valid only as long as the input is
- The function keeps the argument alive for longer
> Annotations describe relations. They never change how long anything lives.
? Why can Rust often optimise code with two `&mut` parameters better than C can with two pointers?
+ It knows that the two cannot point to the same place
- It passes exclusive references in faster registers
- It checks the bounds once instead of at every use
> C has `restrict` for this, but nothing checks that the promise is true.
? You replace references with indices into a Vec. Which bug can still happen?
- A read of memory that has already been freed
- A crash without any message from the program
+ An index that now refers to a different item
> It is a logic bug, not memory corruption. A generation counter in each slot catches it.
? Which standard type holds either borrowed or owned data, so that a copy is made only when needed?
= Cow
= std::borrow::Cow
= Cow<str>
> The name stands for "clone on write".
? Why must a database never rely on `drop` to save its data?
~ Destructors do not run when the process is killed, when it aborts or when the power fails, and safe code can skip them with mem::forget. Durability has to come from explicit writes and syncs before success is reported.
> Destructors are for releasing resources that the operating system would reclaim anyway.
:::
