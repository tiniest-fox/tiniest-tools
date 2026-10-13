---
title: A note is stamped where it is written, not where it is read
line: '`appendNote` works out the time and the run itself, so the file is a history without anyone keeping it.'
claims:
  - a.stamp.empty
  - a.stamp.run
  - a.stamp.line
---

```yaml snippet
code:
  - packages/stillroom/src/experiment/note.ts#1:28-44
annotations:
  - lines: 38-39
    claim: a.stamp.empty
  - lines: 40
    claim: a.stamp.run
  - lines: 42
    claim: a.stamp.line
```
