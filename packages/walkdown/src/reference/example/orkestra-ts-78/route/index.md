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
```
