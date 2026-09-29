# What `when` would cost, counted

*August 2026 — costed, not built.* `dependent-knobs.md` decided the shape and left two
questions open. This is the survey behind them: every place that would have to change,
what stays untouched, and which of the two open questions the count actually answers.
It does not supersede that note — it is the bill attached to it. The panel half is drawn
in `.atelier/2026-08/panel-inert/v1`.


## The correction that changes the entry

**There are five fields, not six.** `dependent-knobs.md` says "None of the six fields in
`app/ui/fields/`", and `app/ui/fields/` does hold six `.tsx` files — but `Options.tsx` is
not a field. It is the shared list-and-menu machinery that `Enum` and `Colour` both borrow,
and `CONTROL_TYPES` (`app/lib/controls.ts`), the banner on `Field.tsx` and the first line
of `fields.css` all say five. Nothing downstream breaks on the miscount; it is worth
correcting only because "six places to add a disabled state" is the number the entry is
budgeting with, and it is wrong by one in the direction that matters.


## Where the declaration goes

`Control` is **declared twice, in full, in two files that do not import each other** —
`templates/atelier.ts` (the copy shipped into a host repo as `.atelier/atelier.ts`) and
`app/lib/controls.ts` (the copy the chrome runs on). Both are hand-kept duplicates of the
same five variants. Any new field lands in both.

`ControlBase` is the only place that touches all five variants at once, and it is where
`label` and `hint` already live. Putting `when` there is **two edits**; putting it on each
variant is ten. Two adjacent things make that safe: `isControl` discriminates purely on the
`type` tag, so an extra optional field does not disturb control-versus-scope detection, and
`Props<T>` branches on `type` and `options` only, so the inferred props type does not move.

That duplication is worth naming on its own. It is not a defect of this feature — it is
load-bearing, because the host-repo copy is generated — but it does mean the honest cost of
*any* new control field is "two files, and a way to notice when they drift". Nothing checks
that they agree.


## What has to know

| | | |
|---|---|---|
| `templates/atelier.ts`, `app/lib/controls.ts` | the type | 2 edits on `ControlBase` |
| `app/ui/Tweaks.tsx` | render loop, and `movedIn` | evaluate per row; a gated-off knob currently counts toward the header badge |
| `app/ui/Field.tsx` | one wrapper, one attribute | `.at-field` is a single element, so the *stamp* is one edit |
| `app/ui/fields/*.tsx` | five components | the *behaviour* is five, and this is the asymmetry that matters |
| `app/lib/validate.ts` | `checkControl` | takes `(path, control, issues)` and has **no sibling access**; validating a reference needs `Controls` threaded through three signatures |
| `app/ui/Grid.tsx` | the tile's knob count | counts gated knobs today |
| `app/lib/tweak.ts` | `refuse` | a design writing to a gated-off knob is currently accepted |
| `src/cli/shot.ts` | `--sweep` | parses `key=a,b,c` **syntactically and never reads the manifest** |
| `src/cli/manifest.ts`, `src/cli/brief.ts` | `Knob`, and what `brief` prints | a gated knob shows as ordinary |

**`?s=` needs no change at all.** `encodeValues`/`decodeValues` serialise *state*, and never
touch `Controls`. A gated-off knob's value rides along in the URL exactly as it does now,
which is also correct: `reconcile` preserves values for knobs that still exist, and a knob
whose gate is shut has not stopped existing. The round's Struck design is the same fact
drawn — the value is still there, and the panel can say so.


## The one that is not one edit

The stamp and the behaviour come apart, and this is the finding.

`Cell.tsx` gets inertness in a single expression — `const Tag = onClick && !inert ? 'button'
: 'div'` — which drops the tab stop, the handler and the `aria-pressed` together, and then
`.at-cell[data-inert]` does the fading. One component, one lever, and it is the only
`data-inert` selector in the repo.

A field has no such lever. `.at-field` is one element and takes the attribute in one edit,
but `pointer-events: none` **stops the mouse and leaves the row reachable by keyboard**, and
each of the five owns its own focusable element: `Range` a `div[role=slider]`, `Text` a
`textarea`, `Colour` an `input[type=color]` and its token rows, `Enum` its option buttons,
`Toggle` a `button[role=switch]`. Making a gated row genuinely unreachable is five changes,
not one, and none of them is the tag swap that made `Cell` cheap.

So the precedent transfers as a *look* and not as a mechanism. `dependent-knobs.md` says
"the decision, the reasoning and the visual vocabulary all exist" — that is right, and the
implementation does not travel with them. The round deliberately does not model this: it is
a build question with no picture attached, and four sheets of it would have said nothing.


## Which open question the count answers

`dependent-knobs.md` leaves two. The survey settles the second and sharpens the first.

**Whether an inferred dependency is enough, leaving `when` unbuilt — no.** Inference
happens by re-rendering a design under flipped knobs, which is a thing `read` can do
offline and the panel cannot: the panel would have to re-render the design to find out
whether a knob is dead, at the moment it draws a row. So the report half can live on
inference alone and the panel half cannot. Since the panel half is the one that "stands
alone and is a real defect today", the declaration is on the critical path.

**Whether `when` is a manifest field at all** stays open, and the count moves it a little.
"The manifest is one level deep" survives literally — a `when` clause adds no nesting — but
it is the first field that refers to *another control*, and the three places that would
have to learn about references are the three that have never needed to: `checkControl` has
no sibling access, `--sweep` never reads the manifest, and `Knob` in `manifest.ts` has no
field to carry it. That is the real price, and it is paid in validation rather than in
rendering.

One thing the round found that argues for the declaration being small: **a reason line has
to name the first *unmet* condition, not the nearest one.** With a chained gate the nearest
condition is often already satisfied — the mockup's first draft told the user a row was
waiting on something that had already happened. Walking the chain is one recursive function
over `controlAt`, which already resolves `key` or `scope.key`. Whatever `when` ends up
being, it needs to be walkable, and a flat `Record<string, Primitive>` is.


## A trap found on the way, unrelated to any of this

`@app/chrome.css` sets `html, body, #root { height: 100% }`. That is right for the gallery
and wrong for a widget: `atelier shot` sizes a widget by measuring its mount, so a widget
round that imports the real chrome reports the *viewport* height instead of the design's.
The first shots of `panel-inert` came back as a 580px card sitting on 900px of paper.

It is the `silent-failure.md` class exactly — the design renders perfectly, only the frame
is wrong, and nothing anywhere says so. Any widget round importing the live chrome has it.
The round patches it locally with `html, body, #root { height: auto }`; the general fix is
not decided, and there is a `TODO.md` entry for it.
