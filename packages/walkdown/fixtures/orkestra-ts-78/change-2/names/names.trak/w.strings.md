---
kind: risk
title: A string match on an old heading fails silently
line: Mustache and a string match both miss quietly when the heading they look for is gone.
---

**Where it hides.** Mustache and a string match both miss quietly. Four matches remain on purpose: `record.ts:962,964`, `projection.ts:100`, `system/requirements.md:43` and `cli/logic/render.ts:209`.

**How you notice.** A test asserting that a prompt does `not.toContain("## Requirements")` would pass whatever the prompt holds. Every such assertion in `prompt.test.ts` and `test/e2e/intent.test.ts` was rewritten to the new text.
