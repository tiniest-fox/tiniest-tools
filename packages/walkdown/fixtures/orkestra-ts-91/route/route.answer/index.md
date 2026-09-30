---
kind: breaking
title: The answers go back to the same session as the next turn
line: A client that started a fresh turn on every answer now resumes one instead.
claims:
  - w.record
  - w.queue
  - w.resume
  - w.loop
---

```yaml flow
steps:
  - w.record
  - w.queue
  - w.resume
spans:
  - name: the answer
    line: written, then taken up by the next turn
    steps: [w.record, w.queue, w.resume]
  - name: one transaction
    line: both or neither
    steps: [w.record, w.queue]
```
