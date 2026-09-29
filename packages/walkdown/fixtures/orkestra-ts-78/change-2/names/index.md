---
title: The composer prompt and trak.md use the same heading
line: The composer reads the message under the same heading as a step, and the file on disk matches both.
claims:
  - names.composer
  - names.trak
  - names.system
---

```yaml table
columns:
  - heading
  - where
  - what it holds
  - not to be confused with
rows:
  - - "`# This step`"
    - step.md, line 1 of the prompt
    - the step's own instruction
    - "`## This step`, the old heading at the foot of the prompt. Removed."
  - - "`## How this work was asked for`"
    - intent.md · trak.md
    - the opening message, and in a prompt the requirements too
    - "`## The request`, which survives only in `recordText`."
  - - "It started as:"
    - intent.md, when a requirement exists
    - "nothing: it dates the message under it"
    - a heading. It is absent on a trak's first step.
  - - "`**requirements**`"
    - intent.md
    - the requirements, in a prompt
    - "`## Requirements`, which is still a heading in trak.md and the output contract."
  - - "`## Requirements`"
    - trak.md · system/requirements.md
    - the same list, in a file somebody navigates
    - a prompt heading. No prompt body has it now.
caption: The headings, and which one each is not.
```
