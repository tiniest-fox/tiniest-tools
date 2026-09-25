---
name: walkdown
description: Author a walkdown — an interactive record of a merged change that walks from its headline down to the hunks it touched, with its tradeoffs, open questions, risks, breaking changes and measurements as claims in the tree where they apply. Use when asked to record, explain or document a merged change, a pull request or a commit so that someone can walk through what was built and why.
---

# walkdown

A walkdown is one record of one merged change, checked and built by the `walkdown`
command. A record is a folder of markdown files, one claim in each: the folder's
`index.md` is the central claim, and `walkdown reference` says how the rest is laid out.
Code is never pasted into it: the record names hunks by id, and the tool takes the code
from git.

**The authoring stages are not written yet.** This file is what `walkdown init` ships
today, so the commands are right and the process is still to come. Until it arrives:

- `walkdown reference` prints every field of the record format, from the schema.
- `walkdown hunks <commit> --repo <dir>` lists the hunks a record can name.
- `walkdown check <record> --repo <dir>` says whether the record folder is valid, naming
  each problem by file and line, and which hunks nothing names.
- `walkdown read <record> --repo <dir>` prints the record as text, page by page,
  which is what a reviewer who did not write it reads.

The tool assumes nothing about where anything lives. Every path is yours to give.
