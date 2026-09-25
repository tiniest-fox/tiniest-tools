---
title: '"It started as:" renders only when a requirement was filed after the message'
line: The existing `hasRequirements` flag guards the lead-in as well as the list, so no new view key was needed.
code:
  - src/prompts/templates/intent.md#2:5-14
  - src/workflow/domain/prompt.ts#1
  - src/workflow/domain/prompt.test.ts#2:27-33
---

```yaml excerpt
src: derived
where: step prompt, the intent block
how: "hasRequirements is true: two requirements were filed by 2-think-through."
text: |-
  ## How this work was asked for

  It started as:

  Remind me: did we add the ability for the composer to pitch a new trak?
```

On a trak's first step nothing has been filed, `hasRequirements` is false, and the heading is followed by the message alone: no lead-in, and no "And then".
