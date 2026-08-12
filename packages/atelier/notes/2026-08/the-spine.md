# The strip ran out of width, so four cells went down the left edge

*August 2026 — built.* `app/ui/Spine.tsx`, a 48px column of destinations, and the reversal
of one rule in `2026-07/the-exhibit.md`. Settled in
`.atelier/2026-08/header-load/v2`; `saved/side-rail.json` holds the values.

Supersedes nothing. It contradicts one decision in `2026-07/the-exhibit.md` — *inert rather
than hidden* — and narrows rather than replaces it; that note stands and its rule still
governs the two cases named at the end of this one.

## The number nobody had

The complaint was that the header was overloaded on the horizontal. Everything in v1 of the
round was an arrangement — hide the irrelevant cells, move the canvas controls onto the
canvas, drop the labels, replace the nav cells with a trail — and none of them moved the
number much, because nobody had measured the number.

Measured at a 1280 viewport, which gives the strip 1222px:

```
cellWidth = max(labelWidth, valueWidth) + 41      (20px padding × 2, + 1px rule)
```

Ten cells, so **410px of chrome before a single word is drawn** — 33.6% of the strip. The
content wanted 938.91px on the grid. Total intrinsic demand 1348.91 against 1222 available:
**127px over.**

And it was already overflowing, silently. `.at-header` reported `scrollWidth === clientWidth`
at every width tried, which is why this went unnoticed for as long as it did. The flexible
summary cell — `flex: 1 1 0%` — was absorbing the entire deficit: its slot collapsed to 1px,
the cell held its 41px of padding and border, and `5 designs · v1` was clipped away to
nothing. A cell spending 41px to display zero characters, and a container reporting health
because the one thing that could shrink had shrunk to nothing.

In focus it was worse in a different way: demand 1240 against 1222, so every cell in the row
shrank one to three pixels below its content width and *every value in the strip* was clipped
by a couple of pixels at once.

## What the measurement killed

The round was built on the assumption that the captions were the cost — that `COLLECTION`
over `Studies` and `VIEWPORT` over `Full` meant the uppercase label was setting the cell's
width. It is true of **one cell of ten**: Collection, by 5.11px. Nine are sized by their
values.

So removing the labels buys a line of height and almost no width. `one-line` in v1 was built
to do exactly that and its claim was corrected in place rather than left standing, which is
the only edit made to a round after it was looked at.

## Why a column and not a better row

Five directions in v2, each measuring its own fullest row, its slack, and the height of the
whole chrome. At 1280, focus, with a second checkout and a study somebody named:

| | fullest row | slack | chrome tall |
|---|---|---|---|
| as built | 1222 | 41 | 134 |
| one row only | 1127 | 107 | 44 |
| one place cell | 880 | 400 | 139 |
| two rows | 777 | 503 | 127 |
| toolbar | 770 | 454 | 119 |
| **side rail** | **677** | **551** | 139 |

The gauge reports the fullest *row*, and getting that wrong first was instructive: summing
the rows scored two rows of five as worse than one row of ten, when only one row can clip.

Two things fell out of the set that were not in any brief.

**Splitting into rows does not buy width by itself.** `two-rows` only reached 777 because
sharing the existing rail *forced* it off the cell — a cell is a label stacked over a value,
needs 56px, and the rail is 39. So the two-row direction arrives at the toolbar one row at a
time. `one-row-only` is the control for that: it kept the live tabs with the same padding and
landed at 1127, barely better than today, while cutting the chrome from 134px to 44.

**Both real winners get cells out of the row.** `toolbar` does it by abandoning the cell;
`side-rail` does it by moving four cells onto an axis that was empty. The column was chosen
over the toolbar because it keeps the cell — the labelled value is the one thing in this
chrome that makes an unfamiliar control legible, and 48px is a cheaper price for the width
than every caption in the header.

## The line that decides what goes in the column

**Every cell in the strip is about the thing on screen; everything in the spine is a place you
could go.** The wordmark, Worktree, Catalogue and Collection are destinations. Study, summary,
Prompt, Viewport, Zoom and Panel are properties of what is being looked at.

That division is what pays for the spine having no labels. An unlabelled 13px glyph is a thing
you learn rather than read, and the reason it is survivable here is that you never have to ask
whether one of them is a viewport — a viewport is never in the column. Had the split been
by frequency, or by "what fits", the icons would have had to be learned individually.

Two consequences of the same line:

- **The mark is not a button.** It stands where the wordmark cell's mark stood, so the one
  fixed point on screen has not moved, and it does nothing — the collection is the `home`
  item directly beneath it, and two adjacent controls doing one thing is a route that looks
  like a choice.
- **The checkout is at the bottom.** In the strip it was first, because a checkout contains a
  collection contains a study and the row read outside-in. A column has no outside-in; what it
  has is a bottom, which is where the thing about your session rather than about the material
  goes. It is also the only control in the column that does not navigate within the tool —
  picking one leaves this gallery for another origin.

## Not a rail

`rail` was already spent twice on horizontal strips of tabs — `TabRail`, `PrimaryRail`, and
`Header`'s `rail` slot. A second Rail meaning a column would have made the axis unguessable
from the name, which is the failure `docs/terms.md` exists to prevent.

A **spine** runs down an edge and everything else hangs off it, which is also what this does
to the layout: it is the outermost thing on the page, and `.at-app` became a two-column grid
around it rather than the spine being placed inside anything.

## The reversal, and what survives it

`2026-07/the-exhibit.md` decided **inert rather than hidden**: Viewport, Zoom and Panel are
held in place and greyed outside focus, because a cell that vanishes and returns jumps the row
under a pointer already moving toward it.

That is reversed for the outside-focus states. They are now absent. The argument the old rule
makes is about a pointer already in flight toward a cell, and it depends on the cell coming
back during a movement the user is mid-way through. Viewport and Zoom do not change within a
screen — there is no stage on the index or the grid, and no route from either to a viewport.
Crossing between screens repaints the strip, both rails and the whole canvas, so the jump the
rule protects against has already happened for larger reasons.

**`2026-08/dependent-knobs.md` is not a precedent for this, and it would be convenient to
pretend otherwise.** That round chose *withheld* over *dimmed* for a knob another knob gates —
hidden, not inert — and its own notes say it settles "against the header precedent … a fixed
cell row, and a scrolling panel goes the other way." So the line drawn there was **fixed row
versus scrolling list**, and it deliberately left the header on the inert side. It reached the
same verdict on different grounds: a dead row in a scrolling list costs scroll distance and
cannot be reserved, whereas a dead cell in a fixed row costs 41px.

Worse for tidiness, a gated knob returns when you flip the knob above it, with no screen change
at all — so by *this* note's line the panel should have stayed dimmed. The two lines genuinely
disagree, and neither subsumes the other. What they share is only the conclusion. If a third
case ever needs deciding, the question to ask is the one underneath both: **does the space a
dead control holds protect something the user is aiming at, or does it just cost?** In the
panel it cost. Across screens it costs. Between designs inside focus, it protects.

**The rule survives wherever the cell returns without a screen change, and there are exactly
two such places.** Both are worth naming because they are the cases the rule was actually
written about:

- **A widget.** A specimen sheet has knobs and a design and no viewport. You reach it by
  choosing a design, which is a step inside focus, so Viewport and Zoom stay held and greyed.
- **`tweakless`.** A proof, or a blocked catalogue entry: there is a panel, and it has nothing
  for *this* design. Step onto one with knobs and the cell is live again — again inside focus.

The locked-export case, which `the-exhibit.md` already carved out in this direction, is
unchanged: the panel cannot exist in any state of that document, so the cell never comes back
and holding dead space for it was a lie with a dimmer on.

## Four things only the built version could show

None of these were visible in the round, because a mockup draws the states somebody thought
to draw and the app has to draw all of them.

**Hiding cells emptied a whole strip.** On the catalogue's index and its directories there is
no study to name, no summary, no round for Prompt to reference and nothing focused — so once
the greyed cells went, the header was a blank 56px band with a rule under it and the trail
pushed below. `PrimaryRail` now returns null when it would draw no cells, and on the catalogue
the trail becomes the top row, which is where a path belongs. The rule generalises the change
one level up: a strip with nothing in it is not drawn, for the same reason a cell that can do
nothing is not.

The count deliberately excludes the summary. It is the flexible cell and its job is holding
space open for the others, so a strip containing only an empty one contains nothing.

**Prompt on the collection was a bug wearing a cell.** What it copies is a reference to a
round; `copyPrompt` resolves none from a list of studies, so the only thing the button could
ever do on that screen was raise *"Nothing on screen to reference yet"*. It survived being
useless because it was one of nine cells. With the strip down to two it was the only control
on the screen, and obvious. Gone on the index now.

**`atIndex` is not "on the collection".** It is `main.tsx` state meaning *the URL carries no
round and no design* — which the catalogue satisfies too. Wired to the spine's Studies item it
lit Studies while you were standing in the catalogue. The cell this replaced read
`screen === 'index'` and so does the spine, and the prop is called `atCollection` so the next
person does not reach for the state with the tempting name.

**The slack is not a cell.** On focus there is no summary, so the growing cell is ~800px of
nothing, and it took two wrong attempts to see why that is not a styling problem. Bordered, it
reads as a cell with something missing from it — a wide box with a rule on one side asks the
reader what is absent. Unbordered, which was the first fix, the box beside it loses the rule on
*its* left and Prompt floats in the middle of the strip with nothing anchoring it. Both are the
same mistake: treating the slack as an object that needs the right border treatment.

The slack is **the last cell on the left being wider**. So `grow` moves rather than belonging to
one cell — the summary takes it on the grid and the index, Study takes it in focus — and the rule
before the sizing group is then one the row already owned instead of one a spacer had to borrow.
CW spotted this from the picture and it is the better shape by a clear margin: it deletes a `Cell`
prop, a CSS rule and a concept.

`blank` survives as a last resort for a focused catalogue entry, which belongs to no study and
has no summary. An empty cell is right *there* precisely because it is not empty of purpose:
holding the sizing cells against the right edge is the job, and its rule is the divider.

## The checkout's menu, and the coupling it exposed

Reported after the fact, because this checkout has one worktree: `worktrees.length > 1`
is false, so the checkout item never renders here and neither of its bugs is visible in
the gallery on this machine. A **proof** of `Spine` with three fixture checkouts is what
made them reachable — the case for `.atelier/proof/` in one example.

The first bug was ordinary: the item was the only one not a direct child of the flex
column — it sits in a positioning slot — so `align-items: stretch` reached the slot and
stopped, and it came out narrower than its siblings. `width: 100%` on the item, which is
nesting-independent.

The second was not ordinary, and the first fix for it was wrong. `Dropdown` renders an
element that is *already* `position: absolute; top: 100%; left: 0`, so wrapping it in a
positioned box only gave it a new box to hang below — it still opened downward, now off a
zero-height anchor. A self-positioning element cannot be repositioned by its parent. The
menu has to be re-pointed directly, and every one of the four declarations it inherits is
correct for a header cell and wrong on a vertical edge: `top: 100%` opens off the foot of
the window, `left: 0` opens over a 48px column, `min-width: 100%` floors the menu at the
column's width, and `border-top: 0` borrows the header's bottom rule as its own top edge
where there is no rule to borrow.

**And then the proof found the real thing.** With that override in place the menu was
*still* static — because `.at-menu`'s rules lived in `header.css`, which only `Header`
imports. `Spine` renders a `Dropdown` and pulled in none of it, so the anchoring never
arrived; the spine's own override applied (its `border-top` landed) while the
`position: absolute` it was overriding did not exist. It worked in the application only
because the header always mounts, which is an accident and not a design.

So the `.at-menu*` rules are now `app/ui/header/menu.css`, imported by `Dropdown.tsx`
itself — the arrangement `Trail`, `Panel` and `Notes` already had. Worth stating as a rule
rather than a repair: **a component that can be rendered on its own owns its styles.** The
seam `Cell`, `Dropdown` and `Tab` were pulled out for — so a round could adopt one piece —
is the same seam that makes this fail, and pulling a component out without its CSS leaves
it working only where it happens to be kept company.

Two smaller things the measurement pass turned up, one worth fixing and one worth not.

**Fixed, and the second attempt was the interesting one.** The menu anchors to the
checkout's slot rather than to the column, because the alignment that matters is *vertical*
— its bottom edge is the button's, and the column's bottom is a padding's distance below
that. Horizontally that costs two insets, both of which have to be added back to reach the
outer edge: the column's padding, and the column's own border.

Adding only the padding got it to 47 rather than 48, and measuring the last pixel is what
made the shape clear. 47 is *on* the spine's rule, and the reason it looked right is that
the menu's own left border was landing exactly on top of it, same width and same colour.
Moving to 48 without more would have put the two side by side and drawn the column 2px thick
for the menu's height.

Which is a problem the header version had already solved, one edge round: `.at-menu` sets
`border-top: 0` and hangs off the header's bottom rule, *taking it as its own top edge*. The
spine wants the same trade on its right rule. So the menu lands at 48 with `border-left: 0`,
and the column's edge is one continuous line that the menu emerges from rather than covers.
The padding is now a named property rather than a `4` written in two places.

**Not fixed, and it looked like a defect.** The longest branch name renders as
`SPIKE/TRY-THE-OTHER-…`. That is `--menu-name: 24ch` doing exactly what `chrome.css`
documents it for: the branch is the one value in this chrome somebody else named, and
without a cap it sets the width of the control *and* of every row of the menu below it. The
full string is on the element's `title`. Unchanged from when the cell was in the header, so
widening it here would be reversing a decision rather than repairing a regression.

**And a second coupling, found the same way.** The menu would not dismiss on a click
elsewhere, for two unrelated reasons. The first was the spine's own: `useMenu` exempts
everything inside the element holding its ref — which is the whole column, so that clicking
the menu is not clicking outside it — and the Studies and Components items are inside it too,
so navigating away left the checkout list hanging over the screen you had just moved to. They
close it before navigating now.

The second was older and not the spine's at all. `useMenu` watched `mousedown` on its own
document, and **a mousedown inside an iframe is dispatched in that document and never reaches
the parent's listener** — so the canvas, which fills most of the window, was the one surface
where a click could not dismiss a menu. That applied to the header's Viewport and Zoom
dropdowns exactly as much, and had simply never been noticed, because those cells sit
surrounded by chrome that is easier to click than the design is. The hook now also closes on
the window's `blur`: clicking into an iframe moves focus to its window and blurs this one. It
fires on leaving the tab or the application too, and closing then is right for the same reason
— a menu is a question you are in the middle of, and you have stopped being in the middle of
it.

Both of these are the spine earning its keep as a second consumer. A component used in one
place cannot tell you which of its behaviours were general and which were the one caller's.

One proof-specific trap worth recording, since it cost a run: the seeded `frame: 'fit'`
sizes the iframe to what the design painted, so a `100vh` container is circular and
collapses to its content — the first attempt gave a 188px column, which is exactly the case
where the menu does *not* need to open upward. The height has to be a literal.

## What it cost, stated plainly

- **Two of four destinations lost their value, not just their label.** The strip's Worktree
  cell displayed the branch name; the spine shows a branch glyph and puts the name in a
  tooltip. Which checkout you are in is now something you hover for. That is the single
  worst trade in this change, and it was accepted because the cell it replaced was 197px —
  the widest in the strip — spending them on a string that is rarely read and never chosen
  between more than three times.
- **The chrome got taller, not shorter.** 139px against 134. The spine solves width and
  nothing else; `one-row-only` is on the table if height ever becomes the complaint.
- **An icon column is a thing you learn.** Mitigated by the destination/property split above
  and by tooltips, not eliminated by them.
- **The toast had to be told.** It is `position: fixed; left: 50%` and renders outside
  `.at-app`, so it cannot see the new column and was centring on the window rather than the
  work area. Corrected with a `body:has(.at-spine)` rule; nothing else in `app/` measures
  against the viewport edge, because the stage's fit arithmetic reads a `ResizeObserver` on
  `.at-canvas` rather than `window.innerWidth`.
