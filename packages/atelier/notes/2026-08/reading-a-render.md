# An agent can check that code is correct and cannot check that a design is

*August 2026 — designed, not built.* `atelier read`, an instrument rather than a judge.
Supersedes nothing; the two numbers it corrects come from `field-survey.md`.

The design here reversed once while it was being written, and the reversal is the point
worth keeping. The first version was a **gate** — fixed checks the tool chose, pass or
fail, an exit code, a loop spinning until clean. It is wrong, and the section *Why there is
no exit code* says why: a gate answers questions the tool picked, and the agent's question
is different every time and already in its hands.

This is the gap the tool exists inside and does nothing about. An agent writing a function
can read it back and know whether it is right. An agent writing a design can read it back
and know only what it *intended*. Whether the intention survived the render — whether the
header is actually the red that was asked for, whether the sidebar actually collapsed,
whether the total is actually right-aligned — is not in the source. It is in the render,
and the only bridge today is a screenshot.

That is expensive, and it is the wrong instrument twice over: a picture costs more than
everything else in a session, and asking a model to judge a colour ratio or a 3px
misalignment from one is the perception task it is least reliable at. So the loop that
closes trivially for code — *I wrote it, let me check it* — does not close here at all.

**The thing to build is an instrument, not a judge.** Not "is this design good", which is
the question nothing can answer and which `field-survey.md` spends its length on. Just:
*what is actually true of this thing on screen, deterministically, for almost nothing.* The
agent already knows what it wanted. It cannot see. Give it eyes rather than opinions and
the reasoning it is already good at reaches the render on its own.

There is no text rendering of a design anywhere in the tool. `atelier brief` describes the
*manifest* — what was declared — and nothing describes the *render*. The only DOM reads in
the repo are `getComputedStyle` on a control-panel swatch (`app/ui/fields/Colour.tsx`,
`Colour`) and `getBoundingClientRect` for a crop box (`src/cli/shot.ts`, `scopeBox`).
Nothing reads `textContent` and no accessibility tree is taken anywhere.

Two examples out of the shipped examples alone, both computed with the `contrast()` this
package already ships, neither reliably answerable from a picture:

- `example-field-states` v2's `onPanel` specimen declares `ground: '#eef1f6'`. Its hint
  text is `muted` = `#71717a`, which is **4.83:1 on white and 4.27:1 on that tint** — it
  passes in six specimens and fails in the seventh. The specimen's own `why` says the tint
  is invented and the real value belongs to whatever system the field lands in. That is the
  design naming the risk, with nothing measuring it.
- The same round's `off` specimen puts `opacity: 0.55` on the whole field (`shared.tsx`,
  `Field`). The declared ink is `#18181b`, which is 17.4:1. The *painted* label is about
  `#808082`, which is **3.94:1**.

The second is the argument in one line. Nothing in that manifest is wrong, so no amount of
manifest lint reaches it — and `contrast()` refuses translucent input on purpose, because
a ratio "depends on what is behind it. Flatten it with `blend()` first". There is nothing
to flatten *against* without a render.

**The seam exists and already has four tenants.** `app/frame.tsx` hangs `__atelierLint` on
`window` as a lazy getter over `look()`, beside `__atelierInject`, `__atelierErrors` and
`__atelierFrame`; the CLI reads the lot through one `page.evaluate` (`src/cli/shot.ts`,
`capture`; `src/cli/manifest.ts`, `launch`). `checkTags` (`app/lib/validate.ts`) already
walks the live DOM — it is handed `document` directly. A reader is a fifth tenant on a
channel that works, not a new mechanism.

**Where the code lives is already decided.** `src/cli/shot.ts` says of itself that it "has
no DOM and must not grow one". So the walking belongs in `app/` beside `validate.ts`,
exposed as `window.__atelierRead`; `src/cli/read.ts` evaluates and prints and no more.

### The common call is one region, right after changing it

This is the shape to design for, and the summary view is the afterthought rather than the
other way round. The agent has just changed the header and wants to know what it became:

```
$ atelier read ledger --scope header

header  320×64  at 0,0
  bg      #dc2626
  ink     #ffffff   4.8:1
  pad     16px 24px
  gap     12px
  3 text nodes, none clipped
```

Roughly 35 tokens, against about 1,500 for the picture that answers it today and answers it
less certainly. Cheap enough to call after every change rather than once at the end, which
is the actual behaviour change being bought: the check stops being an event.

**It reports; it does not rule.** No verdict, no score, no exit code. The agent knows it
asked for red and can see `#dc2626`; nothing is gained by the tool also having a view, and
a great deal is lost — a tool that judges gets argued with, and a tool that reports gets
used. This is also why there is no assertion syntax: `--expect header.bg=#dc2626` is a
query language to learn, and it only serves the case where the agent already knows the
exact value. Most of the time it wants to look.

Widening out, the whole design and then the whole round:

```
$ atelier read example-field-states

field  ·  7 specimens · 10 knobs · widget, 260px

  specimen    box      nodes  min contrast        notes
  rest        260×86     3    4.83  muted hint
  focus       260×86     3    4.83  muted hint
  error       260×92     3    4.83  danger msg
  long        260×86     3    4.83  muted hint     clipped: input value
  wrapped     260×108    3    4.83  danger msg
  off         260×86     3    3.94  label       !  below 4.5 (opacity 0.55)
  onPanel     260×86     3    4.27  muted hint  !  below 4.5 on #eef1f6
```

Around 300 tokens. `--specimen <name>` reads one state at node level; `--set k=v` reads a
particular set of values, as `shot` does; `--all` scales with the round.

Note what the `error` and `rest` rows do without being asked: 260×92 against 260×86 is the
six-pixel layout jump that specimen's `why` says the set exists to catch. The design stated
a hypothesis in prose and the read tests it in passing.

### Addressing is `data-atelier`, which changes two deferred entries

If the common call is `--scope <name>`, then `data-atelier` stops being a panel-wiring
obligation and becomes **the agent's addressing system for its own questions** — the way it
points at the thing it just changed. Tagging a region liberally becomes a virtue, and the
cost of tagging one falls to nothing.

Two entries in `notes/TODO.md` are about this and both need re-reading in that light. "`--scope` should
crop to any tag, not only a declared scope" gets much stronger: a warning fired at someone
for tagging a region they have no intention of putting a knob on is fighting the primary
use case, not a minor annoyance. And "`--scope` has shrunk to a much narrower flag than it
reads as" is **wrong under this reframe** and should be struck rather than acted on —
`--scope` is not shrinking toward "part of one specimen", it is the spine of the cheapest
thing the tool does.

### Not an accessibility tree — this is the one design decision to get right

The obvious prior art is the a11y snapshot both browser-automation vendors defaulted to.
It is the wrong model here, and a probe run against a purpose-built page settles it:

- **Paint order is not in it, at all.** Flipping an overlapping banner's `z-index` from 99
  to −1 leaves the snapshot **byte-identical**, even with bounding boxes enabled. Geometry
  makes it computable *that* two boxes intersect and never *which one a person sees*.
- **Clipped text is reported in full.** The snapshot emits the whole string where only
  `"Truncated wit…"` renders. That is not a blind spot to route around, it is a false
  negative that reads as a pass.
- Contrast, overlap, occlusion, spacing and overflow are all absent.

An a11y tree models what a page *claims to be*. Design review is about what it *looks
like*, so `read` is a **paint-level** read: computed style, composited colour, real
geometry. What the a11y tree is genuinely best at — a control with no accessible name, a
duplicate label — is worth borrowing later and is not the spine.

`document.elementFromPoint()` is the mechanism that closes the paint-order gap, because it
hit-tests and therefore respects stacking. Testing a text node's own centre against itself
answers "is this actually the topmost thing here", which is the class both MCP tools
provably cannot reach and which we get for free by already being inside the page.

### What it notices without being asked

Everything above is deterministic and costs nothing once the page is open, so `read` should
compute it whether or not anyone asked and print it as a flagged line beside the answer.
These are **advisory and nothing more** — no exit code, no failure, nothing blocked. The
value is that the agent's attention gets pointed at something it had no reason to look for
while it was busy confirming the header went red.

| noticed | today | who else ships it |
|---|---|---|
| a design that did not mount, or an import that failed | detected, no exit code | Storybook, as a smoke test |
| manifest lint | `checkMeta` … `checkInjection` | — |
| a zero-height or zero-width box | nothing | nobody |
| clipped or overflowing text | nothing | **nobody — built and withdrawn, see below** |
| something painted over a text node (`elementFromPoint`) | nothing | IBM only, for focus |
| a text node under 4.5:1 against its **painted** backdrop | nothing | axe, but it gives up on gradients and images |
| how many distinct type sizes, colours, radii, spacings | nothing | stylelint plugins, **on CSS source only** |
| a knob that moves nothing anywhere | nothing | nobody |
| how far the round's designs actually diverge | nothing | Scout, in research only |

The last two are round-scale rather than call-scale and should not run on a
`--scope` read — they are what `read` says when asked about a whole round, not noise
attached to a thirty-token question.

Three of these deserve their reasoning written down, because each is a place the rest of
the field stopped and the reason it stopped does not apply here.

**Clipping is the check nobody ships, and the blocker is not difficulty.** `scrollWidth >
clientWidth` is one line. Siteimprove built the rule, shipped it, and *deprecated* it as
too strict an interpretation. The stated blocker across the field is that rendered
geometry cannot separate intentional truncation from a bug without knowing design intent —
and a design scaffold is the one place intent is declared. `example-field-states`' `long`
specimen says outright that "truncation with an ellipsis is the choice made here". Every
other tool has to guess. This one is told.

**Contrast is checkable further here than axe manages.** axe composites opacity correctly,
which covers the `off` case, but returns *incomplete* — neither pass nor fail — for text
over any `background-image`, any gradient, or anything partially obscured, so a gate that
fails only on violations passes all of it in silence. A design declares `frame.ground`, so
the backdrop is known rather than inferred.

**Value sprawl is reachable only this way.** Counting distinct font sizes, colours, radii
and spacings is real design discipline and it is what the shipped design linters actually
measure — Wallace caps `max-unique-font-sizes`, `stylelint-scales` catches values off a
scale. All of them read *stylesheets*. Designs here are inline-styled JSX, so a stylesheet
linter sees nothing whatsoever. The rendered DOM is not the cheaper route to this check, it
is the only one.

The knob check is the one the tool has wanted since a round recorded a value silently
failing to apply. Set each knob off its default, re-read, diff the text. A knob whose read
comes back byte-identical did nothing. It is "moves something *somewhere*" — `danger`
legitimately moves only `error` and `wrapped` — so only a knob that moves nothing anywhere
fails, and the report names where the others landed. A read-versus-read diff is strictly
better than the image diff first proposed for this: it says *what* changed, so the
silent-fallback case reads as `font-family: computed "SF Pro Text", declared "SF Compact"`
rather than as two pictures that happen to match. Read it with the dependent-knob entry
below, which is where most of its false positives come from.

The divergence check should not be byte-equality, which is what the first draft of this
entry said. Scout (CHI 2020) already defines the metric and it was built for exactly this
failure: three components, each normalised to [0,1] — mean position change, mean size
change, and mean absolute change in *pairwise element-centre distances*. The third is the
one that matters, because it is what separates a rearranged layout from a recoloured one.
It runs on `getBoundingClientRect` output we already have, it is a few dozen lines, and it
was validated with eighteen designers. Nothing else surveyed is close to shippable —
the DOM-geometry lineage it belongs to is Java and Firefox-46-era, and the one comparable
metric from the LLM literature released no code and reports a different distance function
in each version of its own paper.

**But report it, never gate on it.** Every metric of this kind scores a colour swap as
different and a genuine information-architecture change as similar. It is a smoke alarm,
and anything that gates on a smoke alarm gets gamed by whatever is being measured. It also
lands on the wrong side of the declared/undeclared split below: nobody declares a
divergence target, so there is nothing to hold the round to.

The check is vacuous in a one-design round and is skipped there rather than passed.

Worth stealing while in here: **ReDeCheck's vocabulary is the field standard** for the
geometry failures above, and having names for them is most of the value — *element
collision*, *element protrusion*, *viewport protrusion*, *small-range layout*, *wrapping
elements*. It needs no oracle, no mockup and no baseline, which is why it fits a design
that was written five minutes ago. The honest caveat comes from the same lineage: VISER
and Verve exist **because** DOM geometry over-reports, and their whole job is re-sorting
its output into true positive, false positive and *not human-observable*. That third
category is most of why none of this is allowed to fail a build.

### Why there is no exit code, and what it costs

An earlier draft of this entry made `read` a gate — every line above a pass-or-fail check,
non-zero on any failure, spun in a loop until clean. That was the wrong instrument and it
is worth recording why, because a gate is what everyone reaches for.

A gate answers questions **the tool chose**. The agent's question is different every time
and it already has it: *I set the header to red, is it red?* Nothing the tool could have
pre-decided helps with that, and a verdict actively gets in the way — it invites arguing
with the tool instead of reading the number. The failure it was guarding against is also
not the real one: an agent that never checks its work is the problem, and that is fixed by
making checking cost thirty tokens, not by refusing to proceed.

The field's own experience says the same. Siteimprove withdrew the clipping rule as too
strict; VISER and Verve exist because DOM geometry over-reports and needs a
*not-human-observable* bucket. Every one of those is a false-positive problem, and a
false positive in a report is a line you skip while a false positive in a gate is work.

What this gives up, stated plainly so nobody has to rediscover it:

- **`pnpm check:examples` gets no teeth from this.** It still needs `shot`'s missing exit
  code, which is its own entry, and that fix is now wholly independent of this one.
- **Nothing forces the check to happen.** A `read` nobody calls is worth nothing, so the
  skill has to make it the reflex, and the looking table is where that lands.
- **Advisory flags will be ignored sometimes.** That is the correct trade at a fifth of
  expert recall — a flag that is wrong a third of the time is useful in a report and
  intolerable in a gate.

If something automated is wanted later it should be a separate opt-in mode over the same
read, and it should be argued on its own terms rather than smuggled in as a default.

### What survives of declared expectations

`expect` was specced here as a manifest field so the gate could tell intentional truncation
from a bug. With no gate, most of that motivation goes — and the ratio was wrong anyway.
The common expectation is *transient*: held for one turn, about one change just made,
answered by reading the value back. Writing that into the design file is noise.

A residue is real, though. Some expectations are genuine, durable properties of a design —
`long` exists precisely to truncate, and that is as much a part of what the specimen claims
as its `claim` string is. For those, a declared `expect` turns an advisory flag from
permanent background noise into a fact: clipping in `long` is the design working, and
clipping in the other six is worth a line. That is a reporting improvement rather than a
gate, and it is small enough to leave until the flags have annoyed someone.

Note the polarity if it is ever built, because the first draft had it backwards. `waive`
says "ignore this", which is an admission. `expect` says "this is the point", which is a
claim the design is making — and the prose `why` is already where it is explained to a
person.

### Two things to decide

Whether `read` also runs axe-core in the frame and reports down the same channel. It is a
small addition to a mechanism that exists, and 105 rules for one dependency is a good
trade on the face of it — but note what is actually bought. The overwhelming majority of
those rules are markup and ARIA, which is the half a design round cares least about; the
render-dependent handful is `color-contrast`, `link-in-text-block`, `target-size`,
`p-as-heading` and `scrollable-region-focusable`. `target-size` has been off by default
since 2022, so it has to be force-enabled the way Lighthouse does. Against that, this
package's whole parsing budget today is one regex.

Whether contrast is a *check* or only a *fact*. Reported as a fact it informs; enforced as
a gate it will fire on deliberate low-contrast decoration and drive `expect` declarations
into designs that should just be told apart from body text. The safer first cut is: fail on
text inside a tagged region, report on everything else.

### The paper this entry defers to computes almost nothing

Worth knowing before treating DesignRepair as the model to copy, because reading its
shipped repository rather than its prose changes what it is. The whole pipeline holds
exactly one numeric threshold — `MIN_TOUCH_SIZE = 44`, commented as "a common
recommendation" and wrong for its own knowledge base, since Material specifies 48dp. There
is no contrast calculation anywhere, and nothing for overlap, overflow or alignment. It
harvests `getComputedStyle` over the rendered DOM exactly as proposed here, and then hands
the values to GPT-4 along with retrieved guideline prose and asks. No screenshot is ever
attached, so its advertised "user-perceived rendered view" is the CSSOM.

Two consequences, pointing opposite ways.

Its numbers are softer than `field-survey.md` presents them. The 86.6/89.3 quoted there is the
*repair* row; detection is 87.3/92.1 on one dataset and 90.9/83.3 on the other. Ground
truth is a few hundred violations hand-labelled by the authors, to the authors' own
definition, with no inter-annotator agreement reported — so what is measured is GPT-4 with
good retrieval, scored by the people who wrote the prompts.

And the read specified above would be *more* rigorous than the state of the art, not less.
The same extraction, followed by arithmetic instead of by a language model. That is worth
saying plainly because the instinct when citing a paper is to assume it does the hard part.

What is genuinely worth taking is the corpus rather than the method: 228 machine-readable
do/don't strings under an aspect taxonomy, Apache-2.0. If a principles file is ever seeded
per repo, that is the shape and it already exists.

### One number in `field-survey.md` that does not survive checking

The paired entry cites Playwright MCP's published table — a snapshot at ~200–400 tokens
against ~3,000–5,000 for a screenshot — as evidence that pictures are the expensive way to
ask. The direction is right and the multiplier is not. The figure is a vendor stock phrase
that landed in one bulk docs commit with no methodology, and Vercel's docs reuse the same
two numbers for a different comparison entirely. Measured against the published patch
formula, a 1280×720 screenshot is about **1,196 tokens**, not three to five thousand; that
range needs a 2× retina capture. Meanwhile Playwright's own issue tracker has snapshots
reaching 25,000 tokens on real pages, and Google deleted its estimates rather than defend
them.

Left uncorrected in `field-survey.md` on purpose — a dated note is not
edited after the fact. Recorded here because the argument for `read` should rest on what it
answers *with certainty*, which is the durable half, rather than on a token ratio that
moves with the viewport and the page.

### What this blocks and what it changes

Blocking: `reviewing-a-round.md` cannot be written honestly until this exists, since what
it prescribes is calling this. Nothing else waits on it — in particular `pnpm
check:examples` does *not*, because this has no exit code; that entry needs `shot`'s
missing one and needs it independently.

Knock-on if it ships: the skill's looking table gains a row above every other, because the
cheapest look becomes not looking; the rule against shooting while writing the first pass
inverts into a rule *for* reading while writing; and `notes/2026-07/silent-failure.md`'s third failure
mode — the design that kept rendering, degraded — gets a detector for the mechanical part
of it, though the advice to read the pictures survives for the rest.

What does not change, and should be said because the temptation will be strong: this
replaces none of the looking. It answers *did what I intended happen*, which is a different
question from *is this any good*, and only the first one has a deterministic answer.

