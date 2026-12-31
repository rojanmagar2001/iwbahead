:::predict
You want to contribute to a large open source project. Which first pull request has the best chance: a new feature, a refactoring for readability, or a fix for a bug with a failing test?
---
The bug with a test. The maintainer can see at once that it's a real problem and that you solved it. A feature raises the question of who will maintain it, and a refactoring costs review time without an obvious benefit.
:::

## One project, not five

Three to five merged pull requests in **one** project say more than one each in five. The first takes most of its time for the build, the conventions and the people. From the third on, reviewers know your name, and you get to the interesting work.

Choose by these questions:

- Do you use it, or would you like to? You need a reason to stay for months.
- Do outsiders get merged? Look at the last 30 closed pull requests. How many are from people who don't work there, and how long did they take?
- Can you build it and run the tests on your machine?
- Does it touch your chosen field?

## Before the first line of code

Spend two weeks *reading*. Follow the issues and reviews, and note what the reviewers ask for again and again: tests, benchmarks, a changelog entry, small commits. Read `CONTRIBUTING.md` in full. Hardly anyone does, and it shows.

Then trace one operation through the code from start to end, such as one query or one request. Write down the path. That document is useful to you, and often the project is happy to have it as documentation.

## Finding the first one

In order of chance of success:

1. **Something that annoyed you** when building or using it: a confusing error message, a missing step in the documentation.
2. **A bug you can reproduce.** Search the issues for reports without a reproduction, and provide one. That alone makes you welcome.
3. **Issues labelled "good first issue".** Check that nobody is already on it, and that it isn't two years old.
4. **A benchmark or a fuzz target** that is missing. Your skills from [measuring](lesson:benchmarks) and [testing](lesson:fault-testing) are rare. Fuzzing a parser nobody has fuzzed finds real bugs in an afternoon.

For anything more than about fifty lines, **ask first**. One sentence about the problem, two about your approach. It saves you from writing something that nobody wants.

## A pull request that gets merged

- **One thing.** The unrelated tidying goes into a second one.
- **Explain why.** The diff shows *what*. The description says which problem exists, how it shows, and what you considered and rejected.
- **A test that fails without your change.** Say that you checked.
- **Numbers, if it's about speed:** before, after, machine, command. If something got slower, say so yourself.
- **Green before you ask.** Format, lints, all tests.

A description might look like this:

```text
Fix lost wake-up when a timer is reset during poll

A task that resets its Sleep from another task could wait forever: reset()
replaced the deadline but kept the old waker. #4121 shows this under load.

reset() now takes the waker under the same lock. The new test fails on main
in about 1 of 50 runs, and passed 100,000 runs with this change.

I considered an atomic swap instead. It avoids the lock, but the deadline
and the waker could then disagree for a moment.
```

(In your own pull request, link the issue properly.)

## The review

Comments on your code aren't about you. Answer every one: do it, or explain why not. If something is unclear, ask. Add changes as new commits during the review unless the project prefers otherwise, so that reviewers can see what's new.

If nobody answers, wait a week and ask *once*, politely. Many maintainers do this in their free time. If you hear nothing after that either, it wasn't your fault. Take the next one.

**If you use an AI assistant**, follow the project's rules on it, and submit only what you can explain line by line. Many maintainers are flooded with plausible-looking changes that their authors don't understand. Your understanding is what makes you valuable to them.

:::myth
You have to be an expert before you may contribute.
---
Projects lack hands for reproductions, tests, documentation, reviews of small changes and answers to users. Someone who does this reliably for three months is asked to do more. Expertise comes *from* it.
:::

:::debate open source, or a project of your own?
**Open source:** you learn from experienced reviewers, and work in a codebase of real size. Merged changes are public proof that others trust your code.

**Your own:** you make all decisions, and learn design by living with your mistakes. Recruiters can see the whole of it.

You already have six of your own by now. So this phase is for the other.
:::

This is the **gate for phase 4**: three merged pull requests in one project, of which at least one changes behaviour and not only text.

:::try The first four weeks
1. List five projects in your field. Answer the four questions above for each. Choose one.
2. Build it, run all the tests, and write down every step that wasn't documented.
3. Send your notes as a first pull request to the documentation.
4. Reproduce two reported bugs, and add your steps to the issues.
5. Fix one of them. Then write a [post](guide:write-up) about what you learned.
:::

:::quiz
? You have an idea for a feature with about 400 lines. What comes first?
- The finished code, so that others can judge it
+ An issue that describes the problem and your approach
- A fork in which the feature is tested by users
> A week of work on something unwanted is the most common disappointment.
? What is the strongest part of a pull request that fixes a bug?
- A detailed comment at every changed line
- A refactoring that makes the code clearer
+ A test that fails without the change
> It proves the bug and the fix, and keeps it from returning.
? Your change makes one benchmark 12% faster and another 3% slower. What do you write?
+ Both numbers, and why you think it is worth it
- The first number, as it is the purpose
- Neither, until a reviewer asks about it
> Reviewers will find the second number. If you name it yourself, they trust the first.
? Which file in a repository usually says how to send changes?
= CONTRIBUTING.md
= CONTRIBUTING
> Read it to the end before you write any code.
? Why do three changes in one project count for more than one change each in three projects?
~ The first change mostly shows that you got through the setup. Later ones show that you understand the codebase, that reviewers trust you, and that you handle feedback over time. They are usually also larger and more interesting.
> It also gives you people who can speak about your work.
:::
