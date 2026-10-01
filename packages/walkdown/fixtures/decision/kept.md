---
title: Chunks under the relevance threshold are dropped before anything reads them
line: Dropped chunks never reach the finishing model; diagnostics still see them.
code: ["packages/walkdown/src/cli/hunks.ts:24-27"]
---

- Dropped chunks never reach the finishing model; diagnostics still see them.
- The thresholds are fixed constants, tuned against the legacy step.
