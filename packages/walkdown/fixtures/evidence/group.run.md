---
title: Run together, every result kept
line: Every result is collected before an error is raised again, so the audit is whole.
code: ["packages/walkdown/src/cli/check.ts:1-12"]
---

The tasks run at once, and an error waits until every result is in:

```ts
const results = await Promise.allSettled(tasks.map(run))
const failed = results.find((r) => r.status === 'rejected')
```

So a failed judgment still leaves the others in the audit:

```pseudo
parallel
  each task in tasks
    record(run(task))
    when: error
      keep {the error, to raise once every task is done}
```
