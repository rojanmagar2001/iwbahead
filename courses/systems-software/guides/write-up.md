Write one post for each project. It forces you to understand what you did, and it's what people find when they look for you. Plan one weekend, not three weeks.

## Before you write

Answer three questions in one sentence each:

1. **What surprised me?** That is your subject. "I built a Redis clone" isn't a subject. "My p99 came from the hash table" is one.
2. **Who should read it?** Best: you, three months ago.
3. **What can the reader do or explain afterwards?**

If nothing surprised you, look through your lab book for the place where the measurement contradicted your expectation.

## A shape that works

| Part | Contents | Length |
|---|---|---|
| Opening | the surprise and the number, straight away | 1 paragraph |
| The problem | what you built, and which promise it makes | 2 to 3 paragraphs |
| The design | one diagram, one decision and its alternative | a quarter |
| What broke | the wrong theory, the evidence, the real cause | half |
| Measurements | one diagram, with all conditions | a quarter |
| What it doesn't do | the honest limits | 1 paragraph |

"What broke" is the most valuable part. Success stories are all alike.

An opening that works:

> My key-value store answered in 80 microseconds, except once every four seconds, when it took 40 milliseconds. The disk was innocent. So was the network. It was a hash table that doubled its size.

## Numbers people believe

For each diagram, state the CPU, memory, disk, kernel, version, size of the data, number of clients, and whether syncs were on. Link the script. Label the axes with units.

If you compare with a known project:

- same guarantees, same settings
- say what yours leaves out
- let someone who knows it look at your configuration first

"Twice as fast as Redis" from a server with twelve commands and no persistence costs you credibility with exactly the people you want to reach.

## Style

- Short sentences, and verbs instead of nouns.
- Show code only when the reader needs it. Twenty lines at most, and link the rest.
- Explain a term when it first appears, or link to an explanation.
- Delete "simply", "just" and "obviously".
- Read it aloud. Where you stumble, rewrite.

## Publish

Your own site, with a static generator, on a domain that is yours. Then share it where the subject is discussed: Lobsters, Hacker News, the subreddit, or the project's chat. Write one honest sentence and not an advertisement.

Critical comments that are right are a gift. Correct the post, note the correction, and thank them.

## Six posts for this course

1. What happens when you press Ctrl-C
2. How my allocator fragments, in one diagram
3. One request from the network card to `.await`
4. Where the p99 of my Redis comes from
5. The best bug that my crash simulator found
6. Three bugs in my Raft, and how many seeds they took

You won't write all six. Three good ones are plenty.
