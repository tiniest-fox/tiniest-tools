# The record was carrying scratch at the top of it, so scratch got a place of its own

*August 2026 — built.* `app/ui/Proof.tsx` and a third destination in `app/ui/Spine.tsx`.
Supersedes one decision in `2026-08/the-proof.md` — *the proof gets a section on the
collection and no screen of its own* — and nothing else in that note. Everything it says
about what a proof **is**, about the two skills, and about the grid still stands; only the
question of *where the files are listed* is reopened here, and the grid half of that
argument is reaffirmed rather than reversed.

Not settled in a round. Nothing was mocked, and that is worth stating rather than hiding:
the shape was already on screen twice over. `Spine.tsx` had two destinations to copy and
`Catalogue.tsx` had a card list to copy, so the whole of this change is one existing thing
moved next to two other existing things. A round compares directions, and there was one.

## What the spine made possible, and what it made necessary

`2026-08/the-spine.md` moved four cells off the header and onto a column down the left
edge, and drew a line under them: **the spine holds places you could go, the header holds
properties of what is on screen.** The proof was neither at the time. It had no place to
be a destination *in*, so it was a band at the top of the collection — one card per file,
above the studies, deliberately outside the date buckets.

Once the column existed, that band was a thing sitting in the wrong screen for a reason
that had expired. The argument against it was always available and nobody had a better
answer:

**The collection is the record. A proof is by definition not part of it.** No claim, no
argument, no date, no round, nothing kept. `2026-08/the-proof.md` spends its first section
establishing that every rule a round lives by, a proof inverts. And then the thing that
inverts every rule was given top billing on the one screen whose whole subject is what was
chosen and why.

The catalogue had already answered this. It sits beside the hierarchy for exactly the same
reason — no study above, no specimen below — and it is a destination with a screen and an
address, not a band on somebody else's page. Two things with the same standing were being
shown two different ways, and only one of them had a reason.

## Three things it cost nothing to get

**The address.** `?p=proof/v1` used to resolve to a round and then fall through to the
collection, because the round had no screen. It is now the screen. Nothing was added to the
URL grammar and nothing was parsed: `paths.ts` shapes `.atelier/proof/` as a study with one
round called `v1` — a disguise it wears so that `findDesign`, `resolveRef`, the loader map
and `?d=` do not each need a second answer — and the round id that disguise produces is a
valid `?p=` value that had simply never been pointed at anything. The comment in `paths.ts`
arguing for `name: 'v1'` was written about ref grammars and turned out to have bought a URL.

**A shorter `Index.tsx`.** The collection had to know what a proof was in four places: lift
it out of the list before bucketing, hold its designs separately, count it in the empty
state, and render the band. All four are gone. `StudiesIndex` now takes a list of studies
and knows nothing about proofs; `main.tsx` does the filtering, once, in a module-level
constant it already needed for the summary line.

**Escape means one thing again.** Out of a proof in focus used to jump to the collection,
because the collection was where the files were listed — a two-level step wearing a
one-level gesture. It now steps out to the list of proofs, and a second Escape reaches the
collection, which is what Escape does everywhere else.

## The one thing that got worse, and the fix for it

**Nothing prunes a proof.** `2026-08/the-proof.md` leaves that open explicitly, and the
templates said so in the imperative: *delete it when you have looked — nothing in the tool
will mention a stale proof again except `atelier list`.* That was already thin, and it was
thinner than it read, because the band on the collection *did* mention one, every time you
went to the front door.

Moving the list behind a 15px glyph would have taken that away. So the destination carries
a **count**, and it is the only number in the column:

- It is on screen on **every** screen, not on the one you return to occasionally. Three
  files sitting in `.atelier/proof/` is now visible while you are deep inside a study.
- The entry itself **appears and disappears**. There is no Proofs destination in a repo
  with an empty proof directory, so the column growing an item is the signal that scratch
  exists, and it clears itself when the last file is deleted.
- One versus seven is the whole distinction between *I am looking at something* and *this
  has become a dumping ground*, and a count is the only thing that carries it.

The catalogue deliberately gets no count, and the asymmetry is the point: components are a
fact about the repo and there is nothing to act on. Proofs are outstanding work.

The badge inverts on the lit item — `--accent-ink` ground, `--accent` digits — because the
item's own selected state is an accent fill, and accent-on-accent would hide the number
exactly while you are standing on the screen it counts.

## The header found a fourth screen with nothing to say

The first build of this screen drew a header, and the picture is what killed it: a 56px
band across the full width holding one Prompt cell at the far right and slack everywhere
else. Exactly the dead strip `2026-08/the-spine.md` deleted from the catalogue, arriving
again on a screen that had not existed when that was fixed.

The cause was a condition written as a list of exclusions — *not the catalogue, not the
collection* — which is a shape that is wrong by default the moment a fifth screen appears.
It is now `referable`, written positively: **Prompt is drawn on a grid and in focus**,
because what it copies is a round or a design in one, and the three screens that list
studies, components and loose files have none. With that cell gone the strip sums to zero
cells and `PrimaryRail` returns null, so the proof's own band becomes the top row — the
same resolution the catalogue's trail already had.

That also revealed a branch of `copyPrompt` that had never run: the *directory* line, for a
proof with nothing focused. It was unreachable before this change because that state was
the collection, which has no Prompt cell, and it is unreachable after it for a different
reason. Kept, with a comment saying so.

## The glyph, and why not a magnifier

A magnifier is what an icon set reaches for when the word is *look*, and it was wrong twice:
`zoom` in this set is already a magnifier with a `+` in it, and *look* is what the whole
tool does. What is distinctive about a proof is not that you look at it — it is that it is
**one loose file that gets deleted**. So: a single sheet with a dog-eared corner. Against
`blocks`'s three squares it reads as *one of a thing rather than a set*, and the fold is the
only mark in the set that says *provisional*. Four other glyphs here are rectangles —
`frame`, `full`, `laptop`, `tablet` — and every one of them has four corners.

## One bug that was always there and is now easier to reach

Opening any proof in focus fired `POST /__atelier/notes` and got a 500 —
`unknown design: proof/v1/cell` — twice, every time. The route resolves through
`discover`, which deliberately does not return the proof, so the server was right and
the client should never have asked: a proof gets no panel, so there was nothing for the
answer to fill even when it worked.

It predates this change by the whole life of the proof, and it is here because making the
files a destination is what put them in front of a browser console. That is the same
pattern `2026-08/the-spine.md` closes on — a second caller is what tells you which of a
component's behaviours were general — arriving one level up: a second *screen* is what
tells you which of a route's callers were ever entitled to call it.

## Left open

- `crumbs` in `main.tsx` gives the proof screen the right tab title by accident: it falls
  to `study?.title`, and the fabricated study is called `Proof`. The same line gives the
  *catalogue* a stale study's title, which is a bug that predates this and was not fixed
  here.
- The screens table in `docs/terms.md` had no catalogue row before this. Adding a proof row
  without one would have made the omission look deliberate, so both went in. That is a
  wider edit than this change strictly needed and is called out here rather than buried.
- `Header` still mounts an empty `.at-headers` div on any screen where `PrimaryRail`
  returns null and there is no rail — the proof's list is the first such screen. It has
  zero height and draws nothing, so it was left alone rather than guarded.
- Deleting the last file in `.atelier/proof/` while looking at the proof screen leaves
  `roundId` naming a round that no longer exists. `screen` now falls back to the collection
  in that case rather than drawing a blank canvas under a full set of chrome — a state that
  was reachable before and is reachable more often now.
