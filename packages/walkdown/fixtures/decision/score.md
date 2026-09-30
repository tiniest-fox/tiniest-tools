---
title: The judge scores every cached answer and chunk in one go
line: One request per cached answer (`applicability` and `mismatch`) and per chunk (`relevance`), all sent together.
code: ["packages/walkdown/src/cli/hunks.ts:14-18"]
---

- Every candidate kind present is scored in one concurrent batch.
- A cached answer gets two judgments, `applicability` and `mismatch`; a chunk gets one, `relevance`.
- A missed category lookup asks the judge for the category in the same batch.
