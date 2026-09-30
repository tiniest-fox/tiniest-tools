---
title: The judge asks once whether the kept chunks answer the query
line: The kept chunks are judged together, and `answerable` is checked before `partially_answerable`.
code: ["packages/walkdown/src/cli/hunks.ts:28-31"]
---

- The judge weighs the kept chunks together, not one at a time.
- `answerable` is checked first, so `near` wins whatever `partially_answerable` says.
- A judge failure here fails the turn; there is no fallback to the legacy step.
