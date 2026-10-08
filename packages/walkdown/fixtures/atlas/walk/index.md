---
title: Six parts carry a record from its folder to `read`
line: Three read and check the record, two make it a view and print it, and one writes the skill.
claims:
  - schema
  - check
  - coverage
  - model
  - hunks
  - init
---

```yaml atlas
heading: walkdown's parts at its first commit
attributes: [Lives in, Reads, Prints]
entries:
  - claim: schema
    group: The record
    values:
      Lives in: "`src/record/schema.ts`"
      Reads: a record's YAML, through zod
      Prints: "the field reference, by `walkdown reference`"
    excerpt: packages/walkdown/src/record/schema.ts:13-19
  - claim: check
    group: The record
    values:
      Lives in: "`src/record/check.ts`"
      Reads: the parsed record
      Prints: a problem per rule broken, with its place
    excerpt: packages/walkdown/src/record/check.ts:8-15
  - claim: coverage
    group: The record
    values:
      Lives in: "`src/record/coverage.ts`"
      Reads: the record and the commit's hunks
  - claim: model
    group: The view
    values:
      Lives in: "`src/view/model.ts`"
      Reads: a checked record
      Prints: nothing; `read` and the page both draw it
    excerpt: packages/walkdown/src/view/model.ts:45-55
  - claim: hunks
    group: The view
    values:
      Lives in: "`src/git/hunks.ts`"
      Reads: "`git diff` over the commit"
      Prints: "each hunk's id, by `walkdown hunks`"
  - claim: init
    group: Beside them
    values:
      Lives in: "`src/cli/init.ts`"
      Reads: nothing
      Prints: the skill, into the folder it is given
```
