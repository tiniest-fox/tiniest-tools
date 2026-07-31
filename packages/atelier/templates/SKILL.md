---
name: atelier
description: Design screen options the user can look at and tweak live. Use whenever the user asks for UI/screen/page/layout designs, mockups, "some options for", "a few directions", or wants to compare visual approaches before committing to an implementation. Renders React variants in a gallery with a control panel for typography, color, spacing, and any custom prop, and saves the chosen state as JSON.
---

# atelier

A local design scaffold. You write React variants; the user views them in a gallery,
tweaks knobs in a side panel, and saves the state they like as JSON.

Spend your effort on the design. The harness handles display, controls, and saving.

## Workflow

1. **Create a project** — one project per design question. Name the designs as you
   create them; a file called `b.tsx` is a design nobody can talk about.

   ```
   atelier new checkout-flow --names "Quiet Ledger,Split Rail,One Sheet"
   ```

   Creates `.atelier/<YYYY-MM>/checkout-flow/v1/{quiet-ledger,split-rail,one-sheet}.tsx`,
   each seeded with a working example and its `meta.name` filled in. `--count 3` still
   gives you `a/b/c` if you genuinely do not know yet. It also sets up `.atelier/` and
   this skill on first run, so it is safe to run in a repo that has never used atelier.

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
   them honestly, and fix what is wrong. Do this before handing anything to the user.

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

## The variant format

Three exports. That is the entire contract.

```tsx
import { defineControls, defineMeta, palette, spacing, typography, type Props } from 'atelier'

export const meta = defineMeta({
  name: 'Quiet Ledger',
  claim: 'One column, receipt-like',
  why: 'Totals are the only thing anyone checks twice, so nothing competes with them. Costs you the side-by-side comparison a table would give.',
})

export const controls = defineControls({
  // Put design-specific knobs first — the panel preserves this order.
  layout: { type: 'select', options: ['stack', 'split'], default: 'split' },
  columns: { type: 'range', min: 1, max: 4, step: 1, default: 3 },
  showMeta: { type: 'toggle', default: true },
  heading: { type: 'text', default: 'Everything in one place' },

  ...typography(),          // fontSize, lineHeight, letterSpacing, weight, family
  ...palette({ accent: '#0f766e' }),  // ink, muted, bg, surface, accent — overridable
  ...spacing(),             // gap, padding, radius, maxWidth
})

export default function Variant({ layout, columns, showMeta, heading }: Props<typeof controls>) {
  return <div style={{ fontSize: 'var(--fontSize)', color: 'var(--ink)' }}>…</div>
}
```

Every control value reaches the component **twice**:

- as a **prop** — use for structural decisions (`layout === 'split' ? … : …`)
- as a **CSS variable** of the same name — `var(--fontSize)`, `var(--ink)`. Ranges
  with a `unit` come through with the unit attached (`18px`, not `18`).

Prefer CSS variables for styling and props for branching. Deep children then respond
to the knobs without prop drilling.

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

`why` is the field that earns its keep. Anyone can see *what* a design looks like from
the preview beside it; what they cannot see is what you were trading away. Write the
cost down. If a design has no cost, you have not made a choice.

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

### Control types

| type | fields | value |
|---|---|---|
| `range` | `min`, `max`, `step?`, `unit?`, `default` | number |
| `number` | `min?`, `max?`, `step?`, `unit?`, `default` | number |
| `color` | `default` | string |
| `select` | `options` (strings or `{value,label}`), `default?` | string |
| `toggle` | `default` | boolean |
| `text` | `default`, `placeholder?`, `multiline?` | string |

All accept `label`, `group` (panel section heading), and `hint`.

**Declare a control for anything you were tempted to guess at.** If you find yourself
picking between two spacings or two accent colors, make it a knob and let the user
decide. That is the entire point of the tool.

## Rules

- **Tailwind v4 is available inside variants, and there is a division of labour.**
  Use Tailwind for structure — `flex`, `grid`, `gap-4`, `items-baseline`, `min-h-screen`
  — and inline styles for anything a knob drives, because those come through as CSS
  variables and `style={{ color: 'var(--ink)' }}` reads better than a bracketed
  arbitrary value. Reaching for inline styles on *everything* is the failure mode:
  it works, but it buries the layout in noise and makes the file twice as long as the
  design it describes. The seeded variant models the split; follow it.
- Imports use the bare specifier: `from 'atelier'`. It resolves from any depth.
- Files named `shared.*` or prefixed with `_` are **not** treated as variants. Put mock
  data and helpers the options have in common in `shared.tsx` and import it relatively,
  so the variants differ in design rather than in fixtures.
- Variants are **sandboxed** by default: they do not see the host repo's components,
  aliases, or theme. To opt in, create `.atelier/atelier.config.json`:
  ```json
  { "alias": { "@": "src" }, "css": ["src/index.css"] }
  ```
  Paths are relative to the repo root. Only do this when the user wants to design with
  real production components.
- Each variant renders in its own iframe, so media queries and the light/dark toggle
  behave like a real browser. Design responsively; the user has 390 / 768 / 1280 / full
  viewport presets.
- Use realistic content. Lorem ipsum makes a design impossible to judge.
- A round is self-contained. `shared.tsx`, `saved/` and `.shots/` all live inside it, so
  a later round is free to change its fixtures without disturbing the earlier one.
- Never edit `.atelier/atelier.ts` or `.atelier/CLAUDE.md` — both are regenerated.

## Commands

```
atelier new <name> [--names a,b] [--count 3] [--empty]   start a project
atelier dev [--port 4321] [--open]         serve gallery + panel (blocks; run in background)
atelier shot [ref] [--all]                 headless PNGs for your own review
atelier shot <ref> --set fontSize=32       render a specific knob combination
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
