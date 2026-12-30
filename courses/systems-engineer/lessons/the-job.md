:::predict
A shop's website is slow every Monday morning. The developers say the code has not changed. What would you want to know first?
---
Useful first questions: slow for whom, since when, and what else happens on Monday morning? A weekly report, a backup that overran, or simply more visitors would all fit. Notice that none of these questions needs deep knowledge. Asking good questions in a sensible order is most of the job, and it can be learned.
:::

## The work

A systems engineer keeps computers useful to other people. You set up servers and networks, automate the setup so it can be repeated, watch how it behaves, and fix it when it breaks. On a normal day you might:

- write a script that replaces a manual task
- review a change to a firewall rule
- find out why a disk fills up every nine days
- plan how a service will survive losing a server

Job titles vary. *System administrator*, *DevOps engineer*, *site reliability engineer* and *platform engineer* share most of the same skills with different emphasis. Read the duties in a job advert and ignore the title.

There is also a separate field called systems engineering that designs aircraft, satellites and other large physical systems. This course is about computer systems.

## The layers

Everything you look after sits in layers, and each one depends on those below it.

| Layer | Examples | A typical failure |
|---|---|---|
| Application | web app, API | a bug in new code |
| Services | web server, database, cache | connection limit reached |
| Operating system | Linux, processes, files | disk full |
| Network | DNS, routing, firewalls | a blocked port |
| Hardware or cloud | disks, virtual machines | a dead disk |

A symptom shows up at the top, but its cause can be in any layer. That is why this course starts at the machine and works upwards.

:::myth
You need to memorise hundreds of commands before you are any good.
---
You remember the thirty you use often and look up the rest. What separates strong engineers is a clear picture of how the parts connect, because the picture tells you what to look up.
:::

## How to use the lessons

1. **Guess first.** Most lessons open with a question. Write an answer before you reveal ours. A wrong guess followed by a correction sticks better than reading the answer cold.
2. **Do the "Try it" steps** on a real machine. The [home lab guide](guide:home-lab) gets you one for free.
3. **Rate yourself honestly** at the end. If you cannot explain the idea to a friend, choose "Still fuzzy" and it will wait for you on the Review page.
4. **Come back.** Quiz questions you have answered return after 1, 3, 7, 21 and 60 days.

:::debate should you learn the cloud first?
Some say yes: most new systems run there, and employers ask for it. Others say to learn Linux and networks first, because cloud services are those same ideas with a price list attached, and without the basics you can only follow recipes.

This course takes the second side. If you need a job quickly, study the cloud track alongside Linux, and go back for the depth. What would change your own mind?
:::

:::try Set up your notes
1. Create a folder called `runbooks` wherever you keep notes.
2. Each time you fix something, write three lines: what you saw, what caused it, what fixed it.
3. After a month, read them back. You will have written the start of your own operations manual.
:::

:::quiz
? A web page shows an error. Which layer holds the cause?
- The application, because that is where the error appears
- The network, because every request has to cross it
+ It could be any layer, so you need evidence
> Symptoms surface at the top. A full disk, a blocked port and a code bug can all produce the same error page.
? Why does this course ask you to guess before reading?
- Your guess decides which quiz questions come back on the Review page
+ A guess that gets corrected is easier to remember than an answer you only read
- Your first guess is usually right, so it shows which lessons you can safely skip
> Trying to recall or work out an answer, then checking it, is one of the better supported findings in learning research.
? A web app has no bugs and its server is healthy, but a firewall rule blocks its port. Which of the five layers holds the cause?
= network
= the network
= network layer
= the network layer
> The symptom shows in the application, but firewalls, DNS and routing belong to the network layer. The layer tells you which tools to reach for.
? A friend wants to memorise 300 commands before trying to fix anything. What would you tell them, and why?
~ Learn how the layers connect first, and look up commands when you need them. The few you use often will stick by themselves. A clear picture of the system tells you what to look up, and a list of commands does not.
> Faults rarely name a command. They show a symptom, and you need the picture to work out where to look.
:::
