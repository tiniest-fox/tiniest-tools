---
title: The finishing gate decides whether the step closes
line: "`auto` closes it, `smart` and `manual` stop on it with Approve and Send it back."
claims:
  - gate.checks
  - gate.approve
  - gate.back
  - gate.close
  - gate.audit
  - dr.gate
---

```yaml flow
steps:
  - label: the filed document
  - gate.checks
  - gate.approve
  - gate.back
  - gate.close
hops:
  - from: the filed document
    to: gate.checks
  - from: gate.checks
    to: gate.approve
    label: approve
  - from: gate.checks
    to: gate.back
    label: send back
  - from: gate.approve
    to: gate.close
  - from: gate.back
    to: gate.close
lenses:
  - name: approved
    steps: [the filed document, gate.checks, gate.approve, gate.close]
  - name: sent back
    steps: [the filed document, gate.checks, gate.back, gate.close]
```
