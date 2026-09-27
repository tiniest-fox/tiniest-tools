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

```yaml snippet
# Code from git, never pasted: `:1-3,6` keeps lines 1–3 and 6, and draws ⋯ for 4–5.
code: # a list item, not `[...]`, whose commas would split the id
  - src/prompts/templates/step.md#2:1-3,6
annotations: # this claim's own claims, each drawn beside the lines it explains
  - { lines: 1-2, claim: d.order } # lines as `walkdown hunks` numbers them
```

```yaml image
src: card.svg # relative to this file
alt: The pitch card, with the step's instruction on its first line.
```
