---
title: Four things read a `stuck` envelope, and one of them breaks
line: The hold, the view, the notifier and the log each look at the envelope’s type; only the notifier compared it to the old name.
claims:
  - readers.hold
  - readers.view
  - readers.notify
  - readers.log
---

```yaml flow
steps:
  - label: envelope.type = 'stuck'
    where: src/envelope.ts:40
  - readers.hold
  - readers.view
  - readers.notify
  - readers.log
hops:
  - from: envelope.type = 'stuck'
    to: readers.hold
  - from: envelope.type = 'stuck'
    to: readers.view
  - from: envelope.type = 'stuck'
    to: readers.notify
  - from: envelope.type = 'stuck'
    to: readers.log
lenses:
  - name: every reader
    steps: [readers.hold, readers.view, readers.notify, readers.log]
    payload: payloads/stuck.yaml
  - name: what broke
    steps: [readers.notify]
```
