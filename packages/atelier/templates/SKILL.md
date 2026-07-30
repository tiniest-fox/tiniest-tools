---
name: atelier
description: Design screen options the user can look at and tweak live. Use whenever the user asks for UI/screen/page/layout designs, mockups, "some options for", "a few directions", or wants to compare visual approaches before committing to an implementation. Renders React variants in a gallery with a control panel for typography, color, spacing, and any custom prop, and saves the chosen state as JSON.
---

# atelier

A local design scaffold. You write React variants; the user views them in a gallery,
tweaks knobs in a side panel, and saves the state they like as JSON.

Spend your effort on the design. The harness handles display, controls, and saving.

## Workflow

1. **Create a project** — one project per design question.

   ```
   atelier new checkout-flow --count 3
   ```

   Creates `.atelier/<YYYY-MM>/checkout-flow/{a,b,c}.tsx`, each seeded with a working
   example. It also sets up `.atelier/` and this skill on first run, so it is safe to
   run in a repo that has never used atelier.

2. **Write the variants.** Replace each seeded file with a real design. Make them
   *genuinely different directions*, not the same layout with different padding — the
   panel already covers padding. Vary the structural idea: information hierarchy,
   navigation model, density, what gets emphasis.

3. **Look at your own work before showing it.**

   ```
   atelier shot checkout-flow
   ```

   Writes PNGs to `.atelier/<month>/checkout-flow/.shots/`. Read them, critique them
   honestly, and fix what is wrong. Do this before handing anything to the user.

4. **Serve it and hand over the URL.**

   ```
   atelier dev
   ```

   This blocks, so run it in the background. It prints `http://localhost:4321`. Tell
   the user what each variant is going for, in one line each.

5. **When they pick one**, read `.atelier/<month>/<project>/saved/<variant>.json` for
   the exact values they landed on, and implement the real thing in the actual source
   tree. `.atelier/` is scratch space — production code never lives there.

## The variant format

Two exports. That is the entire contract.

```tsx
import { defineControls, palette, spacing, typography, type Props } from '../../atelier'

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

### Saying what a design is for

A third export, `meta`, is optional. Without it the harness assumes every viewport
preset is fair game. Use it when a design is deliberately not responsive — a
dashboard, a tool, anything you drew for a desk — so the panel disables the presets
it was never meant for instead of showing a layout nobody designed.

```tsx
import { defineMeta } from '../../atelier'

export const meta = defineMeta({ desktopOnly: true })   // or { minWidth: 768 }
```

Declaring this is better than quietly letting a 390px preview look broken. Say it
out loud when you hand the work over: "these three are desktop-only".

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

- Tailwind v4 is available inside variants. So is any plain CSS. No config needed.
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
- Never edit `.atelier/atelier.ts` — it is regenerated.

## Commands

```
atelier new <name> [--count 3] [--empty]   start a project
atelier dev [--port 4321] [--open]         serve gallery + panel (blocks; run in background)
atelier shot [ref] [--all]                 headless PNGs for your own review
atelier shot <ref> --set fontSize=32       render a specific knob combination
atelier shot <ref> --theme dark --full     dark mode / full-page capture
atelier list                               what exists
```

Refs are loose: `checkout-flow`, `checkout-flow/b`, or `2026-07/checkout-flow/b`.

Use `--set` to check the extremes of your own controls — if a range goes to 32px and
the layout breaks at 30, tighten the `max` before the user finds it.
