---
kind: tradeoff
title: The backfill is a job, not a migration
line: One option set aside, so the figure faces it with no lenses.
---

```yaml compare
options:
  - name: A job
    chosen: true
  - name: A migration
    fails: Resumable
    because: A migration that stops half way leaves the schema version behind the data.
aspects:
  - name: Resumable
    cells:
      - { verdict: "yes", mark: "yes", explanation: "`Resumable` keeps its cursor" }
      - { verdict: "no", mark: "no", explanation: "starts again from the first row" }
  - name: Runs on deploy
    cells:
      - { verdict: "no", explanation: "run by hand once" }
      - { verdict: "yes", explanation: "with every deploy that has not run it" }
cost: Someone has to remember to run it.
```
