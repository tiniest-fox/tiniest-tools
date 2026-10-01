---
# The root index.md is the central claim, drawn as the top page. The folder's name,
# orkestra-ts-78, is its id. Cut down from fixtures/orkestra-ts-78 and fixtures/orkestra-ts-91;
# `pnpm test` checks it.
walkdown: 1 # the format version
slug: orkestra-ts-78 # the page's name: publish puts it at <repository>/<slug>.html
# The diff the record walks, base..head, as full SHAs. Leave base out for a snapshot.
base: 17fa58df4bba015d4eb5a03a710c8cb39464051a
head: 291b2ffe9919e661da2b06ae1240ef0555499e7d
# The header, drawn at the head of the top page, the same on every record
prs: # optional: the pull requests, each drawn as its number
  - https://github.com/tiniest-fox/orkestra-ts/pull/78
change: fix # optional: fix, feature or refactor
motivation: >- # why it was made, in a sentence or two
  A trak that opened on a question had its steps answer the question instead of doing
  their own job.
before: >- # a sentence each; the body's figure shows it in full
  A step's prompt opened on the trak's opening message.
after: A step's prompt opens on its own instruction.
title: Open each step's prompt on its own instruction, not the trak's opening message
line: >- # one sentence under the title
  The reordering puts the step's job first, and the renamed heading makes the message
  read as where the work started.
questions: # for the crit; the page never shows them
  - What does a step's prompt open on now, and where did its instruction sit before?
claims: # supporting claims, drawn as rows: step/, route/ and gate/ beside this file
  - step
  - section: After the turn # optional: a heading over the rows listed after it
  - route
  - gate
---

```yaml shift
# a figure: yaml, then its type. `>-` keeps a leading backtick and ` #` from breaking the YAML
before: >-
  A step's prompt opened on `# The request` and the trak's opening message.
after: >-
  A step's prompt opens on `# This step` and its instruction.
```
