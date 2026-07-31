# atelier

A design scaffold you install once and use from any repo. An agent writes screen
variants; you view them in a gallery, tweak them in a live side panel, and save the
state you like as JSON.

The point is that nobody rebuilds the viewer. The agent spends its tokens on the
design; the harness handles display, controls, saving, and screenshots.

```
atelier new checkout-flow --names "Quiet Ledger,Split Rail"   # named variant files
atelier dev                            # gallery + control panel at :4321
atelier shot checkout-flow             # headless PNGs, for the agent to review
```

## Install

```sh
pnpm install
./scripts/install.sh /opt/homebrew/bin
```

This writes an `atelier` launcher onto your PATH and copies the Claude skill to
`~/.claude/skills/atelier/`. The launcher resolves Node through mise when it isn't
already on PATH, so it works from non-interactive shells — which is how an agent
invokes it. Re-run it if you move this repo.

Needs **Node 22.18 or newer**. The package is TypeScript and is run as TypeScript:
Node strips the types and executes what is left, so there is no build step and
nothing that can go stale between the source and what runs. `mise.toml` pins the
version this is developed against.

## What it puts in a host repo

```
orkestra/
  .gitignore                          + one line:  .atelier/
  .claude/skills/atelier/SKILL.md     the agent's instructions
  .atelier/                           ignored — all exploration lives here
    atelier.ts                        the control manifest's types (generated)
    CLAUDE.md                         what this directory is (generated)
    2026-07/
      checkout-flow/
        v1/                           a round: everything a pass produced
          quiet-ledger.tsx  ...       the designs
          shared.tsx                  fixtures the round has in common
          saved/    quiet-ledger.json  .png    what you chose
          .shots/                     agent's review screenshots
        v2/                           the next pass; v1 stays as it was
```

Nothing else. No node_modules, no config files, no build step — Vite, React, Tailwind
and the viewer all stay in this package.

## The variant format

Three exports — `meta` says what the design *is*, `controls` says what can be tweaked,
and the component renders it:

```tsx
import { defineControls, defineMeta, type Props } from 'atelier'

export const meta = defineMeta({
  name: 'Quiet Ledger',
  claim: 'One column, receipt-like',
  why: 'Totals are the only thing anyone checks twice. Costs you side-by-side comparison.',
})

export const controls = defineControls({
  // The subject's own knobs.
  pad: { type: 'enum', options: { sm: 'p-3', md: 'p-5', lg: 'p-8' }, default: 'md' },
  measure: { type: 'range', min: 480, max: 1200, step: 20, unit: 'px', default: 880 },

  // A scope: a part of the design that needs its own answers.
  heading: {
    size: { type: 'range', min: 24, max: 64, step: 1, unit: 'px', default: 38 },
    color: { type: 'color', default: '#18181b' },
  },
})

export default function Variant({ pad, measure, heading }: Props<typeof controls>) {
  return (
    <div className={pad} style={{ maxWidth: `${measure}px` }}>
      <h1 style={{ fontSize: `${heading.size}px`, color: heading.color }} data-atelier="heading">…</h1>
    </div>
  )
}
```

Values reach the component **as props and nothing else** — no CSS variables, no second
channel. The manifest is one level deep: its root is the thing being designed, and a
nested object is a *scope*, a named part of it that must also appear in the markup as
`data-atelier="<name>"`. That attribute is what ties a panel section to the thing on
screen it controls, and it is checked in both directions.

Control types: `range`, `color`, `enum`, `toggle`, `text`. All accept `label` and
`hint`; panel order follows declaration order.

Options are maps — `{ sm: 'text-sm', lg: 'text-lg' }`. The name is what the panel shows
and what the saved JSON records; the value is what the component receives. Whether a
knob has options is the whole difference between designing in an open space and picking
from a system that has already decided. `unit` is display-only: the panel's suffix, not
something appended to the value.

## Viewing

- **Gallery** — every variant of a project side by side, each under its name and the
  claim it makes. Click to focus.
- **Focus** — one variant full size, with the control panel. `←` / `→` swap variants,
  `Esc` returns to the gallery.
- Viewport presets (390 / 768 / 1280 / full), zoom, and a light/dark toggle.
- Each variant renders in its own iframe, so media queries behave like a real browser.

Tweaks persist to `localStorage` as you go. **Save** writes
`saved/<variant>.json` plus a PNG. **Copy link** encodes the whole state in a URL.

## Escape hatch

Variants are sandboxed from the host repo by default. To design with real production
components, add `.atelier/atelier.config.json`:

```json
{ "alias": { "@": "src" }, "css": ["src/index.css"] }
```

Paths are relative to the repo root.

## Layout of this package

```
bin/atelier.ts        entry point
src/cli/              new, dev, shot, list, init
src/lib/              paths and ids, argv, the values wire format — no I/O policy
src/vite/             config, the dev server, and the plugin that bridges to .atelier
app/                  the viewer (chrome is plain CSS; variants get Tailwind)
templates/            atelier.ts, the seeded variant, SKILL.md
docs/controls.md      why the manifest is shaped the way it is
```

Two halves that never import each other: `src/` is Node, `app/` is a browser
bundle, and everything the viewer knows about a host repo arrives through the
virtual manifest in `src/vite/plugin.ts`. Each has its own `tsconfig.json` and
its own oxlint config, and both configs say why they differ where they do.

## Working on atelier

```sh
pnpm verify     # fmt:check → tsc (both halves) → oxlint → knip. Must be silent.
pnpm fmt        # oxfmt, in place
pnpm lint:fix   # oxlint --fix
```

There is no test suite, and that is a decision rather than an omission — see
`CLAUDE.md`. `verify` is what stands in for one, so it is held to zero warnings.
