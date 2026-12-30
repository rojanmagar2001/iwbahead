This plan assumes about 8 hours a week. Go faster if a topic is familiar. If you miss a week, carry on where you stopped.

## How to spend a week

- **3 hours** on lessons, always guessing before you reveal
- **4 hours** in your lab, doing the "Try it" steps and breaking things
- **1 hour** on the [Review page](page:review) and your notes

The lab time matters most. If you have only two hours in a week, spend them there.

## Weeks 1 to 6: one machine

| Week | Study | Finish with |
|---|---|---|
| 1 | The job, Boot, [home lab](guide:home-lab) | a virtual machine you can reset |
| 2 | Shell | all terminal missions, Bandit to level 5 |
| 3 | Permissions, Processes | Bandit to level 10 |
| 4 | Storage, Logs and text | five questions answered from a real log |
| 5 | Services, Packages | your own service that survives a reboot |
| 6 | Catch up | **Project 1** |

**Project 1.** Host a small website on your lab machine. Use its own user, a systemd service, and a backup script on a timer. Write a README that would let a friend rebuild it.

## Weeks 7 to 12: networks and automation

| Week | Study | Finish with |
|---|---|---|
| 7 | Subnets, TCP | a network plan on paper |
| 8 | DNS, HTTP | a domain that points to your site |
| 9 | Routing, SSH, Hardening | a machine you would dare to put online |
| 10 | Bash, Git | everything so far in a repository |
| 11 | Python, Schedules | a site checker that reports problems |
| 12 | Ansible | **Project 2** |

**Project 2.** Delete your machine. Rebuild all of project 1 with one Ansible command, with HTTPS. Time it.

## Weeks 13 to 18: serving and containers

| Week | Study | Finish with |
|---|---|---|
| 13 | Web servers, Load balancing | two app servers behind Nginx |
| 14 | Databases | a slow query made fast |
| 15 | Caches and queues, VMs and containers | |
| 16 | Docker | your app as a small image |
| 17 | Kubernetes, Kube in practice | five broken pods, explained |
| 18 | CI/CD | **Project 3** |

**Project 3.** A push to Git tests your app, builds an image and deploys it. A bad version is stopped by a health check. Show a rollback.

## Weeks 19 to 24: cloud and reliability

| Week | Study | Finish with |
|---|---|---|
| 19 | Cloud basics, Terraform | a network built from code |
| 20 | Monitoring, SLOs | four charts and one good alert |
| 21 | Troubleshooting | all three incidents, five on SadServers |
| 22 | Backups, Secrets | a timed restore |
| 23 | Capacity, Incidents | a load test and a written limit |
| 24 | [First job](guide:interview) | **Project 4** |

**Project 4.** Run project 3 in the cloud, built by Terraform, with monitoring. Then break it on purpose, fix it, and publish the [postmortem](guide:postmortem). It is the best thing you can show in an interview.

## When you are stuck

1. Say aloud what you expected and what happened.
2. Read the whole error message, slowly.
3. Search for the exact message, without the parts that are yours, such as names and paths.
4. After 45 minutes, ask someone or take a walk.

