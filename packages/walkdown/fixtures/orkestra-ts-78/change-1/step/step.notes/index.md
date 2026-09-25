---
title: The skip note and the held-wait note move up with the instruction
line: Each says how this turn came to run, which is the same kind of thing as the instruction, so each stays directly under it.
code:
  - src/prompts/templates/step.md#1:17-39
  - src/workflow/domain/prompt.test.ts#2:35-46
  - src/workflow/domain/prompt.test.ts#7
claims:
  - i.merge
---

```yaml excerpt
src: derived
where: step prompt, after the instruction
how: Nothing was skipped and nothing was held in the worked example, so neither note renders.
text: (nothing between the instruction and "## How this work was asked for")
```

Had `2-think-through` been skipped, the skip note would render between the instruction and the opening message; had entry 4 waited on `merged`, the held-wait note would. Both used to sit under the old `## This step` at the foot.
