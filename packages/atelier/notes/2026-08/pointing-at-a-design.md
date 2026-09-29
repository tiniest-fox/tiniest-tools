# Pointing at a design

**August 2026, built.** The pin shipped: a mode in the chrome, a resolver in the frame, and
a route that appends a review pass to `notes.md`. This is a snapshot of the argument at the
moment it was decided, including the part where it departs from
`2026-08/field-survey.md`, which recommended something slightly different.

## What it does

The Pin cell in the header turns focus into a surface that catches clicks. Click a point,
type one line, and the pass accumulates in a card bottom-left. Copy it, or write it — a
write appends one line per pin to the round's `notes.md`, the same file `atelier note`
writes and `atelier brief` reads back:

```
- 2026-08-10  the totals column is too tight  ⟨ledger · button[submit] "Continue" · 148×32 · at 24,412⟩
```

Words first, anchor in a trailing bracket.

## Where this departs from the survey

`field-survey.md` recommended the pin over click-to-edit and was right about that. Its
mechanism is where this parts company. It argued that atelier had something nobody else
did — `data-atelier` validated in both directions against the live DOM, so *"a click lands
on a named region by construction rather than on a coordinate."* That is true and it is not
enough, for two reasons that pull in opposite directions.

**The corpus has no tags.** The same measurement is already written down in `TODO.md`'s
round-divergence entry: `example-field-states` carries no `data-atelier` at all, and all
three `example-marketing` designs carry exactly one, the same one. A name-only pin would
land on nothing nearly everywhere, and it is circular in the way divergence-by-tag is —
it works once tagging is a habit, and nothing makes it one.

**The value inverts.** The deeper objection, and the one that would still hold with a fully
tagged corpus. A named region can only ever address a *thing*. Most of what is wrong with a
design is not a thing: the gap between two rows, the edge that does not line up, the shadow,
the ragged right. None of that can be tagged without tagging the negative space. And where a
region *is* tagged, the pin is the expensive way to say it — "the totals column" is free to
type in chat. So the pin earns its keep exactly where the tag cannot reach, which is an
argument for coordinates as the anchor rather than against them.

## Three signals, three jobs

The correction that made it work. An early framing had this as *an `atelier read` you aim* —
that a pin's value was the measurements it arrives carrying. That is half right and was
wrong in the half that matters: **"this button is too small" is unactionable without knowing
which button**, and which button means which element in the `.tsx`, not which pixel on
screen. So the resolver reports three things and none of them is redundant:

| | job |
|---|---|
| the coordinate | what you aimed at, including the things with no name |
| the element, its own text, its `nth` among identical siblings, its ancestor chain, its nearest tag | which element — and through the text, which line of the source |
| the box, the ink, the backdrop, the spacing | what is actually true about it, so *too small* has a number |

Own text is the cheapest handle back to the source: a design is one file, so a distinctive
string in it is a grep away from the line that drew it. The failure case is a mapped list of
identical rows or an icon-only button, and that is what `nth` and the chain exist for. How
often that case comes up is the thing to measure before working harder on it.

`regionOf` in `app/lib/read.ts` was exported rather than reimplemented, so the arithmetic has
one home. A pin adds identity on top; it computes no colour, box or ratio of its own.

## The knobs line

The one thing a pin says that is advice rather than fact: whether the region it hit already
has controls filed under it. `SKILL.md`'s "when they come back with something" table routes
feedback by altitude and treats *make it bigger* as a knob the user should be dragging —
this is how that gets answered before anyone goes looking. It is also the useful half of
click-to-edit for none of the cost, which is why the `IDEAS.md` entry for that now says what
is left of it is the *jump*.

## The overlay was the wrong mechanism, and the browser is what said so

Worth recording because it looked obviously right and survived a full build and a
review before it fell over.

The first cut caught clicks with an absolutely-positioned div across the iframe, in the
chrome, converting its own coordinates into the frame's through the scale. The reasoning
was sound as far as it went — an iframe cannot be hit-tested from outside, and a design's
own handlers would otherwise get the click, so pinning a link would navigate the frame.

**It also caught the wheel.** With pin mode on, a page taller than the stage could not be
scrolled, so two thirds of it were unreachable without leaving the mode. And the marker
layer had the matching bug from the other side: markers were placed in stage coordinates
with no scroll term, so once the frame did scroll they stayed on the glass while the
content slid away underneath. The two hid each other — the overlay prevented the scroll
that would have exposed the mispositioning.

Forwarding the wheel delta would have been the obvious patch and was rejected: it scrolls
the *document*, not whatever nested scroller happens to be under the cursor, so it is
wrong for any design with an inner scroll area.

The mechanism that has none of this is a capture-phase click listener on the frame's own
`window`. React binds at the root container, which is a descendant, so capture here runs
first and `stopPropagation` means the design never sees the click. Nothing sits in front of
the design, so scroll, hover and cursor all behave natively. The frame reports its scroll
position, and because a pin's point is stored in the design's own coordinates, placing a
marker is a subtraction rather than a second source of truth.

**The cost was a keyboard affordance**, and it was not replaced. The overlay had a tab stop
whose Enter pinned the centre; a button that lands somewhere nobody meant is a fake, so
what is written down instead is that dropping a pin is a pointing gesture with no keyboard
equivalent, and that `atelier read --scope` is the route that answers by name what this
answers by position. Everything after the drop is ordinary focusable UI.

Neither failure was visible in the code or in a screenshot. Both came out of driving the
thing in a browser and asking what a *user* could reach — which is the check worth keeping.

## What was deliberately not built

**No crop.** The obvious next feature is a picture of the pinned region. It was argued and
dropped for v1: if a pin resolves properly the picture is the thing you do not need, and
reaching for one anyway is the evidence that would justify building it — evidence nobody has
yet. If it is ever built, frame the crop by the resolved element's box rather than by a fixed
radius. A radius is arbitrary against the thing being pointed at, and the resolution step
already knows the right frame.

**No pin layer.** Nothing is persisted and nothing survives a reload. A pass leaves by being
written or by being abandoned. Persisted markers would be a second record competing with
`notes.md` — with their own staleness, their own affordance sitting on top of the thing you
are trying to look at, and a reconciliation nobody would perform. Because the note is a
snapshot of what someone thought while looking at that, the staleness objection dissolves:
the line never claims to describe the design as it is now, which is the same property that
makes a dated note in this directory safe to cite.

**No second file.** Pins land in `notes.md` beside the decisions, one line each, in the order
things were said. That is the whole value of the file.

## What to watch

- Whether pins mostly say things the tags could already have said. If so the coordinate was
  not the point, and this is click-to-edit wearing a disguise.
- How often `text` comes back null — that is the mapped-list case, and it is the measurement
  that decides whether identity needs more work.
- Whether the `knobs` line changes what gets asked. It is the only line here that gives
  advice, so it is the only one that can be wrong in a way that costs something.
