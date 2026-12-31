Start around month eight. You don't need to finish the plan first. Interviews show you which gaps matter, and the search itself takes months.

## Roles, and what they are called

"Systems engineer" often means infrastructure or IT. Search for these instead:

| Title | Usually means |
|---|---|
| Software engineer, storage / database | what you built in phase 3 |
| Software engineer, networking / edge / traffic | proxies, load balancers |
| Software engineer, runtime / compiler / developer tools | languages and build tools |
| Infrastructure engineer, Rust | services close to the system: a realistic **bridge** |
| Kernel / performance engineer | mostly with experience |

Look at companies that *sell* infrastructure: databases, clouds, CDNs, observability, developer tools. Then at large ones that build their own. The project you contribute to usually has companies behind it, and they already know your name.

## Use the job you have

Paid experience counts more than side projects. In almost every company there is work of this kind that nobody has taken:

- profile the slowest service and publish what you find
- move one hot function to Rust, with [napi-rs or PyO3](lesson:ffi), with numbers before and after
- find out why the p99 is what it is
- take care of the database: slow queries, versions, a test of the backups

One sentence such as "Reduced p99 from 900 to 120 ms by finding lock contention in the connection pool" is worth more than a list of technologies.

## What to show

**CV, one page.** For each entry: what was the problem, what did you do, what is the number? Put your merged pull requests above your own projects, with links.

**Two projects, not six.** The store with Raft, and the one for your field. For each, a README that answers in the first ten lines: what is it, what does it promise, how do I test that promise?

**One post** that you'd like to be asked about.

## The interviews

**Coding.** As everywhere, often in a language of your choice. Three weeks of regular practice are enough if you're out of practice.

**Systems knowledge.** Expect questions like these, and answer aloud:

1. What happens from `read()` until the bytes arrive?
2. A thread uses 100% CPU. How do you find out why? And at 0%, but slow?
3. When does `Relaxed` suffice, and when doesn't it?
4. How does a mutex work? When does it make a system call?
5. `write` returned successfully. What can still happen to the data?
6. B-tree or LSM tree for a chat history? For account balances?
7. The leader of a Raft cluster pauses for a minute. What happens, step by step?
8. Why is the p99 a hundred times the p50?

If any one makes you hesitate, you know what to [review](page:review).

**Design.** "Design a key-value store", "a rate limiter", "a log system". Begin with numbers: how much data, how many requests, how much may be lost? Then say what you give up. You've *built* some of these, so say so, and talk about what broke.

**Debugging or code review.** You get a program with an error. Think aloud, form a theory and test it. They watch *how* you search.

**Your project.** Someone goes into depth until you no longer know. That is the purpose. "I don't know, I would check it like this" is a good answer. Bluffing is the only bad one.

## Questions for them

- What was your last serious outage, and what changed afterwards?
- How does a change get from an idea to production?
- What share of the work is new, and what is operations?
- Who reviews my code in the first months?

If nobody can tell you anything about the first, that's an answer as well.

## If they say no

Ask what would have changed the decision. Most won't answer, and a few will tell you something useful. Write down every question you couldn't answer, on the same day. After five interviews you'll see a pattern, and that is your next month of study.

Apply to three or four places at a time, with your favourite not first.
