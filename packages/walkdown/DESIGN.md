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

Colours and faces are the shared design language's: `src/page/config.ts` gives the kit
walkdown's white ground, coral and Fraunces, the kit derives every shade from them
(`@tiniestfox/kit/ui/theme`), and `src/page/theme.css` names each for Tailwind. The values
below are what it derives today; a derived one moves when the kit or the config does.

### Colour

| token | Tailwind | light | dark | use |
|---|---|---|---|---|
| ground | `bg-ground` | `#ffffff` | `#0a0a0b` | the page |
| ink | `text-ink` | `#0a0a0a` | `#fafafa` | text, links |
| muted | `text-muted` | `#6e6e6e` | `#828283` | secondary text; clears 4.5:1 on the deepest tint a row takes |
| rule | `border-rule` | `#dfdfdf` | `#353536` | hairline between rows; every border's default |
| rule-strong | `border-rule-strong` | `#b6b6b6` | `#6a6a6b` | hairline between sections |
| raised | `bg-raised` | `#f9f9f9` | `#161617` | a cell set off from the ground |
| coral | `bg-coral` | `#ff8a65` | `#ff8a65` | the brand colour, as a fill or mark |
| coral-hover | `bg-coral-hover` | `#d17153` | `#ff9f81` | a coral fill under the pointer: coral 18% toward the ink |
| coral-text | `text-coral-text` | `#a85b43` | `#ff8a65` | coral when it has to be text; solved to clear 4.5:1 |
| on-coral | `text-on-coral` | `#000000` | `#000000` | text on a coral fill |
| added | `text-added` | `#116329` | `#56d364` | added diff line |
| added-bg | `bg-added-bg` | `#e9f7ec` | `#12261a` | behind an added line |
| removed | `text-removed` | `#a40e26` | `#f47067` | removed diff line; outside the diff, a failing check's bar and level word |
| removed-bg | `bg-removed-bg` | `#fdecec` | `#2d1517` | behind a removed line |
| syntax-keyword | `text-syntax-keyword` | `#cf222e` | `#ff7b72` | keywords in a code block |
| syntax-string | `text-syntax-string` | `#0a3069` | `#a5d6ff` | strings |
| syntax-constant | `text-syntax-constant` | `#0550ae` | `#79c0ff` | numbers, constants, properties, built-in types |
| syntax-tag | `text-syntax-tag` | `#116329` | `#7ee787` | JSX and HTML tags |
| syntax-name | `text-syntax-name` | `#953800` | `#ffa657` | a capitalised name: a component, a type; a declared variable |
| syntax-call | `text-syntax-call` | `#7f4edb` | `#d2a8ff` | a function's name where it is called or declared |
| syntax-comment | `text-syntax-comment` | `#656d77` | `#8b949e` | comments, set italic |
| code-tint | `bg-code-tint` | 12% `tradeoff` over ground | the same | inline code in titles, descriptions and claims |
| code-ink | `text-code-ink` | `#754dcf` | `#a78bfa` | text of that inline code: the tradeoff hue's text shade, solved to clear 4.5:1 on its tint |
| sand | — | `#d97706` | the same | the hue of a `shift`'s After panel; never text, never anywhere else |
| shift-tint | `bg-shift-tint` | 6% `sand` over ground | the same | a `shift`'s After panel; muted clears 4.8:1 on it |
| sheet | `bg-sheet` | `#0a0a0b` | the same | a gallery's full-screen view, in light and dark alike |
| on-sheet | `text-on-sheet` | `#fafafa` | the same | text and marks on the sheet; quieter text is it at 60–80% |
| series-blue | `bg-series-blue`, `stroke-series-blue` | `#0b6bcb` | `#60a5fa` | a data table's first chart series, as a bar or a line; a mark, never text |
| series-amber | `bg-series-amber`, `stroke-series-amber` | `#d97706` | `#fbbf24` | its second series |

The claim-kind hues and tints are under [Claim kinds](#claim-kinds).

### Type

| face | Tailwind | family | reaches |
|---|---|---|---|
| serif | `font-serif` | Fraunces, weight 500 | the headline and a claim page's title |
| sans | `font-sans` | Instrument Sans | body text; the page default |
| mono | `font-mono` | Monaspace Neon, weights 400 and 500 | labels, tags, section headers, counts, code; emphasis is 500, never semibold |

Sans and mono are the faces every tool shares, from the kit; the serif is walkdown's own.
`build` embeds all three as woff2: Fraunces as its variable latin subset with the
optical-size axis, and the kit's files for the other two, Instrument Sans upright and italic
in latin and latin-ext and Monaspace Neon upright. Georgia, system-ui and ui-monospace are
the fallbacks.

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
  the `here` marker, and, once the reader has scrolled into a lens's second pass, the
  loop hop it came round by at 3px; in a walkthrough's table, at 15%, the cells the
  step on screen reads; under the guide's tab that is up, as a 2px rule.
- **Under the pointer:** a coral fill that can be pressed darkens to `coral-hover`, and
  a walkthrough's last pick, an ink chip, turns `coral-hover`.
- **As text**, in `coral-text`: a guide concept's number, and the tag on an idea that
  goes down to its concept.
- **Must not appear:** as text in `coral` (use `coral-text`); on links, which stay
  ink; as the mark of something that opens, which is a chevron.

## Claim kinds

Settled in the typed-claims round
(`.atelier/2026-09/typed-claims/2026-09-25-final/tinted-row.tsx`).

| kind | icon | hue | light | dark | tint | hover and open |
|---|---|---|---|---|---|---|
| tradeoff | `scale` | `tradeoff` | `#8b5cf6` | `#a78bfa` | `bg-tradeoff-tint` | `bg-tradeoff-hover` |
| open | `circle-dashed` | `open` | `#10b981` | `#34d399` | `bg-open-tint` | `bg-open-hover` |
| risk | `triangle-alert` | `risk` | `#f59e0b` | `#fbbf24` | `bg-risk-tint` | `bg-risk-hover` |
| breaking | `unplug` | `breaking` | `#e11d48` | `#fb7185` | `bg-breaking-tint` | `bg-breaking-hover` |
| measured | `ruler` | `measured` | `#3b82f6` | `#60a5fa` | `bg-measured-tint` | `bg-measured-hover` |
| plain | `list` | none | — | — | none | `raised` |

The icons are Lucide's (see [Icons](#icons)). A typed claim's row sits on its kind's tint,
with the kind's icon and mono word before its address: `TRADEOFF · d.order`. There is no
hairline around it; it keeps the list's `border-t` rule. Plain claims carry no mark, and
use `list` only in a row's evidence.

**Contrast rules.** The hues fail 4.5:1 as text on white, so:

- A hue colours only the icon (`text-tradeoff`) and the row's tint. Never text.
- A kind's word stays ink.
- A tint is 4% of the hue over the ground. Under the pointer, and while a link has it
  lit, a typed row deepens to 7% rather than taking `raised`. `muted` was darkened to
  `#6e6e6e` so it clears 4.5:1 on the deepest of those, breaking's hover (4.6:1).
  `test/theme.test.ts` checks every kind at both. The kit derives both shades from the hue
  in each scheme.
- Risk is told apart from grey counts by amber and its triangle, not colour alone.

## Icons

Every icon on the page is [Lucide](https://lucide.dev)'s (`lucide-react`), at its own 2px
stroke on its 24px grid, in `currentColor`, taken by name from the kit's icon map
(`@tiniestfox/kit/ui/icons`), which every tool shares; nothing else on the page draws an icon.

| name | Lucide icon | where | size |
|---|---|---|---|
| the five claim kinds | see [Claim kinds](#claim-kinds) | a typed row's address, a row's evidence, over a typed claim page's title | 14px |
| `plain` | `list` | plain claims in a row's evidence | 14px |
| `page` | `file` | a claim's file count | 13px |
| `chevron` | `chevron-right` | what opens: right for a claim's page; turned down for a closed leaf, an outline branch or the phone's `INDEX` shut, and up once open | 14px, 11px in the outline, 12px on `INDEX` |
| `prev`, `next` | `arrow-left`, `arrow-right` | the trail's back, prev and next, and the prev and next cells at a page's foot | 12px |
| `hop`, `join`, `loop` | `arrow-down`, `merge`, `undo-2` | where a Split step goes next: on, into a join, back | 11px |
| `branch` | `corner-down-right` | the branch label a Split step is reached by | 11px |
| `expand`, `collapse` | `maximize-2`, `minimize-2` | the map's corner, opening it out over the page | 14px |
| `locate` | `locate` | the map's other corner, centring the step being read | 14px |
| `claim` | `file-text` | a reference to a plain claim, in its box's cell | 12px |
| `pull`, `code` | `git-pull-request`, `file-code` | a pull request's box and a sketch's code link | 11px |
| `outside` | `arrow-up-right` | after an outside link's words | 11px |

## Addressable tags

Every claim is tagged with its `id`, the one the author wrote (`step.lead`), quietly, in
small mono (`text-tag`): on its row, on its step in a flow, over the top page's title, at
the end of a claim page's trail and in the outline. It is also the page's address:
`#step.lead`. Positional tags (`C1.S2.a`) are gone: they moved when the record was reordered.

## The claim page

Every opened claim is a claim page (`src/page/page.tsx`): the top page, or the page of a
claim under it, drawn in the column beside the [outline](#the-outline) in place of the
page before. The words are in `GLOSSARY.md`. From the top:

1. On the top page the header's strip; on any other page its [trail](#the-outline). Then
   the claim's context, if it has one, a typed claim's kind, the serif title
   (`text-title`, `text-title-phone` on a phone) and the line in `text-sentence`. The line
   is markdown, lists included, wherever it is drawn: on the page, a row, or a step. On
   the top page the header's block follows the line (see below).
2. The body, block by block in the order written: markdown and figures, `gap-6` apart.
   Each keeps to `max-w-measure` except a Split flow.
3. The supporting claims that are not steps of the flow, as claim rows, typed and plain
   together in the order written. On a page with no sections they sit under a mono label,
   `CLAIMS · n`, `NOT IN THE FLOW · n` when the body has a flow, or `NOT IN THE ATLAS · n`
   when it has an atlas, whose entries are drawn in it and not again as rows. On a page with
   sections each **section heading** is sans semibold `text-lead`, `mb-3`, with 48px
   above it and no rule, and the rows it heads sit under it in their own ruled list; rows
   before the first heading have none, and there is no label. Sections head rows only,
   never the body or a flow. One column on every page: two columns were left for another
   day. Settled in the orientation round.
4. `FILES · n`, folded (`src/page/evidence.tsx`).
5. Below the top page, the prev and next cells: the neighbours under the same parent, each
   by its address and title.

**Context** says where in the pipeline a claim runs, as a breadcrumb: mono in muted, `›`
between the parts, the last part in ink. Over a row it is `text-tag` and runs the row's
full width, over the text and the preview both, because it is often long; over a page's
title it is `text-meta`, and on the top page it sits under the header's strip. It is a
line of words, not a figure, and does not count against the figure budget. Settled in the
orientation round.

**The header** is the top page's fixed head, the same shape on every record, so a reader
arriving from a pull request or a link finds what the record is, which commits it is
about and why in one place, and the body under it is free for the one figure that tells the change
(`src/page/header.tsx`). Squared and ruled like a drawing's title block, with no tint
beyond `raised`. The strip was drawn at build; the block was settled in a design round.

- **The strip** over the title, mono `text-tag` in muted on the address's `border-b`
  hairline, carries the address alone, which on the top page is the record's slug.
- **The facts row** heads the block, settled in the header-anchor round
  (`.atelier/2026-10/header-anchor/2026-10-01-final/title-block-row.tsx`): ruled cells of
  equal width, each a muted mono label over its value in mono ink — `Kind` (`diff` or
  `snapshot`), `Change`, `Commits` (`base..head`) or a snapshot's `Commit`, and `Pull
  requests`, each as its number (`#5043`). A cell with nothing in it is left out. Each
  commit is its first seven characters, its full SHA in the tooltip; commits and pull
  requests are ink links with a `rule-strong` underline, a commit only where a pull
  request is on GitHub.
- **The block** under the line, `mt-6`, across the measure, settled in the header round
  (`.atelier/2026-09/top-header/2026-09-28-final/why-leads.tsx`). Three boxes, each an
  inward 1px `rule` hairline with its label (`Why`, `Before`, `After`) in muted
  `text-label` over its text, 6px between. `Why` comes first, alone and full width, on
  `ground` at `text-lead`, `px-4 py-4`: a reader arriving from the pull request wants the
  reason first. Under it, 8px apart, `Before` and `After` side by side on `raised` at
  `text-body`, `px-3 py-2.5`, a sentence each; they stack when the block is narrower than
  `@xl` (576px), measured on the block, not the window. `raised` and not sand, which stays
  a `shift`'s alone. A snapshot changed nothing, so its `Why` stands alone.

**A claim row** is a button the full width of the measure on a hairline `border-t`: its
context, then a typed claim's kind, its address, a semibold title, its line, its
evidence, then its preview, then a chevron. Hover sits on `raised`, or a typed row's
deeper tint. **The lit row** is the leaf a link landed on (a leaf has no page, so its
address opens the page its row is on): it takes the hover's ground, and a 2px ink bar
inside its left edge, and the page scrolls it to the middle of the window. A leaf that is
an atlas entry has no row: a link that lands on it picks its card in the atlas instead. It is one component (`ClaimRow`, `src/page/row.tsx`) wherever a
claim is drawn: a page's rows, Rail's steps, a fan's readers and Split's column. Each place
keeps its own frame around it; map stations are not rows. Settled in the claim-row round
(`.atelier/2026-09/claim-row/2026-09-26-final/lead-and-strip.tsx`). The chevron is the
only open affordance, in every place: right for a page, down for a leaf, none for a
leaf with nothing to show.

**The preview** is the page's figures drawn small, right of the text. The **lead** is
144×92, the page's most telling figure by rank: flow, walkthrough, atlas, sketch, cases, compare,
before-after, shift, code, excerpt, gallery, image, table. The rest follow in the order the page draws them, the claim's
code last, as 70×46 **tiles** under the lead, 4px apart. Three figures in all; from four,
a hairline `+n` tile in muted `text-tag` takes the second tile's place. A row whose page
has no figure has no preview, and its text takes the width. The row is its own container:
under `@md` (448px) the lead gives way to the **strip**, every figure a 44×30 tile under
the line and before the evidence, as a 390px phone draws it, and so does a fan's reader or
a narrow column. `read` prints the desk's preview, `preview: flow · table · +2`.

**A thumbnail** (`src/page/thumb.tsx`) is a 1px `rule` box on `ground`, drawn from the
figure's own numbers, as the thumbnails round settled it
(`.atelier/2026-09/thumbnails/2026-09-26-final/lettered-v2.tsx`). A part carries up to six
letters in 7px mono, ink or muted, wherever its box holds them, and none where it does not.

- **Flow:** its real steps, hops, forks, loops and spans, compact and centred, ranks at
  most 22px apart. Split takes its lanes and ranks from the map's layout; Rail is squares
  on a rule; a fan is its start left of its readers. Boxes are 1px ink; a loop is dashed
  `rule-strong`; a span is a 1px ink box; a breaking reader and the edge into it take the
  breaking tint and hue. A step's letters are its address's last dotted part.
- **Table:** columns as wide as their longest cell (60 characters at most), every cell a
  `rule-strong` bar as long as its text, rows at most 6px, headings cut in muted uppercase.
- **Before-after:** two hairline panes with each side's byte count over it when its
  whitespace is shown, the real text, and a changed stretch in the side's hue. **Excerpt**
  is one such pane on `raised`; **shift** two, After on the sand tint with no edge.
  Too narrow to read, a line is a bar as long as it.
- **Code:** a row per file, its letters, then one bar growing with the square root of its
  changed lines, added then removed, in `added-bg` and `removed-bg` outlined in the hues
  at 60%. A file's letters are its base name less the words every file of the claim
  starts or ends with, cut to six; files that still collide take three letters of their
  nearest differing directory (`sys/docume`), or their words' initials in one directory.
- **Compare:** the label column on `raised`, the left option's verdicts as bars ending at
  the line and the first option facing it starting from it, a mark a square beside its bar,
  the `removed-bg` tint behind a cell set aside on, and a shared row one bar across both.
- **Atlas:** the figure's frame with its `raised` header row, a rail of name bars with
  the first lit, beside the first entry's card: its name, its lines, its attributes and
  its excerpt's box.
- **Image:** the image itself, shrunk to fit. **Gallery:** its first shot, drawn as an
  image is.

A thumbnail carries `data-thumb`, never `data-figure`, which `walkdown audit` shoots.

**Evidence** counts every claim beneath the row, at any depth, by kind: one icon per kind
in its hue, in the order of [Claim kinds](#claim-kinds) with plain last, and a number only
when a kind appears more than once. The count of files the claim's own code touches comes
last. The strip is named, "evidence", only in its tooltip.

**A leaf** is a claim of a title, an optional line and at most one markdown block, with no figure,
no code and no supporting claims. It is still a row, but it has no page: its chevron points down, and a click shows its markdown under the row, in
`text-small`, inside the row's tint; the chevron then points up. Every leaf starts closed,
whatever its kind. A leaf with no markdown has nothing to show: its row is text with no
chevron. A claim with no line draws its title with nothing under it, so a claim of a title
alone is a row of its address and title that opens nothing, on its kind's tint with its
icon and word. The rule follows the claim's shape, so a hunk added to a leaf gives it a
page. Prev and next skip leaves, and so does the outline.

## Flow

A flow figure draws its steps as claim rows inside the flow, under `FLOW · n steps`
(`· n labels` after it when it has label steps), numbered in reading order: rank, then the
branch that ends soonest, then the order `steps` lists them. A branch that only loops back
never ends, so it is read after those that do. A **label step** is words, not a claim: mono `text-code` in ink,
its where-from line under it in muted `text-where`, and no number, address, kind or
evidence. It opens nothing unless it names a claim; then it is a button with the claim's
id in muted `text-tag` under it and a chevron, and takes `raised` under the pointer as a
plain row does. The view model works
out the order, the ranks and the loops, so `read` prints the same numbers. Settled in the
flow round (`.atelier/2026-09/flow/2026-09-25-final/split-v5.tsx`) and built in
`src/page/flow.tsx`, with the map's geometry in `src/page/map.ts`, both on the kit's flow
base (`@tiniestfox/kit/flow/layout` and `@tiniestfox/kit/ui/flow`).

**Rail** draws a flow with no fork, no join and no loop. Each step is a claim row, typed
or leaf as any row is, beside a numbered square (`border-rule-strong`, `text-tag`) on one
vertical `rule-strong` rule. A label step sits on the rule beside an 8px hollow square
instead, with no number. It keeps to the measure.

**Split** draws anything else, across `max-w-wide`:

- **The map** is pinned 16px under the flow's bar (see [Lenses and
  payloads](#lenses-and-payloads)) in a window half the flow's width, up to 480px, as tall
  as the window, less the bar and 32px, or as the map and its 24px buffer when that is
  shorter, `border-rule`.
  Stations are 168×64, 28px apart across and 30px down, and a rank is as tall as its
  tallest station: lanes across, ranks down, a step
  outside every fork, and outside every rank a hop skips, centred over the lanes. A
  station holds its number and address in `text-tag` and two lines of title in
  `text-meta`; a label step's station has no address, only its words in mono `text-tag`,
  up to three lines. Hops are 1px `rule-strong` with an arrowhead, one where hops join; the
  hops touching the step being read are 1.5px ink. A hop that skips a rank runs down a
  lane clear of the steps it passes, or a channel right of them all, never behind a
  station. A loop is dashed and runs up the left edge outside the lanes, its label left
  of it. A branch label sits on its hop in muted `text-tag` on the ground; labels that
  would run into each other in one gap are packed side by side, 4px apart, centred where
  they wanted to be. A fork's branches take lanes in reading order, left to right.
- **A tree wider than the window** is drawn smaller to fit across it, but a station is
  never drawn narrower than 168px: past that the map holds the size, pans, and follows the
  step being read. Opened out, it is drawn to fit the whole window the same way.
- **The step being read** is the last whose top has passed a line a third of the way down
  the window. Its station is ink-filled with ground text, not coral; in the column the
  other steps fade to 45%, and no rule marks it.
- **A station click** scrolls its step to the reading line. **Drag** and the wheel pan the map, up to
  24px past its edge on every side (the left edge also makes room for the loops); an axis
  the map fits along does not pan and sits centred. **Locate** (bottom-right, shown only
  when the map does not fit) centres the step being read. **Expand** (top-right) opens the
  map over the whole window; a station click there
  closes it and scrolls.
- **A step** in the column is the claim row with no inset of its own, its address line
  reading `Step n of N · kind · address`. The column draws no hops: a hop's label is on
  the map only. A label step in the column has no `Step n of N` line. A typed step sits on its
  kind's tint whole. A leaf step's markdown opens under it in the column. Stations and
  the stop bar carry no kind.
- **On a phone** — the flow's own box under 640px, not the viewport — the map gives way to
  a stop bar pinned over the column in the flow's bar: a square per step, dashed for a
  step off the main line, ink-filled for the one being read, and `n of N · address` under
  it.

**A span** is a scope some steps run inside, such as a transaction: a 1px solid `ink` box
around the steps it holds, with no fill. Settled in the spans round
(`.atelier/2026-09/flow-spans/2026-09-26-final/frame.tsx`) and built in
`src/page/span.tsx`, with the map's boxes laid out by the kit's flow base. It holds a run
of whole ranks, so a box never encloses a step it does not hold; `check` refuses a span with a gap,
one holding one side of a fork, and two spans that partly overlap.

- **The tab** breaks the box's top edge 8px in, on `ground`: the name in ink mono
  `text-tag`, then `· line` in muted. The line is cut with an ellipsis first, then the
  name.
- **Rail and Split's column.** The box encloses whole steps, Rail's squares included, and
  Rail's one rule runs straight through it. A step where a span opens keeps 24px above it
  for the tab; one where a span closes keeps 8px below it. Every step keeps one left edge
  however many boxes hold it.
- **Nesting.** A span may sit inside another, 8px in, with its own tab, and the two may
  share a first or last step: tops 24px apart, bottoms 8px apart, inner above outer.
- **The map.** An outline box behind the span's stations, 6px further out per level so
  two lanes and their boxes fit a 420px window. Its tab shows the name only, cut short
  before the hops into the span's first rank. Room opens between ranks: 18px above a rank
  for each span that opens on it, 10px below one for each that closes; hops turn and put
  their labels in the plain 30px between. Loops and skip channels run outside every box.
- **The phone stop bar.** A box around the span's squares inside the bar, and a line
  under the caption, `in transaction › Document#save`, naming the spans that hold the
  step being read.
- **A fan with spans** draws as Split; a fan draws no span.

**Fan** draws a flow whose start has a hop to every other step, with no other hop and no
hop labelled: one value and everything that reads it. Settled in the fan round
(`.atelier/2026-09/fan-out/2026-09-25-final/pinned-fan.tsx`) and built in
`src/page/fan.tsx`. It keeps to the measure and has no `FLOW ·` label.

- **The start** is boxed in a 224px column (`w-56`, `border-rule`), a label step as above
  or the start's claim row, and pinned (`sticky top-4`) while the readers scroll past.
  Its edge leaves level with the first reader's, 21px down, so the two form one line.
- **The readers** are the other steps in the order written, unnumbered, with no count.
  Each is the page's claim row, or a label, in its own 1px `rule` box, 8px apart, off
  one 1px `rule-strong` stem that runs from the first reader's edge to the last's. An
  edge meets a box 21px down, level with the address line.
- **A damaged reader** is a `breaking` claim: its row takes the breaking tint and icon as
  any typed row does, and the edge into it is drawn in the breaking hue. Every other
  edge, and the edge into a risk or open reader, is `rule-strong`.
- **On a phone** — the fan's own box under `@xl` (576px) — the start gives way to a
  one-line bar pinned over the readers (`border-rule` under it): the value, or a claim
  start's title, truncated, with no where-from. The bar does what the box does. A start
  that opens a page (a label with a `claim`, or a claim row) makes the bar a button with
  a right chevron that opens it. The bar sits on ground, or on a typed start's tint, and
  under the pointer and while a link has it lit it takes `raised` on a plain start and
  the kind's deeper tint on a typed one, as a claim row does. A leaf start's bar has a
  down chevron and shows its markdown under the bar, where it scrolls with the readers
  rather than pinning, and the chevron turns up. A label
  that opens nothing, or a leaf with no markdown, is text with no chevron. The readers keep
  their boxes and stem down the left.

### Lenses and payloads

Lenses settled in the flow-paths round
(`.atelier/2026-09/flow-paths/2026-09-26-final/payload-panel-v3.tsx`, where they are still
called paths), and how a lens is read in the lens-scroll round
(`.atelier/2026-09/lens-scroll/2026-09-28-final/keep-scrolling-v3.tsx`). Built in
`src/page/lens.tsx`, placed by each shape in `flow.tsx` and `fan.tsx`. Every shape takes
them: Rail, Split and Fan, on a desk and on a phone. There is no side sheet and no `{ }`
mark: a payload is read by scrolling the column.

- **The flow's bar.** `FLOW · n steps` and the lens strip, and on a phone Split's stop
  bar, in one bar pinned at the top of the window (`sticky top-0`, ground,
  `border-rule` under it) while the flow scrolls under it. It pins when there is a lens
  to pick or a stop bar to follow; otherwise the heading sits in place. Split's map pins
  16px under it, and a fan's start under it.
- **The lens strip.** A flow with `lenses` draws one bordered mono `text-tag` button per
  lens (`border-rule-strong`), wrapping; the picked one is ink-filled with ground text.
  The first is picked on open, and there is no whole-flow button. A flow with no lenses
  draws no strip: the whole flow is its one lens. `FLOW · n steps` adds `· n lenses`.
  Picking a lens leaves a reader past the steps the two lenses share at the step where
  they part, on the reading line, so the shared steps are not read again; a reader still
  among the shared steps stays where they are. Lenses that share no first step bring the
  flow's top back under the bar, and only when the reader is below it.
- **What a lens shows.** The column — Rail's rows, Split's reading column, a fan's
  readers — draws only the lens's steps; the rest are not drawn. A span's box holds the
  lens's steps it holds, and a span holding none is not drawn in the column. On the map
  and the stop bar every step stays, and those outside the lens fade to 30%. The lens's
  steps and hops stay in ink: the hops it lists, or those its payload's stages take, or
  with neither those with both ends in it. A hop label fades its words only: its ground
  stays opaque, so a lit wire on the bar it sits on stops at it as it does with no lens,
  rather than running through a faint label that would then read as naming it. On
  Split's map the lens's hops are 1.5px ink in place of the hops touching the step being
  read. A fan reader's edge is ink under a lens written, or the breaking hue on a breaking
  one. A step's `to step n` line names only the lens's hops out of it.
- **START and END.** Small bordered mono tags (`border-ink`, 10px, 20px tall). `START`
  and the payload's input head the column, and `END`, when the lens ends, then `OUT` and
  the outcome close it. A lens that ends only by a loop back has no `END`. On the map
  `START` sits over the lens's first station with an arrowed 1.5px ink stub down into it,
  and `END` is a tag breaking the foot of each station the lens ends at, 8px in from its
  right, as a span's tab breaks a top edge; there is no stub under it, which would run
  into the rank below. A fan has no `START`, since its pinned start is where everything
  leaves from; its input sits over the fan, its one `END` at the foot of its stem, and its
  outcome under the fan.
- **A stage** sits under its step's row and before its code, in a `rule` box on `raised`:
  `{ } payload · after step n` in muted mono `text-tag` (a label step or fan reader by its
  address, the input `in`), the value the step lets go in one mono `text-meta` line, what
  the step does in muted, then the data. The data is only what changed: pretty-printed
  JSON in 12px mono in a `rule` box on ground, added and removed lines in the diff's
  tints with `+` and `−`, two lines around each change and the rest folded into a
  `raised` row, `⋯ n unchanged lines`. There is no switch to the whole payload. A step
  that changed nothing draws one muted mono line, `payload unchanged by this step`, and
  no JSON; a payload with nothing to diff against (the input, or one that changed shape)
  is drawn whole. A stage written as a table draws the typed table's grid in place of the
  JSON (see [Walkthrough](#walkthrough)): mono `text-meta` on ground, a row per candidate
  with its name muted, a column per score, a column of numbers flush right, and each cell
  that differs from the table the step received on the added tint in the added hue.
  `OUT` and the outcome sit in a 2px ink box on `raised`.
- **Passes.** A lens that loops is read by scrolling on, as one list with no band, note
  or divider between runs, and no pass named anywhere. A pass is one run of the lens: the
  payload starts the next each time it comes round a loop's hop back. The first run draws
  the steps it reaches. A step a later run reaches again is one muted line, `Step n`, the
  claim's title (or the label) and `↑`, which scrolls back to the step, then the lens's
  `again` note for it in body type, then its stage there. No code is repeated. A step
  first reached on a later run is drawn in full. On the map only the run being read is
  lit, the other run's own steps and hops faded; once the reader is past the first run,
  the loop hops the lens lights are coral at 3px, with the ink arrowhead a 1.5px hop has.

## Walkthrough

A walkthrough is a decision drawn one step at a time, as the decision-figure round picked
it (`.atelier/2026-09/decision-figure/2026-09-30-final/one-step-v2.tsx`), built in
`src/page/walk.tsx`, its table in `src/page/typed.tsx`. It is a figure of its own across
`max-w-wide`, in a `rule-strong` frame.

- **The bar** is pinned at the top of the window while the figure scrolls under it, a
  `rule` line under it: `WALKTHROUGH` in muted mono `text-label` capitals, then the trail.
  The trail is the steps walked, joined by muted `→`, each a mono `text-tag` button in a
  `rule` border, the step on screen in an ink border; an outcome ends it in semibold, not
  a button. A click on a step goes back to it and forgets every pick after it. It is the
  only way back.
- **The step** takes three fifths of the width, the table two. Over the step, once a
  fork has been passed, one muted mono `text-tag` line: `after <question> → <pick>
  <rule>`, the pick an ink chip that goes back to the question, the rule in sans
  `text-small`. The heading is a muted mono `text-tag` tag (`step n of N · id`,
  `question · claim` or `outcome`) over the title in the serif at `text-title`; an
  outcome's label step is mono semibold at the same size. A claim's line follows in
  `text-lead`, then `open <id> ›` in muted mono `text-tag`, which opens its page, then its
  body's markdown and its key lines as code blocks. The body is meant as a short list of
  how the step works.
- **The options** sit under `WHICH WAY?`, or `NEXT` for one, as cards in a grid, three,
  two or one across: a 1px ink border, `raised` under the pointer. A card holds the label
  in mono semibold `text-body` (`continue` when there is one option), the rule in mono
  `text-meta` on the code tint, what it means in `text-sentence`, and `→ <step>` in
  muted mono `text-tag` at its foot. A pick moves the walk on, and brings the step's top
  under the bar when it had scrolled above it.
- **An outcome** draws its example in a `rule` box on `raised`: `for example` in muted
  mono `text-tag`, the input quoted in `text-sentence`, the values in muted mono
  `text-meta`, what came of it in `text-sentence`. Under it, `walk again from the start`
  in muted mono underlined.
- **The table** is pinned 20px under the bar in a 2px ink frame. Its head is `{ } table ·
  after <step>` in muted mono `text-tag`, with a `reads` and a `writes` legend in 10px
  mono on their tints. The input's lines sit over the table and the fields' under it,
  name in muted mono and value beside it; the table is `rule`-lined mono `text-meta`, the
  rows' names muted, a ranged column flush right. A cell a row does not have is a muted
  `—`. Every other cell shows its range in muted, or what it holds in muted italics, until
  a pick pins it; a pinned cell is its text in semibold ink, from the next step on. What
  the step on screen reads is on coral at 15%, what it writes on `added-bg`. The table
  changes when the walk moves, never on scroll.
- **On a phone**, under 640px of figure, it stacks: the table under the step, not pinned,
  the cards one under another, the trail wrapping.

## The outline

Settled in the orientation round (`.atelier/2026-09/orientation/2026-09-28-final/claim-tree.tsx`)
and built in `src/page/page.tsx`. A claim opens by replacing the page in the column beside
the outline. There are no drawers and no spines.

- **The outline** is the record's claim tree, holding only the claims with a page of
  their own: leaves, drawn only on their parent's page, are left out. Its root is the
  central claim, which never folds; under it the claims are in each page's reading order,
  each labelled by its address alone in mono `text-tag`, indented 12px a level, with no
  kind icons. It stands from `xl` (1280px) up in a sticky column the
  window's height, `w-outline` (256px: 240px and 8px each side), with a hairline `rule`
  on its right, and scrolls on its own.
- **A short record stands no outline.** With ten claim pages or fewer under the top page
  (`FEW_PAGES`, `src/view/model.ts`), the top page's rows already list them, so there is
  no column: the page starts at the window's edge, padded `sm:px-10`, and `INDEX` stays in
  the header strip or trail at desk width as on a phone. #4864's eight pages under three
  sections draw none; #78's nineteen, three levels deep, do. `read` heads
  such a tree `OUTLINE  ·  in the INDEX menu only`.
- **The lit claim** is the page being read: a 2px ink bar at its left, `raised`, and a
  semibold address. The claims above it are ink; the rest are muted. Only the lit claim's
  branch is open. A chevron on the right, vertically centred, folds or unfolds a claim
  with pages under it; opening another page folds the tree back to that page's branch.
- **Section labels.** The top page's section headings sit among its claims, before the
  first claim with a page that each heads: 10px mono, semibold, ink, uppercase, tracked
  0.08em, with 24px above. A long label wraps, balanced, on 1.4 line-height, 8px short of
  the column's edge; it is never cut. A section whose rows are all leaves labels nothing.
- **The trail** over a claim page's title, on a `rule` hairline, mono `text-tag` in muted:
  a back arrow, then the claim's place in the tree, each ancestor a link up it and `›`
  between, the claim's own address last in ink, then prev and next through its siblings.
  Back is the browser's history, so it goes where the reader came from, not up the tree;
  it is `rule-strong` and inert on the first page the reader opened. Prev and next are
  inert past either end.
- **Below `xl`,** on a phone or a narrow desk window, and at any width for a short record,
  the outline is a menu:
  `INDEX` in mono `text-tag`, ink, with a chevron, at the right of the header strip on the
  top page and of the trail on any other. It drops the same tree under it in a 256px box on a `rule-strong` edge with
  `shadow-menu`. Choosing a claim closes it.
- **Addresses.** Each page has one: `#` and its claim's id, and none for the top page.
  Opening a page sets it, so the browser's back and forward move between pages, a reload
  stays where it was, and a link can be shared. A leaf's id opens the page its row is on,
  with the row lit; an id the record does not have opens the top page. Going back
  restores where the reader had scrolled; a page opened fresh starts at its top.
- **Markdown** is CommonMark with GFM via react-markdown, with raw HTML shown as text.
- **A reference** is boxed (see [Links](#links)), and a click opens its claim's page, or
  for a leaf the page its row is on, lit, as its address does. Inside a row it opens its
  own claim, not the row's.
- **Clicks only.** No keys beyond what a button gives, and no focus handling.
- **Auto-pages.** Under the tree, after a `rule` hairline with 10px each side, the
  outline lists `GLOSSARY n` and `FILES n` in mono `text-tag` uppercase, the count in
  muted, each lit as a claim is while open. Their addresses are `#glossary` and `#files`,
  which no claim may take. One the record has nothing for is left out. Neither has a
  trail; where no outline stands a mono line, the record's id and the page's name,
  carries `INDEX`.

| token | Tailwind | light | dark | use |
|---|---|---|---|---|
| spacing-outline | `w-outline` | 256px | — | the outline's column, to its hairline |
| shadow-menu | `shadow-menu` | `0 8px 32px` at 8% black | — | the `INDEX` menu over the page |

## Terms

Settled in the orientation round (`.atelier/2026-09/orientation/2026-09-28-final/shared.tsx`,
`claim-tree.tsx`) and built in `src/page/terms.tsx` and `src/page/auto.tsx`.

- **The mark.** Every occurrence of a term in the page's prose, not the first alone, takes
  a dotted underline in `rule-strong`, 4px under the text. Prose is titles, lines,
  context, bodies, captions, `how`, table cells, the header's boxes and a payload's `does`
  and outcome; an inline code span is marked when its whole text is a term. A fence's
  code, snippets, step code, map stations, hop labels, section headings, the outline, the
  trail and a link's words are never marked.
- **The card.** Hover shows it under the word, or over it when the word is low in the
  window: 288px, `ground` on a `rule-strong` edge with `shadow-menu`, 12px in. The term
  semibold, `also` and the aliases in mono `text-tag` muted, the definition in
  `text-small`, then `GLOSSARY ›` in mono `text-tag` ink. It is fixed to the window, so a
  table or a map's column cannot clip it, and it goes when the page scrolls. At desk a
  click on the word goes to its entry; on a phone, where nothing hovers, a tap shows the
  card and a tap elsewhere puts it away.
- **The glossary page.** The serif title, a muted `text-sentence` line counting the terms,
  then one entry per term between hairline rules: at `md` and up a 180px column of the
  term, semibold, code-styled when it is an identifier, and `also` its aliases, beside the
  definition in `text-sentence` and `used in` with each claim's id as an ink link on a
  `rule-strong` underline. The entry a mark sent the reader to is `raised` with a 2px ink
  bar. A definition's own words are not marked.
- **The files page.** The serif title, a muted line, then every file the diff changed, and
  every file a source reference names, as
  `tree` draws it, in mono `text-meta`: a small house at the root, drawn connectors in
  `rule-strong` (borders, not box-drawing characters), 20px of indent a level, 12px above
  each directory and 4px between files. A directory holding only one directory folds into
  one line, `controllers/admin/`. Directories are muted, files ink and medium. A file's
  claims sit right-aligned as boxed mono `text-tag` tags on a `rule-strong` edge, each
  opening its claim; a file no claim shows has none. No line counts.

## Links

Settled in the link-callout round
(`.atelier/2026-10/link-callout/2026-10-02-final/boxed-v5.tsx`) and built in
`src/page/link.tsx`.

- **Boxed:** a reference to a claim, a pull request (the header's, and any prose link to a
  GitHub `/pull/<n>` address) and a sketch's code link. Two joined boxes on a 1px
  `rule-strong` hairline: a square cell holding the icon, then the words in ink on
  `ground`. A typed claim's cell sits on its kind's tint with its kind's icon in its hue;
  a plain claim's carries `file-text`, a pull request's `git-pull-request` and code's
  `file-code`, muted on `ground`. The kind's colour goes in the cell and nowhere else.
- **Under the pointer** both hairlines turn ink and the words box deepens: to the kind's
  hover on a typed claim, `raised` on anything else.
- **The reference's card.** Hover shows what the reference opens, on the term card's
  frame and placement, 8px from the link: the kind's icon, its word (`claim` for a plain
  one) and `· #id` in mono `text-tag` muted; the title, semibold; the line, muted; and
  `OPEN →`. On a phone, where nothing hovers, a tap follows the reference as a click does,
  and no card shows.
- **Inline and block.** A link in a line of prose is inline: each box an inline box, so
  the words wrap with their box cloned on each line. A link standing alone in a list —
  a markdown list item that is only a link, a sketch's code links, the header's pull
  requests — is a block: the same two boxes, never breaking across lines, the words
  `px-2 py-1` and the cell square, 8px between. A list whose every item is one draws
  without markers.
- **Everything else** — a commit, an outside address — stays its words in ink on a
  `rule-strong` underline that turns ink under the pointer; an outside link adds
  `arrow-up-right` after its words, since it leaves the page.

## Figures

A body's figures (`src/page/body.tsx`), each drawn as the record holds it, with nothing
highlighted but what `whitespace: shown` computes. The claim's title and line do the
pointing.

- **`before-after`** is two sides, each a mono `text-label` label and a `text-where`
  where-from line over a hairline `rule-strong` box of source (`src/page/figure.tsx`).
  Side by side from the `@xl` container width, stacked below it. Its `how` is a muted
  `text-small` line under it.
  With `whitespace: shown` each label gains its byte count (`BEFORE · 12 B`), invisible
  characters draw as glyphs in `text-muted` (`·` `→` `␍` `␊` `⍽`, `⟨U+200B⟩` for the rest),
  and the characters one side has and the other lacks are tinted as diff lines are:
  `removed-bg`/`removed` on Before, `added-bg`/`added` on After. The mark is computed, never
  the author's, so the "nothing highlighted" rule holds for every other `before-after`.
- **`shift`** (`src/page/shift.tsx`, from the shift round,
  `.atelier/2026-09/shift/2026-09-25-final/ground-and-raised.tsx`) is two cells 4px apart
  with no frame round the pair. Before sits on the ground inside a 1px `rule` hairline;
  After sits on `shift-tint` with no edge. Each holds a mono `text-label` label, `BEFORE` or
  `AFTER`, in `text-muted`, then the author's markdown in `text-body` ink through
  `MarkdownView`, 6px under it, at `px-3.5 py-3`. A Lucide `arrow-right` at 16px in
  `text-muted` sits loose in the gap. Side by side at equal widths from the `@xl` container
  width, both as tall as the taller; stacked below it, with the arrow turned `arrow-down`.
- **`excerpt`** is a hairline box: `AS WRITTEN` or `DERIVED` and its where-from line on a
  header row, the text in mono on `raised`, and its `how` as a caption. With `whitespace: shown`
  its label gains the byte count and its invisible characters draw as glyphs, as
  `before-after`'s do, with nothing marked.
- **`table`** (`src/page/table.tsx`): mono uppercase headings on a `rule-strong` rule,
  markdown cells in `text-small` on hairline rules, and an optional muted caption. A
  markdown table in a body draws the same way, full width. A table whose headings are all
  empty draws no heading row. Code in a heading keeps its own case.
- **`compare`** (`src/page/compare.tsx`, from the comparison-figure round,
  `.atelier/2026-10/comparison-figure/2026-10-02-final/mirror-spine-v2.tsx`) is the aspect
  names in a 12rem `raised` column in `text-small` ink (7rem under `@2xl`), then two value
  columns split by one `rule-strong` line that runs unbroken from the header to the last row
  that differs: the left option right-aligned against it, the right left-aligned. The header
  is a table's, the option names over the columns. A verdict is mono `text-small` with its
  mark beside it on the line's side, the glyph on a 16px square of its tint with no edge
  (`added-bg` ✓, `removed-bg` ✕, `raised` ◐), and its explanation under it in muted `meta`,
  20rem at most. A cell an option was set aside on is on `removed-bg`. A shared row has no
  line: one centred answer across both columns. With more than one option facing the left,
  the flow's lens strip sits in the bar after `COMPARE` and its heading: all of them stacked
  and each named, with no explanations, or one at a time. Under the figure, mono labels
  lead a line each: `SET ASIDE BECAUSE` in `removed` while one set-aside option faces the
  chosen, `COST` in `tradeoff`. Only the desk was drawn; no round has settled the phone.
- **`atlas`** (`src/page/atlas.tsx`, from the entries-figure round,
  `.atelier/2026-10/entries-figure/2026-10-08-final/rail-and-card.tsx`) is some of the
  claim's supporting claims as entries, inside the measure: a 12rem rail of their names
  beside one card for the entry picked, in one `rule-strong` frame with a `rule` between.
  Over the frame, in mono `text-label` capitals, `ATLAS` in ink, then `· n entries` and
  the heading in muted. Rail and card share a header row on `raised` and the same `px-4`,
  so they read as one figure: `ENTRIES` and the count over the rail, the picked entry's
  group and `‹ n / N ›` over the card. The rail lists names in `text-small` under the
  author's group headings, in muted mono `text-label` capitals, with no line under a name;
  the picked name is lit as a lit row is, `raised` with a 2px ink bar inside its left
  edge. The card is the entry stacked, the same at every width: kind and address in muted
  mono `text-tag`, the title in the serif at `text-lead`, the line in muted, the evidence,
  each attribute a muted mono label in a 7rem column beside its value in `text-small`
  (`—` in muted for none), then the first paragraph of the entry's body, its files, its
  excerpt as a code block, and an `Open` button on a `rule-strong` hairline that opens
  its page. A leaf draws its whole markdown and has no button. Every card sits in one
  grid cell with all but the picked one hidden, so the card holds the tallest entry's
  height and nothing under the figure moves when another is picked. Under `@xl` of figure
  the rail becomes one scrolling row of mono `text-tag` chips over the card, the picked
  one ink-filled. A pane beside the figure, attribute columns, a grouped catalogue of
  cards and two switchable forms were drawn in the round and not picked.
- **Captions,** and every `how` line, are markdown through `MarkdownView` in muted
  `text-small`, lists included, as a table's cells are. A title draws backtick code only.
- **Source wraps under itself.** A long line in a `before-after` or an `excerpt` wraps
  with a hanging indent, two `ch` past the line's own indent, so a wrap never reads as a
  new line. With `whitespace: shown` it wraps at the box's edge instead.
- **`image`** is the picture on a hairline border with an optional muted caption. `build`
  embeds its file, so the page stays one file.
- **`gallery`** (`src/page/gallery.tsx`, from the gallery round,
  `.atelier/2026-09/gallery/2026-09-28-final/named-groups.tsx`) is the author's named
  groups, 24px apart, inside the measure. A group's heading is its name in mono
  `text-label` capitals in ink, its count (`3 shots`) right in muted `text-tag`, and its
  optional caption under them in muted `text-small` markdown, all over a `rule-strong`
  hairline. Its shots sit `gap-4`, three across from the `@xl` container width and one
  across below it. A shot is its label in muted mono `text-label` capitals over the
  picture on a 1px `rule` border; it has no caption on the page. The picture is a button
  with `cursor-zoom-in`, and a 24px ground square on a `rule` hairline in its top-right
  corner holds a 14px `maximize-2` in muted, ink on hover. `build` embeds every shot.
- **A gallery's full-screen view** (`sheet-pager-zoom.tsx` in the same round) is one shot
  on `sheet`, whatever the scheme, with everything on it in `on-sheet`. Its bar, `px-4
  py-2.5`, holds the group and label (`SCROLLING · HOME · 1440`) in mono `text-label`
  capitals at 75% and `n / m` within the shot's group in `text-tag` at 60%; at its right a
  `fit | 1:1` switch, two mono `text-tag` segments in a hairline at 30%, the chosen one
  filled `on-sheet` with `sheet` text; then a Lucide `x` at 18px. The picture sits between
  the bar and the caption: fitted with `object-contain` at `fit`; at `1:1` one file pixel
  per screen pixel (its width over the screen's density), scrolling inside its area. It
  opens at `fit`; a click on the picture flips the zoom, and the zoom stays as set from
  shot to shot. 40px square arrows with a 25% hairline and a 16px Lucide arrow sit either
  side of it; ← and → do the same. They step through every shot in the order written,
  running on across groups, and fade to 25% at the first and last. Under the picture, the
  shot's caption in `text-small` markdown at 80%, centred in the measure, inline code on
  15% of `on-sheet`. At the foot a strip of the current group's shots, 80px wide (64px on
  a phone), the current one with a 2px outline and the others at 50%; a click goes to
  that shot. On a phone the arrows move to the foot, either side of the strip. Esc, the X
  or a click on the backdrop closes it, and the focus goes back to the shot.
- **`snippet`** is code from git (see [Code](#code)). With `annotations` its rows
  sit beside it, so it takes `max-w-wide`, not the measure.
- **`flow`** is drawn as Rail, Split or Fan (see [Flow](#flow)).

## The guide

Settled over the change-guide rounds (`.atelier/2026-10/change-guide-*`); the last picks
are `change-guide-header`, `change-guide-page-row` and `change-guide-whole-file`.

- **Where:** at the foot of the top page, under the body and so under the flow, at the
  page's full width. Today's header stands over it unchanged.
- **At rest:** no code and no long prose. A row is a chevron, the claim's kind icon, its
  title in `text-small`, and its first figure in a word in a hairline tag. The flow above
  it is not the guide's and draws as the record writes it.
- **Whole change:** the claims that belong to no concept, under a `rule-strong` line and a
  mono label; `Whole guide` on a snapshot.
- **Tabs:** `Changes · n files` and `Ideas · n` in mono `text-label`, the one that is up
  in ink over a 2px coral rule; `Code` in place of `Changes` on a snapshot. At the right
  end of the row, the totals in mono `text-tag`: `38 files · +276 −157` in the diff's
  colours, or `4 files chosen · 82 of 1,076 lines`.
- **Tally:** over a change's tree only, `14 new · 13 changed · 11 deleted`, each with its
  status mark.
- **Concept:** a header that sticks to the window's top while its section is read: a 16px
  chevron that folds it, its number in mono `coral-text`, its title in Fraunces
  `text-title-phone`, `flow n` in a hairline tag when it is a step of the flow, then its
  file count and counts at the right, and its line under it in `text-small` muted. Its
  claims and then its files hang off a hairline dropped from the chevron.
- **Tree:** directories as `tree` folds them, each a fixed row with a folder icon in mono
  `text-meta` muted; never a control.
- **File row:** a chevron, a 14px status square (`added` with `+`, `series-amber` with
  `•`, `removed` with `−`, the glyph in ground), the file's name in mono `text-meta`, its
  sentence under it in `text-small` muted, and `+a −r` at the right. A snapshot's row is
  the name and the sentence alone.
- **Frame:** an opened claim or file keeps its row, which becomes the frame's head on
  `raised` with a close mark at its right; the frame is a `rule-strong` hairline box that
  grows under it over 200ms. One is open at a time, and the row clicked holds its place in
  the window while the other closes.
- **Opened file:** its chosen runs on `code-tint`, a change's lines signed and tinted as a
  diff, a snapshot's plain; `⋯ n lines` on a ground band between runs; and a foot in mono
  `text-tag`, `22 of 125 changed lines shown`. A file with no lines chosen is held to two
  thirds of the window's height and scrolls inside its frame.
- **Page row:** a claim that opens its own page is the claim row every page draws, line
  and thumbnail included: the one row at rest that carries a sentence.
- **Ideas:** every claim under a mono heading for its kind, plain ones first, each tagged
  `concept 02 ↓` in `coral-text`, which goes to the concept without opening the claim.

## Code

Settled in the code-forms round (`.atelier/2026-09/code-forms/2026-09-27-final/
in-the-box.tsx`) and built in `src/page/code.tsx`. Code sits inside what it belongs to: a
snippet in a body, a step's code under its row, and its key lines in its station. Every
line comes from git by hunk id or source reference, and slice; a record never holds
code text.

- **A code block** is a 1px `rule-strong` box on the ground. Its head, 32px on a `rule`
  hairline, holds the directory in muted mono `text-tag` (dropped under the `@md` container
  width), the base name in ink and the new file's `Ln–m` in muted; the `code | diff`
  switch sits at the right, the showing word ink and underlined, `diff` followed by
  `+n −m` in the diff's inks.
- **A source block** is a code block with the change taken out, settled in the
  source-block round (`.atelier/2026-10/source-block/2026-10-01-final/quiet-twin.tsx`):
  the same box and numbers, no tint, no `code | diff` switch, and `@ <short sha>` in the
  head where the switch would sit. A whole file is drawn uncut under its path alone.
- **Its lines** are `text-code` mono on 20px rows: the new file's number right-aligned in
  muted, a 12px mark column, then the text, dedented by the indent every line shares.
  `code`, the view it opens on, is the code after the change: removed lines left out,
  added lines on `added-bg` with no other mark. `diff` shows every line, `+` and `−` in the
  mark column in the diff's inks, added and removed lines on the diff's tints, a removed
  line with its old number. Lines a slice leaves out are one `⋯` row in muted with no
  number. Lines never wrap: the block scrolls across inside itself.
- **Syntax colour**, from the annotated-code round: GitHub Light's hues, the `syntax-*`
  tokens, over plain text in ink, a comment italic. Each published hue was mixed toward
  black until it cleared 4.5:1 on `added-bg`; it has to clear `removed-bg` too, since
  `diff` colours a removed line as well, and that moved call (`#8250df`, 2%) and comment
  (`#6e7781`, 8%). In both views the text is in syntax colour, so a line's kind is said by
  its tint and, in `diff`, its sign, never by the text's ink: a removed line in `removed`
  would lose its syntax, and one in syntax colour on `removed-bg` still reads as removed.
  Dark takes GitHub Dark's hues as published, which clear 4.5:1 on the dark tints and
  `raised` without mixing (the least, comment on `added-bg`, is 5.2:1).
  `walkdown build` works the colour out with the kit's shiki highlighter (its JavaScript
  engine and the grammar of each file's language, by extension) and embeds a class per run of each line, keyed
  by hunk id; the page ships no grammar. Each side of a hunk is highlighted whole, so a
  context line takes the new side's runs and a removed line the old side's. A file shiki
  has no grammar for, and a page built before syntax colour, draw in ink. A station's key
  lines, a fence in the record's markdown and payloads are not coloured.
- **An annotated snippet** is the bracket form (`.atelier/2026-09/annotated-code/
  2026-09-28-final/bracket-pin.tsx`). The code, 560px, scrolls with the page; the
  annotations' claim rows sit in a column 24px to its right, 8px apart at least, each with
  its title's first line level with the first line of its range. Where a row would sit over
  the one above, the code opens a blank gap before that line, so no row drifts from its
  lines; only the first row may rise, up to 16px above the block. Each row is tied to its
  range by one level hairline across the gutter: a range of two or more lines gets a
  bracket across the gutter's first half, its spine at the middle, and the line across the
  second half; a one-line range gets only the line, across the whole gutter. Connectors are
  1px `rule-strong`. Pointing at a row lights its lines on `raised`, dims the others to
  60% and draws its connector in ink at 1.5px, until the pointer leaves the row or the page
  scrolls; a pointer resting while rows scroll under it lights nothing. Rows have no range
  tag and no left edge. In a column under 904px the whole of it, code, gutter and rows, is
  drawn at 904px and scaled down as one piece to fit, down to 0.75
  (`.atelier/2026-10/annotated-narrow/2026-10-21-final/scaled-to-column.tsx`); the outline
  standing only from `xl` keeps a desk window's column wide enough to draw it at full size
  (`.atelier/2026-10/outline-breakpoint/2026-10-21-final/at-xl.tsx`). Narrower than 678px
  the rows stack under the code, each on a 2px `rule`
  left edge under a muted `Ln–m` tag, which a tap lights its lines by (dimming the others to
  40%, the edge turning ink); a tap on the row opens it.
- **A step's code** draws in full under its claim row: on Rail inside the measure, 12px
  in; in Split's column under the row; on a fan inside the
  reader's box.
- **A station with key lines.** A map where any step names key lines draws every station
  232px wide, not 168. A station with key lines grows down to
  hold them: under its title, a `rule` hairline, then the lines in 11px mono on 15px rows,
  no numbers, an added line on `added-bg`, `⋯` between runs. A long line wraps at spaces
  and hangs 2ch under itself. On the station being read, which is ink, the lines are in the
  ground's colour on a hairline of 25% ground, an added line on 15% ground. A station
  without key lines keeps its 64px.
- **On a phone** Split's stop bar carries the step being read's title and key lines under
  it in an ink box, since there is no map to show them.

## Diff

Tinted added and removed lines, old and new line numbers, the file header in mono, and
folded hunks drawn as rows that open.

## The check strip

Settled in the check-banner round
(`.atelier/2026-10/check-banner/2026-10-08-final/check-strip.tsx`). It is what
`walkdown serve` draws while the record fails `check`, or passes it with warnings; a built
page never has one.

- **Where:** fixed to the bottom of the window inside the claim column, never over the
  outline. A strip on `ground` with a `rule-strong` hairline on its open edge; the page
  scrolls under it.
- **The page under it** draws the last good record unchanged: no dimming, no "last good
  version" label.
- **Failing:** a 2px `removed` bar on the left. The head is mono `text-label`
  `CHECK · n ERRORS` in `removed`, then muted `failing since HH:MM:SS`, then a chevron.
  Coral is not used.
- **Warnings only:** the same strip with a `rule-strong` bar, a muted `CHECK · n WARNINGS`
  and `passing · HH:MM:SS`. A passing record with no warnings has no strip.
- **Rows:** one ruled row per diagnostic, mono `text-tag`, in `check`'s columns aligned
  across rows: the level (`error` in `removed`, `warning` muted), `file:line` muted, the
  message in ink. A diagnostic with no file runs its message across both columns. Plain
  text, exactly as `check` prints it; nothing links.
- **A long list** stops at 33vh and scrolls inside the strip under its head. The head is a
  button that folds the strip to its one line, and one fold serves the failing and the
  warnings strip.
- **Never passed:** the strip under an empty column with no outline and one muted line:
  "No version of this record has passed walkdown check yet. The page draws on the first
  save that does." The head's status adds `· no good version yet`.
- **On a phone** the strip spans the width, the status takes a second head line, and each
  row puts the level and `file:line` on one line with the message wrapping under them.

## The index

Settled in the index round
(`.atelier/2026-10/walkdown-index/2026-10-08-final/ledger.tsx`). It is what `walkdown serve`
draws over a folder of records: a table of contents, so a whole folder fits on a screen
and a record is found by name. A record's `line` is not shown, and neither is its change
kind.

- **Masthead:** the coral brand square, `WALKDOWN` in mono `text-label`, the served folder
  muted in mono `text-tag`, and at the right `n records · m failing`, the failing count in
  `removed`. A `rule` hairline under it.
- **Groups:** one per date folder, newest first, headed in muted mono `text-label` and ruled
  in `rule-strong`. A folder with no date level is one group headed `UNDATED`.
- **Rows:** one `rule`-ruled row per record, the whole row its link, `raised` under the
  pointer. The title in `text-small` on one line, cut with …, then the record's path muted
  in mono `text-tag`, then the mark column, then a muted chevron that turns ink under the
  pointer.
- **Failing:** `FAILING` in `removed` mono `text-label`, then `n error(s)` muted in mono
  `text-tag`. The row gets no bar or tint. A passing row leaves the mark column empty, so
  the paths line up.
- **On a phone** a row is two lines: the path and the mark over the title, which wraps to
  two lines and is then cut with ….

## Ruled out

| what | why |
|---|---|
| Whiteboard Sketch | not taken forward as walkdown's visual world |
| Editorial Explainer | not taken forward as walkdown's visual world |
| Technical Document's sidenotes, figure numbers and small caps | "trying too hard to be a document and not an interactive walkthrough" |
| Engineering Drawing's grid, title block, revision clouds and balloons | the squared sections carry over; the drafting furniture does not |
| Developer Tool's pills and filled tiles | "too bubbly and busy" |
| Beige or a visible paper tint | costs contrast; clarity comes first. A `shift`'s sand is not one: it sits behind one cell, never the page's ground |
| Peach links | offered and left off; links stay ink |

## Still to settle

- **The guide.** Nobody has looked at a page row or a whole file's frame at 390px, where a
  scrolling box sits inside a scrolling page; at a file with many chosen runs, which runs
  to its full height uncapped; at a guide with one concept; or at the totals where the
  tabs row is too narrow and they wrap under the tabs. A concept's header and a forked
  flow's map both stick, and were drawn only where the flow ends before the first concept.
- **Code.** Split draws a step's lines twice, in the station and in the column; the
  person picked it anyway, and reading the rewritten #5043 will show whether it grates.
  The bracket form's code taller than the window, and a range that starts on or above one already
  placed (its row drifts, its line sloping inside the bracket), were built with no round
  drawing them. A hunk that is wholly new
  is tinted top to bottom, so the tint says nothing there. Long lines scroll sideways in a
  block with no hint that they do. A snippet on the top page, step code on a fan, the
  phone's key-line box inside the stop bar, code in dark and `read`'s text for code were
  built with no round drawing them. Syntax colour in `diff`, on the phone's stacked
  layout, on a step's code and in dark, and colour in a station's key lines or a fence,
  were not drawn either.

- **Each component's final form:** diff and hops. Each is dialled
  in by its own round before the renderer is built against it.
- **The index, past what its round drew.** A folder with no records draws one muted line
  under the masthead, and the index is drawn once per load rather than following the
  records' rebuilds; neither was drawn in a round.
- **Dark mode.** The dark tokens exist and clear 4.5:1, but nobody has looked at them.
- **Terms and the files page, past what the orientation round drew.** Marks inside the
  page's own markdown, tables, the header and payloads; the card over a word low in the
  window; the files tree on a phone; and dark mode for all of it were built with the
  existing tokens and not drawn in a round.
- **The outline, past what the orientation round drew.** A tree more than one level deep
  (#91's `route` is the only one), a long outline in the phone menu, dark mode, focus and
  keys, and whether a section label should also head a nested page's children were built
  with the existing tokens and not drawn in a round.
- **Risk in counts,** checked for colour-blind readers when counts are dialled in.
- **Typed claims, in dark.** The tints, the 7% hover and dark `breaking` (`#fb7185`) were
  drawn in light only.
- **A Split step inside a tint.** Its 2px ink rule over the tint was drawn but not looked
  at closely. Stations and the phone stop bar carry no kind; no round compared marking
  them.
- **A label step in Rail and Split.** Built from the fan round's label, with the Rail
  square and the address-less station decided here; no round drew them.
- **A fan's claim start.** A start that is a claim draws as its claim row in the pinned
  box, and a label that opens a claim adds its id and a chevron; neither was drawn in a
  round, nor whether the pinned start should show the claim's title.
- **A fan in dark, a long value, and a fan on the top page.** The breaking edges and a
  run of boxed breaking rows were drawn in light only; a long value wraps over three lines
  in the 224px column and was left; only a fan in a drawer, before drawers were retired, was drawn.
- **Spans.** Dark mode, a span inside the expanded map and on the top page, a long name
  on the map, a risk row's tint meeting an inner box, and a stop bar that wraps with a box
  across the break were not drawn in the spans round.
- **A `shift` in dark.** The sand tint and Before's hairline were drawn in light only.
- **A long `shift` panel,** or one holding a list, was never drawn. Only #78's one to
  three sentences were.
- **Thumbnails in dark,** and the code bars' tints outlined in green and red, were drawn
  in light only. Shift, excerpt and image thumbnails were built from their content with
  no round, and the lead's `@md` breakpoint was chosen in the build; both want a look.
- **Lenses and payloads.** The lens-scroll round drew only Split at 1280 and 390, on
  #5043's two-pass loop. Rail and a fan under a lens, with their stages under the rows
  and their input and outcome over and under the figure, were built with no round
  drawing them. So were a flow with a payload and no lens strip, 768px, pass 3 and a
  looped lens that also ends, a pinned map taller than a short window, and the phone's
  key-line box under the stop bar, which the round left out and the page keeps. The
  input still draws whole. The diff tints and the coral pass were drawn in light only.
- **A gallery, past what its round drew.** A group of one shot or of more than three,
  the strip swapping to the next group as paging runs across, dark mode and the real
  typefaces were built with no round drawing them. `walkdown audit` shoots the gallery as
  the page opens it and never opens the full-screen view.
- **An atlas, past what its round drew.** Dark mode, a group name long enough to crowd
  the card's `‹ n / N ›`, the thumbnail and the page `Open` reaches from a phone were
  built with no round drawing them.
- **Peach links,** revisited only if a chevron alone does not make what opens clear.
- **Links, past what the link-callout round drew.** Phone and dark mode; an inline
  reference whose cell is left at the end of a line when it wraps; the header's pull
  requests in a cell with many of them; and the glossary's `used in` ids, the files
  page's tags, the trail and the outline, which keep their own look. Whether the boxes
  are the pills and filled tiles ruled out above is the person's call.
- **The check strip, past what its round drew.** Dark mode; the strip beside Split's
  sticky stop bar and other sticky elements on a claim page; the moment it clears on a good
  save; whether the warnings strip should start folded; and what the page shows when
  `serve` stops, which now keeps what it last drew with no mark.
- **Spacing, shadows and breakpoints,** still Tailwind's defaults.
