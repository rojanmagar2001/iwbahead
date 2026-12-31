:::predict
You type an address and press Enter. How many separate network conversations happen before the first byte of the page arrives?
---
Usually three: a DNS lookup, a TCP handshake and a TLS handshake. Then comes the request itself. With a server 100 ms away, that is around 300 to 400 ms before anything appears, however fast the server is. Step through it below.
:::

:::widget journey

## A request and a response

```console
$ curl -sv https://example.com/ -o /dev/null 2>&1 | grep -E '^[<>]'
> GET / HTTP/2
> Host: example.com
> User-Agent: curl/8.5.0
< HTTP/2 200
< content-type: text/html
< cache-control: max-age=86000
```

A request has a **method** (GET reads, POST creates, PUT replaces, DELETE removes), a path and headers. A response has a **status code**, headers and a body. HTTP remembers nothing between requests, so logins work by sending a cookie or token each time.

## Status codes

| Code | Meaning | Look at |
|---|---|---|
| 301 / 302 | Moved for good / for now | browsers store a 301, so be sure |
| 401 / 403 | Who are you? / You may not | login, then permissions |
| 404 | No such page | the path, or the proxy's routing |
| 429 | Too many requests | rate limits |
| 500 | The app failed | the app's log |
| 502 | The proxy got a bad answer or none | is the app running? right port? |
| 503 | Not available now | overloaded, or no healthy servers |
| 504 | The proxy waited too long | what is the app waiting for? |

4xx means the client should change something. 5xx means you should.

## What TLS gives you

TLS does three things: it **encrypts** the traffic, it **detects changes** to it, and it **proves the server's name**.

The proof works by a chain. A certificate says "this key belongs to shop.example" and is signed by a certificate authority. That authority is signed by a root that ships with your system. To be accepted, a certificate must match the name, be within its dates, and link to a trusted root.

```bash
# See the certificate a server really sends
openssl s_client -connect example.com:443 -servername example.com </dev/null 2>/dev/null \
  | openssl x509 -noout -subject -issuer -dates -ext subjectAltName
```

:::myth
The site works in my browser, so the certificate is set up correctly.
---
Browsers can fetch or remember a missing intermediate certificate. `curl`, phones and other servers often cannot, and fail. Install the full chain, and test with `openssl` or `curl` from a clean machine.
:::

## Measure where time goes

```bash
curl -so /dev/null -w 'dns %{time_namelookup}\ntcp %{time_connect}\ntls %{time_appconnect}\nfirst byte %{time_starttransfer}\ntotal %{time_total}\n' https://example.com/
```

Each number counts from the start. A large gap between `tls` and `first byte` is the server thinking. A large gap before `tcp` is the network or DNS.

:::try Read three sites
1. Run the timing command against a site near you and one on another continent. Which numbers change?
2. Run `curl -sI http://github.com` and explain the status code and the `location` header.
3. Find a site's certificate expiry with the `openssl` command. How long is it valid for?
:::

:::quiz
? Nginx returns 502. The app is stopped. If you start it but it is very slow, what might you see instead?
- 404
+ 504
- 429
> 502 is no usable answer. 504 is no answer in time.
? curl says "unable to get local issuer certificate" but browsers are happy. Cause?
- The certificate has expired, and browsers allow a few extra days
+ The server does not send the intermediate certificate
- The certificate is for another name, and only curl checks that
> Browsers can fetch or remember the missing certificate. Configure the full chain file on the server.
? What is the difference between 401 and 403?
+ 401: not identified. 403: identified, not allowed
- 401: identified, not allowed. 403: not identified
- 401: blocked by the proxy. 403: blocked by the app
> Logging in can fix a 401. It will not fix a 403.
? A client sends requests too fast, and the server turns it away for that reason. Which status code should it get?
= 429
= http 429
= 429 too many requests
> 429 starts with 4, so the client should change something: slow down, then try again later.
? The `curl` timing command prints dns 0.01, tcp 0.03, tls 0.07, first byte 2.40, total 2.45. Where did the time go, and what do you look at next?
~ The numbers count from the start, so DNS, TCP and TLS were done after 0.07 seconds. The server then took about 2.3 seconds to produce the first byte. Look at the app and what it waits for, such as the database, and not at the network.
> The gap between two numbers is what matters. The gap from tls to first byte is mostly the server thinking.
:::
