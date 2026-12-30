:::predict
You create a server with Terraform. A colleague changes its size in the web console. The next day you run `terraform plan` without touching any code. What does it show?
---
It offers to change the size **back**. Terraform compares your files with what really exists, and the files win. This is useful if the change was a mistake, and an outage if it was an emergency fix nobody wrote down.
:::

## Describe, plan, apply

```hcl
terraform {
  required_providers {
    aws = { source = "hashicorp/aws", version = "~> 6.0" }
  }
}

variable "environment" { type = string }

resource "aws_s3_bucket" "uploads" {
  bucket = "shop-uploads-${var.environment}"
}

resource "aws_s3_bucket_versioning" "uploads" {
  bucket = aws_s3_bucket.uploads.id
  versioning_configuration { status = "Enabled" }
}
```

The second block mentions the first, so Terraform knows the order. The work goes like this:

```console
$ terraform init
$ terraform plan -out tfplan
Plan: 2 to add, 0 to change, 0 to destroy.
$ terraform apply tfplan
```

**Read the last line every time.** `0 to destroy` is what you want to see. `-/+` means *replace*: delete and create again. For a web server that is fine. For a database, it means losing the data. Protect those:

```hcl
lifecycle { prevent_destroy = true }
```

## State

Terraform keeps a **state file** that connects each block to a real resource. Look after it:

- **Store it remotely**, in a bucket with versioning, not on a laptop.
- **Lock it**, so two people cannot apply at once.
- **Treat it as secret.** It can hold passwords in plain text.
- **Do not edit it by hand.** Use a `moved` block to rename, and `import` to adopt something that already exists.

If you rename a resource in code without a `moved` block, Terraform sees one thing gone and one thing new, and offers to delete your real one.

:::myth
Infrastructure as code means our setup is documented and reproducible.
---
Only the parts that are in the code, and only if you have tried it. Most setups have a certificate, a DNS record or a permission somebody made by hand. Build a second copy from nothing once. The list of what is missing will surprise you.
:::

## Keep changes small

Split state by how often things change and how much damage they can do: network, databases, applications. One huge state is slow, and every mistake can reach everything.

In a team, no one applies from a laptop. A pull request runs `plan` and posts the result, someone reviews it, and the pipeline applies it after merging. Run `plan` every night too. Any difference is drift.

:::debate modules: how early?
A module is a reusable group of resources. Some people write one from the start. Others say to copy twice and only then look for the pattern, because an early guess ends up with 40 options and nobody dares to change it.

Copying is cheap and wrong abstractions are expensive. On the other hand, ten copies of a security setting is ten places to forget. Where have you seen each go wrong?
:::

:::try Practise with no cloud account
1. Install Terraform or OpenTofu (an open fork with the same commands) and Docker.
2. Use the `kreuzwerker/docker` provider to create an image and an Nginx container on port 8080.
3. `terraform apply`, then open `localhost:8080`.
4. Delete the container with `docker rm -f`. Run `plan`. What does it offer?
5. Rename the resource in code and run `plan`. Add a `moved` block and run it again.
6. `terraform destroy`.
:::

:::quiz
? The plan shows -/+ next to your production database. What now?
- Apply. It changes the database in place, after a restart
+ Stop. That deletes the database and creates an empty one
- Apply. Terraform moves the data to the new one first
> Find which setting forces the replacement, marked in the plan as "forces replacement".
? Why keep state in a remote place with locking?
+ The team shares one truth, and two applies cannot run at once
- Nobody can then change the resources by hand in the console
- The passwords in it are then removed
> Two simultaneous applies can corrupt state or create duplicates. The state is still secret, wherever it is.
? Someone fixed production by hand during an outage. What do you do afterwards?
- Run apply, so that Terraform copies the fix into your code
+ Put the change in the code, then check that plan shows no differences
- Take the resource out of the state, so that Terraform cannot undo the fix
> Otherwise the next apply undoes the fix.
? You rename a resource in your code. Which kind of block tells Terraform that it is still the same resource, so that it does not delete the real one?
= moved
= moved block
= a moved block
= the moved block
= moved {}
= moved { }
> It holds the old and the new address. Afterwards, `plan` should show nothing to destroy.
? In a team, how should a change to the infrastructure travel from an idea to production? Say what protects you at each step.
~ Someone opens a pull request, and the pipeline runs `plan` and posts the result. A colleague reviews it and looks for anything destroyed or replaced. After merging, the pipeline applies it, so nobody applies from a laptop.
> Key points: the plan is visible, a second person reads it, and there is only one way in.
:::

