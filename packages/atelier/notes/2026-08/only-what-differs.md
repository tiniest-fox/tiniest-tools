# The switcher lists what differs from main, not what exists

*August 2026 — built.* Adds to `switching-checkouts.md`, which built the switcher and left it
listing every checkout. Nothing it decided is revised.

The complaint: with several worktrees open the Worktree cell is a wall of branch names, and
most of them are the same gallery you are already looking at.

## Why most rows say nothing

`init` gitignores `.atelier/`, so a fresh worktree of a host repo has none at all and
`listWorktrees` already drops it. The busy case is the other regime — a repository that
commits its rounds, like this one — where every `git worktree add` checks out main's entire
gallery. Ten checkouts, ten identical libraries, ten rows.

So the question a row should answer is not *is there a checkout there* but *is there anything
there I cannot see from here*.

## Marking versus dropping

The first shape offered was a mark: a dot on the rows holding work of their own, everything
still listed. It was rejected on sight, and the reason is worth keeping — a mark leaves the
reader doing the filtering, which is the work being complained about. A list you must scan for
dots is the same wall with a legend.

Dropping the row has a cost the mark does not: a false negative is a checkout you cannot reach
rather than a dot you did not get. That is what decided the details below — every one of them
is the cautious side of a judgement.

## What counts as a difference

Every `.tsx` in a round directory, keyed by round id and filename, hashed by content. Compared
against the main checkout's set; a checkout survives if it holds a file main does not have or
has differently.

- **Not just designs.** `discover` skips `shared.tsx` and `_`-prefixed files because they are
  not specimens, and the first version of this inherited that. It is wrong here: those are what
  the designs beside them import, so a branch that touched only `shared.tsx` has changed every
  picture in the round while looking, to the filter, like an untouched clone. Found by writing
  a test that edited `shared.tsx` and watching the row correctly stay hidden for the wrong
  reason.
- **Contents, never mtimes.** git rewrites mtimes on checkout — the same fact that put a round's
  date in its directory name — so a worktree added this morning carries today's mtime on every
  file it inherited unchanged. mtime would show all ten rows.
- **Deletion is not a difference.** A checkout that only removes designs is a subset of main's
  and is dropped. There is nothing there to look at.
- **Main is always listed.** It is the baseline, so it can never differ from itself, and it is
  the way back from wherever you are.
- **No baseline, no filter.** Where the main checkout holds no `.atelier` it is not in the list,
  and nothing is dropped — which is exactly the gitignored regime, where every checkout's
  designs are its own anyway.

The boundary this cannot cross is the branch's own code. A design imports the components of the
checkout it sits in, which is the entire reason a gallery is bound to one, so a worktree that
changed only those renders differently and is not listed. Following imports out of `.atelier`
to notice would be a build rather than a readdir, and the thing it would be offering is "the
same round against different code" — a comparison you would build a round to hold, not a
checkout you would switch to.

## Cost, and where it is paid

A readdir walk and a hash per file, per checkout, on every fetch — the answer moves whenever
anyone saves. Measured against this repo's `.atelier`, the largest around: tens of milliseconds
across three checkouts, of which the `git worktree list` call was always the largest single
piece. It rides alongside a `findRunning` per row that answers over HTTP, so it is not what the
fetch is waiting for.

It is synchronous, though, and it scales with checkouts times files. `TODO.md` carries the
trigger for making it concurrent, which is somebody feeling it.

## What the filter changed elsewhere

`dev`'s banner and the header cell were already documented as agreeing about what is worth
looking at; both now read `switchable`, so they still do.

`open` deliberately still validates against `listWorktrees`. Which rows get *offered* is a
display decision that moves as work lands, and a page held open across that change should still
be able to open the row it is showing. What the route has to be sure of is that the path is a
checkout of this repository, and that does not move.
