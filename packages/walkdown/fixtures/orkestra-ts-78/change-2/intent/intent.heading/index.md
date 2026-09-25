---
title: One heading, `## How this work was asked for`, over both
line: "`## The request` and `## Requirements` were two headings. A step could read the first and never reach the second."
code:
  - src/prompts/templates/intent.md#1:1-18
  - src/prompts/templates/intent.md#2:1-14
claims:
  - d.fold
---

```yaml excerpt
src: derived
where: step prompt, the intent block
how: intent.md at 291b2ffe, with the captured message and requirements.
text: |-
  ## How this work was asked for

  It started as:

  Remind me: did we add the ability for the composer to pitch a new trak?

  And then these **requirements** were recorded, oldest first. Later ones win, and
  `assumed` means somebody read it into the work rather than confirmed it:

  - **stated** — a UI prototype round settling the hand-off card and the finishing gate’s presses together, before the build…
    *2-think-through*
  - **stated** — a hand-off is accepted unattended on `auto` and gates only on `smart` and `manual`; the handed-off trak…
    *2-think-through*
```
