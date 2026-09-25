---
kind: measured
title: The instruction moved to word 1 in all three prompts
line: Each prompt rendered at the parent commit and at this one, counting the words before the step’s own instruction.
---

The builder was run at `17fa58df` and at `291b2ffe` over quiet-emerald-capybara’s log. The pull request’s “about 1,900 words” was a typical prompt; this trak’s longest was 1,501.

```yaml table
columns:
  - prompt
  - before
  - after
rows:
  - - "`1-think-through`"
    - "954"
    - "1"
  - - composer, after two requirements
    - 1,212
    - "1"
  - - "`4-ui-prototype`"
    - 1,501
    - "1"
caption: "Words before `# This step`, by `wc -w` over each rendered prompt. One trak, three prompts: a check, not a sample."
```
