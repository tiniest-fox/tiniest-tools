---
title: The requirements are introduced in two lines, with no heading of their own
line: The nine-line explanation under `## Requirements` becomes one sentence. The word stays, in bold, because it is the channel a step files into.
code:
  - src/prompts/templates/intent.md#2:15-34
  - src/workflow/domain/prompt.test.ts#1
  - src/workflow/domain/prompt.test.ts#2:1-9
  - src/workflow/domain/prompt.test.ts#3
  - src/workflow/domain/prompt.test.ts#4
  - src/workflow/domain/prompt.test.ts#5
  - src/workflow/domain/prompt.test.ts#6
  - test/e2e/intent.test.ts#1
  - test/e2e/intent.test.ts#2
  - test/e2e/intent.test.ts#3
claims:
  - d.word
---

```yaml excerpt
src: captured
where: quiet-emerald-capybara · log.jsonl line 22 · AgentReturned step 2, requirements
how: The two requirements 2-think-through filed, both stated.
text: |-
  1. a UI prototype round settling the hand-off card and the finishing gate’s presses together, before the build — nobody has seen either
  2. a hand-off is accepted unattended on `auto` and gates only on `smart` and `manual`; the handed-off trak inherits the mode, and nothing bounds a chain of hand-offs. […]
```

```yaml excerpt
src: derived
where: step prompt, the requirements
how: The lead-in, then decisionsText.
text: |-
  And then these **requirements** were recorded, oldest first. Later ones win, and
  `assumed` means somebody read it into the work rather than confirmed it:

  - **stated** — a UI prototype round settling the hand-off card and the finishing gate’s presses together, before the build…
    *2-think-through*
  - **stated** — a hand-off is accepted unattended on `auto` and gates only on `smart` and `manual`; the handed-off trak…
    *2-think-through*
```
