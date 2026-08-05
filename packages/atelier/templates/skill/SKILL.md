---
name: atelier
description: Design screen options the user can look at and tweak live. Use whenever the user asks for UI/screen/page/layout designs, mockups, "some options for", "a few directions", or wants to compare visual approaches before committing to an implementation. Renders React designs in a gallery with a control panel for typography, color, spacing, and any custom prop, and saves the chosen state as JSON.
---

# atelier

A local design scaffold. You write React designs; the user views them in a gallery,
tweaks knobs in a side panel, and saves the state they like as JSON.

Spend your effort on the design. The harness handles display, controls, and saving.

**A knob is one line; a round trip is a message, a rebuild, and a reload of the user's
attention.** So expose generously — but only within the question being asked. A knob on
something already decided is not generosity, it is a fourth thing to read.

## Before you open a study

Read what the repo already answers, ask about what is left, then state the brief you are
building from. A round that answers a question nobody asked costs a rebuild, a look and
the user's attention, and none of it is bought back by the designs being good.

**Read first** — the tokens are in a config, the component you are replacing already has
its states, a PRD may be sitting in the tree. A question whose answer you could have read
spends the user's attention and buys nothing.

**Ask about the gaps.** Three dimensions, and which one is missing is what changes between
jobs of work — not which questions exist.

| | what it settles | usually missing on |
|---|---|---|
| **job** | what this has to do, and for whom | anything whose design does not follow from its name |
| **reference** | the world it lives in — comps, tokens, a system to obey | greenfield and marketing work |
| **survival** | the surfaces, states and extremes it must hold up under | a design system |

**These are the inputs to the four decisions below, not a second list beside them.**
Reference settles *open or closed space* and *new or existing code*; job and survival
settle *page or widget*. Answering that table by inference is how a round comes out well
made and off-target.

**Ask in closed choices — three or four, each carrying the default you would pick.** The
default is the proposal: answering is altering it rather than composing one from nothing,
which is why the answer is allowed to be a shrug. An open field gets skipped or gets an
essay, and neither is worth the round trip.

Three things decide what the answers are worth:

- **An adjective is a search key, not a rubric.** *Warm, inviting, modern* prunes a world
  that is otherwise open and gives you something to fetch comps with — but nobody can say
  whether a design is *inviting* until it is on screen, so never treat one as an
  acceptance test. Ask for comps as links or images; if none come, name the world yourself
  — "Stripe-sober rather than Linear-dark" — and let them reject the name.
- **Survival is answered in `specimens`, not designs.** *Which surfaces must this hold up
  on* is an inventory; turning it into three tiles to choose between is the groove rather
  than the decision.
- **Scope the job when the design does not follow from it.** "Build me a button" needs
  nothing: the job is in the name. "Build me a reporting graph" needs *who reads it* and
  *what they should walk away knowing*, because those decide what it plots — the job is
  the design. The test is not how big the thing is, it is whether the answers would change
  what appears on screen. When they would, ask; two questions is usually the whole of it.
- **An undecided job is said out loud, not picked quietly.** Settle it in conversation and
  then open the study — that thinking is not what the gallery is for, and a round drawn on
  a job you chose silently has the user answering a question about layout while the real
  one sits unasked. The exception is narrow enough to have its own rule:
  `references/comparing.md`, "one altitude above the coarsest layout".

**State the settled brief last, and write it down as you say it.** One line, carrying what
the answers decided and the **axis** with them — what this round chooses between, and at
what altitude. The axis is the one thing that never becomes a question: it is a fact about
the round rather than about the design, nobody volunteers it, and it is what a round does
not recover from getting wrong. `references/comparing.md` is that decision in full.

```
atelier note checkout-flow "asking: how should this page be organised. Tokens settled — obey them. Lands on src/checkout/Summary.tsx. Colour and copy are constants this round."
```

Saying it and recording it are the same move, so do not do the first without the second.
The brief is the only part of this that survives a context clear — nothing reconstructs it
from the `.tsx` — and `atelier brief` prints it, so a compacted session recovers the
question and not just the artifacts.

## Four decisions, and where each is settled

Answer all four before you write anything — before `atelier new`, because the names you
pass it are already the fourth answer. They are independent, and each one changes what
the round is made of. Answer them **from the brief above rather than from inference** —
the middle two are facts about the host repo, and guessing a fact is the one kind of
wrong here that no amount of care in the designs recovers from.

| decide | if | then | detail |
|---|---|---|---|
| **page or widget** | a whole screen, or how one responds across sizes | default export, no `frame` | `specimens.md` |
| | a part, shown at a width you choose | `frame: { width, ground }`; several exhibits → `specimens` | `specimens.md` |
| **open or closed space** | tokens still in flight | free values, and a lot of them | `controls.md` |
| | tokens already decided | knobs carrying the system's own class names, and few | `controls.md` |
| **new or existing code** | greenfield | nothing more to do | — |
| | it touches code that exists | `adopt` the subject, `inject` for context | `existing-code.md` |
| **choosing, dialling or showing** | between directions | several designs, one altitude | `comparing.md` |
| | how far in one direction | one design, a generous manifest | `comparing.md` |
| | every state one thing has to survive | one design exporting `specimens` | `specimens.md` |

You never declare which space you are in. **Options do.** A knob with `options` offers a
choice the system already made; a knob without them offers a free value. That is the
whole distinction, and it is expressed once, in the manifest.

Those four files are the rest of the skill. Read what the table asks for and no more —
the point of the split is that a greenfield page never pays for `adopt` — and they
cross-reference each other by filename when you need the next one. `comparing.md` is the
one to read on time rather than on demand: it is about the round rather than the design,
so read it before writing one and again before opening the next.

## Workflow

0. **Two worked examples ship in `.atelier/2026-01/`.** They are regenerated on every
   command, so copy one into a study of your own rather than editing it in place — an
   edit there is gone on the next run.

   | | when |
   |---|---|
   | `example-marketing` | several whole screens compared. Three designs, one round, `frame: 'page'` |
   | `example-field-states` | one part under every input it has to survive. `specimens`, `frame: 'widget'`, a v1 → v2 showing `shared.tsx` carried forward, and a knob declared `when` another is off |

   Read the one that matches what you are about to do. Reading both costs tokens and
   teaches you nothing the other does not.

1. **Create a study** — one study per design question. Name the designs as you
   create them; a file called `b.tsx` is a design nobody can talk about.

   ```
   atelier new checkout-flow --names "Quiet Ledger,Split Rail,One Sheet"
   ```

   Creates `.atelier/<YYYY-MM>/checkout-flow/<today>-v1/{quiet-ledger,split-rail,one-sheet}.tsx`,
   each seeded with a working example and its `meta.name` filled in. `--count 3` still
   gives you `a/b/c` if you genuinely do not know yet. It also sets up `.atelier/` and
   this skill on first run, so it is safe to run in a repo that has never used atelier.

   The directory is dated and the index sorts by it. Everything else — refs, URLs, saved
   JSON — calls the round `v1`, so re-dating one by renaming its directory strands
   nothing, and a round with no date still loads, filed under "Undated".

   **Rounds.** Designs live in a numbered round. Running `new` again on a name that
   already exists opens the next one:

   ```
   atelier new checkout-flow --names "Quiet Ledger v2,Split Rail v2"
   ```

   That is the gesture for "the user has seen these and wants another pass". Do not
   edit the previous round to incorporate feedback — v1 is the record of what was
   shown and rejected, and overwriting it destroys the argument for whatever wins.
   Most of what the user says back is *not* feedback in that sense; see **When they come
   back with something**, below, before you open a round.

   **Carry the fixtures forward; do not retype them.** A new round almost always keeps
   the previous round's `shared.tsx` and `_`-prefixed files and changes only the
   designs. Copy them:

   ```
   atelier new checkout-flow --names "Quiet Ledger v2"
   OLD=.atelier/2026-07/checkout-flow/2026-07-30-v1
   NEW=.atelier/2026-07/checkout-flow/2026-07-31-v2
   cp $OLD/_* $OLD/shared.tsx $NEW/
   ```

   v1 stays byte-identical, so the record is intact — and the round costs what actually
   changed rather than what it contains. Retyping a 20KB `shared.tsx` to alter four
   lines of it is the single most expensive habit available here.

2. **Write the designs.** Replace each seeded file with a real design. Make them
   *genuinely different directions*, not the same layout with different padding — the
   panel already covers padding. Vary the structural idea: information hierarchy,
   navigation model, density, what gets emphasis.

   Fill in `meta.claim` and `meta.why` as you go, not at the end. If you cannot say
   what a design argues for, it is not a direction — it is a nudge, and it should
   probably be a knob on another design instead. `references/comparing.md` is that
   decision in full, including how to tell the two apart before you have written either.

   This is where the four decisions above cash out: read whichever of `controls.md`,
   `specimens.md` and `existing-code.md` your answers pointed at, and read them now
   rather than after the first draft.

3. **Look at your own work before showing it.**

   ```
   atelier shot checkout-flow
   ```

   Writes PNGs to `.atelier/<month>/checkout-flow/<round>/.shots/`. Read them, critique
   them honestly, and fix what is wrong. It also prints anything wrong with the
   manifests — a default that is not one of its own options, a scope with nothing on
   screen to point at. Do this before handing anything to the user.

   **Looking is the most expensive thing you do here, so aim it.** A screenshot is
   priced by its pixels and never leaves the conversation once read — in real sessions
   it has run to a third or more of everything spent, outweighing the writing of the
   designs. The pictures are worth it; taking the same one repeatedly at full size is not.

   | what you are asking | how to look | cost |
   |---|---|---|
   | did the whole design come out | `atelier shot <ref>` | ~1,500 |
   | did *that one change* land | `atelier shot <ref> --scope <name>` | ~200 |
   | is *this one state* right | `atelier shot <ref> --specimen off` | ~150 |
   | which value of this knob is right | `atelier shot <ref> --sweep gap=8,16,24` | one sheet, ~800 |
   | is it right on a phone | `--width 390 --height 844` | ~440 |

   `--scope` crops to everything tagged `data-atelier="<name>"`, so a check costs the
   size of the thing you changed. `--sweep` is both cheaper than three shots and a better
   answer, because the comparison is the question. They compose one way —
   `--specimen focus --sweep radius=0,6,14` is the cheapest real look the tool has — while
   `--scope` and `--specimen` each name the axis you look along, so reach for one or the
   other rather than both. Nothing stops you pairing them; it just is not a question.

   Two rules that follow:

   - **Do not shot while writing the first pass.** Write every design, then look once
     with `atelier shot <study>`. Shooting after each design costs a full image to
     learn something you will re-check anyway.
   - **When a look is routine — "did that land?" — send a subagent** with the file path
     and have it report back in a sentence or two. The image lands in its context, not
     yours. Look yourself when the answer decides something.

4. **Serve it and hand over the URL.**

   ```
   atelier dev
   ```

   This blocks, so run it in the background. It prints `http://localhost:4321`. The
   gallery already shows each design's name, claim and reasoning, so your handover
   message does not need to repeat them — say what is worth looking at first, and what
   you are unsure about.

   **Every screen has an address, so link to the one you mean.** A bare URL is the
   library; `?p=<round>` is that round's grid, `?d=<design>` a design in focus, `?s=` a
   specific set of knob values. Both refs are loose the way the CLI's are —
   `?p=checkout` is that study's newest round, `?d=ledger` a design by name — and both
   are rewritten to full ids once the page loads, so what you copy back out of the bar
   is unambiguous. "Start with Split Rail" is better said as a link to Split Rail.

   **Leave it running.** Adding, editing or removing a design reloads the open page, so
   a later round needs no restart — and starting `dev` a second time only fights the
   first one for the port.

   **Say which knobs are the question**, and which are a detail riding along — the panel
   draws the two identically, so nothing on screen tells them apart.
   `references/comparing.md` says why that one sentence decides what gets answered.

   **Write down what they say, as they say it.**

   ```
   atelier note "Split Rail is the direction; the totals column is what sold it"
   atelier note "rejected One Sheet — reads as a receipt, not a decision"
   ```

   A note is one line appended to the round's `notes.md`. This is the cheapest thing in
   the tool and the only one that survives a context clear: the `.tsx` files keep the
   designs, but nothing keeps *which one they liked and why*, and reconstructing that
   from the files is impossible because it was never in them.

   **Notes are not only theirs.** Write down what *you* decided too — a direction
   abandoned and why, a round rendering against live code that will stop working when
   the app moves, a question the round turned out not to answer. `atelier brief` prints
   the lot, and by the time anyone reads them nobody remembers who said which.

5. **When they pick one**, read `.atelier/<month>/<study>/<round>/saved/<design>.json`
   for the exact values they landed on, and implement the real thing in the actual
   source tree. `.atelier/` is scratch space — production code never lives there.

## When they come back with something

The gallery is live, so most of what comes back is not a round. Sort it by altitude
before you touch anything:

| what they said | what it is |
|---|---|
| a value inside the design's argument — narrower, softer, less round | a knob they should be dragging. If it is not one yet, add it; the page reloads on save |
| a change to what the design *argues* — "what if the totals moved left" | a new design, in a new round |
| "yes to this one, now go finer" | v2, with round 1's saved answers written in — `references/comparing.md` |
| it did not render, or it renders wrong | edit it in place. v1 is the record of what was *shown*, and a design that never drew was never shown |

Only the middle two open a round. The first is what the panel is for, and the last is a
repair — treating either as a round spends a rebuild answering a question the user never
asked. The failure that costs most is the first row misread as the second: a round trip
and a new round to settle something they could have settled by dragging.

## Picking the work back up

If the conversation was cleared or compacted, **do not read the round back**. A round runs
to tens of kilobytes of `.tsx`; almost none of it is the argument, and re-reading it is how
a session that already ran out of context runs out again.

```
atelier brief checkout-flow
```

That prints, for every design in the round: its name, claim and reasoning, every knob
with its default, the values the user actually saved marked `←`, anything the manifest
lint objects to, and the notes. It is read out of the running designs, so it cannot
drift from what the gallery shows, and it is smaller than the round it describes by
something close to two orders of magnitude.

**A ref always briefs the whole round**, at every level. Naming a design —
`atelier brief checkout/v1/quiet-ledger` — marks it `→` and says the question was about
it, while still listing its siblings, because in a round of thin designs the
alternatives *are* the question. Name a design to aim attention, not to hide the rest.

Read the `.tsx` only when you are about to edit it — and then **edit it**. A knob is a
few lines; re-emitting the whole file to add one is the second most expensive habit
here, and it is the one that follows a context clear, because the file no longer feels
like yours. It is. Add the lines.

## The design format

Three exports. That is the entire contract.

```tsx
import { defineControls, defineMeta, type Props } from 'atelier'

export const meta = defineMeta({
  name: 'Quiet Ledger',
  claim: 'One column, receipt-like',
  why: 'Totals are the only thing anyone checks twice, so nothing competes with them. Costs you the side-by-side comparison a table would give.',
})

export const controls = defineControls({
  // The subject's own knobs, unscoped.
  radius: { type: 'enum', options: { sharp: 'rounded-none', soft: 'rounded-md', pill: 'rounded-full' }, default: 'soft' },
  pad: { type: 'enum', options: { sm: 'px-3 py-1.5', md: 'px-4 py-2', lg: 'px-5 py-3' }, default: 'md' },

  // A scope: a part of the design that needs its own answers.
  solid: {
    bg: { type: 'color', options: { brand: { value: 'bg-brand-600', swatch: '#4f46e5' } }, default: 'brand' },
    label: { type: 'color', options: { white: { value: 'text-white', swatch: '#ffffff' } }, default: 'white' },
  },
})

export default function Design({ radius, pad, solid }: Props<typeof controls>) {
  return (
    <button className={`${radius} ${pad} ${solid.bg} ${solid.label}`} data-atelier="solid">
      Continue
    </button>
  )
}
```

**One design is one `controls` export and one `saved/<design>.json`.** Knob values are
stored per design and nothing ties two designs together — which is why candidates that
have to be judged at identical settings must be `specimens` of one design rather than
designs of their own.

Values reach the component **as props and nothing else**. There are no CSS variables and
no second channel. An injected replacement is not an exception: it gets its knob values by
closing over the design's props, which is why `inject()` is called in the body. There is
no `useAtelierValue()` and there will not be one — a design never *reads* a knob except
through its props.

### A design can write a knob back — `useTweak`

The other direction is open, and only that one. A design with a real control in it — a
tab strip, a segmented switch, a disclosure — can put the value it was clicked to into
the knob it came from:

```tsx
import { defineControls, useTweak, type Props } from 'atelier'

export const controls = defineControls({
  view: { type: 'enum', options: { list: 'list', grid: 'grid' }, default: 'list' },
})

export default function Design({ view }: Props<typeof controls>) {
  const setView = useTweak('view')
  return <Tabs value={view} onSelect={setView} />
}
```

The knob stays the only state. The panel moves with the click, `--set view=grid` still
reaches the same state without one, and the saved handoff records what was on screen.
**Do not use `useState` for this.** A design holding its own copy has two truths — the
panel says one thing, the screen shows another, and the handoff records the panel's —
and nothing anywhere reports it, because both halves are behaving.

Three things to know:

- **Write the option's name, not the value it resolves to.** State records `grid`; the
  props carry whatever `grid` maps to, so a design cannot read its own prop back as a
  name — keep the names in a list if you need to map over them. Writing the resolved
  value throws rather than rendering something subtly wrong.
- **A scope takes a dotted path** — `useTweak('solid.bg')`. One level, like the manifest.
- **A path that names no knob is reported by `atelier shot`**, and the write throws when
  it happens. Neither is silent.

Reach for it when the *interaction* is what is being judged. When it is the states, reach
for `specimens` instead — a knob you can click is still one state on screen at a time,
and four states of a field want four papers on one sheet. This is not permission to turn
every state into a switch.

If you need a variable — for `:hover`, `:focus`, a media query or a pseudo-element —
declare the one you need where you need it:

```tsx
<div style={{ '--accent': accent } as CSSProperties} className="hover:bg-[var(--accent)]">
```

### The manifest is one level deep

The root of the manifest **is the thing you are designing**. In a button study,
unscoped means the button.

Scope when two things on screen need different values for the same knob — otherwise the
knob is a property of the subject, and scoping it just adds a word. On a greenfield page
the scopes are roles (`heading`, `body`, `cta`), not components. Two levels means the
design has a nesting problem; the harness will tell you so.

### Every scope must be tagged

```tsx
<h1 data-atelier="heading">
```

The attribute is what connects a panel section to the thing it controls. Declaring a
scope is the opt-in: it asserts there is a thing on screen, so it has to be named there.
`atelier shot` checks both directions — a scope with no tag, and a tag with no scope.

It is not an id. A scope appearing in four cells of a specimen grid tags all four.

That is the contract. **The five control types and their fields are in
`references/controls.md`** — along with how many knobs the design space wants and how to
bundle several values under one name. Do not guess a field name; the manifest lint will
catch it, but a round trip to learn `min`/`max` is a round trip.

### Naming a design, and saying why

`meta` is how a design introduces itself. The gallery is built around it — the name
titles the tile, the claim sits underneath, and the reasoning fills the rest of the
cell. A design with no `meta` shows as an unnamed tile with a visible gap where its
argument should be, which is deliberate: it should look like an omission.

| field | what it is |
|---|---|
| `name` | What the design is called. **"Bureau", not "Option A".** Defaults to the filename. |
| `claim` | One line: the position it takes. A headline, not a sentence. |
| `why` | Two or three sentences arguing for it — **including what it gives up**. |

Named designs can be argued about; `a`, `b` and `c` can only be pointed at. The claim
is what the user repeats back to you when they choose one, so make it the thing you
would defend, not a description of the layout.

`meta` also carries what the design is *for*. `minWidth: 768` — or `desktopOnly: true`,
which is shorthand for a `minWidth` of 1024 — disables the viewport presets the design was never drawn for,
instead of letting a 390px preview look broken. Say it out loud at handover too: "these
three are desktop-only". **Pages only** — a widget has no viewport to put a floor under,
and the checker says so.

That pair is also the shape for the common case where a design is a whole screen and the
viewport is *not* the question: a page, composed at desktop, with the presets it was never
drawn for switched off. Responsiveness is one reason to reach for a page, not the
definition of one — `references/specimens.md` opens with both lists.

### Colour arithmetic is in the box — do not rewrite it

`atelier` exports six functions. Import them the way you import `defineMeta`.

```tsx
import { alpha, blend, contrast, luminance, mix, readableOn } from 'atelier'

contrast('#ffffff', '#4f46e5')            // 6.29  — WCAG 2.2, order-free
luminance('#f5b512')                      // 0.53
alpha('#18181b', 0.1)                     // '#18181b1a'  — what you set
blend('#18181b', 0.1, '#ffffff')          // '#e8e8e8'    — what you can measure
mix('#000000', '#ffffff', 0.5)            // '#808080'    — t of the way from a to b
readableOn('#f5b512')                     // '#000000'    — by measurement, not by guess
```

**Write these by hand and you will get them wrong quietly.** The WCAG luminance formula
was hand-written once for a round in this repo and shipped with the blue channel skipping
its gamma transform — white came out at luminance 19.34 instead of 1, so every ratio on
the sheet was inverted. It rendered. It looked plausible. Nothing failed.

Three things worth knowing before you reach for them:

- **`contrast` throws on a translucent colour** rather than ignoring the alpha, because
  the ratio depends on what is behind it. That is what `blend` is for, and why `alpha` and
  `blend` are a pair: one gives you the value to put in the CSS, the other the flat colour
  you can measure.
- **`mix` is sugar over `blend`**, so there is no colour-space choice hiding in it — sRGB,
  the same as `color-mix(in srgb, …)`. Two distant hues go muddy through the middle, which
  is the space rather than a bug. Tints and shades against white or black are unaffected.
- **`readableOn` returns the better ink even when neither clears 4.5.** If you need to know
  it failed, ask `contrast` yourself.

**There is no `lighten`, no `darken` and no scale generator, and that is deliberate.** The
first two mean nothing without naming a space and an amount convention — say
`blend(c, 0.2, '#fff')`, which states what it does. A modular type scale is worth knowing
the argument against: it breaks *downward*, since UI needs 12/14/16 (a ratio near 1.15)
while headings want 1.25–1.5, and one ratio cannot serve both. At 1.5 from a 16px base the
caption step is 10.7px. Every mature system generates and then hand-tunes the small end;
Material 3's shipped sizes run 1.14, then 1.375, then 1.25. Pick the numbers.

The line for anything added here: **arithmetic with a specification behind it, never
anything with a taste in it.** How many steps a ramp has, what a swatch grid should look
like, which pairs are worth checking — those are the design question, and they are yours.


## Rules

- **Fixtures must include what breaks layouts.** The longest realistic string, the zero
  state, a three-digit number, the missing avatar. Content that is all median length is
  how a design passes review and fails in production.
- Imports use the bare specifier: `from 'atelier'`. It resolves from any depth.
- Files named `shared.*` or prefixed with `_` are **not** treated as designs. Put mock
  data and helpers the options have in common in `shared.tsx` and import it relatively,
  so the designs differ in design rather than in fixtures.
- Designs are **sandboxed** by default: they do not see the host repo's components,
  aliases, or theme. **A closed-space study almost always wants to opt in** — you cannot
  copy the subject and import its neighbours without it. `references/existing-code.md`
  has the config and its two cautions, which are not the same size.
- Each design renders in its own iframe, so **width** media queries behave like a real
  browser — the design gets an actual viewport, not a div that merely looks narrow.
  Design responsively; the user has 390 / 768 / 1280 / full viewport presets.
- `prefers-color-scheme` is the exception: it follows the machine, so a design keyed on
  it has one appearance and no way to see the other. Make dark a knob —
  `references/specimens.md`, "A design that goes dark owns its own ground".
- A broken design fails in its own frame and nowhere else. In focus you get the stack;
  on the grid the design is simply marked as not rendering. Do not go looking for the
  gallery to have crashed.
- A round's *files* are self-contained. `shared.tsx`, `saved/` and `.shots/` all live
  inside it, so a later round is free to change its fixtures without disturbing the
  earlier one. That is not a promise it renders forever — a round reaching into live
  code stops working when the app moves, which is the trade `references/existing-code.md`
  describes.
- Never edit `.atelier/atelier.ts` or `.atelier/CLAUDE.md` — both are regenerated.

## Commands

```
atelier new <name> [--names a,b] [--count 3] [--empty]   start a study
atelier dev [--port 4321] [--open]         serve gallery + panel (blocks; run in background)
atelier shot [ref] [--all]                 headless PNGs for your own review
atelier shot <ref> --set pad=lg            render a specific knob combination
atelier shot <ref> --set heading.size=32   a knob inside a scope
atelier shot <ref> --scope fields          crop to one data-atelier region — a cheap look
atelier shot <ref> --specimen off          one specimen of a design that produces several
atelier shot <ref> --sweep gap=8,16,24     one labelled sheet comparing a knob's values
atelier shot <ref> --full                  full-page capture, past the fold
atelier shot <ref> --width 390 --dpr 2     a phone frame / retina, when detail is the subject
atelier shot <ref> --out <dir>             write the PNGs somewhere other than .shots/
atelier adopt <path>... [--round <ref>]    copy real components in, frozen, imports repointed
atelier inject <target> <host>             replace a component inside a live one, no copies
atelier inject <host>                      design something new inside a live one
atelier brief [ref] [--json]               the round in a page — read this after a clear
atelier note [ref] "<text>"                write down what was decided
atelier list                               what exists
atelier init                               set up .atelier/ without starting a study
```

`--empty` opens the round with no seeded files, for when you are about to write or copy
them all in anyway. `--json` gives `brief` the same content as an object — `{ round,
asked, notes, designs }` — for when you are extracting a saved value rather than reading.

Refs are loose, and every part but the name is optional. A ref with no round means the
latest one, which is almost always the round you are working in:

```
checkout-flow            checkout-flow/v1          2026-07/checkout-flow/b
checkout-flow/b          checkout-flow/v1/b
```

Use `--set` to check the extremes of your own controls — if a range goes to 32px and
the layout breaks at 30, tighten the `max` before the user finds it.
