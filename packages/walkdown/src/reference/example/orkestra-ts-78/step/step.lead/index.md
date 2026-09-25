---
title: '`# This step` and the instruction are lines 1 and 3'
line: '`# The request` and the opening message used to lead.'
code: # hunk ids from `walkdown hunks`
  - src/prompts/templates/step.md#1 # a whole hunk: path#n
  - src/prompts/templates/step.md#2:1-27 # lines 1–27 of that hunk
claims: [d.order]
---

```yaml before-after
how: Rendered through buildStepPrompt at the parent commit and at this one.
before:
  where: step.md at 17fa58df
  text: |-
    # The request

    Remind me: did we add the ability for the composer to pitch a new trak?
    […]
after:
  where: step.md at 291b2ffe
  text: |-
    # This step

    Prototype the pitch card…
```

```yaml image
src: card.svg # relative to this file
alt: The pitch card, with the step's instruction on its first line.
```
