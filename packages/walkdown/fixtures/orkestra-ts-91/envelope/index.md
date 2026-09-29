---
title: Every turn ends in one of three envelopes
line: The agent’s last fenced block is read as the envelope, and nothing else in the output is.
claims:
  - envelope.read
  - envelope.none
---

```yaml flow
steps:
  - label: the agent’s output
    claim: envelope.read
  - envelope.none
hops:
  - from: the agent’s output
    to: envelope.none
payload: payloads/none.yaml
```
