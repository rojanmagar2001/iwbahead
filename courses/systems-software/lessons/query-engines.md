:::predict
`SELECT sum(price) FROM orders WHERE year = 2025` runs over a billion rows. In one database it takes a minute, in another a second, on the same machine. Both read the whole table. What does the fast one do?
---
It reads only the two columns it needs, compressed, and it processes them a thousand values at a time in tight loops. The slow one loads every row with all its columns, and interprets the query again for each one.
:::

This is the first of four lessons that each open one door. In phase 4 you pick **one** field and stay there. Read all four, then choose.

## From text to answer

```text
SQL text ─▶ parser ─▶ syntax tree ─▶ binder ─▶ logical plan ─▶ optimiser ─▶ physical plan ─▶ execution
                                   (names, types)   (what)      (better what)      (how)
```

A plan is a tree of *operators*: scan, filter, join, aggregate, sort. Data flows from the leaves to the root. The classic interface has one method, `next()`, that returns one row. Each operator calls its child's. It's called the **Volcano model**, and it's elegant: any operator fits on any other.

## Why one row at a time is slow

For each row, each operator makes a call through a pointer, checks types, and jumps around in memory. For a cheap addition, that is perhaps a hundred instructions of overhead. There are two ways out:

- **Vectorised:** `next()` returns a *batch* of about a thousand values per column. The overhead is shared by a thousand, and the inner loop is simple enough for vector instructions. DuckDB, ClickHouse and DataFusion do this.
- **Compiled:** the engine generates machine code for each query. PostgreSQL does this for expressions, Umbra for everything.

The difference is visible in a few lines:

```rust
use std::time::Instant;

trait Expr { fn eval(&self, row: &[i64]) -> i64; }
struct Col(usize);
struct Lit(i64);
struct Eq(Box<dyn Expr>, Box<dyn Expr>);
impl Expr for Col { fn eval(&self, row: &[i64]) -> i64 { row[self.0] } }
impl Expr for Lit { fn eval(&self, _: &[i64]) -> i64 { self.0 } }
impl Expr for Eq { fn eval(&self, r: &[i64]) -> i64 { (self.0.eval(r) == self.1.eval(r)) as i64 } }

fn main() {
    let n = 1_000_000;
    let year: Vec<i64> = (0..n).map(|i| 2020 + i % 6).collect();
    let price: Vec<i64> = (0..n).map(|i| i % 100).collect();
    let rows: Vec<[i64; 8]> = (0..n as usize).map(|i| [0, year[i], 0, price[i], 0, 0, 0, 0]).collect();

    let t = Instant::now();
    let filter: Box<dyn Expr> = Box::new(Eq(Box::new(Col(1)), Box::new(Lit(2025))));
    let a: i64 = rows.iter().filter(|r| filter.eval(&r[..]) == 1).map(|r| r[3]).sum();
    let by_row = t.elapsed();

    let t = Instant::now();
    let mut b = 0i64;
    for (y, p) in year.chunks(1024).zip(price.chunks(1024)) {
        b += y.iter().zip(p).map(|(y, p)| if *y == 2025 { *p } else { 0 }).sum::<i64>(); // no branch
    }
    println!("by row {by_row:?}, by column batch {:?}", t.elapsed());
    assert_eq!(a, b);
}
```

## Columns

Analytical databases store [each column by itself](lesson:caches). Three gains come together:

- **Read less.** Two columns of fifty.
- **Compress better.** Similar values are next to each other. A year column with *run-length encoding* shrinks to almost nothing.
- **Skip.** Each block of about 100,000 rows stores its minimum and maximum. If `year = 2025` can't be in it, the block isn't read.

The price: loading one complete row takes fifty reads, and changing a single row is expensive. So stores for transactions (OLTP) keep rows and stores for analysis (OLAP) keep columns.

## Joins, and the order of joins

A **hash join** puts the smaller table in a hash map and looks up each row of the larger one. A **merge join** walks through two sorted inputs. A **nested loop** with an index is best for a few rows.

With five tables there are over a thousand possible orders, and they can differ in speed by a factor of a million. The optimiser *estimates* how many rows each step produces, from statistics. The estimates are frequently wrong, because columns are related: people in Tokyo mostly have Japanese phone numbers, but the formula assumes independence. Bad estimates are the main reason for bad plans.

:::myth
The optimiser finds the best plan.
---
It finds the cheapest according to its *model*. When a query is suddenly slow, compare the estimated with the actual row counts in `EXPLAIN ANALYZE`. The first place where they differ by a hundred times is usually the cause.
:::

:::debate build on DataFusion or write your own engine?
**Build on it:** DataFusion is a complete engine in Rust with replaceable parts. Several companies have built their database on it, and saved years.

**Your own:** you learn everything, and you can choose a different basis, as DuckDB did.

For learning, write a small one with three operators. For a product or your first pull request, go to DataFusion. Its maintainers welcome newcomers and label suitable issues.
:::

**Is this your field?** You like algorithms, data layout and compilers, and you find a 10× gain from rearranging memory satisfying. Study next: [CMU 15-445](https://15445.courses.cs.cmu.edu/), then *How Query Engines Work* by Andy Grove. Projects: DataFusion, DuckDB, TiKV.

:::try Take the tour
1. Run the program above with `-O`. Make the row version as fast as you can without leaving the `Expr` design.
2. Load a CSV of a few GB into DuckDB and SQLite. Compare an aggregation, and then a lookup of a single row.
3. Read ten plans with `EXPLAIN ANALYZE`. Find one where the estimate is off by more than ten times.
4. Write an engine with scan, filter and hash aggregate on batches. Beat your own first version.
5. Build DataFusion, change something small in a function, and run its tests.
:::

:::quiz
? Why does processing batches of a thousand values speed up a query so much?
+ The overhead of each step is paid once per batch
- A thousand values are compressed into one register
- Each batch is processed by a different machine
> The simple inner loop can also use vector instructions.
? A query reads one complete row by its key. Which layout is best?
- Columns, because they are better compressed
+ Rows, because all fields are in one place
- Columns, because blocks can be skipped
> A column store has to collect the row from as many places as it has columns.
? A query plan chose a nested loop for ten million rows. What probably went wrong?
- The parser misread one of the join conditions
- The table had been stored in columns
+ The estimated number of rows was far too low
> For ten rows it would have been the right choice. Compare estimated and actual rows.
? Which PostgreSQL command runs a query and shows both the estimated and the actual rows?
= EXPLAIN ANALYZE
= EXPLAIN (ANALYZE)
> Careful: it really executes the statement, including an UPDATE.
? How can a column store skip most of a table without having an index?
~ It keeps the minimum and maximum of each column for every block of rows. If the condition cannot match anything in that range, the block is not read. This works best when the data is roughly sorted by that column, such as by time.
> These are called zone maps or min-max indexes.
:::
