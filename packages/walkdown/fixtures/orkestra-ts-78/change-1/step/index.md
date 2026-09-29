---
title: The step prompt opens on the instruction
line: The instruction moves from the end of the prompt to its first line, and the notes about how the turn came to run move with it.
claims:
  - step.lead
  - step.notes
  - i.words
---

```yaml before-after
how: Template text laid around the captured values; the middle of the before is elided.
before:
  where: step prompt for entry 4, rendered from step.md at the parent commit
  text: |-
    # The request

    Remind me: did we add the ability for the composer to pitch a new trak?

    ## Requirements

    Recorded as the work went, oldest first. **Later entries win** over earlier ones —
    nothing is edited or withdrawn, so a revision is simply the last word on its
    subject. Each says which stage recorded it. […]

    - **stated** — a UI prototype round settling the hand-off card and the finishi…
    - **stated** — a hand-off is accepted unattended on `auto` and gates only on `…

    [guidance, then the plan, then 2-think-through in full — about 1,900 words]

    ## This step

    Build a study of the two screens a composer hand-off needs, together, so a person can look at them: the card that carries a hand-off — its d…
after:
  where: the same prompt, from step.md at 291b2ffe
  text: |-
    # This step

    Build a study of the two screens a composer hand-off needs, together, so a person can look at them: the card that carries a hand-off — its description, the base branch it will be cut from by name, and that it never comes ba…

    ## How this work was asked for

    It started as:

    Remind me: did we add the ability for the composer to pitch a new trak?

    And then these **requirements** were recorded, oldest first. Later ones win, and
    `assumed` means somebody read it into the work rather than confirmed it:

    - **stated** — a UI prototype round settling the hand-off card and the finishing gate’s presses together, before the build…
      *2-think-through*
    - **stated** — a hand-off is accepted unattended on `auto` and gates only on `smart` and `manual`; the handed-off trak…
      *2-think-through*

    [guidance, then the plan, then 2-think-through in full]
```
