---
title: Only the step prompt changes; the UI, the API and the files on disk do not
line: Every surface the change could reach, including the ones it leaves empty, with the element that makes each one.
---

```yaml table
columns:
  - surface
  - where
  - what this change puts there
  - made by
rows:
  - - Prompt
    - step prompt
    - "`# This step` and the instruction are the first lines"
    - "`step.lead`"
  - - Prompt
    - step prompt
    - the skip note and the held-wait note follow the instruction, when either applies
    - "`step.notes`"
  - - UI
    - ""
    - Nothing. The client already draws the plan title as the headline and the message unlabelled beneath it.
    - ""
  - - API
    - ""
    - Nothing.
    - ""
  - - On disk
    - ""
    - Nothing. Change 2 renames a heading in trak.md.
    - "`names.trak`"
```

```yaml shift
before: >-
  The instruction sat about 1,900 words down, under `## This step`,
  after the plan and the previous step's document.
after: >-
  `# This step` and the instruction are lines 1 and 3. The skip note
  and the held-wait note move up with them.
```
