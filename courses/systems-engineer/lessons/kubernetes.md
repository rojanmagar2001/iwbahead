:::predict
You tell Kubernetes to run four copies of an app. You delete one by hand. What happens, and why?
---
A new one appears within seconds. You asked for a *state*, "four copies exist", and a controller compares that wish with reality again and again. You changed reality, so it changed it back. To have three, change the wish.
:::

:::widget kube

Watch the log as you kill pods. Every line comes from the same loop: look, compare, act.

## The parts

- The **API server** is the front door. Everything goes through it, including the other parts.
- **etcd** stores the desired and the observed state.
- The **scheduler** chooses a node for each new pod.
- **Controllers** run the loops: one for deployments, one for nodes, and so on.
- On each node, the **kubelet** starts containers and reports back.

If the control plane stops, running apps keep running. Until it is back, you cannot change anything, and lost pods are not replaced.

## The objects you meet first

| Object | Says |
|---|---|
| Pod | run these containers together, with one IP address |
| Deployment | keep this many identical pods, and update them gradually |
| Service | one stable name and address for a changing set of pods |
| Ingress or Gateway | send this host name and path to that service |
| ConfigMap, Secret | settings, kept apart from the image |
| StatefulSet | pods with a fixed name and their own disk |

You rarely create a pod yourself. A deployment makes a *ReplicaSet*, which makes the pods.

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: web
spec:
  replicas: 4
  selector:
    matchLabels: { app: web }
  template:
    metadata:
      labels: { app: web }
    spec:
      containers:
        - name: web
          image: registry.example/shop:3f9c2ab
          ports: [{ containerPort: 8080 }]
---
apiVersion: v1
kind: Service
metadata:
  name: web
spec:
  selector: { app: web }
  ports: [{ port: 80, targetPort: 8080 }]
```

**Labels** hold it together. The service sends traffic to any ready pod with `app: web`. One typing error in a label gives you a service with nothing behind it, and no error message. `kubectl get endpointslices -l kubernetes.io/service-name=web` shows who is behind it.

:::myth
Kubernetes Secrets are encrypted.
---
They are only encoded in base64, which anyone can reverse. By default they sit unencrypted in etcd. Turn on encryption at rest, limit who may read them, or keep them in an external store.
:::

:::debate do you need it?
**Yes, if** you run many services, several teams deploy each day, and you want one way to do it everywhere.

**No, if** you have a few apps and a small team. A virtual machine with systemd, or a managed container service, does the job with far less to learn and patch. A cluster is itself a system that breaks and needs an upgrade several times a year.

Who would fix your cluster on a Sunday? If you have no answer, wait.
:::

:::try Run a real cluster on your laptop
1. Install [kind](https://kind.sigs.k8s.io/) and `kubectl`, then `kind create cluster`
2. `kubectl create deployment web --image=nginx --replicas=3`
3. `kubectl get pods -w` in one window. In another, delete a pod.
4. `kubectl scale deployment web --replicas=5`
5. `kubectl expose deployment web --port=80`, then `kubectl port-forward svc/web 8080:80` and open `localhost:8080`.
6. Read `kubectl describe deployment web` from top to bottom. Which parts are the wish, and which are the state?
:::

:::quiz
? You kubectl delete a pod owned by a deployment. Result?
- One pod fewer, until you scale the deployment
+ A new pod is created to replace it
- The same pod starts again under its old name
> Change replicas if you want fewer. The new pod gets a new name.
? A service returns nothing, although the pods run fine. First suspicion?
+ The service's selector does not match the pods' labels, or the pods are not ready
- The service was created before the pods, so it does not know their addresses
- The service and the deployment have different names, so Kubernetes does not connect them
> No matching ready pods means no endpoints, and no warning. Names and order do not matter.
? The control plane goes down for ten minutes. Your apps:
- Stop, because the nodes get no more instructions
+ Keep running, but lost pods are not replaced
- Keep running, and move if their node fails
> Kubelets keep running what they already have, and can restart a container that crashes. New pods and changes have to wait.
? Write the `kubectl` command that changes the deployment `web` to 5 copies, without editing a file.
= kubectl scale deployment web --replicas=5
= kubectl scale deployment/web --replicas=5
= kubectl scale deploy web --replicas=5
= kubectl scale deploy/web --replicas=5
= kubectl scale deployment web --replicas 5
= kubectl scale deployment/web --replicas 5
= kubectl scale deploy web --replicas 5
= kubectl scale deploy/web --replicas 5
= kubectl scale --replicas=5 deployment web
= kubectl scale --replicas=5 deployment/web
= kubectl scale --replicas=5 deploy web
= kubectl scale --replicas=5 deploy/web
= kubectl scale --replicas 5 deployment web
= kubectl scale --replicas 5 deployment/web
= kubectl scale --replicas 5 deploy web
= kubectl scale --replicas 5 deploy/web
= kubectl scale deployments/web --replicas=5
= kubectl scale deployments web --replicas=5
> You change the wish. The controllers then create or remove pods until reality matches.
? A node that runs two of your four pods loses power. Explain how you get back to four, and which parts of Kubernetes do the work.
~ The node stops reporting, and after a few minutes its pods count as lost. A controller compares "four wanted" with "two running" and creates two new pods. The scheduler picks healthy nodes for them, and the kubelets there start the containers.
> Key points: a loop compares the wish with reality, controllers create, the scheduler places, the kubelet starts.
:::

