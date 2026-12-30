:::predict
You have a web server log with two million lines. How would you find the ten addresses that send the most requests, without writing a program?
---
Take the first column, sort it so equal lines sit together, count the repeats, sort the counts, and keep ten:
`awk '{print $1}' access.log | sort | uniq -c | sort -rn | head`
Learn this one by heart. It answers "which X is most common" for any X.
:::

## Know the line first

Look at one line before you process a million.

```console
$ tail -1 /var/log/nginx/access.log
203.0.113.45 - - [04/Mar/2026:14:39:02 +0000] "GET /checkout HTTP/1.1" 500 1893
```

Split on spaces, `$1` is the client address, `$7` the path, `$9` the status and `$10` the size. Now you can ask questions.

## Five tools

- **grep** keeps lines that match. `-i` ignores case, `-v` inverts, `-c` counts, `-C 3` shows three lines around each match.
- **awk** works on columns. `awk '$9 >= 500 {print $7}'` prints the path of every server error.
- **sort** orders lines. `-n` by number, `-h` by human sizes such as 2G, `-r` reversed.
- **uniq** merges repeated neighbours, so sort first. `-c` counts them.
- **sed** edits a stream. `sed 's/old/new/g'` replaces text.

## Questions and answers

```bash
# Which pages fail most?
awk '$9 >= 500 {print $7}' access.log | sort | uniq -c | sort -rn | head

# Errors per minute: did it start suddenly?
awk '$9 >= 500 {print substr($4, 2, 17)}' access.log | uniq -c

# What share of requests fail?
awk '{n++} $9 >= 500 {e++} END {printf "%.2f%%\n", e / n * 100}' access.log

# Watch only errors as they arrive
tail -f access.log | grep --line-buffered '" 5'

# Search compressed old logs too
zgrep -h ' 500 ' access.log.*.gz | wc -l
```

The second one is the most useful in an outage. A sudden step points to a deploy or a failed part. A slow climb points to something filling up.

:::myth
`uniq` removes all duplicates.
---
It only merges lines next to each other. On unsorted input, the same address can appear in the result hundreds of times. Sort first, or use `sort -u`.
:::

## JSON logs

Newer apps log one JSON object per line. Use `jq`:

```console
$ jq -r 'select(.level == "error") | .msg' app.log | sort | uniq -c | sort -rn | head -3
    412 payment timeout
     38 invalid coupon
      2 user not found
```

:::debate command line or log platform?
Tools such as Loki, Elasticsearch and Splunk search every server at once and keep history after a machine is gone. They also cost money and need looking after. Pipes work on any box, right now, with nothing installed.

With three servers, pipes are enough. With thirty, nobody wants to log in to each. Where do you think the line is, and what would you miss first?
:::

:::try Question your own machine
1. Failed logins by address (Ubuntu and Debian):
```
sudo journalctl -u ssh | grep 'Failed password' | grep -oE '[0-9]+(\.[0-9]+){3}' | sort | uniq -c | sort -rn | head
```
2. The biggest things in `/var`: `sudo du -xh /var | sort -rh | head`
3. Explain each part of both commands aloud. Use `man` for any flag you do not know.
:::

:::quiz
? Why does sort come before uniq -c?
- uniq needs numbers
+ uniq only merges lines that are next to each other
- It makes output prettier
> Without sorting, each separated group is counted on its own.
? In the log format above, what does awk '$9 == 404 {print $7}' print?
+ The path of every request that got a 404
- The number of 404s
- Line 404
> The condition filters, then the block runs for each matching line.
? Errors per minute go 0, 0, 0, 214, 230. What does that shape suggest?
- A slow leak
+ One event, such as a deploy or a failed dependency
- Normal daily traffic
> Steps come from events. Ramps come from things filling up.
:::

