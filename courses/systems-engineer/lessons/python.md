:::predict
This call has no timeout: `requests.get("https://api.example.com")`. The other server accepts the connection and then never answers. What does your script do?
---
It waits, possibly forever. The `requests` library sets no timeout by default. If a cron job starts one each minute, by morning you have hundreds of stuck processes. Always set a timeout on anything that crosses a network.
:::

## When to reach for it

Bash joins programs. Python handles data. Switch when you parse JSON, call an API, keep records, or want tests. It is already installed on most Linux servers.

## An example worth stealing

This checks a list of sites and exits with an error if any is unhealthy. It uses only the standard library, so you can copy it to any server.

```py
#!/usr/bin/env python3
"""Check that each URL answers. Usage: check.py URL [URL ...]"""
import random
import sys
import time
import urllib.error
import urllib.request

def fetch(url, tries=3, timeout=5):
    for attempt in range(1, tries + 1):
        try:
            with urllib.request.urlopen(url, timeout=timeout) as r:
                return r.status
        except urllib.error.HTTPError as e:
            if e.code < 500:
                return e.code          # our fault, so retrying will not help
            error = e
        except OSError as e:           # DNS, refused, timeout
            error = e
        if attempt < tries:
            time.sleep(2 ** attempt * random.uniform(0.5, 1.0))
    raise RuntimeError(f"{url}: {error}")

def main(urls):
    failed = 0
    for url in urls:
        try:
            status = fetch(url)
            ok = status < 400
            print(f"{'ok  ' if ok else 'FAIL'} {status} {url}")
        except RuntimeError as e:
            ok = False
            print(f"FAIL {e}", file=sys.stderr)
        failed += not ok
    return 1 if failed else 0

if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    sys.exit(main(sys.argv[1:]))
```

## What makes it fit for operations

- **Timeouts** on every call.
- **Retries that wait longer each time**, so a struggling server gets room to recover.
- **Jitter**, the random part. Without it, a thousand clients that failed together retry together, and knock the server over again.
- **No retry on 4xx.** A wrong password will not become right.
- **An exit code**, so cron, systemd or a pipeline knows it failed.

:::myth
Retries make a system more reliable.
---
They hide short failures and make long ones worse. If three layers each try three times, one click becomes 27 requests to a database that is already drowning. Retry in one layer, with a limit. Only retry what is safe to repeat, because "charge this card" may have worked before the connection dropped.
:::

## Running other programs

```py
import subprocess

result = subprocess.run(
    ["df", "--output=pcent", "/"],     # a list, not one string
    capture_output=True, text=True, check=True, timeout=10,
)
percent = int(result.stdout.splitlines()[1].strip(" %"))
```

Pass a list. With `shell=True` and text from a user, a file named `x; rm -rf ~` becomes a command. `check=True` raises an error when the program fails.

## Keep dependencies apart

The system's own tools use the system's Python. Installing packages into it can break them, and newer distributions refuse. Give each project its own environment:

```bash
python3 -m venv .venv
. .venv/bin/activate
pip install requests
pip freeze > requirements.txt
```

:::try Extend the checker
1. Run it against two real sites and one made-up name.
2. Print how long each request took. (`time.monotonic()` before and after.)
3. Read the URLs from a JSON file with `json.load`.
4. Run it from a systemd timer after the [Schedules](lesson:schedules) lesson.
:::

:::quiz
? Why add random jitter to retry delays?
- So each client stays below the rate limit of the server
+ So clients that failed together do not all return at the same moment
- So the total waiting time is shorter for most of the clients
> Synchronised retries arrive as a wave and can take down a recovering server.
? Which failure should you retry?
- 401, since the server may accept the same password next time
- 404, since the page may be found on a second try
+ 503, since the server may recover soon
> 503 is often temporary. The other two will fail the same way every time.
? Why pass a list to subprocess.run?
+ Arguments go straight to the program, with no shell to misread them
- The shell gets each argument with the right quotes already added
- Python can then run several commands one after the other
> No shell means no quoting problems and no command injection.
? Each of four layers tries its call to the next one 2 times. The last layer calls a database that is down. At most, how many requests does one click send to the database?
= 16
= 16 requests
= sixteen
> 2 x 2 x 2 x 2 is 16. Retries multiply across layers, so retry in one layer, with a limit.
? A script calls `requests.get(url)` and cron starts it every minute. The API stops answering, but still accepts connections. What happens, and what would you change?
~ requests has no timeout by default, so each run waits, possibly forever, and stuck processes pile up. Set a timeout. Retry only a few times, with growing random delays, and exit with a non-zero code so that something notices the failure.
> A timeout turns a silent hang into an error you can handle. The exit code passes that error on.
:::
