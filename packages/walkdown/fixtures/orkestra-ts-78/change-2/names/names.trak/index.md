---
title: "`trak.md` renames `## The request` to match"
line: The file keeps `## Requirements` as a heading of its own, because a person navigates it rather than reading it start to finish.
code:
  - src/workflow/domain/projection.ts#1
  - src/workflow/domain/projection.ts#2
  - src/workflow/domain/projection.test.ts#1
  - src/workflow/domain/projection.test.ts#2
  - src/workflow/domain/projection.test.ts#3
  - src/workflow/domain/projection.test.ts#4
claims:
  - w.strings
  - i.record
---

```yaml excerpt
src: derived
where: .orkestra/.trak/trak.md
how: projection.ts at 291b2ffe, with the trak's title and requirements.
text: |-
  # Let the composer hand work off to a new trak

  ## How this work was asked for

  Remind me: did we add the ability for the composer to pitch a new trak?

  ## Requirements

  - **stated** — a UI prototype round settling the hand-off card and the finishing gate…
    *2-think-through*
  - **stated** — a hand-off is accepted unattended on `auto` and gates only on `smart` a…
    *2-think-through*
```
