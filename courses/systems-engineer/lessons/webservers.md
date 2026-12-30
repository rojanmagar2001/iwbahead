:::predict
Your app already listens on port 8080. Why put Nginx in front of it?
---
Nginx handles TLS, serves static files quickly, buffers slow clients so your app does not wait on them, compresses responses, and can split traffic over several copies. Your app can then do one thing, and does not need root to use port 443.
:::

## One request, two servers

A **web server** answers requests with files. A **reverse proxy** passes them to another program and returns the answer. Nginx, Apache, Caddy and HAProxy can all do this.

```
server {
    listen 443 ssl;
    http2 on;
    server_name shop.example;

    ssl_certificate     /etc/letsencrypt/live/shop.example/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/shop.example/privkey.pem;

    location /static/ {
        root /srv/shop;
        expires 7d;
    }

    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_set_header Host              $host;
        proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 30s;
    }
}

server {
    listen 80;
    server_name shop.example;
    return 301 https://$host$request_uri;
}
```

Always test, then reload: `sudo nginx -t && sudo systemctl reload nginx`. A reload starts new workers with the new settings and lets the old ones finish. No visitor notices. A restart drops them.

## Lost in translation

To your app, every request now comes from `127.0.0.1` over plain HTTP. The `X-Forwarded-*` headers carry what was lost. If the app ignores them, you see odd results: logs full of one address, or a redirect loop because the app keeps sending people to HTTPS that they already use.

Anyone can send an `X-Forwarded-For` header, so trust it only when it comes from your own proxy.

## Who said that?

An error can come from the proxy or from the app. Find out which before you read any logs.

| Proxy says | In `/var/log/nginx/error.log` | Cause |
|---|---|---|
| 502 | `connect() failed (111: Connection refused)` | app stopped, or wrong port |
| 502 | `upstream prematurely closed connection` | app crashed mid-request |
| 504 | `upstream timed out` | app too slow |
| 413 | `client intended to send too large body` | raise `client_max_body_size` |
| 403 | `Permission denied` | file or folder permissions |

Then test each part alone:

```bash
curl -i http://127.0.0.1:8080/health               # the app, directly
curl -ik https://127.0.0.1/ -H 'Host: shop.example' # through the proxy
```

:::myth
To fix 504 errors, raise the timeout.
---
That makes visitors wait longer for the same failure, and each waiting request holds a connection. Find out what the app is waiting for. Raise the timeout only for work that is supposed to be slow, and move that to a [queue](lesson:caching) if you can.
:::

:::try Put a proxy in front of something
1. Start a small app: `python3 -m http.server 8080`
2. Install Nginx and add a `server` block on port 80 that proxies to it.
3. Stop the Python server, reload the page and find the 502 in the error log.
4. Add `add_header X-Served-By nginx always;` and check it with `curl -I`.
5. Make a typo in the config and run `nginx -t`. Now you know what it protects you from.
:::

:::quiz
? The error log says "connect() failed (111: Connection refused) while connecting to upstream". So:
- The app is running, but takes too long to answer
+ Nothing is listening at the address in proxy_pass
- Nginx turned the visitor away because of a firewall rule
> Check that the app runs, and on which port: ss -tlnp.
? Why reload and not restart?
+ The old workers finish the connections that are already open
- A restart keeps the old settings until the machine reboots
- A reload repairs small mistakes in the config
> Also, a restart with a broken config leaves you with no server at all. Run nginx -t first in both cases.
? Your app logs show every visitor as 127.0.0.1. Fix?
- Make Nginx listen on the public address and not on 127.0.0.1
+ Send X-Forwarded-For and have the app trust it from the proxy
- Send the Host header, so that the app learns which address the visitor has
> The proxy is the one connecting. The header carries the original address.
? The app is running, but does not answer before `proxy_read_timeout` ends. Which HTTP status code does Nginx send the visitor?
= 504
= 504 gateway timeout
= 504 gateway time-out
= http 504
> 504 means the app was too slow. 502 means Nginx got no usable answer, usually because the app is stopped or crashed.
? Your app sends every plain HTTP request to HTTPS. You put it behind Nginx, which handles TLS, and browsers now report too many redirects. Explain the loop and the fix.
~ Nginx decrypts the request and passes it on as plain HTTP, so the app thinks the visitor used HTTP and redirects them again, forever. Send `X-Forwarded-Proto` from Nginx, and have the app trust that header when it comes from the proxy.
> Key points: TLS ends at the proxy, and a header has to carry what was lost.
:::

