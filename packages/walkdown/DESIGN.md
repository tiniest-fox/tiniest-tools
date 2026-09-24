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
| serif | `font-serif` | Fraunces, weight 500 | the headline, page or change titles, and stage titles |
| sans | `font-sans` | Instrument Sans | body text; the page default |
| mono | `font-mono` | JetBrains Mono | labels, tags, section headers, counts, code |

The faces are named, not loaded; the page falls back to Georgia, system-ui and
ui-monospace until `build` embeds them.

| size | Tailwind | value | settled? |
|---|---|---|---|
| headline | `text-headline` | 40px | yes |
| headline on a phone | `text-headline-phone` | 27px | yes |
| title | `text-title` / `text-title-phone` | 30px / 24px | starting value |
| stage | `text-stage` / `text-stage-phone` | 28px / 24px | yes, stage round |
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

## Addressable tags

Every stage and claim is tagged with its element's `id`, the one the author wrote
(`step.lead`), quietly, in small mono (`text-tag`), on its head. A drawer carries its
claim's id. A note names where it sits by the same ids: "on step.lead". Positional tags
(`C1.S2.a`) are gone: they moved when the record was reordered.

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

- **Each component's final form:** notes, diff, hops, the headline tab, drawers,
  pages. Cards are gone: every level is stages with claims, and a claim opens a drawer. Each is dialled in by its own round before the renderer is built
  against it.
- **Dark mode.** The dark tokens exist and clear 4.5:1, but nobody has looked at them.
- **Components never drawn:** the stacked drawer (each nested one narrower, a strip of
  each beneath, a back action naming what it returns to), a childless stage's detail,
  notes and files drawn in place, own pages, the notes page per kind, previous and next, and the map that follows the
  scroll.
- **Warning in counts,** checked for colour-blind readers when counts are dialled in.
- **Peach links,** revisited only if a chevron alone does not make what opens clear.
- **Spacing, shadows and breakpoints,** still Tailwind's defaults.
