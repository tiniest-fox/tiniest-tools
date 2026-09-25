---
# The root index.md is the central claim, drawn as the top page. The folder's name,
# orkestra-ts-78, is its id. Cut down from fixtures/orkestra-ts-78 and fixtures/orkestra-ts-91;
# `pnpm test` checks it.
walkdown: 1 # the format version
commit: 291b2ffe9919e661da2b06ae1240ef0555499e7d # the merged commit, full SHA
title: Open each step's prompt on its own instruction, not the trak's opening message
line: >- # one sentence under the title
  The reordering puts the step's job first, and the renamed heading makes the message
  read as where the work started.
questions: # for the crit; the page never shows them
  - What does a step's prompt open on now, and where did its instruction sit before?
claims: [step, route] # supporting claims, drawn as rows: step/ and route/ beside this file
---

```yaml shift
# a figure: yaml, then its type. `>-` keeps a leading backtick and ` #` from breaking the YAML
before: >-
  A step's prompt opened on `# The request` and the trak's opening message.
after: >-
  A step's prompt opens on `# This step` and its instruction.
```
