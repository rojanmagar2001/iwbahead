You do not need to know everything. You need to show that you can learn, that you think in an orderly way, and that you have run something real.

## Show your work

Two or three projects you can explain beat a long list of tools. Good ones:

- A site that is built, deployed and monitored from one repository (projects 3 and 4 in the [study plan](guide:study-plan))
- A [postmortem](guide:postmortem) of something you broke
- A script or tool that someone else uses

For each, write a README with a diagram, how to run it, and **what you would do differently**. Interviewers remember that part.

## Your way in

Few people start as a systems engineer. Common first jobs: IT support, network operations centre, junior administrator, QA, or developer in a small company where you also run the servers. Ask in the interview whether you may automate things. If yes, take it seriously.

## Questions you will meet

Answer aloud before you open the lesson.

1. What happens when you type a URL and press Enter? ([HTTP](lesson:http))
2. A server is slow. What do you check? ([Troubleshooting](lesson:troubleshooting))
3. `df` shows free space, but writes fail. Why? ([Storage](lesson:storage))
4. "Connection refused" or "timed out": what is the difference? ([TCP](lesson:tcp))
5. How would you deploy without downtime? ([CI/CD](lesson:cicd))
6. What is the difference between a container and a virtual machine? ([Isolation](lesson:isolation))
7. How do you know your backups work? ([Backups](lesson:backups))
8. Tell me about something you broke.

For open questions, think aloud and **ask first**: how many users, since when, what changed? They want to see how you narrow it down.

For the last one, use four steps: what happened, what you did, what you learned, what you changed. Choose a real mistake. "I work too hard" is not one.

:::myth
You must never say "I don't know".
---
"I don't know, but I would check X, because Y" is one of the strongest answers there is. Bluffing is easy to spot, and nobody wants it in the team at 3 am.
:::

## Certificates

They help to get past filters, mostly for a first job, and give your study some structure. They do not replace projects.

| Certificate | Suits |
|---|---|
| CompTIA Linux+ or LPIC-1 | a first proof of Linux knowledge |
| RHCSA | respected, because the exam is done on a real machine |
| CCNA | network-heavy jobs |
| AWS Solutions Architect Associate, or the Azure or Google equivalent | cloud jobs |
| CKA | Kubernetes jobs, also a practical exam |

Look at 20 job adverts where you want to work and count. Take the one that appears most. One is enough to start.

## Questions to ask them

- What happened in your last outage, and what did you change?
- How often is the person on call woken up?
- How does a change get to production?
- What would I work on in the first three months?

If they cannot answer the first one, or blame a person, you have learned something important.

:::try Two weeks before
1. Practise on [SadServers](https://sadservers.com/), one a day, talking aloud.
2. Record yourself answering question 1. Listen to it, and do it again.
3. Draw your project on paper from memory.
4. Prepare three stories: a fault you found, a mistake you made, a disagreement you solved.
:::
