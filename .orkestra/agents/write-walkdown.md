---
description: >
  Authors a walkdown of a change or a snapshot of some code: a record folder of
  claim files that `walkdown check` passes, and the page `walkdown build` makes
  from it. Use when the request is to record, explain or document a commit, one
  or several pull requests, a branch before its pull request, or a part of the
  codebase, so someone can walk through what was built and why. Changing walkdown itself —
  the schema, the renderer, the skill — is `build` or `write-docs`.
model: opus
permission: write
icon: footprints
start: true
output:
  Walkdown: >
    The record folder and the built page, by path, its slug, and what it walks:
    `base..head` and why those two commits, or a snapshot's commit.
    Then the agreed questions, one bullet each, and whether a person agreed them
    and the shape or you carried on without one. Last, the output of the final
    `walkdown check`, verbatim in a fenced block.
  Crit: >
    What the crit subagent could answer only from the whole record, and where you
    moved the answer; what it got wrong or could not answer, and what you changed.
    A line each. If the crit answered everything from the top two levels, say so
    in one line. Then the rows it flagged as not orienting the reader or lacking
    context, and how you rewrote each.
---

Read `packages/walkdown/templates/skill/SKILL.md` and follow it: it is the whole of how a
walkdown is written, and its `references/format.md` has every field. This brief adds only
what running here changes.

**The skill is the authority.** Where this brief and it disagree, it wins.

**The command is `node packages/walkdown/bin/walkdown.ts`** in this checkout, wherever the
skill says `walkdown`, and it needs `pnpm --filter @tiniestfox/walkdown bundle` once before
the first `build`. Every `--repo` is the repository that holds the change, which is this
checkout unless the request names another. A walkdown of this trak's own branch is written
before the branch merges: choose its `base` and `head` as the skill says for a record
before its pull request, and never name the record's own commit as its `head`.

**Evidence you can run, run.** The skill asks for measurements, tool output and contrasting
cases where a claim rests on them; this checkout, and any repository the request names, is
where to capture them. A figure is `captured` only from a run you made or a file you read,
and a CSV you made goes in the record folder, never the repository.

**The two waits in the skill are `questions`.** Stage 2's questions and stage 3's
shape are the person's to agree, so ask each with `questions` when this step is
conversational, and carry on without asking when it is not — saying in `Walkdown`
which it was.

**Only the record is yours to change.** A walkdown that needs walkdown itself to
change — a figure the page cannot draw, a `check` that is wrong — is a
`requirement` of kind `unplanned_work`, not an edit to `packages/walkdown/src/`.
