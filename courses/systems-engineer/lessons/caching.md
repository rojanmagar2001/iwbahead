:::predict
Your home page takes 800 ms to build and gets 100 visits a second. You store the result for just one second. How much work do you save?
---
Around 99%. One visit a second does the work, and the other 99 get the stored copy. A very short cache time helps a lot on a busy page, and nobody notices data that is one second old.
:::

## Caches

A cache keeps an answer so you do not have to work it out again. They are everywhere: in the browser, in a CDN near the visitor, in Nginx, in Redis, in the database's memory. Each request that stops early never bothers the layers behind.

The usual pattern is *cache-aside*:

```py
def get_product(id):
    key = f"product:{id}"
    if (hit := redis.get(key)) is not None:
        return json.loads(hit)
    product = db.load_product(id)
    redis.set(key, json.dumps(product), ex=60)
    return product
```

## What goes wrong

- **Stale data.** The price changed and the cache has the old one. Use a short lifetime, and delete the key when you write.
- **Stampede.** A popular key expires, and 500 requests rebuild it at once. Let one rebuild while the others get the old copy. Add jitter to lifetimes.
- **Cold start.** Redis restarts empty, and the database gets all the traffic it has been spared for a year. Do you know whether it can take that?
- **Someone else's page.** A CDN stores a page for a logged-in user and shows it to strangers. Send `Cache-Control: private, no-store` on anything personal.

:::myth
A cache makes the system more robust.
---
Often it hides that the system can no longer run without it. If your database would fall over with a cold cache, the cache is now as critical as the database, and needs the same care.
:::

## Queues

A visitor clicks "Pay". Sending the receipt, updating stock and creating an invoice can happen a moment later. The web app puts a message on a **queue**, answers at once, and a **worker** picks it up.

This gives you:

- **Smoothing.** A burst becomes a longer line and not a crash.
- **Isolation.** When the mail provider is down, messages wait and checkout still works.
- **Scaling.** Add workers when the line grows.

RabbitMQ and Amazon SQS hand each message to one worker. Kafka keeps an ordered log that many readers can follow at their own speed.

## At least once

Most queues promise to deliver a message *at least* once. If a worker crashes after sending the email but before it confirms, the message comes again. So make handling repeatable: store the ID of each processed message and skip the ones you have seen.

Send messages that fail over and over to a **dead letter queue**. Otherwise one broken message can be retried forever. And alert on the **age of the oldest message**. The length of a queue alone tells you little.

:::debate just add a queue?
Queues solve real problems, and hide others. The visitor sees "Done!" although nothing is done yet, errors turn up later with no one watching, and following one request across five workers is hard. If the work takes 50 ms and seldom fails, doing it directly is simpler to build and to debug.
:::

:::try Feel the difference
1. `docker run --rm -d --name r -p 6379:6379 redis:7`, then `docker exec -it r redis-cli`
2. `SET greeting hello EX 10`, then `TTL greeting` a few times, then `GET greeting` after it expires.
3. Build a queue: `LPUSH jobs a b c` in one window, and `BRPOP jobs 0` in another. Then run `BRPOP jobs 0` a few more times and watch it wait.
4. `BRPOP` removes the message before the work is done. What happens if the worker crashes at that moment? Look up `LMOVE` for the fix.
:::

:::quiz
? A worker may receive the same message twice. The right response is to:
- Confirm each message before starting work on it
+ Make processing safe to repeat
- Run only one worker, so that nothing is handed out twice
> Record processed IDs, or use operations that give the same result when repeated. Confirming first loses the message if the worker crashes.
? Redis restarted and the database is at 100% CPU. What happened?
+ The cache is empty, so every request reaches the database
- Redis is copying all of its keys back from the database
- The database is writing the lost keys to its log
> Warm the cache gradually, or limit traffic while it fills.
? Best alert for a queue?
- The queue has held over 100 messages for a minute
+ The oldest message has waited longer than people accept
- The workers are busy more than 80% of the time
> 10,000 messages cleared in a second is fine. Three stuck for an hour is not.
? Some messages fail on every attempt. What do you call the separate queue you move them to, so that they are not retried forever?
= dead letter queue
= dead-letter queue
= a dead letter queue
= a dead-letter queue
= dead letter
= dead-letter
= dlq
> Look at what lands there. Each message is work that was not done.
? The stored copy of your home page expires at noon, and 500 requests ask the database for the same data at once. What is this called, and how do you prevent it?
~ It is a stampede. Let one request rebuild the page while the others get the old copy. Add jitter to lifetimes, so that many keys do not expire together.
> Key points: only one rebuild at a time, and expiry spread out.
:::
