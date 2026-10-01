---
title: The gate lets a finished step go on only when every check passes
line: One question, asked once the checks have run, and two ways out of it.
claims: [gate.checks]
---

```yaml walkthrough
# A decision the reader walks one step at a time: which way it goes, and why. For a thing
# moving through the system, in what order, draw a flow. A step with no option out is an
# outcome; a step with several needs a `label` on each.
steps:
  - gate.checks
  - { label: every check passed? }
  - { label: advance }
  - { label: send back }
hops:
  - from: gate.checks
    to: every check passed?
    means: The exit codes are in; the gate reads them.
  - from: every check passed?
    to: advance
    label: passed
    rule: exit 0 for every check # drawn on the card, and after the pick
    means: The step's work goes on to the next step.
    # What the pick pins down in the table, by `row.column`, a column, a row or a field
    narrows: { exit: '0', route: advance }
  - from: every check passed?
    to: send back
    label: failed
    rule: any check exits non-zero
    means: The step is sent back with the failing check's output.
    narrows: { verify.exit: '≠ 0', route: send back }
# code: { gate.checks: { key: [src/gate.ts#1:4] } } — a step's key lines, and only those
table: tables/gate.yaml # a YAML file beside this one: the table the decision reads
```
