:::predict
Team A releases once a month, with 200 changes at a time. Team B releases ten times a day, with one or two. Whose releases break production more?
---
Per release, team A's, and theirs are harder to fix, because any of 200 changes could be the cause. Years of DORA surveys found that teams who release more often also tend to fail less and recover faster. Small changes are easier to check, and easier to undo.
:::

## The path to production

**Continuous integration** means everyone merges small changes often, and a machine builds and tests each one. **Continuous delivery** means each result could be released at any time. **Continuous deployment** means it is, automatically.

```yaml
# .github/workflows/deploy.yml
name: deploy
on:
  push:
    branches: [main]
permissions:
  contents: read
  packages: write
concurrency: production        # one deploy at a time
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: make test
  release:
    needs: test
    runs-on: ubuntu-latest
    environment: production    # can require a person's approval
    env:
      IMAGE: ghcr.io/${{ github.repository }}:${{ github.sha }}
    steps:
      - uses: actions/checkout@v4
      - run: echo "${{ secrets.GITHUB_TOKEN }}" | docker login ghcr.io -u ${{ github.actor }} --password-stdin
      - run: docker build -t "$IMAGE" . && docker push "$IMAGE"
      - run: ./deploy.sh "$IMAGE"
```

Three rules hold for any tool:

1. **Build once.** The image you tested is the image you release. Only settings differ between environments.
2. **Quick checks first.** If a pipeline takes 40 minutes, people collect changes and go around it.
3. **The pipeline is the only way in.** If people also deploy by hand, you no longer know what is running.

## Ways to release

| Method | How | Good | Cost |
|---|---|---|---|
| Rolling | replace a few servers at a time | simple | two versions run side by side |
| Blue-green | build a second set, then switch | instant way back | double the machines for a while |
| Canary | 1%, then 10%, then all | few people see a fault | needs good measurements |
| Feature flag | ship it off, switch on later | release and deploy are separate | old flags pile up |

## Databases make it harder

Code goes back in seconds. A dropped column does not. During a rolling release, old and new code share one database, so each change must suit both. To rename a column, **expand, then contract**:

1. Add the new column.
2. Release code that writes both and reads the old one.
3. Copy the old data across.
4. Release code that uses only the new one.
5. Days later, drop the old column.

:::myth
We can always roll back.
---
Only if you have tried, and only if the previous version still works with today's database and messages. Practise it on a calm day. For some faults, a small fix forward is safer. Decide which it is in the first few minutes, not after an hour of debugging.
:::

## Guard the pipeline

Your pipeline can change production, so whoever controls it does too. Give it short-lived credentials (GitHub Actions supports OpenID Connect for this) and pin third-party actions to a full commit hash. Never run untrusted pull requests with access to secrets.

:::try Build the whole path
1. Make a repository with a tiny app and one test.
2. Add a workflow that runs the test on each pull request. Break the test and watch it block.
3. On merge, build an image tagged with the commit.
4. Deploy it to your lab machine, then call `/health` and fail the job if the answer is not 200.
5. Roll back to the previous tag. Time it.
:::

:::quiz
? Why build the image only once?
- A registry keeps only one image for each commit
+ What reaches production is exactly what you tested
- Each environment then needs its own Dockerfile
> A second build may pick up a different dependency.
? During a rolling release, a migration drops a column the old code reads. Result?
+ Servers still on the old version fail
- Nothing fails, because the new code no longer reads the column
- The database keeps the column until the old code has stopped
> Remove a column only when no running version uses it.
? Which release method shows a fault to the fewest people?
- Rolling
- Blue-green
+ Canary
> 1% of visitors meet it first, if your measurements are good enough to notice.
? Every change that passes the tests goes to production by itself, with nobody pressing a button. What is this practice called, in two words?
= continuous deployment
> In continuous *delivery*, each result could be released at any time, but a person may still decide when.
? You must rename a database column while old and new code run side by side. Describe the steps and why one step is not enough.
~ Expand, then contract. Add the new column, write to both, copy the old data across, then release code that uses only the new one. Drop the old column days later, because a direct rename breaks whichever version expects the other name.
> Key points: every change must suit both running versions, and the drop comes last.
:::

