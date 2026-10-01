---
context: [a step finishing a turn, choosing where the step goes next]
title: "The envelope routes the step: to the gate, to a person, or to a hold"
line: Three ways out of a turn, and two of them come back. Questions return to the same step as a new turn; a hold that is skipped joins the gate with the artifact.
claims:
  - route.turn
  - route.parse
  - route.artifact
  - route.questions
  - route.stuck
  - route.answer
  - route.decide
  - route.gate
  - route.next
  - section: On every hop
  - route.log
  - route.view
---

The step runs a turn, the envelope is checked, and what it holds decides the way on.
Two claims sit outside the flow because they happen on every hop, not at one.

```yaml flow
steps:
  - route.turn
  - route.parse
  - route.artifact
  - route.questions
  - route.stuck
  - route.answer
  - route.decide
  - route.gate
  - route.next
hops:
  - from: route.turn
    to: route.parse
  - from: route.parse
    to: route.artifact
    label: artifact
  - from: route.parse
    to: route.questions
    label: questions
  - from: route.parse
    to: route.stuck
    label: stuck
  - from: route.questions
    to: route.answer
  - from: route.answer
    to: route.turn
    label: next turn
  - from: route.stuck
    to: route.decide
  - from: route.artifact
    to: route.gate
  - from: route.decide
    to: route.gate
    label: skip
  - from: route.gate
    to: route.next
spans:
  - name: one turn
    line: the agent runs, and its last block is read
    steps: [route.turn, route.parse]
lenses:
  - name: artifact
    steps: [route.turn, route.parse, route.artifact, route.gate, route.next]
    payload: payloads/artifact.yaml
  - name: questions
    steps:
      [route.turn, route.parse, route.questions, route.answer, route.artifact, route.gate, route.next]
    payload: payloads/questions.yaml
    again:
      route.turn: Resumes `s-41a` with the two answers as its prompt, instead of starting a session.
  - name: stuck
    steps: [route.turn, route.parse, route.stuck, route.decide, route.gate, route.next]
    payload: payloads/stuck.yaml
```
