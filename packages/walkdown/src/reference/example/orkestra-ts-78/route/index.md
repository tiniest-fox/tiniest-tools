---
title: 'The envelope routes the step: to the gate or to a person'
line: Two ways out of a turn, and questions come back.
claims: [route.parse, route.artifact, route.questions]
---

```yaml flow
# A fork and a loop: drawn as a map.
steps: [route.parse, route.artifact, route.questions]
hops:
  - { from: route.parse, to: route.artifact, label: artifact }
  - { from: route.parse, to: route.questions, label: questions }
  - { from: route.questions, to: route.parse, label: next turn }
# Lenses: the cases a reader can pick, each lighting its steps. The first is picked on open.
lenses:
  - name: asks first
    steps: [route.parse, route.questions]
    payload: payloads/asks.yaml # a YAML file beside this one: the data this case carries
  # A lens lights the hops its payload takes; one with no payload lights every hop between
  # its steps, unless it lists them as `hops: [{ from: route.parse, to: route.artifact }]`.
  - name: files at once
    steps: [route.parse, route.artifact]
```
