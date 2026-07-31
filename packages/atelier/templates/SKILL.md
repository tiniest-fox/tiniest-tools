---
name: atelier
description: Design screen options the user can look at and tweak live. Use whenever the user asks for UI/screen/page/layout designs, mockups, "some options for", "a few directions", or wants to compare visual approaches before committing to an implementation. Renders React variants in a gallery with a control panel for typography, color, spacing, and any custom prop, and saves the chosen state as JSON.
---

# atelier

A local design scaffold. You write React variants; the user views them in a gallery,
tweaks knobs in a side panel, and saves the state they like as JSON.

Spend your effort on the design. The harness handles display, controls, and saving.

**A knob is one line; a round trip is a message, a rebuild, and a reload of the user's
attention.** So expose generously — but only within the question being asked. A knob on
something already decided is not generosity, it is a fourth thing to read. See
[Expose what the question needs](#expose-what-the-question-needs-not-everything-possible).

## Workflow

1. **Create a project** — one project per design question. Name the designs as you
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

2. **Write the variants.** Replace each seeded file with a real design. Make them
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

4. **Serve it and hand over the URL.**

   ```
   atelier dev
   ```

   This blocks, so run it in the background. It prints `http://localhost:4321`. The
   gallery already shows each design's name, claim and reasoning, so your handover
   message does not need to repeat them — say what is worth looking at first, and what
   you are unsure about.

5. **When they pick one**, read `.atelier/<month>/<project>/<round>/saved/<variant>.json`
   for the exact values they landed on, and implement the real thing in the actual
   source tree. `.atelier/` is scratch space — production code never lives there.

## Where the design lives

Two questions decide almost everything about how you write a variant.

|  | screen | component |
|---|---|---|
| **open space** — tokens still in flight | a greenfield page | the design system itself |
| **closed space** — tokens already decided | — | a new component · a change to one |

You never declare which one you are in. **Options do.** A knob with `options` offers a
choice the system already made; a knob without them offers a free value. That is the
whole distinction, and it is expressed once, in the manifest.

### Copy the subject, import its neighbours

Never recreate a component from memory. Copy the thing you are changing into the
variant file, because you need to reach inside it, and import everything around it from
the real repo — that is what `.atelier/atelier.config.json` is for.

### Expose the internals of the subject, the API of everything else

Designing the button? `pad`, `radius`, `text` are knobs. Designing a modal that
*contains* a button? The button is `variant="outline"`, and its padding is a different
project. This is the rule that decides what belongs in the manifest.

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

The same applies inside an open-space project once something gets decided. When the
palette is settled, the accent stops being a `color` picker and becomes a constant; what
survives as a knob is only what is still in the air.

## The variant format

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

export default function Variant({ radius, pad, solid }: Props<typeof controls>) {
  return (
    <button className={`${radius} ${pad} ${solid.bg} ${solid.label}`} data-atelier="solid">
      Continue
    </button>
  )
}
```

Values reach the component **as props and nothing else**. There are no CSS variables and
no second channel. If you need a variable — for `:hover`, `:focus`, a media query or a
pseudo-element — declare the one you need where you need it:

```tsx
<div style={{ '--accent': accent } as CSSProperties} className="hover:bg-[var(--accent)]">
```

### The manifest is one level deep

The root of the manifest **is the thing you are designing**. In a button project,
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

**Check for a platform answer first.** The bench that produced this feature ended up not
needing it: `font-size-adjust` normalises x-height across faces, so switching a face
stopped changing the apparent size and none of the numbers had to move. A knob that
carries four values is worth having, and it is also worth thirty seconds asking whether
the browser already solves the thing you are about to bundle.

**Declare a control for anything you were tempted to guess at** — *within the question
being asked*. If you catch yourself picking between two spacings and neither is settled,
that is a knob, and it is the entire point of the tool. If the system already picked, it
is a constant. See "Expose what the question needs" above; the difference between the
two is the whole skill.

### When one design holds several candidates

Sometimes a variant is a specimen sheet with two or three treatments of the same control
side by side. Its manifest is then the union of their knobs, and the saved JSON comes
back carrying values for the ones that lost — which reads as noise, but is really an
ambiguity: nothing says which candidate the values belong to.

Add a `pick`, whose options are the candidates:

```tsx
pick: { type: 'enum', options: { gauge: 'gauge', track: 'track', stepper: 'stepper' }, default: 'gauge' },
```

`saved/<variant>.json` then opens with `"pick": "gauge"`, and the handoff is that file
plus a sentence — *"pick is gauge, and centre the handle against the label"*. You read
past the losing scopes; nothing filters them for you today.

This only applies when the candidates share one file. **Choosing between two page designs
needs no `pick`** — they are separate variants, and choosing one is what the gallery is
for. Reach for `pick` when the unit of choice is smaller than a variant.

**`pick` must not change what is on screen.** Hiding the treatments that lost costs the
side-by-side, which is the only thing this tool has that a component explorer does not.

When a candidate wins, **delete the others** — and move each one's argument into the
winner's `meta.why`, so the design still says what it rejected. What is usually left is a
variant with no knobs at all, `defineControls({})`, because nothing about it is still in
question. That is a correct end state rather than an empty one: the panel says there is
nothing to tweak, and it is right.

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
desktop-only".

## Rules

- **Tailwind's job changes with the design space.** In an open space, values come
  through props and go into inline styles — `style={{ fontSize: `${size}px` }}` — and
  Tailwind does structure: `flex`, `grid`, `gap-4`, `min-h-screen`. In a closed space,
  the knob carries a **class name**, and it must be written out in full in the manifest:
  Tailwind cannot see a class assembled at runtime, so `` `text-${size}` `` silently
  produces nothing. An inline style in a closed-space project is usually the smell that
  someone is inventing a value the system does not have.
- **A component variant is a specimen sheet.** Render the states — default, hover,
  disabled, long label — side by side rather than making state a knob. Storybook varies
  the states of one design; atelier varies designs, and turning state into a knob costs
  the comparison, which is the only thing this tool has. A variant *may* hold state when
  the design question is itself behavioural.
- **Fixtures must include what breaks layouts.** The longest realistic string, the zero
  state, a three-digit number, the missing avatar. Content that is all median length is
  how a design passes review and fails in production.
- Imports use the bare specifier: `from 'atelier'`. It resolves from any depth.
- Files named `shared.*` or prefixed with `_` are **not** treated as variants. Put mock
  data and helpers the options have in common in `shared.tsx` and import it relatively,
  so the variants differ in design rather than in fixtures.
- Variants are **sandboxed** by default: they do not see the host repo's components,
  aliases, or theme. To opt in, create `.atelier/atelier.config.json`:
  ```json
  { "alias": { "@": "src" }, "css": ["src/index.css"] }
  ```
  Paths are relative to the repo root. **A closed-space project almost always wants
  this** — you cannot copy the subject and import its neighbours without it.
- Each variant renders in its own iframe, so media queries and the light/dark toggle
  behave like a real browser. Design responsively; the user has 390 / 768 / 1280 / full
  viewport presets.
- A broken variant fails in its own frame and nowhere else. In focus you get the stack;
  on the grid the design is simply marked as not rendering. Do not go looking for the
  gallery to have crashed.
- A round is self-contained. `shared.tsx`, `saved/` and `.shots/` all live inside it, so
  a later round is free to change its fixtures without disturbing the earlier one.
- Never edit `.atelier/atelier.ts` or `.atelier/CLAUDE.md` — both are regenerated.

## Commands

```
atelier new <name> [--names a,b] [--count 3] [--empty]   start a project
atelier dev [--port 4321] [--open]         serve gallery + panel (blocks; run in background)
atelier shot [ref] [--all]                 headless PNGs for your own review
atelier shot <ref> --set pad=lg            render a specific knob combination
atelier shot <ref> --set heading.size=32   a knob inside a scope
atelier shot <ref> --theme dark --full     dark mode / full-page capture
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
