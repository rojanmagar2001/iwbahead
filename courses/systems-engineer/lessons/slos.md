:::predict
Your boss asks for 100% uptime. What do you say?
---
Ask what it is worth. Each extra nine costs far more than the last, and no visitor can tell 99.99% from 100%, because their own phone and Wi-Fi fail more often than that. Then offer a number, and agree on what you will do when you miss it.
:::

## Three terms

- An **SLI** is a measurement: "the share of requests answered without error in under 300 ms".
- An **SLO** is the target for it: "99.9% over 30 days".
- An **SLA** is a contract, with a penalty. Set it looser than your SLO, so you notice before customers can claim.

## The error budget

If the target is 99.9%, then 0.1% may fail. That is your budget. You can spend it on releases, experiments and maintenance.

:::widget slo

At 99.9%, 43 minutes a month is enough for a person to be paged, wake up and fix something. At 99.99%, you have about 4 minutes. No person is that fast, so everything must recover by itself. Look at the slider again with that in mind.

## Use it to decide

While there is budget left, ship. When it is spent, stop risky changes and work on reliability until it recovers. Developers want speed and operators want calm, and this turns a yearly argument into a number you both agreed on.

The agreement only counts if it is made *before* the budget runs out, and someone senior has signed it.

## Choose good indicators

Measure as close to the user as you can. The load balancer sees failures the app never logs, such as when the app is down.

| Service | A good SLI |
|---|---|
| Website, API | share of requests that succeed, and share that are fast |
| Data pipeline | share of data less than an hour old |
| Storage | share of objects that can be read back |
| Batch job | share of runs that finish on time |

Two or three per service is enough. Pick the first target from what you achieve today, then adjust it.

:::myth
More nines are always better.
---
If you deliver far more than you promised, others come to rely on it, and you may be moving too slowly. Google once switched off an internal service on purpose, because it was so reliable that teams had forgotten it could fail.
:::

## Alert on burn rate

"Error rate over 1%" is too jumpy. Ask how fast the budget is burning. A rate of 1 uses exactly all of it in 30 days. A rate of 14.4 uses 2% of it in one hour.

- Burning at 14.4 for an hour: wake someone.
- Burning at 1 for three days: open a ticket.

Also check a short window, such as five minutes, so that the alert stops soon after the problem does.

:::debate do small teams need this?
**No:** with a hundred users, one failed request is 1%, and the maths is noise. Talk to your users. **Yes:** even a rough target ends arguments about whether to fix or to build.

A middle way for a small team is to write down one sentence, "checkout works, and answers within a second, 99.5% of the time", and look at it once a month.
:::

:::try Write one for something you use
1. Choose a service you run, or a site you use daily.
2. Finish this sentence: "Users are happy when ___, measured by ___, at least ___% of the time, over ___ days."
3. Count the downtime that allows, with the calculator above. Would you be fine with that?
4. Write what you would stop doing when the budget is gone.
:::

:::quiz
? The SLO is 99.9% and you served 10 million requests. How many may fail?
- 1,000
+ 10,000
- 100,000
> 0.1% of 10 million.
? The budget is spent on day 12. What now?
+ Pause risky releases and fix the main causes
- Raise the target
- Hide the chart
> That was agreed in advance. If nobody follows it, the SLO is decoration.
? Why should the SLA be looser than the SLO?
- Lawyers like round numbers
+ You notice and react before you owe anyone money
- They must be equal
> The gap is your early warning.
:::

