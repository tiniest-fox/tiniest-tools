---
title: A cached answer is served when one both applies and matches
line: Of the answers that pass both thresholds, the one retrieval ranked highest is served.
code: ["packages/walkdown/src/cli/hunks.ts:19-23"]
---

- Of the answers that pass, the one the retrieval ranked highest is selected.
- `mismatch` is its own judgment, so an answer to a different question cannot pass on `applicability` alone.
- An answer that cannot be served is dropped and the route decided again.
