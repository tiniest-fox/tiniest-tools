---
title: The composer prompt loses its own `## Request`
line: It printed the message itself and then included `intent.md`. Now `intent.md` prints it.
code:
  - src/prompts/templates/composer.md#1
  - src/prompts/templates/reconsult.md#1
  - src/workflow/domain/prompt.test.ts#2:48-55
---

```yaml excerpt
src: derived
where: composer prompt
how: "composer.md at 291b2ffe: the block reads as it does in a step."
text: |-
  ## How this work was asked for

  It started as:

  Remind me: did we add the ability for the composer to pitch a new trak?
```
