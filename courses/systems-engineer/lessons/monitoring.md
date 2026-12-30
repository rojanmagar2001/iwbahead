:::predict
Your dashboard shows an average response time of 120 ms. Support says customers complain that the site is slow. Can both be right?
---
Yes. If 95 requests take 50 ms and 5 take 1.5 seconds, the average is about 120 ms. One in twenty is very slow, and a visitor who loads 20 things meets one on about two pages in three. Look at percentiles: p50 for the typical case, p99 for the unhappy one.
:::

## Three kinds of evidence

- **Metrics** are numbers over time. They are cheap, and tell you *that* something is wrong and since when.
- **Logs** are records of single events. They tell you *what* happened.
- **Traces** follow one request through all services. They tell you *where* the time went.

A useful habit is to put the same request ID in all your logs and traces, so you can move from one to the other.

## What to measure

For anything that serves requests, start with four signals:

1. **Latency:** how long, with failures counted separately (a fast error is not good service)
2. **Traffic:** how much
3. **Errors:** what share fails
4. **Saturation:** how full the tightest resource is

Four charts per service, in the same order everywhere, beat a wall of sixty.

With Prometheus, your app shows counters on a web page and Prometheus collects them every 15 seconds or so:

```
# requests per second
sum(rate(http_requests_total[5m]))

# share of requests that fail
sum(rate(http_requests_total{status=~"5.."}[5m])) / sum(rate(http_requests_total[5m]))

# 99th percentile latency
histogram_quantile(0.99, sum by (le) (rate(http_request_duration_seconds_bucket[5m])))
```

:::myth
You can average the p99 of ten servers to get the overall p99.
---
Percentiles cannot be averaged. One bad server disappears in the result. Add up the histogram buckets first and take the percentile of that, as the last query does.
:::

## Alerts

An alert wakes a person. Before you add one, answer three questions:

- Are **users** affected, or will they be soon?
- Must someone act **now**?
- Is it clear **what to do**?

If any answer is no, make it a ticket or a chart. "CPU is at 90%" is not a problem if pages are fast. "2% of checkouts fail" is, whatever the CPU does. Alert on what users feel, and use the rest to find the cause.

Too many alarms teach people to ignore them. Go through last month's alerts together. Delete each one where nobody did anything.

For things that fill up, alert on the trend: "the disk will be full within 24 hours" is more useful than "the disk is at 80%".

```
predict_linear(node_filesystem_avail_bytes[6h], 24 * 3600) < 0
```

## Labels cost money

Each combination of labels is stored as a separate series. `status` has a few values. `user_id` has a million, and can bring Prometheus down. Put details like that in logs or traces.

:::debate log everything?
**Yes:** you cannot know tomorrow's question, and storage is cheap. **No:** at scale, logs can cost more than the system they describe, slow down searches, and collect personal data you must then protect.

A common approach is to keep all errors, a sample of the successes, and short lifetimes. What did you last find in a log older than 30 days?
:::

:::try Watch your own machine
1. Run `prometheus`, `node_exporter` and `grafana` with Docker Compose.
2. In Prometheus, query `rate(node_cpu_seconds_total{mode!="idle"}[1m])`
3. In Grafana, build four charts: CPU, memory available, disk space, network.
4. Write one alert with `predict_linear`. Fill a disk quickly with `fallocate` and make it fire.
5. Add a short runbook link to the alert. What should someone do at 3 am?
:::

:::quiz
? Which alert deserves to wake someone?
- CPU on all web servers above 85% for five minutes
+ 3% of payments failing for five minutes
- The nightly backup taking longer than usual
> It affects users, needs action now, and is not explained by load alone.
? You want to know which of eight services made one request slow. Use:
- The p99 latency of each service
+ A trace of that one request
- The error log of each service
> A trace shows the time spent in each service for that request.
? Why not use user_id as a metric label?
+ Every user creates new series, and the store can run out of memory
- Prometheus accepts only labels that have a number as their value
- The same request would then be counted once for each user
> This is called high cardinality.
? The counter is `http_requests_total`. Write the PromQL query for requests per second, added up over all servers and averaged over the last 5 minutes.
= sum(rate(http_requests_total[5m]))
= sum (rate(http_requests_total[5m]))
= sum(rate(http_requests_total[5m] ))
= sum( rate(http_requests_total[5m]) )
= sum(rate(http_requests_total[300s]))
= sum(increase(http_requests_total[5m])) / 300
= sum(increase(http_requests_total[5m]))/300
> `rate` turns a growing counter into a speed. Take the rate first and then the sum, so that a restarted server does not spoil the result.
? An alert says "disk above 80%" most weeks, and nobody does anything about it. What is wrong with it, and what would you use?
~ People learn to ignore an alert that needs no action, and a fixed level does not say when the disk will be full. Alert on the trend, such as "full within 24 hours". Then someone must act now, and knows why.
> Key points: every alert needs an action, and for things that fill up the trend matters more than the level.
:::

