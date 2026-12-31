:::predict
A pod shows `CrashLoopBackOff`. Is that the problem?
---
No, it is Kubernetes describing its own behaviour: the container keeps ending, so it waits longer before each restart. The problem is in the logs of the container that *died*. `kubectl logs POD --previous` shows them.
:::

## Start here

```bash
kubectl get pods -o wide
kubectl describe pod web-7c9f     # read the Events at the bottom
kubectl logs web-7c9f --previous  # the last container that died
kubectl get events --sort-by=.lastTimestamp
```

| Status | Means | Check |
|---|---|---|
| `Pending` | no node can take it | events: not enough CPU or memory, or no matching node |
| `ImagePullBackOff` | cannot get the image | name, tag, registry login |
| `CreateContainerConfigError` | settings missing | does the ConfigMap or Secret exist? |
| `CrashLoopBackOff` | the program keeps ending | `logs --previous`, exit code |
| `OOMKilled` (exit 137) | over its memory limit | raise the limit, or find the leak |
| `Running` but `0/1` ready | the readiness probe fails | call the probe address yourself |

## Requests and limits

```yaml
resources:
  requests: { cpu: 250m, memory: 256Mi }
  limits:   { memory: 512Mi }
```

A **request** is what the scheduler reserves. A **limit** is where the container is stopped. Go over the memory limit and it is killed. Go over a CPU limit and it is slowed down.

The scheduler counts requests, not real use. A node can be "full" at 10% CPU because every pod asked for too much, and that is where a lot of cloud money goes.

## Probes

- **Readiness:** can this pod take traffic now? If it fails, the pod leaves the service. It is not restarted.
- **Liveness:** is it stuck for good? If it fails, the container is restarted.
- **Startup:** has it finished starting? The other two wait for it.

```yaml
startupProbe:
  httpGet: { path: /healthz, port: 8080 }
  periodSeconds: 5
  failureThreshold: 30       # up to 150 s to start
readinessProbe:
  httpGet: { path: /ready, port: 8080 }
  periodSeconds: 5
livenessProbe:
  httpGet: { path: /healthz, port: 8080 }
  periodSeconds: 10
  failureThreshold: 6
```

:::myth
The liveness probe should check that the database is reachable.
---
Then a short database problem restarts every pod, and all of them reconnect at once while the database is struggling. Liveness should check only the process itself. If you are not sure you need one, leave it out.
:::

## Rolling out

A deployment replaces pods a few at a time and waits for each new one to be ready.

```bash
kubectl set image deployment/web web=registry.example/shop:91d4e07
kubectl rollout status deployment/web --timeout=3m
kubectl rollout undo deployment/web
```

If the new version never becomes ready, the rollout stops and the old pods continue. That only works if the readiness probe is honest. Without one, a broken version counts as ready the moment it starts, and replaces everything.

When a pod stops, two things happen at the same time: it gets SIGTERM, and it is taken out of the service. A few requests may still arrive in between. A short pause before shutdown, such as `preStop` with `sleep 5`, avoids those errors.

A **PodDisruptionBudget** says how many pods must stay up while nodes are drained for maintenance. Without it, an upgrade may move all your copies at once.

:::debate CPU limits?
**Set them:** one greedy app cannot slow others, and performance is the same on quiet and busy days.

**Leave them out:** CPU requests already guarantee each pod its share under pressure. A limit slows an app even when the node is idle, which shows up as strange latency.

Many experienced teams set CPU requests only, and both for memory. If you share a cluster with strangers, you may choose otherwise.
:::

:::try Break five pods
Use the `kind` cluster from the last lesson. For each one, read the status and the events before you fix it.

1. An image tag that does not exist.
2. `memory: 10Mi` as the limit for something real.
3. A request for `cpu: "100"`.
4. A readiness probe on the wrong port. Does the service send traffic?
5. A command that exits: `command: ["false"]`. How do the pauses between restarts grow?
:::

:::quiz
? A pod is Running and never restarts, but gets no traffic. Which probe failed?
+ Readiness
- Liveness
- Startup
- None, or the pod would not be Running
> A failing liveness or startup probe would restart the container.
? Exit code 137 with reason OOMKilled. What happened?
- The app hit a bug and ended itself with that code
+ The container passed its memory limit
- The CPU limit was passed for too long
> 137 is 128 plus 9, and 9 is SIGKILL. Passing a CPU limit only slows the container.
? Nodes are at 12% CPU, but new pods stay Pending for "Insufficient cpu". Why?
- The limits of the existing pods add up to more than the nodes have
+ Existing pods have reserved nearly all of it through requests
- The scheduler is waiting for newer CPU measurements
> The scheduler works with reservations. Lower the requests to match real use.
? The pod `web-7c9f` has one container and is in `CrashLoopBackOff`. Write the command that shows the logs of the last run that died.
= kubectl logs web-7c9f --previous
= kubectl logs web-7c9f -p
= kubectl logs --previous web-7c9f
= kubectl logs -p web-7c9f
= kubectl logs pod/web-7c9f --previous
= kubectl logs pod/web-7c9f -p
= kubectl logs --previous pod/web-7c9f
= kubectl logs -p pod/web-7c9f
> Without `--previous` you see the current run, which may have just started and logged nothing yet.
? You roll out a version that starts but cannot answer any request. What happens to your users with no readiness probe, and with an honest one?
~ Without a probe, each new pod counts as ready the moment it starts, so the rollout replaces all the working pods and the site goes down. With one, the new pods never become ready, the rollout stops, and the old pods keep serving.
> Key points: a rollout waits for ready, and only the probe can tell it what ready means.
:::

