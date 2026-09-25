# GLOSSARY.md

The words walkdown uses, in the record format, the schema's descriptions, `read`'s text,
the view model and the page. Use these and no others. "Surface", "stage", "element" and
"item" are no longer walkdown's words.

## The record

| word | means |
|---|---|
| record | one YAML file: the central claim, plus `walkdown`, `commit` and `questions` |
| claim | `id`, `kind`, `title`, `line`, `body`, `code` and `claims`. The only node in the record |
| central claim | the root claim, drawn as the top page |
| supporting claim | a claim under another, written under its `claims:`. Each has exactly one parent |
| kind | what a supporting claim is, when it is one of five: `tradeoff`, `open`, `risk`, `breaking` or `measured` |
| plain claim | a claim with no kind |
| typed claim | a claim with a kind |
| leaf | a claim of a title, a line and at most one markdown block: no figure, no code, no supporting claims |
| line | the one-sentence blurb under a title. Every claim has one |
| body | an ordered list of blocks |
| block | a markdown chunk (a string) or a figure (an object with `type`) |
| figure | a block to look at: `before-after`, `excerpt`, `table`, `image` or `flow` |
| flow | a figure naming some of its claim's supporting claims as steps, with hops between them. A claim has at most one |
| step | a supporting claim a flow names. The first is the start |
| hop | an arrow from one step to another. Left out, the steps are joined in the order listed |
| loop | a hop back to a step on the way from the start to its source |
| code | a claim's hunk ids (`path#n`), drawn as folded files |
| hunk | a piece of the commit's diff |

## The page

| word | means |
|---|---|
| claim page | an opened claim: the top page, or a drawer |
| claim row | a claim drawn closed, which opens its claim page. A leaf's row shows its markdown in place instead, and a leaf has no page |
| evidence | the icons and counts on a row: every claim beneath it by kind, then the files its code touches |
| drawer | a claim page over another |
| spine | a page shrunk to a 40px strip under a drawer |
| address | a claim's `id`, printed small |
| reading order | a flow's steps by rank, ties in the order written, then the supporting claims outside it in the order written. "Step n of N", prev and next, and `read` follow it |
| rank | a step's longest path from the start, over hops that are not loops |
| Rail | how a flow with no fork, no join and no loop is drawn: numbered rows on a rule |
| Split | how any other flow is drawn: a pinned map of stations beside the steps |
| station | a step's box on Split's map |
