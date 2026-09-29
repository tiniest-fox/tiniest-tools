# Page, widget, specimen — and the bench that was built and deleted

*July 2026 — built, then substantially collapsed.* The longest arc in the repo and the most
useful one, because it ends with things being removed. A bench was built to hold several
candidates, `meta.group` to gather them and `pick` to choose between them; specimens then
turned out to be the structural answer, and all three were deleted. `(24)` is the record of
that collapse.

**Much of what is described here no longer exists** — `pick`, `pickOf`, `forPick`,
`checkPick`, `mergeControls`, `benchTitle`, `meta.group`, `?g=`, and the
`Sheet`/`Row`/`Case`/`Bench` furniture are all gone, and `Exploration.tsx` is now
`Grid.tsx`. That is the point of keeping it: the code says what survived, and only this
says what was tried and what it cost.

18. **`pick`, and the furniture under it — built.** Two things, and they are one thing: a
    sheet holding several candidates was hand-written in four separate rounds and its
    saved state could not say which candidate won. The design of `pick` is unchanged from
    the entry that used to sit under *Open* below; what the build added is where the
    filtering may and may not be applied, and a rule that entry did not have.

    **At most one `pick` per manifest.** Two, with overlapping scope lists, make the
    filter ambiguous about which candidate owns a scope — and the failure is a handoff
    that is quietly missing something rather than an error. Reported alongside a pick
    nested inside a scope, which could only ever name things it cannot reach.

    **The link is not filtered, and the other two are.** This is the correction the
    original entry needed and did not have:

    | | filtered | why |
    |---|---|---|
    | `saved/<design>.json` | yes | the artifact someone implements from |
    | Copy JSON | yes | the same artifact, by hand |
    | Copy link | **no** | it has to reproduce what is on screen, and rule 3 says the sheet is still drawing every candidate |

    A filtered link would be a link to a different picture. Filtering the saved file stays
    safe for the reason already argued: it is written and never read back.

    **`Bench` and `Case` are superseded by (22); `Sheet` and `Row` are not.** The two
    "silent constraints" below turn out to be consequences of drawing a caption inside the
    design's document rather than decisions about furniture — see (22).

    **The furniture is `Sheet`, `Row`, `Case` and `Bench`**, exported from `atelier` and
    resolved the way `inject` is — defined in the package, re-exported from the generated
    helper, so an old round gets today's round rather than the one that seeded it. Two
    constraints, both of which fail silently:

    - **Inline styles only.** Tailwind's `@source` never follows imports, so a class in
      the furniture is never generated. **It appears to work in this repo**, because
      `.atelier/atelier.config.json` aliases `@app` → `app` and therefore scans the
      furniture — so the one gallery where a Tailwind class renders is the one where it
      would be checked, and it would arrive unstyled in every host repo. Found by adding
      `bg-[#7c3f9e]` and watching it apply.
    - **Theme through CSS variables**, injected once with `useInsertionEffect`. An inline
      style cannot express `.dark .thing`, and a `<style>` per component would either
      duplicate or leave a bare `Row` unthemed.

    **What it does not fix**, and the reason (19) follows it: a candidate in a shared file
    still has no `meta.claim` and no `meta.why`. `Case` takes a `note` as the nearest
    thing, and a note is not an argument the gallery can show.


19. **Why a comparison ends up in one file at all — and it is not a preference.**
    Knob values are stored per design: `atelier:v1:<designId>` in `app/lib/state.ts`,
    and `?s=` seeds exactly one design. So two designs cannot be held at identical
    values, and the moment a comparison needs that to be fair — which is most of the time
    — the candidates have to share a file, because sharing a file is the only way they
    share state.

    That splits what (12) calls a specimen sheet into two things with different answers:

    | | what is on the sheet | correct shape | what it needs |
    |---|---|---|---|
    | **specimen** | one design at six sizes, four grounds, three states | one file, always | furniture |
    | **comparison** | several candidate designs | several files | shared knob values |

    `atelier-icon` is the first and is correctly one file. `tweak-inputs` is the second,
    and (12) reads as endorsing what it actually had no alternative to. So the note under
    *Open* — that several candidates in one design is *"a habit rather than a decision"*
    — is half right: it is a workaround for a missing feature, and `pick` makes it
    survivable rather than making it correct.

    The feature it is working around is **round-shared knob values**, and the declaration
    side already exists — `shared.tsx` exports a controls fragment each design spreads.
    Only the values are unshared. Not built, and it is not small: it needs a round-scoped
    state key, a tweaks panel that works on the exploration grid (today it is focus-only
    *by design* — `Cell.tsx`: "viewport, zoom and tweaks mean nothing outside focus"), and
    a grid that can show a design at its own size rather than scaled down from 1280.

    Worth deciding then, not now: whether `pick` survives it. If the unit of choice can be
    a file again, most of what `pick` exists for goes away.


20. **The frame is the chrome's, never the design's — noticed here, fixed in (21).**
    Kept because the diagnosis is what (21) is built on, and because the name it reached
    for — `meta.frame: 'fit'` — was the wrong one: the distinction is *page or widget*,
    which says what it means where `fit` did not.

    `DesignFrame` takes `width`/`height` from its caller, and four callers answer
    differently: focus computes from the measured stage, the exploration grid pins
    1280×850, the index thumb 1280×800, `atelier shot` 1280×900. Height is never authored
    anywhere. The only per-design sizing input is `meta.minWidth`/`desktopOnly`, which is
    a *floor* rather than a frame and is honoured on the focus screen alone.

    The furniture is the cheap half of the answer and is why no `meta.frame` was added
    here: a `<Sheet>` gives a component-scale design its ground in userland, with nothing
    in the chrome changed. The expensive half comes due with (19) — three widgets as three
    files are specks in a cell scaled down from a desktop page.

    Two smaller things found on the way, both of the "no URL" kind: viewport, zoom and
    theme are localStorage prefs and are not in the address, so `?d=<design>` cannot pin
    a viewport. And `atelier shot` never consulted `meta.minWidth`, so it will shoot a
    `desktopOnly` design at `--width 390` where the gallery refuses to.


21. **Page and widget — built, and it supersedes most of (18) and all of (20).**

    Atelier assumed every design is a page in a viewport. For a page that is right: the
    viewport *is* the design question — where the fold lands, what happens at 768. A
    widget has no fold, and 390-versus-1280 is a category error rather than a question it
    declines to answer. It has an intrinsic width and it sits on some ground.

    Six things that already existed turn out to be the same workaround for the missing
    mode, which is the argument for the distinction:

    | | what it really was |
    |---|---|
    | `--scope` | cropping a widget out of a faux page |
    | four rounds hand-rolling `100vh` sheets | `atelier-icon`, `tweak-inputs`, `field-hints`, `design-tabs` |
    | the seed teaching `min-h-screen` | page was the only mode |
    | `Bench`/`Case` inside the iframe | N widgets had no way to share a stage |
    | `pick` | the same, one level down |
    | `minWidth` / `desktopOnly` | a floor on a viewport a widget does not have |

    **`meta.frame`**, three forms collapsing to one through `frameOf`: absent or `'page'`
    (the default, and every existing design), `'widget'`, or `{ width, ground, pad }`.

    **Width is declared, never measured.** Shrink-wrapping needs a two-pass measure and
    stops meaning anything the moment a design says `width: 100%`. It also gives the rule
    a legible form — *a widget that does not know its own width is a page* — and it is why
    `atelier:size` reports height alone.

    **The ground belongs to the design.** This is the one thing the harness must not
    decide, and the `bench-case` round is why: its `plate` treatment put a grey tray behind
    every candidate, and a control whose whole argument is pale text on white is a
    different control on grey. It would have been the harness that changed it. Omitting
    `ground` means the themed product surface, which is a different answer in light and
    dark and cannot be written as one hex — hence `null` rather than a default colour.

    **The declaration is on the design, not the screen.** If "intrinsically sized" were
    only true on the bench, the exploration grid would still draw a 320px control as a
    speck in a scaled-down page and `atelier shot` would still photograph a faux page.
    Those are the failures worth fixing and they happen elsewhere.

    Consequences worth stating: viewport and zoom go `inert` for a widget rather than
    hidden, per (chrome-menus) — a menu shows a preset the design was never drawn for.
    `minWidthOf` returns zero for a widget whatever it declared, and `checkMeta` reports
    the contradiction rather than swallowing it. `atelier shot` sets the viewport to
    `width + 2·pad`, pads the body, and clips — the same mini canvas the gallery draws,
    reached with the only two levers a headless page has.


22. **The bench, and why it is not the exploration grid.**

    The grid is a *reading* surface: half of every cell is the design's claim and its
    argument, and the preview beside it is a thumbnail at about a quarter size. You choose
    what to open there. You cannot judge a 16px icon or a hover state in it, and
    overloading it would make every piece of chrome on it obey two sets of rules.

    So a fourth screen — and **page-versus-widget is why it exists**, not a second feature
    bolted beside it. "Show several at once" is what widgets *are*: intrinsically sized and
    small, so N of them fit at true size. `?p=<round>&g=<group>`, or an empty `g` for every
    widget in the round.

    **The caption is chrome, in the chrome's document**, which is the whole payoff. It gets
    `--font`, `--mono`, `--ink-faint` and the real faces for free. An earlier attempt drew
    it inside the design's iframe and had to duplicate the palette (`--at-fx-*`) and then
    started duplicating the faces (`app/frame-faces.css`, since deleted). Both existed only
    because the caption was trapped in the wrong document — see (18), whose two "silent
    constraints" were consequences of that rather than decisions.

    **Shared values are the point.** One `Values` per group, one merged manifest, every
    frame handed the same object. `mergeControls` is a *union*, not an intersection: a knob
    one candidate declares is still a knob you want, and `reconcile` drops what a manifest
    does not declare on the way into each frame — so a superset arriving at a narrower
    design is correct rather than merely survivable. That is the mechanism (19) was missing,
    and it is what lets N files be compared where before they had to share one.

    **`meta.group` is what `pick` was faking.** (19) asked whether `pick` survives; it does
    not — it *moves*. `Bench`/`Case` and `pick` are superseded and kept only because
    `manifest-check/v4` uses them and old rounds are not refactored. `Sheet` and `Row` are
    **not** superseded: one design drawing itself at six sizes and four grounds is a
    composition the design owns, and no chrome can supply it.

    Two loose ends, both real. **A bench cannot save a group** — `saved/` has one file per
    design and no shape for "the group at these values", so saving from a bench writes the
    first candidate's file. And **the index cannot know a frame**: it spans every study
    and never imports a design, so a widget still thumbnails there as a speck. Both are
    deferred rather than settled.


23. **The specimen — a third layer, and the one that is actually structural.**

    The hierarchy was study → round → design, and a design was one framed thing.
    A design that wanted four — a field at rest, focused, in error and disabled — drew all
    four inside its one frame, and one frame means **one width, one ground and one page of
    paper**. What that produces is a small *page* containing four things rather than four
    widgets: the chrome cannot lay them out, caption them, or measure them apart, and none
    of them can be judged on a ground of its own.

    So: **study → round → design → specimen**, and a specimen is the unit the chrome
    frames. A design is a *source* of specimens — one by default, which is its default
    export and is every design ever written here. `export const specimens` makes it
    several, each with its own iframe, its own `frame` and its own paper.

    **This is the layer. The bench is not.** The bench is a *view* — a different way of
    looking at things that already existed, which is why it took no new concepts to build.
    What was missing was a level below the design, and (22)'s group was the same absence
    seen from above: N designs to compare against N ways to see one design. `BenchCell`
    is where they meet, and nothing below that point knows which it came from.

    | | the unit of choice | what it is |
    |---|---|---|
    | **group** (22) | the design | several designs compared |
    | **specimen** (this) | the specimen | one design seen several ways |

    **`?i=` names one; its absence means all of them.** That is what kept every other
    surface out of it: the exploration cell, the index thumb and `atelier shot` ask for the
    design and get the whole set in one picture, each specimen at its own declared width
    and ground. Only the bench asks one at a time, because only the bench gives each its
    own paper. Nothing in `Exploration.tsx`, `Thumb.tsx` or `shot.ts` learned the word.

    **A specimen inherits the design's `meta.frame`.** A design 260px wide says so once;
    the one state whose argument is the surface under it — disabled — overrides the ground
    and nothing else. That override is the demonstration in `manifest-check/v5/states`, and
    it is the case that cannot be expressed at all when four things share one frame.

    Cost worth stating: **N specimens is N iframes**, so a design with eight of them
    mounts eight React roots on the bench. The exploration grid is unaffected — it asks
    for the set, which is one frame.


24. **The bench and `meta.group` are gone, and `pick` with them — the collapse.**

    (22) built a bench screen and (23) built the specimen. Both shipped, and using them
    for a day made it clear they were the same feature approached from two sides, with
    (22) on the wrong side of it.

    The argument, which is CW's: **either a design contains everything that needs
    comparing, or it is a standalone screen.** A round asks one question, so its designs
    *are* the comparison; drawing a smaller circle inside it with `meta.group` only made
    sense if a round could hold several questions, which every other line here denies. And
    the round-level bench that remained was an inventory rather than a comparison — seven
    cells from two unrelated designs, as `manifest-check/v5` demonstrated the moment
    `group` was removed from it.

    So the comparison surface is **one design's specimens**, and the reason is state:
    values are stored per design, so one design is one manifest and one saved file, and its
    specimens are held at identical settings *by construction* rather than by a shared
    storage key and a merged manifest. `mergeControls`, the `g:` key, `?g=`, `?g=@<id>` and
    `benchTitle` all went with it. What (22) got right survives entirely — the caption is
    chrome in the chrome's document, and papers at 1:1 — as `app/ui/Specimens.tsx`.

    **`pick` moves rather than dies, and lands somewhere cheaper.** (18) built it because a
    shared file's saved JSON could not say which candidate the values belonged to, and (22)
    claimed `meta.group` superseded it. Neither was right: specimens change the render and
    never the manifest, so the ambiguity survived both. What removes it is not a knob but a
    place to point — `scopes` on a specimen plus a `json` action on its caption. `pick` had
    to declare the answer in advance precisely because the panel could not know which
    candidate you meant; on the sheet you click it. `forPick`'s three rules survive verbatim
    as `forCell`.

    **Focus branches on the wrong question, fixed here.** It asked *does this design export
    specimens*, so one widget and four went down different code paths to the same picture
    and only one carried a caption. It asks *is this a page* now: a page to the stage where
    viewport, zoom and fit are the design question, anything else to the sheet at 1:1. A
    design with no `specimens` is a set of one, which is what (23) claimed and the code did
    not honour. `.at-stage[data-widget]` and three ternaries in the sizing arithmetic went.

    **The furniture is deleted** — `Sheet`, `Row`, `Case`, `Bench`. (18) built it so a
    component-scale design would not hand-write its ground; `meta.frame` and the sheet's
    paper now supply the ground, the width, the padding and a caption in real faces, so it
    was drawing a second one. Ten archived rounds import it and no longer render, which is
    accepted: they are the record of what was tried, and `.atelier/CLAUDE.md` says not to
    refactor them into agreement with a tool that has moved.

    Also settled, and overdue: **the vocabulary**. `study` → **study**, `round` →
    **round**, `design` → **design**, in code and in prose. Four names for three levels was
    enough ambiguity to stall a conversation on *"are we talking about the same thing?"*.
    **widget** and **specimen** are kept apart deliberately — a widget is a scale, the
    opposite of a page; a specimen is one exhibit of it. Four states of one field are four
    specimens of one widget. See `docs/terms.md`, which is the canonical list.


26. **Page and widget, restated — and an inventory is a first-class specimen set.**

    Nothing built. This is (21) and (23) saying what they meant, after an agent spent
    three hundred lines of justification arriving at the right answer the hard way. It had
    twenty-two page-width status rows, one design under twenty-two inputs, and it
    hand-rolled a scrolling catalogue page because every definition it had been given
    said specimens were not for that. Each of those definitions was true of its founding
    example and false one case out:

    | written as | true of | false of |
    |---|---|---|
    | a widget is small | an icon | a 900px row |
    | a widget is intrinsically sized | a fixed control | anything fluid |
    | a page is where the viewport is the question | a responsive round | a screen composed at desktop |

    That is the cost of a house style that argues for everything: the argument is more
    memorable than the rule, so it *becomes* the rule. All three were CW's catches, and
    the third is the one that generalises — the rule goes first, the argument follows it.

    **What survives all three is mechanical, and it is only about width.** A page takes
    its width from the chrome and gets viewport presets, zoom and no caption. A widget
    takes its width from the design and gets paper, a ground, a caption and siblings on
    one sheet. Which one a design wants is a judgement about what is being looked at, not
    a fact about the component — so **declaring `frame.width` is a choice about the
    exhibit rather than a measurement**, the same category as `ground`, which (21) already
    argued at length for exactly this reason. A fluid row is a widget; you pick 900
    because you have to pick something.

    Two consequences worth having written down. `resolveFrame` never sees a value, so
    width cannot be a knob and `--sweep` cannot reach it, and `atelier shot` overrides
    `--width` for any widget — **a part shown at three widths is three specimens**, and
    that is the only form the question has. And the rule enforced by `checkSpecimens` is
    not that pages fail to tile: it is that a page has no width of its own for the sheet
    to use. The message said the former and now says the latter, which matters because the
    sheet is a wrapping row — a set too wide to sit side by side stacks into a column with
    its papers and captions intact, and that is still a sheet.

    **An inventory is not a comparison that failed to pick a winner.** The word appears
    once before this, in (24), as the pejorative that justified deleting `meta.group` —
    but that argument was about a *round* holding seven cells from two unrelated designs,
    and it does not transfer to one design showing many exhibits. Every state a row can
    be in, one mark at six sizes, a part at three widths: none is choosing anything, all
    want per-exhibit paper, ground and caption. `scopes` already had the distinction the
    prose lacked — *competing* rather than *co-existing* — and now the skill has both. The
    lines defining atelier against a component explorer are gone from `app/lib/controls.ts`
    and the skill; they were doing the work of talking agents out of the shape.

    **Two real gaps this leaves**, both deferred rather than settled here: the sheet has no
    grouping, so a set needing section headers and prose between groups is still a page
    doing documentation; and the tiled surfaces degrade past about a dozen exhibits while
    the sheet itself does not.

