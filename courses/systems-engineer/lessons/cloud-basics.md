:::predict
Your app runs on two virtual machines in the same availability zone. The provider says it has 99.99% availability for its region. Are you protected if a data centre loses power?
---
No. A zone is one failure area, and both machines are in it. The figure applies to designs spread over several zones. Resilience is something you build with the pieces. You do not get it by renting them.
:::

## The pieces

Every large provider sells the same ideas with different names.

| Need | AWS | Azure | Google Cloud |
|---|---|---|---|
| Virtual machine | EC2 | Virtual Machines | Compute Engine |
| Private network | VPC | Virtual Network | VPC |
| File objects | S3 | Blob Storage | Cloud Storage |
| Managed SQL | RDS | Azure SQL | Cloud SQL |
| Functions | Lambda | Functions | Cloud Run functions |
| Permissions | IAM | Entra ID, RBAC | IAM |

Learn one well. The second takes weeks, not months.

## Where things run

A **region** is a place, such as Frankfurt. It holds several **zones**, which are separate buildings with their own power, close enough for quick connections (around a millisecond or two). Spread over zones to survive a building. Spread over regions to survive a disaster or to be near distant users, and expect that to be much harder, because data takes tens of milliseconds to travel.

## A network that makes sense

```
VPC 10.50.0.0/16
  zone a   public  10.50.100.0/24   load balancer, NAT gateway
           private 10.50.0.0/22     app servers, database
  zone b   public  10.50.101.0/24   load balancer, NAT gateway
           private 10.50.4.0/22     app servers, standby database
```

A subnet is "public" only because its route table points to an internet gateway. Put the load balancer there and nothing else. Private machines reach out through NAT.

## Shared responsibility

The provider looks after buildings, hardware and the hypervisor. You look after your data, who has access, network rules, and patches on your virtual machines. Most cloud leaks are not break-ins at the provider. They are storage that was set to public, or a key that was left in code.

## Identity comes first

- Protect the root account with a hardware key or app, and then do not use it.
- Give people single sign-on and short sessions.
- Give **programs a role**, not a key. A virtual machine or pod with a role gets short-lived credentials by itself, so there is nothing to leak.
- Grant the few actions needed, on the few resources needed.

:::myth
Moving to the cloud saves money.
---
It can. A steady load moved as-is onto rented virtual machines often costs more than owned hardware. The saving comes from switching things off, scaling with demand, and hours your team does not spend on hardware. If you use none of that, you pay for flexibility you do not use.
:::

:::debate one provider or several?
**One:** you learn it deeply and can use its best services. **Several:** you can bargain, and survive one provider's failure. But you end up using only what they have in common, and twice the skills are needed.

Most companies are better off with one provider, several zones, and data stored in open formats so that leaving stays possible. Which risk is really larger for you: the provider failing, or your team spreading itself thin?
:::

:::try Start safely with a free account
1. Create an account and turn on two-factor login for the root user. Create a normal user for yourself.
2. **Before anything else**, set a budget alert at 5 dollars.
3. Start the smallest virtual machine in a private subnet. How do you log in without a public address? (Look up Session Manager on AWS, or IAP on Google Cloud.)
4. Create a storage bucket, upload a file, and confirm that a private browser window cannot open it.
5. Delete everything and check the bill the next day. Leftover disks, NAT gateways and public addresses are the usual surprises.
:::

:::quiz
? What makes a subnet public?
- A firewall rule that allows traffic from anywhere
+ A route to an internet gateway
- A NAT gateway for its machines
> The label is only for people. The route decides. NAT lets machines reach out, and nobody in.
? A program on a virtual machine needs to read a bucket. Best way?
- An access key in a file only the program can read
+ A role attached to the machine, with read access to the bucket
- A public bucket with a name that is hard to guess
> Role credentials are temporary and renewed automatically.
? Which is your job, on a rented virtual machine?
- Replacing disks that wear out in the host
- Patching the hypervisor
+ Patching the operating system
> The line moves with the service. With a managed database, the provider patches the system too.
? An app must keep running when one data centre building loses power. In at least how many availability zones of a region must it run?
= 2
= two
= 2 zones
= two zones
= at least 2
= at least two
= 2 availability zones
= two availability zones
> A zone is one failure area. Two machines in the same zone go down together. The machines that remain must also be able to carry the load.
? You put a web app with a load balancer, app servers and a database in the cloud. What goes in public subnets, what goes in private ones, and how do the private machines download updates?
~ Only the load balancer goes in the public subnets, next to the NAT gateway. The app servers and the database go in private subnets. They reach out through NAT, which lets nobody start a connection to them from the internet.
> Key points: expose only the front door, and use NAT for outgoing traffic.
:::

