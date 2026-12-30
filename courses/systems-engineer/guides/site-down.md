Work from the outside in. Each step either finds the problem or clears a layer. Write down the time and the result as you go.

## 0. Before you touch anything

- Is it down for everyone? Try your phone without Wi-Fi.
- What changed in the last hour? If someone deployed, **roll back now** and look for the cause later.
- Tell people you are on it.

## 1. DNS

```bash
dig +short shop.example
dig +short @1.1.1.1 shop.example
```

| Result | Go to |
|---|---|
| The right address | step 2 |
| Nothing, or `NXDOMAIN` | Did the domain expire? `whois shop.example`. Was the record deleted? |
| The wrong address | Fix the record. See [DNS](lesson:dns) |

## 2. Network and port

```bash
nc -vz -w 5 shop.example 443
```

| Result | Means |
|---|---|
| `succeeded` | step 3 |
| `refused` | The machine is up and nothing is listening. Go to step 5 |
| `timed out` | Firewall, or the machine is off. Check the provider's console and status page |

## 3. TLS

```bash
curl -vI https://shop.example 2>&1 | grep -iE 'expire|issuer|error|problem'
```

If it expired: `sudo certbot renew && sudo systemctl reload nginx`. Then find out why it did not renew.

## 4. The answer

```bash
curl -sS -o /dev/null -w '%{http_code} in %{time_total}s\n' https://shop.example/
```

| Code | Look at |
|---|---|
| 200, but slow | step 7 |
| 403, 404 | proxy settings, permissions |
| 500 | the app's log |
| 502, 503 | is the app running? step 5 |
| 504 | the app is waiting for something, step 7 |

## 5. On the server

```bash
systemctl --failed
systemctl status nginx shop
sudo ss -tlnp
sudo tail -20 /var/log/nginx/error.log
journalctl -u shop -n 50 --no-pager
```

Test the app without the proxy: `curl -i localhost:8080/health`. If this works, the fault is between the two.

## 6. Resources

```bash
df -h; df -i
free -h
journalctl -k --since "-2h" | grep -iE 'out of memory|I/O error'
```

Full disk? Go to [The disk is full](guide:disk-full).

## 7. What is it waiting for?

- **Database:** can you connect? Are there long transactions? See [Databases](lesson:databases)
- **Another service:** call it by hand, with a time limit: `curl -m 5 ...`
- **Traffic:** is it ten times the usual? From one address?

```bash
sudo tail -10000 /var/log/nginx/access.log | awk '{print $1}' | sort | uniq -c | sort -rn | head
```

## Afterwards

1. Check from outside that it works, for ten minutes.
2. Tell people it is over.
3. Save logs before they rotate.
4. Write the [postmortem](guide:postmortem) while you remember.

