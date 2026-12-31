:::predict
JavaScript has no types, and yet `for (...) sum += a[i]` can run nearly as fast as in C. How does the engine know that these are numbers?
---
It doesn't know, it *bets*. It watches the first few thousand rounds, sees only integers, and compiles machine code for exactly that case, with a cheap check in front. If the check ever fails, it throws the code away and falls back.
:::

This field includes language runtimes (V8, Deno, Wasmtime) and tools for developers (SWC, Biome, Ruff, linkers). If you know a language's ecosystem well as a *user*, that's worth a lot here. Few systems engineers know what its developers really need.

## The front: parsing

A parser has two parts. The **lexer** turns characters into tokens. The **parser** turns tokens into a tree. For expressions with precedence, a *Pratt parser* is short and quick:

```rust
#[derive(Debug, Clone, PartialEq)]
enum Expr { Num(i64), Op(char, Box<Expr>, Box<Expr>) }

struct Parser<'a> { src: &'a [u8], at: usize }

impl Parser<'_> {
    fn peek(&mut self) -> Option<u8> {
        while self.src.get(self.at) == Some(&b' ') { self.at += 1; }
        self.src.get(self.at).copied()
    }
    /// Reads an expression whose operators bind at least as strongly as `min`.
    fn expr(&mut self, min: u8) -> Result<Expr, String> {
        let mut left = match self.peek() {
            Some(b'(') => {
                self.at += 1;
                let inner = self.expr(0)?;
                if self.peek() != Some(b')') { return Err(format!("expected ) at {}", self.at)); }
                self.at += 1;
                inner
            }
            Some(b'0'..=b'9') => {
                let start = self.at;
                while self.src.get(self.at).is_some_and(u8::is_ascii_digit) { self.at += 1; }
                let text = std::str::from_utf8(&self.src[start..self.at]).unwrap();
                Expr::Num(text.parse().map_err(|e| format!("{e} at {start}"))?)
            }
            _ => return Err(format!("expected a number at {}", self.at)),
        };
        while let Some(op) = self.peek() {
            let power = match op { b'+' | b'-' => 1, b'*' | b'/' => 3, _ => break };
            if power < min { break; }
            self.at += 1;
            let right = self.expr(power + 1)?; // +1 makes 8-3-2 mean (8-3)-2
            left = Expr::Op(op as char, Box::new(left), Box::new(right));
        }
        Ok(left)
    }
}

fn eval(e: &Expr) -> i64 {
    match e {
        Expr::Num(n) => *n,
        Expr::Op(op, a, b) => match (op, eval(a), eval(b)) {
            ('+', a, b) => a + b, ('-', a, b) => a - b, ('*', a, b) => a * b, (_, a, b) => a / b,
        },
    }
}

fn main() {
    let run = |s: &str| Parser { src: s.as_bytes(), at: 0 }.expr(0).map(|e| eval(&e));
    assert_eq!(run("1 + 2 * 3"), Ok(7));
    assert_eq!(run("8 - 3 - 2"), Ok(3));
    assert_eq!(run("(1 + 2) * 3"), Ok(9));
    assert!(run("1 + ").is_err());
}
```

Tools such as SWC and oxc are 20 to 100 times faster than their predecessors in JavaScript. It isn't only the language. oxc, for example, puts the tree into an [arena](lesson:allocators) and holds text as slices of the source. Both can process files on all cores.

## The middle: executing

| Stage | Starts | Runs |
|---|---|---|
| Interpreter walking the tree | at once | slowest |
| **Bytecode** interpreter | after a quick compilation | several times faster |
| Baseline JIT | after some calls | faster again |
| Optimising JIT | after thousands of calls | near native |

Engines use several stages because compiling costs time, and most code runs only a few times. The number of calls decides what is worth it.

The optimising stage lives from the bets in the opening question. Two of its ideas you can use yourself:

- **Hidden classes.** Objects created with the same fields in the same order share a layout, so `p.x` becomes a load at a fixed offset. Adding fields in a different order creates another class.
- **Inline caches.** At each place in the code, remember the last class and its offset. If the next object has the same class, no lookup is needed. A place that sees many classes is *megamorphic*, and slow.

A **deoptimisation** happens when a bet fails. It has to rebuild the interpreter's state from the middle of optimised code. That's among the hardest parts of the whole engine.

## The end: garbage collection

A tracing collector starts at the *roots* (stacks, globals), follows all references, and frees what it didn't reach. Two observations shape modern designs:

- **Most objects die young.** So new ones go into a small *nursery*. When it's full, copy the few survivors elsewhere. The dead cost nothing. The allocation itself is a [bump](lesson:allocators) and nearly free.
- **Pauses hurt.** So the marking of old objects happens in small steps or beside the running program. If the program changes a reference meanwhile, the collector must hear about it. This is the job of a *write barrier*, a few extra instructions at each store of a pointer.

Reference counting (Swift, CPython) frees at once and needs no pause to search for garbage. But dropping a large structure can take long, it costs on every copy, and it [can't free cycles](lesson:smart-pointers) alone.

## WebAssembly

Wasm is a compact, typed bytecode with a small specification. Each module only sees its own memory, so you can run code from strangers in the same process. Starting an instance takes microseconds, compared with a fraction of a second for a container. Wasmtime is a runtime in Rust with an excellent codebase, and a good place to see all of this without JavaScript's special cases.

:::myth
Interpreted languages are slow because they are interpreted.
---
In JavaScript, hot code is compiled. What costs more is what the language *promises*: every value may have any type, objects can change shape, numbers may overflow into another representation. Much of the engine's work goes into proving that this doesn't happen here.
:::

:::debate rewrite developer tools in Rust?
**For:** the speed changes how people work. A linter that takes 0.2 seconds runs at every save, and one that takes 40 runs in CI.

**Against:** users of a JavaScript tool can fix and extend it in the language they know. A plugin system across the language border is slow and hard to design.

The tools won so far where plugins matter little. If you find a good answer to plugins, you'll be noticed.
:::

**Is this your field?** You like languages, and you're the one who asks why the build is slow. Study next: [*Crafting Interpreters*](https://craftinginterpreters.com/), free online. Projects: Deno, SWC, oxc, Biome, Ruff, Wasmtime.

:::try Take the tour
1. Add variables and a unary minus to the parser. Then fuzz it. `1/0` is the first crash that you'll find.
2. Compile the tree to bytecode for a small stack machine. Compare the speed with `eval`.
3. Run a loop in Node with `--trace-opt --trace-deopt`. Provoke a deoptimisation.
4. Write a mark-and-sweep collector for a graph in a `Vec` of nodes. Then make it a copying one.
5. Build Deno, SWC or Wasmtime from source. Fix one confusing error message.
:::

:::quiz
? Why does an engine not compile all code with its best compiler at once?
+ Most code runs too rarely to repay that cost
- The best compiler works only on numbers
- Compiled code cannot be thrown away later
> It also needs the observations from the first runs to make good bets.
? What does a deoptimisation do?
- It removes functions that are no longer called
+ It returns to slower code after a bet failed
- It frees the memory of compiled functions
> A loop that keeps doing this is slower than one never optimised.
? Why is allocating short-lived objects cheap with a generational collector?
- They are placed on the stack instead of the heap
- They are freed one by one as soon as they die
+ Only survivors cost work, and few survive
> The nursery is emptied as a whole. Allocation just moves a pointer.
? What does a write barrier in a garbage collector react to?
= storing a pointer
= a pointer write
= writing a pointer
= pointer stores
= storing a reference
> It tells the collector about references that changed while it was marking.
? Why can two objects with the same fields be slow to use together in V8?
~ If the fields were added in a different order, the objects have different hidden classes. Code that sees both needs several entries in its inline cache, and with many classes it falls back to a general lookup.
> Create objects in one place, with all fields at once.
:::
