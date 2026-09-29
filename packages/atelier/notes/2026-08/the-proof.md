# Every rule in the scratch brief is wrong for a look at what already shipped

*August 2026 — built.* `.atelier/proof/`, a flat directory of looks at components that
already exist. Supersedes nothing. It reuses a word once: `2026-07/the-exhibit.md` is
titled after a *bench* that was built and deleted, and that was the other candidate name
here — it was rejected because `app/frame.tsx` and `app/ui/Grid.tsx` still say *bench*
informally for the specimen sheet, so the word has a live meaning already.

## The shape that was missing

An agent that has just built a component wants to look at it. There were two ways to do
that and both were wrong.

The first is to boot the host application. That is what agents actually did, and it is
the behaviour this exists to remove: it wants auth, seeded data and a route, it takes
minutes, and it fails for reasons that have nothing to do with the component.

The second is to open a study. Cheaper, and wrong in a way that matters more, because it
puts scratch in the record. A study is dated and kept — that is what pays for naming a
design question, a round, a claim and a reason. `.atelier/CLAUDE.md` is explicit that a
mockup is evidence of what things looked like when a decision was made. A look at a
component that already exists decides nothing, so filed as a study it is debris sorted by
date into the middle of the decisions.

So the proof is not a lighter study. It is a different unit, and the test that separates
them is what happens tomorrow: a round is worth more later than it was on the day, and a
proof is worth nothing the moment its question is answered.

## The four inversions

Everything load-bearing in `templates/scratch-CLAUDE.md` — which ships to every host repo
as `.atelier/CLAUDE.md` — is false here. This table is why the proof needed its own brief
rather than a paragraph in that one.

| the rule | why it exists | why it does not reach a proof |
|---|---|---|
| **Do not import the subject** | a mockup importing what it redesigns drifts silently, and you cannot hang a knob on an import | the built thing *is* the subject, deliberately, and drift is what you want: a proof that shows yesterday's component is worthless |
| **Do not refactor old explorations** | the mockup is the only copy of what things looked like when the decision was made | there are no old proofs — a proof that has answered its question is deleted, not preserved |
| **Duplication with the real component is expected** | a design redrawing the header in 200 lines is the argument, not debt | there should be no duplication at all; a proof that redraws anything has stopped being a proof |
| **Frozen versus alive matters** | a round reaching into live code rots when the app moves, and that is the price of it having been accurate | it does not matter, because the repair is `rm` — the whole paragraph is a trade nobody is making here |

That last row is the one that took longest to see. `.atelier/CLAUDE.md` spends its longest
paragraph on rounds that stop rendering, and the warning that nothing detects it because
the old screenshot is still on disk. For a proof that is not a hazard at all: a file that
stops rendering is a file whose job is over.

## Why not a round holding one design

Because a round is the unit of a *question*, and a proof has none. `the-exhibit.md` (24)
already settled the neighbouring case — either a design contains everything that needs
comparing, or it is a standalone screen — and this is the same cut one level up. A round
with one design in it is a question with one answer, which is not a question.

The mechanical consequence is that a proof has no claim and no `why`, and that turned out
to be free: `Meta`'s fields are all optional, `app/frame.tsx` defaults `controls` to `{}`,
and `checkMeta` only validates `frame`. A file with a bare default export already rendered
before any of this was written.

## The seam, and why it is where it is

The implementation is one function kept *out* of `discover`.

Every command that writes — `adopt`, `inject`, `new`, `note`, `export` — finds its target
through `discover`, and `roundDirFrom` with no ref returns the first study's latest round.
So the first design tried here, a synthetic study returned *from* `discover`, was wrong in
a way that was not obvious: a bare `atelier adopt src/ui/Card.tsx` would copy a frozen
component into a directory defined as deletable and report success. `inject` was worse —
it reads the study name off the parent directory, so every seeded design would have been
labelled `.atelier`. `roundMarks` in `worktrees.ts` was a third: it hashes every `.tsx`
under every round to decide which checkouts are worth offering, and a per-checkout
directory that changes hourly makes every worktree differ from main forever, quietly
turning that filter off.

Five guards would have fixed all of it, and the sixth command — written next year by
someone who has never heard of the proof — would have been wrong again. So `discover`
keeps meaning *real studies*, `withProof` is called at exactly the five readers that
should see one, and everything else is safe by construction rather than by vigilance.

`withProof` **appends**. Five call sites read `studies[0]` as "the newest real study",
which is what a bare ref means, and prepending would have silently redirected all of them.

Refs needed no grammar change at all, in either parser. `resolveRef` tests the first
segment against `MONTH_RE` and, failing, reads it as a slug; `app/lib/refs.ts` arrives at
the same answer independently. So `proof`, `proof/glyph` and `proof/v1/glyph` all resolved
before a line was written. Three other things were already free: the file watcher's
`tracked()` is depth-agnostic, Tailwind's `@source` glob covers the whole `.atelier` tree,
and `server.fs.allow` already includes it.

## The fabricated fields

A proof is presented to the rest of the tool as a `Study` holding one `Round`, which is a
disguise, and the honest thing is to say which parts of it are invented and why they are
safe.

- `month: ''` — there is no `YYYY-MM` directory. `MONTH_RE` cannot produce an empty
  string, so `2026-08/proof` names nothing and the month disambiguation has nothing to
  disambiguate.
- `created: 0` — already the value meaning "the directory records no day", which is
  exactly true of a flat one. `createdFrom` refuses an mtime fallback and so does this.
  It also guarantees the proof never wins a newest-first sort.
- `name: 'v1'` — both ref grammars recognise a round segment by `/^v\d+$/`, so any other
  name would be read as a design name and the grammar would fork.
- `shotsDir` sits *inside* the proof directory, so `rm -rf .atelier/proof` takes
  everything. A proof leaving artefacts behind after deletion is the one way this could
  accumulate without anyone noticing. `savedDir` is named and never written — see the
  panel section below.

## A proof has no panel, and the first answer here was wrong

The build allowed saves, on the reasoning that the panel offers Save on every focused
design and that the artefact dies with the directory anyway. Looking at it settled it the
other way, in about a second: a proof declares no `controls`, so the panel arrives holding
nothing but its own explanation of why it is empty, with a Save button under it. A panel
whose entire content is an apology is worse than no panel.

And the objection to the save was the real one. A saved JSON is *the decision* —
`.atelier/CLAUDE.md` calls it the one thing meant to travel out of the directory — so one
keyed to a file that will be deleted next week is a record of nothing, found months later
by someone with no way to learn what it referred to.

So: `showTweaks` excludes a proof, and the save route resolves through `discover` alone,
which makes a proof unsaveable by construction rather than by the chrome declining to
offer it. `savedDir` survives on the synthetic round because `Round` requires it and
`currentShot` reads it, and it is never written.

The Panel **cell** stays and goes inert, which is the distinction the cell already drew
for a locked export and which turned out to be exactly right here. Inert is for a control
unavailable *now*: the panel can exist in this document, just not for this design, so it
returns the moment you focus one with knobs. Absent is for a control that can never exist
in any state of the document — a locked export — where holding permanent dead space is a
lie with a dimmer on it. A proof is the first case.

The general lesson is the one this repo keeps relearning: the reasoning about the panel
was sound and the picture of it was not, and only one of those is evidence.

## The sheet strips down to the widget and centres it

*Written before `fit` existed, and still live for the case it describes.* A proof declaring
a widget frame goes to the sheet; the default no longer does, because `fit` sends it to the
stage instead. What follows is why the sheet strips down when it is reached at all — and it
is also where the argument that produced `fit` started, because stripping the sheet to a
lone centred widget is most of the way to admitting the frame was never the point.

Three things came off the specimen sheet for a proof, in the order they were noticed by
looking: the missing-claim placeholder, the per-specimen handoff `json`, and finally the
name itself. Each was defensible in isolation and the set of them was not — what was left
above the widget was a name repeated from the tab under a caption band explaining what it
did not have.

The name is the interesting one, because there is a written reason for keeping it even
when a design has one specimen: stepping the designs rail walks between sets of one and
sets of four, and a caption that appeared and vanished would move every other line on the
canvas. That reasoning does not reach a proof. The rail and the Prompt cell already say
which one you are on, and with the claim and the argument gone there was no caption for
the name to belong to.

Two mechanical consequences, both needed for a proof that exports several specimens:

- `.at-sheet__case--bare` spans **one** row rather than four. The four bands exist to make
  papers land level under captions of differing heights; with no captions there is nothing
  to level, and leaving the span at four would place the paper in the first band and
  reserve three empty ones beneath it.
- `.at-sheet--bare` switches `auto-fill` to **`auto-fit`**. This is what makes centring
  possible at all rather than a preference: `auto-fill` keeps the empty tracks it creates,
  so the row is always full width and `justify-content` has nothing to distribute.
  `auto-fit` collapses them. The track *minimum* is unchanged, so the reason `auto-fill`
  was chosen — a floor below the widest paper lets grid draw one paper over the case
  beside it — still holds.

A study keeps the left edge, and the difference is not decoration. Papers there start
where the captions above them start, and captions read from the left. With no caption
there is nothing to align to, and a lone widget pinned to the left of a wide canvas reads
as a page that failed to finish loading.

## What the seed writes, and the one thing that fails silently

`atelier proof <path>` writes one file: a live import of the component, and a default
export that **takes no props**.

That last part is the only rule the file has, and it is there because getting it wrong
fails the way this repo is most afraid of. The frame hands a design its knob values as
props; with no `controls` that is an empty object. So a file re-exporting the component
directly renders it with every prop `undefined`, keeps drawing, prints nothing, and shows
a picture of something that is not the component. `2026-07/silent-failure.md` is the
general form of this and the seed comment cites it.

Writing the seed also turned up a real instance of the same class, unrelated to the proof
and older than it. `specimensOf` returns null for a design with no `specimens` export, and
`app/lib/read.ts` only filled in a frame when it had a specimen cell — so **every lone
widget reported itself as a page**: laid out at its declared width, and described by
`atelier read` as taking its width from the chrome. It had never been hit because every
widget round in this repo happens to export specimens. `atelier proof` seeds a lone
widget, which made it the default. Fixed by reading the frame off `meta` when there is no
cell.

## What building two proofs taught, which the skill did not say

The first proof of `Field` wrapped it in `at-tweaks__body` and looked subtly wrong —
tight, ungridded, no rules between rows. Nothing was broken. Every rule that lays a field
out is a direct-child selector on `.at-tweaks__knobs`: the 84px label gutter, the row
padding and negative margins, the hairline between rows, the toggle's single-column
exception. The component draws a row and almost none of its own layout.

That is the commonest way a proof can lie, and it is `silent-failure.md`'s class exactly —
it renders, the console is clean, and the layout is merely *different*, which reads as the
component being wrong rather than the harness being wrong. Importing the component and its
stylesheet is not enough; you have to copy the element it sits inside, class name and all.
`references/proof.md` now says so, and it is the only rule in that file that came from
building one rather than from reasoning about one.

## `fit`, and the version of it that was wrong

The proof forced a third answer to a question `docs/terms.md` said had two. A page fills
the viewport and a widget declares a width, and a proof wants neither: you do not know how
wide the thing is, and the whole point is not having to decide before looking.

**The first implementation sized the mount `width: max-content; max-width: 100%`** and the
reasoning for it was tidy — an intrinsically-sized thing gets its own size, prose wraps at
the cap, a fluid layout takes the cap. Two of those three are false. `max-content` only
ever *shrinks*: anything expecting to be handed a width gets its content width instead, and
every internal `1fr` or `flex: 1` collapses on the way.

It took a picture to see. The panel-row proof came back **241px wide against the app's
316**, and at 241 a line of text wrapped that does not wrap in the app. A harness that
manufactures the defect you are looking for is worse than one that shows you nothing — this
repo's oldest argument, arriving from a new direction. The header-row proof came back at
811px rather than filling its bar, because the grow cell shrank to its own text.

**The version that works separates layout from capture.** The design is laid out at the
full viewport, exactly as a page is, so fractions resolve the way they do in the app. Only
the *picture* is cropped, to the union of what was actually painted. A 64px mark comes back
64px; a row that fills its bar comes back at the bar's width; nothing had to be declared.

What it cannot do is invent a container, and that limit is worth stating rather than
discovering. A component whose width comes from the pane holding it has no width of its own
to measure — the panel row is 316px because the panel is, not because the row is. So the
proof reproduces the pane, which is the same rule as reproducing the class names its layout
is keyed to, and the width written in that file is not a workaround.

One incidental find, and a general one: `specimenFrom` in `src/cli/read.ts` rebuilds the
page's report field by field at the process boundary, so a field added to the walk and to
the printer reached neither. `atelier read` reported a fit as a widget with the right number
beside it for half an hour. Anything added to that report has to be named in three places.

## Two skills, because the trigger is the whole problem

The proof started as `references/proof.md` inside the atelier skill and that was wrong,
for a reason that has nothing to do with the content: **an agent that has just built a
component and wants to look at it never loads a skill described as "design screen options
the user can look at and tweak live".** The description is the trigger, the trigger is
matched against the task, and *comparing visual directions* is not the task. The one reader
the proof exists for was the one reader who could not find it.

So `atelier-proof` ships as its own skill — `templates/proof-skill/`, seeded to
`.claude/skills/atelier-proof/` — with a description written in the words someone actually uses:
test the UI, check the component renders, screenshot this, does this look right. `atelier`
keeps one short section pointing at it, and the proof skill points back for the case where
a look turns into a design question.

`ensureSkill` took a name and a source directory to make this possible; it had both
hard-coded before. `pruneReferences` then removed `references/proof.md` from host repos on
the next command, which is exactly what it was built for and the first time it has been
used in anger.

The content lives in one place — the skill. `.atelier/proof/CLAUDE.md` stays as the short
version, because it is the file an agent is *nearest* when it is writing one, and a nested
brief cannot get its rules by omission from the brief above it.

## Three things the chrome does not draw for a proof

Each was found by looking rather than by reasoning, and each removes something rather than
adding it.

**No grid.** `?p=proof/v1` is not a screen. A grid is where you choose between designs in a
round — name, claim, argument, side by side — and a proof has no claim and no siblings it
competes with, so the screen was a wall of *no claim — add meta.claim* over things nobody
is choosing between. The route resolves and falls through to the collection, which is where
the files are listed anyway. Escape out of a proof goes there too.

**No Study cell.** That cell names the round-level screen you would step back *to*, and a
proof has none. The Collection cell beside it is already the whole way out, so a second
cell pointing at the same place is a route that looks like a choice. Removing it deleted
the `studyLabel` prop that had been added a few hours earlier to relabel it *Scratch* —
the second answer was smaller than the first, which is usually the sign it is right.

**No full-size first paint.** A fit lays out at the viewport, so an unmeasured one drew at
full stage size and snapped to a fraction of itself a frame later. Collapsing the wrapper
until the first measurement fixed half of it; the other half was one level up, where
`focusFits` reads `metaMap`, which is populated by *importing the module*. For the first
frames there is no `meta` and the stage drew a page. Treating *frame not yet known* as a
fit rather than a page is the fix: guessing page draws it big and then shrinks it, guessing
fit draws nothing for two frames and then draws it once, at its size.

A ~1-frame, 3px sliver survives — the design's own first commit, before the stylesheets it
imports have applied. Gating on the frame's `ready` signal does not help, because `ready`
is announced on mount, before the design module has loaded. The complete fix is the one
`TODO.md` already names for widgets thumbnailing as pages: **the chrome cannot know a
design's frame until it has imported it**, and putting the frame in the manifest solves
both. That entry records what it costs.

## Left open

- `atelier note proof "text"` writes the literal word "proof" into the newest real round's
  notes. That is the loose-ref fallback in `note.ts` behaving as it always has — a ref it
  cannot resolve becomes part of the note text — and it is not new. It will look new.
- Nothing prunes a proof. The only thing that will ever mention a stale one again is
  `atelier list`, which is why it prints them in a block of its own.
- The `Prompt` cell still appears on a proof; what it copies changed, but hiding it would
  mean threading a new prop through `Header` and `PrimaryRail`.
- Whether a proof should be able to declare `controls` at all is undecided. Nothing stops
  it, and the seed does not suggest it. If turning a knob is the point, the honest answer
  is that the question has become a study.
