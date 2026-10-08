---
title: hunks
line: The one pinned `git diff` call, and the hunk ids it numbers.
code:
  - packages/walkdown/src/git/hunks.ts:1-20
---

A hunk id is `path#n`, so a flag that moved a hunk boundary would change every id after it.
