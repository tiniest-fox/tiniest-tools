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
something already decided is not generosity, it is a fourth thing to read. See
[Expose what the question needs](#expose-what-the-question-needs-not-everything-possible).

## Workflow

1. **Create a study** — one study per design question. Name the designs as you
   create them; a file called `b.tsx` is a design nobody can talk about.

   ```
   atelier new checkout-flow --names "Quiet Ledger,Split Rail,One Sheet"
   ```

   Creates `.atelier/<YYYY-MM>/checkout-flow/<today>-v1/{quiet-ledger,split-rail,one-sheet}.tsx`,
   each seeded with a working example and its `meta.name` filled in. `--count 3` still
   gives you `a/b/c` if you genuinely do not know yet. It also sets up `.atelier/` and
   this skill on first run, so it is safe to run in a repo that has never used atelier.

   The round directory is dated — `2026-07-30-v1` — and that name is the only record of
   when the round was made. The index groups and sorts by it, and nothing reconstructs it
   from mtimes, because git rewrites those on checkout. Call the round `v1` everywhere
   else: refs, URLs and saved JSON all use the undated name, so re-dating a round by
   renaming its directory strands nothing. A round directory with no date still loads,
   and files under "Undated" rather than being guessed at.

   **Rounds.** Designs live in a numbered round. Running `new` again on a name that
   already exists opens the next one:

   ```
   atelier new checkout-flow --names "Quiet Ledger v2,Split Rail v2"
   ```

   That is the gesture for "the user has seen these and wants another pass". Do not
   edit the previous round to incorporate feedback — v1 is the record of what was
   shown and rejected, and overwriting it destroys the argument for whatever wins.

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
   probably be a knob on another design instead.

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
   it has run to 30–43% of everything spent, more than writing the designs. The
   pictures are worth it; taking the same one repeatedly at full size is not.

   | what you are asking | how to look | cost |
   |---|---|---|
   | did the whole design come out | `atelier shot <ref>` | ~1,500 |
   | did *that one change* land | `atelier shot <ref> --scope <name>` | ~200 |
   | is *this one state* right | `atelier shot <ref> --specimen off` | ~150 |
   | which value of this knob is right | `atelier shot <ref> --sweep gap=8,16,24` | one sheet, ~800 |
   | is it right on a phone | `--width 390 --height 844` | ~440 |

   `--scope` crops to everything tagged `data-atelier="<name>"`, so the cost of a check
   is the size of the thing you changed. `--specimen` does the same for a design that
   produces several: without it you get all of them tiled, which is the right picture
   when you are reviewing the set and a waste when you changed one state. `--sweep`
   renders one knob at several values and tiles them into a single labelled image —
   which is both cheaper than three shots and a better answer, because the comparison
   is the question.

   They compose in the useful direction: `--specimen focus --sweep radius=0,6,14` is one
   state of one design walked through a knob, and it is the cheapest real look the tool
   has. What none of them do is stack — `--scope` and `--specimen` each name the axis you
   are looking along, so neither also tiles the set.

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

   **Write down what they say, as they say it.**

   ```
   atelier note "Split Rail is the direction; the totals column is what sold it"
   atelier note "rejected One Sheet — reads as a receipt, not a decision"
   ```

   A note is one line appended to the round's `notes.md`. This is the cheapest thing in
   the tool and the only one that survives a context clear: the `.tsx` files keep the
   designs, but nothing keeps *which one they liked and why*, and reconstructing that
   from the files is impossible because it was never in them.

5. **When they pick one**, read `.atelier/<month>/<study>/<round>/saved/<design>.json`
   for the exact values they landed on, and implement the real thing in the actual
   source tree. `.atelier/` is scratch space — production code never lives there.

## Picking the work back up

If the conversation was cleared or compacted, **do not read the round back**. A round is
around 140 KB of `.tsx`; almost none of it is the argument, and re-reading it is how a
session that already ran out of context runs out again.

```
atelier brief checkout-flow
```

That prints, for every design in the round: its name, claim and reasoning, every knob
with its default, the values the user actually saved marked `←`, anything the manifest
lint objects to, and the notes. It is read out of the running designs, so it cannot
drift from what the gallery shows. In this repo it is 67× smaller than the round it
describes.

**A ref always briefs the whole round**, at every level — `checkout` gives you its
latest round, `checkout/v1` that round. Naming a design does not narrow it:

```
atelier brief checkout/v1/quiet-ledger
```

marks Quiet Ledger with `→` and says the question is about it, while still listing its
siblings. That is deliberate: in a round of thin designs the alternatives *are* the
design question, and they are nearly free to carry — seven of them brief in about 1,500
tokens, so dropping six to save 1,300 trades the comparison for half a screenshot. Name
a design to aim attention, not to hide the rest.

Read the `.tsx` only when you are about to edit it — and then **edit it**. A knob is a
few lines; re-emitting the whole file to add one is the second most expensive habit
here, and it is the one that follows a context clear, because the file no longer feels
like yours. It is. Add the lines.

## Where the design lives

Two questions decide almost everything about how you write a design.

|  | screen | component |
|---|---|---|
| **open space** — tokens still in flight | a greenfield page | the design system itself |
| **closed space** — tokens already decided | — | a new component · a change to one |

You never declare which one you are in. **Options do.** A knob with `options` offers a
choice the system already made; a knob without them offers a free value. That is the
whole distinction, and it is expressed once, in the manifest.

### Where the code comes from, and how it gets in

Never recreate a component from memory. A mockup of a component nobody has looked at
lately is a mockup of the wrong component, and it costs a rebuild to find out.

Two questions, and they are not the same one. Answer both:

|  | |
|---|---|
| **Where does the code I am changing come from?** | `adopt` — a frozen copy you can open up · or write it fresh |
| **How does it reach the composition?** | `inject` — spliced into a live host · or `adopt` the host as well |

The strongest closed-space round takes one from each column: adopt the leaf so you can
hang knobs on it, inject it into the live host so you see it in context.

```
atelier adopt src/ui/Button.tsx          # _button.tsx — yours to change
atelier inject src/ui/Button.tsx src/ui/Card.tsx
```

**The subject — the thing you are changing — is adopted.** You cannot add a knob to
something you imported, so it has to be a copy you can open up:

```
atelier adopt src/ui/Button.tsx src/ui/tokens.ts
```

Each file lands in the round as `_button.tsx`, `_tokens.ts`, with the relative imports
*between them* repointed at the copies. Everything else the copies import is repointed
at the **real file** — through the alias when the config covers it, and as a relative
path out of the round when it does not, which works and says so. Bare specifiers are
untouched. `_`-prefixed files are never treated as designs, so an adopted file is a
sibling your designs import.

The command prints both lists — what became a copy, and what stayed live — so the split
is visible at the moment you make it. If something on the live list should have been
frozen, adopt it too and run it again.

It is precise because it is the real file, and frozen because it is a copy — which is
what a round is for. Adopting before writing anything is a good way to start a
closed-space round: bring the subject in, then design around it.

**The neighbours — things you would never edit in a mockup — are imported live**, via
`.atelier/atelier.config.json`:

```json
{ "alias": { "@": "src" }, "css": ["src/index.css"] }
```

Two cautions, and they are not the same size:

- `alias` is opt-in per import — no round resolves differently unless it uses one.
  It does one thing beyond resolving: the directories it names are added to what
  Tailwind scans, which is what makes classes written in live host code exist at all
  (below). That is additive, so it can give a finished round utilities it was missing;
  it cannot take any away. Injection is inert in the same way — the machinery does
  nothing until a design calls `inject()`.
- **`css` applies to every round in the repo, including finished ones.** Adding a
  stylesheet here silently changes how months-old mockups render, which is the one thing
  a round is supposed to be safe from. Add it when the host's tokens genuinely are the
  subject's context, and know that you are re-styling the archive when you do.

**However the host styles itself, it comes through.** Worth knowing which route each
takes, because only one of them needs anything from you:

| the host uses | how it reaches the round |
|---|---|
| a **global stylesheet** | `atelier adopt` follows a component's own `import './x.css'` and any `@import` under it, so an adopted component keeps its look without being asked. A live one carries its stylesheet through the import graph. |
| **CSS modules** | The same path — `Tab.module.css` is adopted alongside `Tab.tsx`, and a live component brings its own. A replacement that wants the original's look imports the module and uses its keys. |
| **Tailwind** | Nothing to do for classes written in the round. For classes written in *host* files the round imports live, see below — Tailwind never follows imports, so those need the `alias` config. |

**Tailwind finds classes by scanning files, and it does not follow imports.** What gets
scanned is the round, plus every directory the `alias` config points at. So a class name
that lives in a host file — the usual case being a lookup table like
`const tone = { good: 'text-green-600 bg-green-50', … }`, which is what a design system
does to keep whole class names literal — produces **nothing at all** unless an alias
covers the directory it is in. Nothing warns you. The design renders with the layout
right and the colour missing.

Setting an alias for the code you import live is therefore not only about readable
import lines; it is what makes that code's classes exist.

**A custom Tailwind theme needs the `css` key, and only the `css` key.** `bg-brand-600`
is defined by `@theme` in the host's own stylesheet, and a design that imports that
stylesheet itself:

```tsx
import '@/styles/tokens.css'   /* not enough on its own */
```

gets a *second, separate* Tailwind — one that has the theme but has never heard of the
round, so it emits the variables and no utilities. The symptom is the confusing one:
the tokens are all there in the inspector and every utility using them is missing. Put
the stylesheet in `css` instead, which pulls it into the round's own Tailwind, and the
theme and the scan are in the same place.

`atelier adopt <stylesheet>` stays reserved for a round frozen on purpose — a round
rendering live components against a stylesheet copied months ago is the worst of both,
because the components move and their styles do not.

### When the host needs providers to render at all

A real screen usually cannot be rendered on its own. It reads a query client, or a
router, or both, and rendering it bare throws. Nothing in the harness supplies any of
that, and nothing should: what a screen needs to exist is the host's own composition,
already written down in its entry point.

**Do not reconstruct it from memory — `atelier adopt src/main.tsx` and open the copy
up.** Delete the `createRoot` and export what is left. It is the same argument adopt
always makes: precise because it is the real file.

Then keep it in one file at the root of `.atelier/`, shared by every round, and reach
it by alias so no design counts directory levels back to it:

```json
{ "alias": { "@app": "src", "@atelier": ".atelier" } }
```

```tsx
import { App, serve } from '@atelier/live'
```

Three rules, each of which cost something to learn:

- **Share the plumbing, freeze the fixtures.** The mount is context and should drift
  with the app; the data is the argument and belongs to the round. A shared wrapper is
  referenced rather than applied, so a round that does not import it is untouched —
  which is what keeps this on the right side of the `alias`/`css` line above.
- **Mock the wire, not the hook.** Stub `fetch` and let the host's real client decode
  the response. A hook stubbed instead will happily render a state the server cannot
  produce — a real round argued for weeks about a status string the wire did not
  permit, and the decode is what eventually said so. Delegate every request you do not
  recognise, or Vite's own module traffic goes down with it.
- **Do not seed the query cache instead.** It looks equivalent and is not: a polling
  screen re-asks within seconds and starts truthfully reporting that the engine is
  unreachable. Answer the network and the seed is redundant anyway.

Mirror the host's own test setup where it has one — it has already decided what a page
needs in order to mount, and disagreeing with it means your mockup and its tests are
rendering two different applications.

**A round built this way is alive, not archived.** It renders until the app moves far
enough and then it stops, and that is the trade for it having been accurate when it was
made. Nothing detects it — the old screenshot stays on disk, so the gallery keeps
showing a healthy picture of a design that no longer runs. Write the note while it is
still on screen.

### Changing something inside a live component

Adopting reaches upward badly. To see your button inside the real card you would have to
adopt the card, then whatever the card reaches through, all the way to the root — a round
full of copies of code nobody is designing, each one free to drift.

Inject instead. `atelier inject src/ui/Button.tsx src/ui/Card.tsx` seeds every design in
the round with the real `Card` imported live, `Button` imported *only for its identity*,
and a rule between them. Give it the host alone — `atelier inject src/ui/Card.tsx` — and
it seeds the additive shape instead, for a part that does not exist yet:

```tsx
export default function Design({ radius }: Props<typeof controls>) {
  inject([[Button, (p) => <Mine {...p} radius={radius} />]])
  return <Card title="Delete this workspace?">…</Card>
}
```

Every `Button` created anywhere below `Card` becomes yours — including in files `Card`
imports without naming, because the match is on the element as it is created, not on
anyone's import.

**`inject()` goes in the design's body, above the `return`.** That is what lets the
replacement close over the current knob values. The harness keeps the element type stable
across renders, so a slider updates the design instead of remounting it.

A rule is `[target, replacement, condition?]` and there is exactly one rule shape.
Adding is written the same way as replacing:

```tsx
inject([
  [Button, Pill],                                   // every Button
  [Button, Danger, text('Confirm')],                // the one that says Confirm
  [Button, Quiet, when((p) => p['ghost'])],         // matched on a prop
  [Card, around((el) => <Frame>{el}</Frame>)],      // a layer outside the card
  [Card, inside((tree) => append(tree, <Foot />))], // spliced into its own tree
])
```

Rules are tried in order and the first match wins, so **narrow rules go first** — an
unconditional rule above a conditional one swallows everything and the conditional one
never fires. Conditions compose with `all`, `any` and `not`. `inside` also has
`prepend`, `withStyle`, `insertBefore` and `replaceWhere(tree, m, (el, i) => …)` for when
you genuinely mean "the second one".

Four things to know, in the order they will bite you:

- **The replacement inherits the original's prop contract.** It receives exactly what the
  host was passing — spread the rest, keep the names, forward refs. Drop the spread and
  the host renders something plausible and wrong. This is the one failure here that
  nothing checks for you.
- **A rule that matches nothing fails the round.** `atelier shot` says which rule missed,
  lists what *was* rendered so you can see what to aim at instead, and writes no PNG. A
  picture of an injection that no-oped is a picture of the untouched host: it costs a full
  image to learn nothing and it reads as success.
- **`memo()` and HOCs are both reachable**, by different routes — a `memo` wrapper is
  seen through, and an HOC renders the wrapped component itself so the swap catches it one
  level down. A hand-rolled `<button>` in the host is not reachable, because it is a copy
  rather than a wrapper and nothing connects the two. Neither is anything inside a
  prebundled `node_modules` dependency.
- **Hooks in a replacement sit on the injection's own fiber**, so they must be
  unconditional and stable in count, and the replacement will not appear in DevTools. For
  the same reason a rule list must not change shape between renders.

#### Four shapes this takes

**Restyle a part in place.** The commonest one, and what `atelier inject <target> <host>`
seeds:

```tsx
inject([[Button, (p) => <Mine {...p} radius={radius} />]])
return <Card title="Delete this workspace?">…</Card>
```

**Design something that does not exist yet.** A new footer for the card. There is nothing
to replace, so nothing to target by identity — you splice into the host's own tree:

```tsx
inject([[Card, inside((tree) => append(tree, <MyFooter gap={gap} />))]])
return <Card title="Delete this workspace?">…</Card>
```

`atelier inject src/ui/Card.tsx` — the host alone, no target — seeds exactly this. It is
the strongest case for injecting over adopting: a new footer is right or wrong *against
the real card*, and a card you recreated from memory cannot tell you which. `around`
instead of `inside` when the new part belongs outside the host, like an overlay or a
ribbon.

**Adopt the leaf, inject the copy.** When the thing you are changing needs to be opened
up — knobs on its internals, not just its API:

```
atelier adopt src/ui/Button.tsx
```
```tsx
import { Button } from '@/ui/button'       // the live one, for its identity
import { Button as Base } from './_button' // the copy, yours to change

inject([[Button, (p) => <Base {...p} pad={pad} />]])
```

**Compare placement rather than treatment.** When the question is *where* the new part
goes, each design puts the same component somewhere different — and the round is the
comparison:

```tsx
// header.tsx
inject([[Card, inside((tree) => prepend(tree, <Note />))]])
// footer.tsx
inject([[Card, inside((tree) => append(tree, <Note />))]])
// beside.tsx
inject([[Card, inside((tree) => insertBefore(tree, CardActions, <Note />))]])
```

Put `Note` in `shared.tsx` so the designs differ in placement and nothing else. This is
the shape a component explorer cannot do at all, and it is worth reaching for.

---

`adopt` and `inject` compose, and that is the best round of this: adopt the button so
you can open it up and add knobs, then inject that copy into the live card. Adopt the
*host* only when the host itself is the subject — you cannot splice a change to the card's
own layout, you need the file open.

### Leave seams where you will want to design

Both halves of this grip the same thing: **a component**. `inject` matches on component
identity, and `adopt`'s unit is a file. Markup inlined in a parent — a `<button>` built
inside a `.map()`, a header assembled in the page that renders it — is neither. You cannot
target it, and the smallest thing you can copy is whatever slab it lives in.

That is a real difference in what a round costs. A tab rail whose tab was eleven lines of
inline JSX made "restyle the tab" mean adopting the whole rail, editing a copy, and
looking at it outside the header it belongs to. Pulled out as `Tab.tsx`, the same round
adopts eleven lines and injects them into the live rail, inside the live header, with the
real canvas underneath — and the only file the round owns is the one being designed.

**Not every span.** The line is *would I want to hold this still while I change that* — the
thing you would swap, restyle or replace on its own. A cell in a toolbar, a row in a list,
a tab: yes. Its label element: no. Decomposing past that buys nothing and costs the
indirection.

Act on it at step 5, when you implement the design that won. That is the moment the seam
is cheap: you are already editing the file, you have just spent a round discovering which
piece was the subject, and extracting it is what makes the *next* round about that piece a
small one. A codebase that has been designed against a few times ends up shaped like the
questions people ask of it.

### Expose the internals of the subject, the API of everything else

Designing the button? `pad`, `radius`, `text` are knobs. Designing a modal that
*contains* a button? The button is `design="outline"`, and its padding is a different
study. This is the rule that decides what belongs in the manifest.

### Expose what the question needs, not everything possible

A knob is cheap to write and not cheap to read. **Every knob is a question you are
putting to the user**, and they have to answer it or decide it does not matter — so a
manifest of forty is a manifest that hides the three that count.

The test is not "could this vary". It is **"is this under consideration"**. Ask what the
user is trying to learn, and expose that. Adding a knob later costs one line and a
reload; un-asking a question you already asked costs their attention, and you cannot get
it back.

The number of knobs is not the measure — the design space is:

**Open space — a greenfield page.** Nothing is settled, so almost everything is a
question. Twenty knobs is right here, because the user is deciding what the thing *is*.
What you still owe them is thought in the options and the defaults: bounds that are
plausible rather than `0` to `100`, and a default that is your actual recommendation.

```tsx
export const controls = defineControls({
  layout: { type: 'enum', options: { stack: '1fr', split: 'repeat(2, minmax(0, 1fr))' }, default: 'split' },
  measure: { type: 'range', min: 480, max: 1200, step: 20, unit: 'px', default: 880 },
  bg: { type: 'color', default: '#ffffff' },
  accent: { type: 'color', default: '#4f46e5' },
  heading: {
    size: { type: 'range', min: 24, max: 64, step: 1, unit: 'px', default: 38 },
    tracking: { type: 'range', min: -0.04, max: 0.02, step: 0.005, unit: 'em', default: -0.02 },
  },
  body: { size: { type: 'range', min: 12, max: 20, step: 1, unit: 'px', default: 15 } },
})
```

**Closed space — a change to one component.** The system already answered nearly every
question, so re-asking is not generosity, it is an invitation to unsettle something
nobody was unsettling. *"Make the destructive button read as more serious"* is this
manifest, and no more:

```tsx
export const controls = defineControls({
  weight: { type: 'enum', options: { medium: 'font-medium', semibold: 'font-semibold' }, default: 'semibold' },
  danger: {
    bg: { type: 'color', options: { '600': { value: 'bg-red-600', swatch: '#dc2626' }, '700': { value: 'bg-red-700', swatch: '#b91c1c' } }, default: '700' },
    ring: { type: 'toggle', default: true },
  },
})
```

No `radius`, no `pad`, no `fontFamily` — the system decided those, and a slider on a
decided value is a bug report waiting to be filed. **Hard-code them from the real
tokens** and let them show up in the design without showing up in the panel. If the user
wants one of them open, they will say so, and it is one line.

The same applies inside an open-space study once something gets decided. When the
palette is settled, the accent stops being a `color` picker and becomes a constant; what
survives as a knob is only what is still in the air.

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

Values reach the component **as props and nothing else**. There are no CSS variables and
no second channel. An injected replacement is not an exception: it gets its knob values by
closing over the design's props, which is why `inject()` is called in the body. There is
no `useAtelierValue()` and there will not be one.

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

### Control types

| type | fields | the component receives |
|---|---|---|
| `range` | `min`, `max`, `step?`, `unit?`, `default` | number |
| `color` | `options?`, `default` | string |
| `enum` | `options`, `default?` | string, or the bundle it names |
| `toggle` | `default` | boolean |
| `text` | `default`, `placeholder?` | string |

All accept `label` and `hint`.

**`unit` is display-only** — it is the suffix the panel shows next to the number. The
component gets a bare number and composes its own units: `` fontSize: `${size}px` ``.

**Options are maps**, `name: value`. The name is what the panel shows and what the saved
JSON records; the value is what the component receives.

```tsx
size: { type: 'enum', options: { sm: 'text-sm', lg: 'text-lg' }, default: 'sm' }
```

The user picks `lg`; the component gets `text-lg`; the saved file says `"size": "lg"`.
That file is what you implement from, so it speaks the design system's vocabulary rather
than repeating class strings you already wrote down here.

**`color` options carry a swatch** when the value is not itself a colour — the panel has
no access to the host repo's theme, so `bg-brand-600` can only be drawn if you say what
it looks like:

```tsx
bg: { type: 'color', options: { brand: { value: 'bg-brand-600', swatch: '#4f46e5' } }, default: 'brand' }
```

Without options, `color` is a free picker and `default` is a colour. There is no icon
type: the chrome cannot render markup a design authored, so use `enum` — `arrow-right`
reads perfectly well in a dropdown.

#### One name, several values

An `enum` option can carry a **bundle** — several values that travel together:

```tsx
face: {
  type: 'enum',
  options: {
    rockwell: { family: 'Rockwell, Georgia, serif', size: 38, weight: 400, tracking: -0.01 },
    iowan:    { family: "'Iowan Old Style', Georgia, serif", size: 36, weight: 600, tracking: -0.02 },
  },
  default: 'iowan',
}
```

The design reads `face.family`, `face.size`; the saved file still says `"face": "iowan"`.

Reach for it when picking one thing genuinely means picking the others. A typeface is
the clearest case — it is not a drop-in, since Baskerville at 13px reads two steps
smaller than Iowan at 13px, and a slab at 600 is a shout where an old-style face at 600
is emphasis — so a `face` knob that moved only the family would hand the user a design
that got worse when they chose correctly. A density and the four spacings it implies is
the same shape.

Two rules, and both are the same rule:

- **Every option must carry the same keys.** One missing `tracking` hands the design
  `undefined` and the design *draws* — one face untracked, nothing announced anywhere.
  `atelier shot` says so; that check is why this is safe to use.
- **A bundle locks what it carries.** Once `rockwell` means 38/400/−0.01, *yes but a
  point bigger* has nowhere to go. If that question is live, declare the override as its
  own knob — one line, and it says out loud that it is an override.

Bundles are `enum` only. A record on a `color` option is always `{ value, swatch }`, and
the design still receives the value alone.

**Check for a platform answer first.** The round that produced this feature ended up not
needing it: `font-size-adjust` normalises x-height across faces, so switching a face
stopped changing the apparent size and none of the numbers had to move. A knob that
carries four values is worth having, and it is also worth thirty seconds asking whether
the browser already solves the thing you are about to bundle.

**Declare a control for anything you were tempted to guess at** — *within the question
being asked*. If you catch yourself picking between two spacings and neither is settled,
that is a knob, and it is the entire point of the tool. If the system already picked, it
is a constant. See "Expose what the question needs" above; the difference between the
two is the whole skill.

### How much of a design lives in the file

A round can put its weight in either place, and the two shapes cost very differently.

**Self-contained** — each design draws the whole thing. Use it when the directions
differ *structurally*: a different information hierarchy, a different navigation model.
There is no shared skeleton to factor out, because disagreeing about the skeleton is the
point. Expect 300–500 lines a design.

**Thin over a fat `shared.tsx`** — the chrome and a controls fragment live in
`shared.tsx`, and a design is `meta`, a spread, and its delta:

```tsx
// shared.tsx
export const typeControls = defineControls({
  size: { type: 'range', min: 11, max: 18, step: 0.5, unit: 'px', default: 13 },
  weight: { type: 'enum', options: { medium: 'font-medium', semibold: 'font-semibold' }, default: 'semibold' },
})

// iowan.tsx — the whole design
export const meta = defineMeta({ name: 'Iowan', claim: '…', why: '…' })
export const controls = defineControls({ ...typeControls, reach: { …} })
export default (p: Props<typeof controls>) => <Chrome {...p} family="'Iowan Old Style', Georgia, serif" />
```

The spread keeps its literal types, so `p.weight` is still `'font-medium' | 'font-semibold'`
rather than `string`. Use it when the directions differ in *treatment* — a typeface, a
density, a colour story — against a skeleton nobody is arguing about. Designs come out
around 30 lines, so a seventh candidate costs almost nothing to add and nothing to
regret.

Neither is the right default. Ask which thing the round is actually comparing: if you
cannot say what the shared skeleton would be, the designs are structural and each wants
its own file; if you can, putting it in one place is what lets the round hold seven
candidates instead of three.

### Several candidates are several specimens

Two or three treatments of the same control, judged side by side, is the shape most
component-scale rounds take. It is **one design exporting `specimens`** — see *Several
specimens from one design* below — and the reason is state rather than taste:

**knob values are stored per design, so two designs cannot be held at the same settings.**
A comparison under different settings is not a comparison, so the candidates have to share
a manifest, and sharing a file is the only way they share one. One design is one `controls`
export and one `saved/<design>.json`; every specimen renders from the same values, and
fairness is a property of the file rather than a mechanism anyone has to maintain.

Each candidate gets its own `name`, `claim`, `why` and its own paper, so nothing is lost
by not being a separate file — except a row in the exploration grid, which is the right
trade when the candidates are 300px wide.

The candidates may still live in their own files; `specimens` is a wiring layer, and
`render` can call anything:

```tsx
import { Framed } from './framed'
import { Quiet } from './quiet'

export const specimens = defineSpecimens(controls, {
  quiet:  { claim: "Say it in the list's own voice", scopes: ['quiet'],  render: (v) => <Quiet {...v} /> },
  framed: { claim: 'Give the absence an edge',       scopes: ['framed'], render: (v) => <Framed {...v} /> },
})
```

`scopes` is what makes the handoff honest, and it is covered under *Several specimens* below.

**Choosing between two whole pages needs none of this.** They are separate designs, and
choosing one is what the exploration grid is for. Reach for specimens when the unit of
choice is smaller than a page.

**There is no furniture to draw the ground.** There used to be — `Sheet`, `Row`, `Case`
and `Bench`, exported from `atelier` — and they are gone, because `meta.frame` and the
specimen sheet now supply everything they did: the paper, the declared width, the ground,
the padding, and a caption in the gallery's own faces. Draw the bare widget and let the
frame declaration do the rest. Rounds written before this still import them and no longer
render; that is deliberate, and they are kept as the record of what was being tried.

**What the harness will not supply** is the contexts a round is actually about. A mark at
16px inside a mock browser tab, a toast against a real panel edge, a button in a form —
those are the specimen, and they belong in the design or its `shared.tsx`.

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

`meta` also carries what the design is *for*:

```tsx
export const meta = defineMeta({
  name: 'Console',
  claim: 'Machine readout, dense by default',
  why: 'Every value is on screen as text, so the state of the tool is something you can read aloud or diff. Unreadable at a glance, and hostile on a phone — hence the floor below.',
  desktopOnly: true,   // or { minWidth: 768 }
})
```

`desktopOnly` disables the viewport presets the design was never drawn for, instead of
letting a 390px preview look broken. Say it out loud at handover too: "these three are
desktop-only". **Pages only** — a widget has no viewport to put a floor under, and the
checker says so.

### Is it a page, or a widget?

The first question about any design, and atelier assumed the answer for a long time.

A **page** is sized by the viewport, and the viewport is the design question: where the
fold lands, what reflows at 768, what is above it. A **widget** — an input, an icon, a
toast, a button, a card — has no fold. It has an intrinsic width and it sits on some
ground, and asking what it looks like at 390 is a category error rather than a question it
declines to answer.

Say so in `meta`:

```tsx
export const meta = defineMeta({
  name: 'Gauge',
  claim: 'The value rides its own track',
  why: '…',
  frame: { width: 260, ground: '#ffffff' },
})
```

| | |
|---|---|
| `frame` absent, or `'page'` | the design fills the viewport. The default, and every design written before this existed |
| `'widget'` | intrinsically sized, with the defaults — 360 wide, 24 of padding, on white |
| `{ width, ground, pad }` | the same, said precisely. All three optional |

**Declare the width; do not expect it to be measured.** A widget that does not know its own
width is a page. **Declare the ground if the design has an opinion about it** — a control
whose whole argument is pale text on white is a different control on grey, and that must
not be something the harness decided. Omit it and you get white.

What it buys: the design is drawn at 1:1 in focus and in the grid instead of as a speck in
a scaled-down page; `atelier shot` photographs the widget rather than a page with a widget
in the corner, which is a fraction of the tokens; and viewport and zoom stop pretending to
apply.

### A design that goes dark owns its own ground

**There is no theme control in the gallery, and dark mode is not a thing the harness
knows about.** If dark is part of what you are testing, it is a knob like any other:

```tsx
export const controls = defineControls({ dark: { type: 'toggle', value: false } })

export const meta = defineMeta({
  name: 'Ledger row',
  frame: { width: 320, pad: 0 },   // pad: 0 — see below
})

export default function Ledger({ dark }: { dark: boolean }) {
  return (
    <div className={`${dark ? 'dark' : ''} bg-white p-6 dark:bg-zinc-900`}>…</div>
  )
}
```

Two rules, and the second is the one that catches people:

- **Put `.dark` on your own root.** Tailwind here is configured with
  `@custom-variant dark (&:where(.dark, .dark *))`, so `dark:` keys off that class and
  not off `prefers-color-scheme`. It has to: nothing but the OS can switch that media
  query, so a design keyed on it has no dark state anyone can look at. A design written
  with `@media (prefers-color-scheme: dark)` will render in whichever mode your machine
  is in and never move.
- **Take `pad: 0` and draw your own padding.** The `pad` in `frame` is painted by the
  harness, which has never heard of your knob — so a design that turns its background
  dark and leaves the padding to atelier ends up as a dark card in a white bezel.
  Owning your background means owning the whole surface.

To review both at once, sweep the knob rather than reaching for a mode:

```
atelier shot ledger --sweep dark=false,true
```

That is one labelled sheet with the pair side by side, which is what you wanted a dark
toggle for.

### Several specimens from one design

A **widget** is a scale — the opposite of a page. A **specimen** is one exhibit of it, and
a design produces one or several. Four states of one field are four specimens of one
widget, not four widgets.

A design's default export is one specimen: one frame, one width, one ground, one page of
paper. A design that wants four — a field at rest, focused, in error and disabled — can
draw all four inside that frame, but then it is a small *page* containing four things, and
none of them can be judged on a ground of its own.

Export `specimens` instead of a default export:

```tsx
export const meta = defineMeta({
  name: 'States',
  claim: 'One field, every state it has to survive',
  why: '…',
  frame: { width: 260, ground: '#ffffff' },   // what they all inherit
})

export const specimens = defineSpecimens(controls, {
  rest:  { claim: 'Nothing happening',       render: (v) => <Field v={v} /> },
  focus: { name: 'Focused', claim: 'A ring, not a colour swap',
                                             render: (v) => <Field v={v} focus /> },
  error: { claim: 'A line taller',           render: (v) => <Field v={v} bad /> },
  off:   { name: 'Disabled', claim: 'Its argument is the surface under it',
           frame: { width: 260, ground: '#e9e9e6' },   // its own ground
                                             render: (v) => <Field v={v} off /> },
})
```

Each gets its own iframe, its own paper and its own caption, laid out by the chrome. Each
inherits `meta.frame` unless it declares its own — so a design 260px wide says so once, and
the one state whose argument is about the surface under it overrides the ground alone.

**A specimen is always a widget.** `frame: 'page'` on one is an error: the whole point is
that several fit beside each other at true size, and a page is the one thing that cannot.
Candidates that are whole pages want to be separate designs.

**The hierarchy is study → round → design → specimen.** A specimen is the unit the chrome
frames; a design is a source of them.

Where they show up:

| | |
|---|---|
| focus | one paper each, side by side at 1:1, under one panel |
| the exploration cell, the index thumb, `atelier shot` | all of them at once in one picture, each at its own width and ground |

The chip in a design's meta row says how many it produces.

#### `scopes`, and the handoff for one candidate

Specimens change the render, never the manifest: one design is one `controls` export and
one saved file. So a knob only one candidate needs still sits in the shared manifest and
still reaches the artifact, and whoever implements from it cannot tell which half applies.
Which knobs belong to which cannot be inferred from any render — say it:

```tsx
export const specimens = defineSpecimens(controls, {
  quiet:  { claim: '…', scopes: ['quiet'],           render: (v) => <Quiet {...v} /> },
  framed: { claim: '…', scopes: ['framed', 'edge'],  render: (v) => <Framed {...v} /> },
})
```

Then the `json` action on each specimen's caption copies **that one's** handoff: the
unscoped globals, plus any scope nobody claims, plus its own. The panel's own Copy JSON and
Save are still the whole design, because the design is what the file is.

Most sets need no `scopes` at all — four states of one field draw from the same knobs, so
there is nothing to attribute. Declare it when the specimens are *competing* rather than
co-existing.

**Filtering the handoff is not filtering the render.** Every specimen keeps drawing. Hiding
the ones that lost would spend the side-by-side, which is the only thing this tool has that
a component explorer does not.

## Rules

- **Tailwind's job changes with the design space.** In an open space, values come
  through props and go into inline styles — `style={{ fontSize: `${size}px` }}` — and
  Tailwind does structure: `flex`, `grid`, `gap-4`, `min-h-screen`. In a closed space,
  the knob carries a **class name**, and it must be written out in full in the manifest:
  Tailwind cannot see a class assembled at runtime, so `` `text-${size}` `` silently
  produces nothing. An inline style in a closed-space study is usually the smell that
  someone is inventing a value the system does not have.
- **A component design is a specimen sheet.** Render the states — default, hover,
  disabled, long label — side by side rather than making state a knob. Storybook varies
  the states of one design; atelier varies designs, and turning state into a knob costs
  the comparison, which is the only thing this tool has. A design *may* hold state when
  the design question is itself behavioural. Export `specimens` rather than drawing the
  states into one frame — the chrome gives each its own paper, ground and caption.
- **A specimen that draws itself at more than one size computes from the size, never from
  a percentage.** `padding: '19%'` resolves against the *containing block's* width, so a
  tile that looks right on its own gets 41px of padding the moment it sits inside a 218px
  strip — the content box collapses and the component renders as a correctly-coloured
  empty square. It reads as "the mark failed to draw" rather than as a layout bug, so the
  hunt starts in the wrong place. `padding: size * 0.19` is the same intention and cannot
  do this. `%` and `em` are fine on a page and wrong on anything composed at several
  sizes.
- **An injected design is not a specimen sheet.** It is one real screen with one thing
  changed, because the context is the entire reason to inject rather than adopt. The
  comparison lives across the designs, not inside one of them — which is the rule above
  arriving at the same place from the other side.
- **`inject()` goes in the design body, not at module scope**, whenever the replacement
  uses a knob. Hooks inside a replacement must be unconditional, and the rule list must
  not change shape between renders.
- **An injection that never fires is a failure, not a subtlety.** It blocks the shot.
- **Fixtures must include what breaks layouts.** The longest realistic string, the zero
  state, a three-digit number, the missing avatar. Content that is all median length is
  how a design passes review and fails in production.
- Imports use the bare specifier: `from 'atelier'`. It resolves from any depth.
- Files named `shared.*` or prefixed with `_` are **not** treated as designs. Put mock
  data and helpers the options have in common in `shared.tsx` and import it relatively,
  so the designs differ in design rather than in fixtures.
- Designs are **sandboxed** by default: they do not see the host repo's components,
  aliases, or theme. To opt in, create `.atelier/atelier.config.json`:
  ```json
  { "alias": { "@": "src" }, "css": ["src/index.css"] }
  ```
  Paths are relative to the repo root. **A closed-space study almost always wants
  this** — you cannot copy the subject and import its neighbours without it.
- Each design renders in its own iframe, so **width** media queries behave like a real
  browser — the design gets an actual viewport, not a div that merely looks narrow.
  Design responsively; the user has 390 / 768 / 1280 / full viewport presets.
- `prefers-color-scheme` is the exception, and it follows the machine. The gallery
  cannot switch it and neither can you, so a design keyed on it has one appearance and
  no way to see the other. Make dark a knob instead — see "A design that goes dark owns
  its own ground".
- A broken design fails in its own frame and nowhere else. In focus you get the stack;
  on the grid the design is simply marked as not rendering. Do not go looking for the
  gallery to have crashed.
- A round's *files* are self-contained. `shared.tsx`, `saved/` and `.shots/` all live
  inside it, so a later round is free to change its fixtures without disturbing the
  earlier one. That is not a promise it renders forever — a round reaching into live
  code stops working when the app moves, which is the trade described above.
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
atelier adopt <path>...                    copy real components in, frozen, imports repointed
atelier inject <target> <host>             replace a component inside a live one, no copies
atelier inject <host>                      design something new inside a live one
atelier brief [ref] [--json]               the round in a page — read this after a clear
atelier note [ref] "<text>"                write down what was decided
atelier list                               what exists
```

Refs are loose, and every part but the name is optional. A ref with no round means the
latest one, which is almost always the round you are working in:

```
checkout-flow            checkout-flow/v1          2026-07/checkout-flow/b
checkout-flow/b          checkout-flow/v1/b
```

Use `--set` to check the extremes of your own controls — if a range goes to 32px and
the layout breaks at 30, tighten the `max` before the user finds it.
