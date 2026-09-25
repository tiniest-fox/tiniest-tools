# DESIGN.md

The style guide the renderer is built against. It holds the principles and starting tokens
settled in the visual-language round
(`.atelier/2026-09/visual-language/2026-09-24-final/hairline-sheet.tsx`) and encoded in
`src/page/theme.css`. It does not specify any component: each one is dialled in by a later
round, and this file grows as they are.

## Principles

- **Clarity first.** Legibility and passing information across come before everything
  else; character comes second. High contrast: near-black ink on pure white, no beige, at
  most a barely-there paper tint. Every text pairing clears 4.5:1 in light and dark, and
  `test/theme.test.ts` fails when one does not.
- **An interactive walkthrough, not a document.** The page is something a person moves
  through: hops, things that open, pages over the top page. Devices that make it read as a
  printed document are out (see [Ruled out](#ruled-out)).
- **One system, cut back.** Lucide's icons, Developer Tool's legible colour, Engineering
  Drawing's squared sections, Technical Document's restraint — each taken no further than
  it helps the reader.
- **Square and ruled.** Radius 0, no outer frame. Sections and rows are squared cells on
  hairline rules, at a comfortable density.
- **The phone holds.** The same system at 390px: before and after stack, hops go
  vertical, code scrolls inside its own block and never the page.
- **What opens has a chevron.** Opening is never marked with colour.

## Tokens

Tailwind's default colours, faces, text sizes and radii are cleared, so only these
compile; `text-zinc-500` or `rounded-lg` does not. Spacing, shadows and breakpoints keep
Tailwind's defaults because the round did not settle them. Dark follows the system setting.

### Colour

| token | Tailwind | light | dark | use |
|---|---|---|---|---|
| ground | `bg-ground` | `#ffffff` | `#0a0a0b` | the page |
| ink | `text-ink` | `#0a0a0a` | `#fafafa` | text, links |
| muted | `text-muted` | `#717171` | `#828283` | secondary text; only just clears 4.5:1 |
| rule | `border-rule` | `#dfdfdf` | `#353536` | hairline between rows; every border's default |
| rule-strong | `border-rule-strong` | `#b6b6b6` | `#6a6a6b` | hairline between sections |
| raised | `bg-raised` | `#f9f9f9` | `#161617` | a cell set off from the ground |
| coral | `bg-coral` | `#ff8a65` | `#ff8a65` | the brand colour, as a fill or mark |
| coral-text | `text-coral-text` | `#ad5e45` | `#ff8a65` | coral when it has to be text |
| on-coral | `text-on-coral` | `#0a0a0a` | `#0a0a0a` | text on a coral fill |
| added | `text-added` | `#116329` | `#56d364` | added diff line |
| added-bg | `bg-added-bg` | `#e9f7ec` | `#12261a` | behind an added line |
| removed | `text-removed` | `#a40e26` | `#f47067` | removed diff line |
| removed-bg | `bg-removed-bg` | `#fdecec` | `#2d1517` | behind a removed line |
| code-tint | `bg-code-tint` | 12% `decision` over ground | the same | inline code in titles, descriptions and claims |
| code-ink | `text-code-ink` | `#6443af` | `#c0acfa` | text of that inline code; 6.1:1 on its tint |

The note-kind hues and tints are under [Note kinds](#note-kinds).

### Type

| face | Tailwind | family | reaches |
|---|---|---|---|
| serif | `font-serif` | Fraunces, weight 500 | the headline and a claim page's title |
| sans | `font-sans` | Instrument Sans | body text; the page default |
| mono | `font-mono` | JetBrains Mono | labels, tags, section headers, counts, code |

`build` embeds the faces as woff2, latin subsets of the variable fonts, so every weight is
one file: Fraunces with its optical-size axis, Instrument Sans upright and italic,
JetBrains Mono upright. Georgia, system-ui and ui-monospace are the fallbacks.

| size | Tailwind | value | settled? |
|---|---|---|---|
| headline | `text-headline` | 40px | yes |
| headline on a phone | `text-headline-phone` | 27px | yes |
| title | `text-title` / `text-title-phone` | 30px / 24px | starting value |
| lead | `text-lead` | 17px | starting value |
| sentence | `text-sentence` | 15px | yes; a claim's sentence |
| body | `text-body` | 16px | yes; the page default |
| small | `text-small` | 13px | starting value |
| code | `text-code` | 12.5px | starting value |
| meta | `text-meta` | 12px | starting value |
| label | `text-label` | 11px, upper-case, tracked 0.08em | starting value |
| where | `text-where` | 11.5px | yes; a figure side's where-from line |
| tag | `text-tag` | 11px, tracked 0.02em, never upper-cased | yes; addresses |

A starting value is what the round drew; the component round may move it.

### Shape

| token | Tailwind | value |
|---|---|---|
| measure | `max-w-measure` | 760px |
| wide | `max-w-wide` | 1200px; a claim page's width, which only Split's map and steps use |
| radius | `rounded-none` | 0; no other radius compiles |

## Coral

Coral is walkdown's one brand colour. At 2.3:1 on white it is a fill or a mark, never
text.

- **May appear:** the brand square, the corner tab over the headline, the current hop,
  the `here` marker.
- **Must not appear:** as text in `coral` (use `coral-text`, 4.7:1); on links, which stay
  ink; as the mark of something that opens, which is a chevron.

## Note kinds

| kind | icon | hue | light | dark | tint |
|---|---|---|---|---|---|
| decision | `circle-check` | `decision` | `#8b5cf6` | `#a78bfa` | `bg-decision-tint` |
| drift | `git-branch` | `drift` | `#3b82f6` | `#60a5fa` | `bg-drift-tint` |
| open | `circle-dashed` | `open` | `#10b981` | `#34d399` | `bg-open-tint` |
| warning | `triangle-alert` | `warning` | `#f59e0b` | `#fbbf24` | `bg-warning-tint` |
| info | `info` | `info` | `#94a3b8` | `#94a3b8` | `bg-info-tint` |

The icons are Lucide's (see [Icons](#icons)). A note is boxed and tinted with its hue.

**Contrast rules.** The hues fail 4.5:1 as text on white, so:

- A hue colours only the icon (`text-decision`) and the note's tint. Never text.
- A kind's word stays ink; info's word is muted.
- A tint is 4.5% of the hue over the ground — the most that keeps `muted` text inside the
  note above 4.6:1. Tints recompute from the hue in dark through `color-mix`.
- Warning is told apart from grey counts by amber and its triangle, not colour alone.

## Icons

Every icon on the page is [Lucide](https://lucide.dev)'s (`lucide-react`), at its own 2px
stroke on its 24px grid, in `currentColor`. `src/page/glyphs.tsx` maps each name below to
its Lucide icon; nothing else on the page draws an icon.

| name | Lucide icon | where | size |
|---|---|---|---|
| the five note kinds | see [Note kinds](#note-kinds) | a claim's evidence, a note's head, a spine's foot | 14px |
| `page` | `file` | a claim's and a spine's file count | 13px |
| `chevron` | `chevron-right` | what opens: a claim | 14px |
| `prev`, `next` | `arrow-left`, `arrow-right` | a drawer's header | 14px |
| `close` | `x` | a drawer's header | 14px |
| `home` | `house` | the top page's spine, in place of a level number | 14px |
| `hop`, `join`, `loop` | `arrow-down`, `merge`, `undo-2` | where a Split step goes next: on, into a join, back | 11px |
| `branch` | `corner-down-right` | the branch label a Split step is reached by | 11px |
| `expand`, `collapse` | `maximize-2`, `minimize-2` | the map's corner, opening it out over the page | 14px |
| `locate` | `locate` | the map's other corner, centring the step being read | 14px |

## Addressable tags

Every claim is tagged with its `id`, the one the author wrote (`step.lead`), quietly, in
small mono (`text-tag`): on its row, on its step in a flow, over the top page's title and
in a drawer's header. A note names where it sits by the same ids: "on step.lead".
Positional tags (`C1.S2.a`) are gone: they moved when the record was reordered.

## The claim page

Every opened claim is a claim page (`src/page/page.tsx`): the top page, or a drawer. The
words are in `GLOSSARY.md`. From the top:

1. The address, then the serif title (`text-title` on the top page, `text-title-phone` in
   a drawer) and the line in `text-sentence`.
2. The body, block by block in the order written: markdown and figures, `gap-6` apart.
   Each keeps to `max-w-measure` except a Split flow.
3. The supporting claims that are not steps of the flow, as claim rows under a mono label:
   `CLAIMS · n`, or `NOT IN THE FLOW · n` when the body has a flow.
4. `NOTES · n` and `FILES · n` (see [The drawer stack](#the-drawer-stack)).
5. In a drawer, the prev and next cells.

Nothing is drawn open in place: a claim with no supporting claims is still a row.

**A claim row** is a button the full width of the measure on a hairline `border-t`: its
address, a semibold title, its line, its evidence (an icon per note kind, a count when a
kind repeats, then the file count), and a chevron. Hover and the row whose drawer is open
sit on `raised`.

## Flow

A flow figure draws its steps as claim rows inside the flow, under `FLOW · n steps`,
numbered in reading order: rank, then the order `steps` lists them. The view model works
out the order, the ranks and the loops, so `read` prints the same numbers. Settled in the
flow round (`.atelier/2026-09/flow/2026-09-25-final/split-v5.tsx`) and built in
`src/page/flow.tsx`, with the map's geometry in `src/page/map.ts`.

**Rail** draws a flow with no fork, no join and no loop. Each step is a row beside a
numbered square (`border-rule-strong`, `text-tag`) on one vertical `rule-strong` rule. It
keeps to the measure.

**Split** draws anything else, across `max-w-wide`:

- **The map** is pinned (`sticky top-4`) in a 420px window as tall as the page or drawer
  less 32px, `border-rule`. Stations are 168×64, 28px apart across and 30px down: lanes
  across, ranks down, a step outside every fork centred over the lanes. A station holds
  its number and address in `text-tag` and two lines of title in `text-meta`. Hops are
  1px `rule-strong` with an arrowhead; the hops touching the step being read are 1.5px
  ink. A loop is dashed and runs up the left edge outside the lanes. A branch label sits
  on its hop in muted `text-tag` on the ground.
- **The step being read** is the last whose top has passed a line a third of the way down
  the window. Its station is ink-filled with ground text, not coral; its step in the
  column has a 2px ink rule down its left, and the other steps fade to 45%.
- **A station click** scrolls its step to the reading line. **Drag** pans the map, up to
  24px past its edge on every side (the left edge also makes room for the loops); an axis
  the map fits along does not pan and sits centred. **Locate** (bottom-right, shown only
  when the map does not fit) centres the step being read. **Expand** (top-right) opens the
  map over the whole page, or the whole drawer under its header; a station click there
  closes it and scrolls.
- **A step** in the column reads `Step n of N · address`, the branch label it is reached
  by, then its title, line, evidence and `Open ›`, then where it goes next: `to step n`,
  `back to step n` for a loop, with the hop's label in ink.
- **On a phone** — the flow's own box under 640px, not the viewport — the map gives way to
  a stop bar pinned over the column: a square per step, dashed for a step off the main
  line, ink-filled for the one being read, and `n of N · address` under it.

## The drawer stack

Settled in the drawer round (`.atelier/2026-09/drawer-stack/2026-09-24-final/spines-v2.tsx`)
and built in `src/page/page.tsx`. A claim opens a drawer from the right, and drawers stack.

- **Spines.** Every level beneath the top drawer, the top page included, is a vertical
  spine `w-spine` (40px) wide. From top to bottom it holds the level number (a `home` icon
  for the top page), then the address and title set vertically, then the note-kind and
  file counts of the row that opened it. Clicking a spine closes every drawer above it.
- **Width.** `shown = min(depth, max(1, floor((viewport − 640) / 40)))` and
  `drawer = viewport − shown × 40` (`src/page/stack.ts`). The oldest spines drop first. The
  newest always stays, even if that puts the drawer under 640px, so a phone keeps one
  spine beside the drawer. A dropped level shows nothing.
- **Look.** Spines sit on `bg-spine`, and each older one is mixed a further 0.8% toward
  black, up to 20%. Hover is `bg-spine-hover` and solid, never translucent. A hairline
  sits between spines, but not between the newest spine and the drawer, because the
  drawer's `border-rule-strong` edge and `shadow-drawer` already divide them. The back
  spine's level number is ink and every other one is muted. Nothing else marks it.
- **Header.** A row 48px high holding the address in `text-tag`, then `prev` and `next`
  through the claims of the page it opens from, in reading order, a hairline, and `close`. `close` closes
  only this drawer. On a phone the header keeps `close` only.
- **Body.** A [claim page](#the-claim-page), then prev and next cells at the foot, each
  showing the neighbour's address and title.
- **The current row.** The row or Rail step whose drawer is open sits on `raised`.
- **Notes** are hairline boxes on their kind's tint. Each shows the kind's icon and mono
  word, `also on` for its other anchors, a semibold title and a markdown body (CommonMark
  with GFM via react-markdown, with raw HTML shown as text).
- **Clicks only.** No keys, focus handling, scroll lock or URL.

| token | Tailwind | light | dark | use |
|---|---|---|---|---|
| spine | `bg-spine` | `#f9f9f9` | `#161617` | a spine's ground, shaded darker with age |
| spine-hover | `bg-spine-hover` | `#ededed` | `#232324` | a spine under the pointer |
| spacing-spine | `w-spine` | 40px | — | a spine's set width |
| shadow-drawer | `shadow-drawer` | `-8px 0 32px` at 8% black | — | the top drawer's edge |

## Figures

A body's figures (`src/page/body.tsx`), each drawn as the record holds it, with nothing
highlighted. The claim's title and line do the pointing.

- **`before-after`** is two sides, each a mono `text-label` label and a `text-where`
  where-from line over a hairline `rule-strong` box of source (`src/page/figure.tsx`).
  Side by side from the `@xl` container width, stacked below it. Its `how` is a muted
  `text-small` line under it.
- **`excerpt`** is a hairline box: `AS WRITTEN` or `DERIVED` and its where-from line on a
  header row, the text in mono on `raised`, and its `how` as a caption.
- **`table`** (`src/page/table.tsx`): mono uppercase headings on a `rule-strong` rule,
  markdown cells in `text-small` on hairline rules, and an optional muted caption.
- **`image`** is the picture on a hairline border with an optional muted caption. `build`
  embeds its file, so the page stays one file.
- **`flow`** is drawn as Rail or Split (see [Flow](#flow)).

## Diff

Tinted added and removed lines, old and new line numbers, the file header in mono, and
folded hunks drawn as rows that open.

## Ruled out

| what | why |
|---|---|
| Whiteboard Sketch | not taken forward as walkdown's visual world |
| Editorial Explainer | not taken forward as walkdown's visual world |
| Technical Document's sidenotes, figure numbers and small caps | "trying too hard to be a document and not an interactive walkthrough" |
| Engineering Drawing's grid, title block, revision clouds and balloons | the squared sections carry over; the drafting furniture does not |
| Developer Tool's pills and filled tiles | "too bubbly and busy" |
| Beige or a visible paper tint | costs contrast; clarity comes first |
| Peach links | offered and left off; links stay ink |

## Still to settle

- **Each component's final form:** diff and hops. Each is dialled
  in by its own round before the renderer is built against it.
- **Dark mode.** The dark tokens exist and clear 4.5:1, but nobody has looked at them.
- **The drawer's open questions:** a marker for dropped levels, hover and focus beyond
  the spine's hover, and motion.
- **Warning in counts,** checked for colour-blind readers when counts are dialled in.
- **Peach links,** revisited only if a chevron alone does not make what opens clear.
- **Spacing, shadows and breakpoints,** still Tailwind's defaults.
