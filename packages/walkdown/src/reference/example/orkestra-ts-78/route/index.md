---
title: 'The envelope routes the step: to the gate or to a person'
line: Two ways out of a turn, and each is a case a reader can pick.
claims: [route.parse, route.artifact, route.questions]
---

```yaml flow
# A fork: drawn as a map. A hop back to an earlier step would be a loop. A flow reads best
# carrying two of forks, loops, spans, lenses, payloads and step code at most; `check` warns
# past that, and the rest goes to a supporting claim's flow, a step's page or a snippet.
steps: [route.parse, route.artifact, route.questions]
hops:
  - { from: route.parse, to: route.artifact, label: artifact }
  - { from: route.parse, to: route.questions, label: questions }
# Lenses: the cases a reader can pick, each lighting its steps. The first is picked on open.
# A lens may carry a payload, as a flow with none may; `step/` shows one.
lenses:
  - name: asks first
    steps: [route.parse, route.questions]
  # A lens lights the hops its payload takes; one with no payload lights every hop between
  # its steps, unless it lists them as `hops: [{ from: route.parse, to: route.artifact }]`.
  - name: files at once
    steps: [route.parse, route.artifact]
```
