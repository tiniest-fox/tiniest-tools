# A checkout holding proofs is somewhere to go, and the switcher could not see it

*August 2026 — built.* `switchable` in `src/lib/worktrees.ts` gains a second rule, and the
checkout menu gains a right-edge tag. Adds to `2026-08/only-what-differs.md`, which built the
filter; nothing it decided is revised, and the false negative it predicted is the thing this
fixes. Follows `2026-08/a-place-for-scratch.md`, which made the proof a place in the first
gallery and did not ask what it means across several.

## The predicted false negative, arriving

`only-what-differs.md` drops a checkout whose rounds are all main's rounds, and it names its
own risk while doing it: *a false negative is a checkout you cannot reach rather than a dot
you did not get.* Here is one.

`roundMarks` walks `discover`, and `discover` never returns the proof — that split is a
safety property argued in `paths.ts`, so that a bare `atelier adopt` cannot write into a
directory defined as deletable. The consequence nobody had followed through: **a worktree
whose only difference is its proofs is invisible in the switcher.**

That is the wrong answer for the case that actually produces proofs. `roundMarks` says of
itself that it cannot see the branch's own code, and a proof is precisely what you make when
the branch's own code is the thing you want to look at. So the checkout can hold every one of
main's rounds unchanged, be where all the work is, and be the one row the filter removes.
Iterating on a feature in a worktree and proving components against it is not an exotic path;
it is the ordinary one.

## Presence, not a comparison

The obvious fix — fold proof files into `roundMarks` and hash them like everything else — is
worse than doing nothing, and it took a minute to see why.

Proof files are never committed. So main's proofs and a branch's proofs are two unrelated
scratch pads with no common ancestor, and every file in one is a file the other does not
have. The filter would resolve to *has anyone ever run `atelier proof` in this checkout*,
permanently, for every checkout. That is not a signal; it is a filter that has stopped
filtering.

So the rule is presence and not difference: **a checkout survives if its proof directory
holds anything.** Counted through `proofStudy`, the same function the gallery's own Proofs
entry uses, so the switcher and the spine can never disagree about what a proof is —
`shared.*` and `_`-prefixed files are fixtures in both.

## Why the tag is not the mark that was rejected

`only-what-differs.md` was offered a mark instead of a filter — dots on the rows holding work
of their own, everything still listed — and rejected it on sight: *a mark leaves the reader
doing the filtering, which is the work being complained about.* That reasoning is intact and
this is not that.

The difference is which set is marked. The rejected design marked **the whole list**, so the
reader scanned for dots. This marks **what survived**, so the reader scans nothing — the tool
has already dropped the rows that say nothing, and the tag on what is left says which of the
two reasons put it there. A list you must read to filter, versus a filtered list that says
why. Without it a row can be present for a cause nothing on screen names, which is the
failure the first version of the filter never had, because before this there was only one
reason to be listed.

## The cost, which is real and was chosen

Nothing prunes a proof. So a checkout kept by this rule stays kept until someone empties its
proof directory, and a stale file from three weeks ago will hold a row open indefinitely.
That was put on the table before building and taken anyway, and the tag is most of the answer
to it: the row says *12 files in `.atelier/proof/`*, which is a legible reason to go and
delete them rather than a mysterious row you cannot account for. It is the same argument the
count on the spine makes, one level out.

## Where the tag went, and where it could not go

Not on the left. `MenuOption.icon` renders before the label, so tagging some rows and not
others indents those rows' labels and nothing else — a list of branch names that no longer
lines up, which is worse than no tag.

Not in `note` either, though that is the existing right-edge slot. Its own doc defines it as
*what choosing this row would do*, and it is spent saying whether picking a checkout follows
a gallery that is up or waits for one to start — the more useful of the two facts, and not
one to displace. What is waiting when you arrive is a property of the destination, so it
takes a slot of its own: `tag`, a glyph and a number past the note, with the words in a
`title`.

Generic rather than named after proofs, because a proof-shaped field on a type that viewport
and zoom also use would be a leak into two menus that will never have one.

## Left open

- **The note column is ragged and was left that way.** A tag pushes its row's note left by
  the tag's width, so notes do not share a right edge across rows — measured, the tagged rows
  end at 339.0 and 331.8 and the untagged one at 383.3. What *is* consistent is the rightmost
  element of every row, which is the edge the eye follows. Reserving a fixed tag column would
  straighten the notes at the cost of a permanent empty gutter on rows that will never have a
  tag, in a menu of three to six rows. Looked at rather than reasoned about: the shot is
  `.playwright-cli/checkout-menu.png`, taken through `.atelier/proof/spine.tsx`, which exists
  because this checkout has one worktree and cannot draw the menu at all.
- The current checkout's row is tagged too, which repeats the spine's own badge. Kept because
  the alternative is a special case, and because the one row you can compare the others
  against should be measured the same way.
- `TODO.md` already records that `switchable` rescans everything on every fetch. This adds a
  readdir per checkout, which is nothing beside the hashing that entry is about, and does not
  change what that entry is waiting for.
