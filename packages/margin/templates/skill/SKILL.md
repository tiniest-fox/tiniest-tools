---
name: margin
description: Write a margin record for a pull request — the change explained by concept, with a reason for each file, notes beside the lines they are about and concerns marked on lines — and push it beside the PR so a reviewer reads the review that way instead of file by file. Use when asked to prepare a pull request for review, to explain a PR to its reviewers, or to write or update its margin record, to publish its review as a sealed page, or to answer a question a reviewer copied from margin's review page.
---

# margin

margin lets a reviewer read a pull request the way its author's agent explains it. You
write a **record**: the change cut into **groups**, one per concept, each showing the code
that serves it with a reason for each file, **notes** beside the lines they are about, and
**concerns** on lines you think a reviewer should look hard at. `margin push` publishes it
on a hidden ref beside the pull request. The reviewer runs `margin review <pr>`, reads the
groups, comments on lines and submits a GitHub review, and may ask its own session a question
about a line, a group or the whole pull request.

You write the record. You never write review comments: a concern is a mark for the reviewer
to judge, not a comment posted in anyone's name.

## Words

| word | meaning |
|---|---|
| record | the folder you write: `index.md`, one `<group>.md` per group, and `glossary.yaml` if it defines terms |
| group | one concept the change serves: its title, its text, and the code that shows it |
| piece | one file's code inside a group, with a reason; a file may be a piece of several groups |
| range | lines of a file, by their numbers at the head: `12`, `12-30`; a removed line is `old 7` |
| note | a remark drawn beside the lines it names |
| concern | one line you think may be wrong, drawn as a mark on it |
| Other | where every changed line no group shows goes, closed by default on the page |
| glossary | `glossary.yaml`: the words the change uses that a reviewer may not know, each defined once |

## Steps

1. **Read the diff.** `margin diff` prints the pull request's diff from its merge base,
   every line numbered as a range names it, and where the record folder is
   (`.git/margin/<branch>/`, which nothing can commit). Write ranges by reading them off it.
2. **Write the record** in that folder.
3. **Check it.** `margin check` names each problem by file and line, and lists the changed
   lines no group shows. Fix every error. A warning is a term nothing uses: correct its
   words or take it out. Read the notes: a changed line left for Other is a
   line nobody explained, so leave one there only when it explains itself.
4. **Push it.** `margin push` checks again, and refuses unless the branch is pushed and HEAD
   is the pull request's head. Push after every change to the branch: a record whose ranges
   no longer read as they did, or a branch with a hunk the record has never seen, is
   reported stale and the reviewer cannot use it.

5. **Publish only when asked.** `margin publish <pr>` puts the review on R2 as one
   read-only page — no drafts, no submit, no ask — for someone who will not run margin.
   Run it when the author asks for that page, never from CI and never as part of a push.
   The page opens with the full SHA of the head the record was written at: post that SHA
   beside the link in the pull request, and never put it in the link. Publishing again
   replaces the page at the same link; after a new push the SHA changes, so post the new one.

Every command finds the pull request through `gh` for the branch checked out. Name another
with its number, `margin check 412`; with `--base <ref>`, `diff` and `check` need no `gh`.

## The folder

`index.md` lists the groups in reading order. Its body is the review's cover: the page the
reviewer opens on, set large above the list of groups, the glossary and the pull request's
own description. Write it as guidance for the whole change in a paragraph or two: what it does,
what the reviewer should judge it on, and the order to read it in. Do not repeat the
description; the cover shows it below.

```markdown
---
title: Expand a design to fill the window
groups: [address, relay, aside]
---
Expanded is `?full` on the screens that exist, not a new screen. Read the address first,
then how keys reach the chrome, then how the studio steps aside.
```

Each group is `<id>.md`, its id lower case with dashes. Its header holds the code; its body
is the group's text, which says what the concept is and why it is built this way.

```markdown
---
title: One address for the expanded view
pieces:
  - path: app/lib/full.ts
    reason: The rules for `?full`, kept free of the DOM so they test without a browser.
    lines: [1-11, 20-33]
  - path: app/main.tsx
    reason: Reads, holds and writes `full`.
    lines: [410-440, 618-668]
  - path: test/full.test.ts
    reason: Settling and stepping, tested without a browser.
notes:
  - path: app/main.tsx
    lines: 422-425
    text: Written after both branches. This effect erases whatever it does not write.
concerns:
  - path: app/main.tsx
    line: 655
    text: A `?full` link to a broken entry is dropped silently.
---
It lives in the URL because saving a design remounts the studio, and a view that dropped
back on every save is one nobody would keep open.
```

- **A piece with no `lines`** shows every hunk of the file. Name lines to show part of it,
  to split a file between groups, or to show unchanged lines around a change.
- **A range keeps the removed lines beside it**: `20-33` shows the lines removed just before
  line 20, between its lines, and just after 33. Name a removed line alone as `old N`, by
  its number at the merge base, as `margin diff` prints it.
- **A range may name unchanged code**, outside the diff, when the change only reads right
  beside it. The reviewer can comment there too; the comment reaches the review's summary.
- **A note or a concern names lines its group shows.** A concern names one line. A concern
  inside a note's range is drawn under that note; you do not link them.
- **Notes in one group never overlap**, and no line carries two concerns: notes sit in one
  column, each tied to its lines by a bar, and two over the same lines cannot be told apart.
  `margin check` refuses them. Merge the two, or give each its own lines.
- **Every reason is one line**: what this file does for this group, not what the file is.

## The glossary

`glossary.yaml`, beside `index.md`, defines the words the change uses that a reviewer
reading this area for the first time would not know: a name the change coins, an area's
jargon, a word used in a narrower sense than usual. Leave the file out when there are none.

```yaml
- term: expanded
  aliases: [expand, full view]
  definition: The design filling the window, with the studio's chrome stepped aside.
- term: relay
  definition: The listener that hands a key pressed in the design to the studio.
```

- **A term is marked wherever the record's prose uses it**: the introduction, each group's
  text, each reason, note and concern. The reviewer hovers it for the definition, and the
  Overview lists every term with the groups that use it. Titles, code, definitions and the
  pull request's description are never marked.
- **A term matches as a whole word, in any case, and nothing looser.** List each other form
  the prose uses as an alias. A code span is marked only when its whole text is a term:
  `` `relay` `` is, `` `relay.send()` `` is not. A word in a fence or in a link's words is
  never marked.
- **A word belongs to one entry.** `margin check` refuses a word two entries claim, and
  warns about a term nothing in the prose uses.
- **Define a word only where it saves the reviewer a question.** Write the definition for
  someone who knows the codebase but not this change, in a sentence or two.

## What makes a good record

- Cut the groups by concept, not by file or directory. A group a reviewer can approve or
  question as one idea is the right size; a group that is "the changes to `main.tsx`" is not.
- A group may join pieces of several files when one idea runs through them. Order pieces as
  the idea is read: where the value is made, then where it is used.
- Annotate generously. A note is where the record earns its keep: a piece with changed lines
  and no note leaves the reviewer reading them cold. Aim for a note on every block of
  changed lines a reviewer would pause on — a branch, a query, a guard, a number, a call
  whose order matters, a test's setup — usually several per piece, not one per group.
- Write notes about what the code cannot say: why this and not the obvious alternative, what
  breaks if it changes, what the other case does. Never narrate what the lines already say.
- Mark a concern only where you would want a reviewer's eyes. Each one costs attention.

## A reviewer's question

The review page copies a reviewer's question as a prompt: the pull request, its head commit,
where the question is about, and `margin review <n> --json` for the record. If you receive
one, you are the reviewer's agent, not the author's.

- **The record is the author's claim; the code at the head is the evidence.** Read the code
  with `git show <head>:<path>` and answer from it. Where the record and the code disagree,
  say so; never repeat the record as the answer.
- **A question about a group or the whole pull request reaches past the diff**: read the
  history and the code around the change, because the answer is often in why it got there.
- **Do not write a review comment.** The reviewer drafts one by hand on the page if the
  answer finds a problem.
