---
title: 'The envelope routes the step: to the gate or to a person'
line: Two ways out of a turn, and each is a case a reader can pick.
claims: [route.parse, route.artifact, route.questions]
---

```yaml flow
# A fork: drawn as a map. A hop back to an earlier step would be a loop. A flow that forks
# has lenses, one way through to each, and its steps say nothing of the hops: the labels are
# written on the map.
steps: [route.parse, route.artifact, route.questions]
hops:
  - { from: route.parse, to: route.artifact, label: artifact }
  - { from: route.parse, to: route.questions, label: questions }
# Lenses: the cases a reader can pick, each lighting its steps. The first is picked on open.
# A lens may carry a payload, as a flow with none may. A flow carries payloads or step code,
# never both: `step/` carries code.
lenses:
  - name: asks first
    steps: [route.parse, route.questions]
    payload: payloads/asks.yaml # a YAML file beside this one: the data the lens carries
    # A lens whose payload comes round a loop may say, by step, what a step reached again
    # does differently: `again: { route.parse: reads the answers this time }`.
  # A lens lights the hops its payload takes; one with no payload lights every hop between
  # its steps, unless it lists them as `hops: [{ from: route.parse, to: route.artifact }]`.
  - name: files at once
    steps: [route.parse, route.artifact]
```
