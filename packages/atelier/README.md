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

## What it puts in a host repo

```
orkestra/
  .gitignore                          + one line:  .atelier/
  .claude/skills/atelier/SKILL.md     the agent's instructions
  .atelier/                           ignored — all exploration lives here
    atelier.ts                        control types + presets (generated)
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
import { defineControls, defineMeta, palette, spacing, typography, type Props } from 'atelier'

export const meta = defineMeta({
  name: 'Quiet Ledger',
  claim: 'One column, receipt-like',
  why: 'Totals are the only thing anyone checks twice. Costs you side-by-side comparison.',
})

export const controls = defineControls({
  layout: { type: 'select', options: ['stack', 'split'], default: 'split' },
  columns: { type: 'range', min: 1, max: 4, step: 1, default: 3 },
  ...typography(),
  ...palette(),
  ...spacing(),
})

export default function Variant({ layout, columns }: Props<typeof controls>) {
  return <div style={{ fontSize: 'var(--fontSize)', color: 'var(--ink)' }}>…</div>
}
```

Every control reaches the component twice: as a **prop** (for branching) and as a
**CSS variable** of the same name (for styling, no prop drilling). Ranges carry their
`unit` into the variable, so `--fontSize` is `18px`, not `18`.

Control types: `range`, `number`, `color`, `select`, `toggle`, `text`. All accept
`label`, `group`, and `hint`. Panel order follows declaration order.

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
bin/atelier.js        entry point
src/cli/              new, dev, shot, list, init
src/vite/             config + the plugin that bridges to a host repo's .atelier
app/                  the viewer (chrome is plain CSS; variants get Tailwind)
templates/            atelier.ts, the seeded variant, SKILL.md
```
