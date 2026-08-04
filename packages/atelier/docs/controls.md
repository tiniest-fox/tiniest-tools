# The control manifest

Status: **built.** This is the contract; `templates/SKILL.md` teaches it. Where the build
departed from what was agreed, the decision says so and why.

## Intent

Atelier is used in four situations, which are two axes:

|  | screen | component |
|---|---|---|
| **open space** — tokens in flight | greenfield pages | the design system itself |
| **closed space** — tokens decided | — | new component · update to one |

Everything shipped today serves the top-left cell. The presets are open-ended by
construction — `palette()` is five colour pickers — so in a closed space the user lands on
`#0f766e` and the saved JSON becomes an instruction to violate the design system.

The governing economics: **a knob is one line; a round-trip is a message, a rebuild, and a
reload of your attention.** Expose generously. Scope is what keeps that survivable.

## Decisions

1. **Props are the only contract.** Drop automatic CSS-variable injection
   (`cssVariables` + `applyVars`). It can carry `18px` but not `text-sm` or
   `design="outline"`, so it serves one of the four cells and every other design reads
   past it. Designs are React; nothing else is supported.

   **No `cssVars()` helper either.** Inline styles from props cover every case; the only
   thing a variable reaches that they cannot is `:hover`, `:focus`, media queries and
   pseudo-elements. For those, declare the one var where you need it —
   `style={{ '--accent': accent }}` then `hover:bg-[var(--accent)]` — rather than
   republishing twenty knobs. A helper would restore the implicit second channel this
   decision deletes, with an opt-in line in front of it.

   Consequence: **`unit` is display-only** — the panel suffix. Designs compose units
   themselves (`` `${tracking}em` ``); React's automatic `px` covers only the numeric
   style properties it knows.

2. **Layer decides the control surface.** Expose the internals of the thing you are
   designing; expose only the API of the things it contains. Designing the button →
   `pad`, `radius`, `text`. Designing the modal → the button is `design="outline"` and its
   padding is a different study.

3. **Copy the subject, import its neighbours.** Never recreate from memory — you copy the
   thing you are changing precisely because you need to reach inside it. Follows from (2)
   and means closed-space studies are aliased into the host repo by default, not
   sandboxed.

4. **The subject is the unscoped root.** In `button-options`, unscoped *is* the button.
   Scope when two things on screen need different values for the same knob; otherwise the
   knob is a property of the subject. Greenfield has scopes too — they are roles
   (`heading`, `body`, `cta`), not components. One level deep; two is a design with a
   nesting problem.

5. **Five types.** `range`, `color`, `enum`, `toggle`, `text`.
   - `sizes` is not a type — an ordered enum rendered in declaration order.
   - `swatches` is not a type — `color` *with* options.
   - **Options-present is the open/closed distinction**, expressed once. Nobody declares
     which mode they are in; choosing the control type says it.

   Built as: `number` went with them — it was `range` without a slider, and every use of
   it wanted the slider.

6. **Options are maps**, `name: value`. Replaces `string | {value,label}[]`. The key is
   what the saved JSON records.

   **A `color` option may be `{ value, swatch }` instead of a bare string** — settling
   the open question below. The panel has to paint a chip and the design has to emit
   `bg-brand-600`, and (14) says the chrome cannot resolve one into the other, so the
   pair has to be authored. Confined to `color`, which is the only type with a preview;
   `enum` options stay `name: value` throughout. `colorSwatch()` falls back to the value
   when it is itself a colour, so an open-space palette still writes one string.

   **No `group`.** The old cosmetic section heading is gone, and sections come only from
   scopes. Two mechanisms both producing headings would make a heading mean nothing in
   particular; one makes it mean *there is a thing on screen under this name*, which is
   what (11) and (15) then enforce. The subject's own knobs sit unheaded under the card's
   title, which already names them.

7. **Saved JSON is nested, and records keys.**
   ```json
   { "shape": { "radius": "lg" }, "solid": { "bg": "brand" } }
   ```
   The handoff says `radius: lg`; the class string stays in the manifest where the agent
   wrote it. This is the artifact you implement from, so it speaks the system's vocabulary.

8. **No prop inference.** Inference returns `onClick`, `id`, `children`, `aria-*`, then
   needs a filter to get back to "worth investigating" — and that filter is the design
   judgement. The agent runs in the codebase; it reads the union type and picks three. If
   it is trusted to write components there it is trusted to read them.

9. **The presets stop being functions.** `withDefaults` overriding only `default` is the
   tell: a study needing `accent` narrowed to five brand tokens is not overriding a
   preset, it is writing a different manifest. They become snippets in SKILL.md that get
   copied and edited. The harness ships types; taste comes from the codebase.

10. **Tailwind's division of labour forks by space.** Open: values through props, inline
    styles. Closed: class names through props — and the strings must be literal, because
    the JIT cannot see a class built at runtime. Inline styles in a closed study are the
    smell that someone is inventing a value the system does not have. The rule almost
    written into SKILL.md — *Tailwind for structure, inline styles for anything a knob
    drives* — is only correct in an open space.

11. **`data-atelier="<scope>"`, hand-written and required.** Automatic tagging cannot work:
    a scope is never spread onto an element (`bg="brand"` is not a button attribute), so
    the hook would fire almost nowhere. One attribute on the element you would click.
    **Scoping is the opt-in, not tagging** — declaring a scope asserts there is a thing on
    screen, so it must be named there, and click-to-edit works by construction rather than
    sometimes. Not an id: a scope appearing in four cells of a specimen grid tags all four.

12. **States are rendered, not knobbed.** A component design is a specimen sheet — every
    state visible at once. Storybook varies the states of one design; atelier varies
    designs, and making state a knob costs the side-by-side, which is the only thing
    atelier has. A design *may* hold state when the design question is behavioural.

13. **Fixtures must include what breaks layouts** — longest realistic string, zero state,
    three-digit number, missing avatar. "Use realistic content" is too weak: content that
    is all median-length is how a design passes review and fails in production.

14. **Previewability test.** A type can preview iff its preview is data the chrome can
    render with no host-repo access. Colour is a hex — free. Order is a position — free.
    An icon is markup, so `icons` would put design-authored markup in the chrome's own
    DOM, the one place not sandboxed. Use `enum` for icons; `arrow-right` reads fine.

15. **Validate scopes against tags, both directions.** Every scope key must appear as a
    `data-atelier` value in the file, and every `data-atelier` value must be a declared
    scope. A scope with no tag is a panel group pointing at nothing; a tag with no scope
    silently breaks click-to-edit and looks like nothing at all. Both are exact, need no
    parsing, and cost a grep. Report at dev time and in `atelier shot`, so it lands in the
    self-review step that already exists.

    Built as: **read from the DOM, not the source.** The check runs in the frame, which
    is the only place holding both halves — the manifest as an object and the markup as a
    tree. It is exact without parsing either, and it is a stricter question than the grep
    was: a tag inside a branch that never renders is the same problem as no tag at all.
    `atelier shot` reads the result off the page and prints it beside the page errors.

    **A caught error has to be parked on the window too.** Playwright's `pageerror` never
    fires for an error a boundary handled, so `atelier shot` photographed eight designs
    showing nothing but a stack trace and reported all eight as fine. The frame now
    records every error it reports, and `shot` reads both lists. Worth stating plainly:
    the self-review step is only worth having if it can see the failure it exists for.

    Alongside it, the checks that are pure manifest: `default` not in `options`, empty
    `options`, `min > max`, `step: 0`, scope nested past one level, a `color` option that
    is not a parseable colour.

    **Not** validating option values against the real design system — catching
    `bg-brand-600` when the repo has no `brand` scale needs the host repo's resolved
    theme, which is the machinery (8) declines to build. The agent is running in the
    codebase and read it. Revisit if token hallucination proves real.

16. **A failing design fails quietly, and only in its own frame.** Three layers already
    hold: the chrome imports each design lazily and catches (`main.tsx:106`), the frame
    catches render errors (`Boundary`) and import errors (`failure`), and an iframe has no
    route to the parent's JS context. Two gaps to close:

    - **Post-mount errors are uncaught** — error boundaries do not see event handlers,
      effects or timers, so a design that throws on click dies silently. Add
      `window.onerror` / `unhandledrejection` in the frame, reported over the existing
      `atelier:error` channel. Newly relevant: this barely mattered while designs were
      static specimens, and (12) allows them to hold state.
    - **The error UI predates the index.** A red stack trace on `#fef2f2` is right in
      focus, where you are debugging; among nine cards it reads as *atelier* being broken
      rather than one design being mid-edit. Keep the stack in focus, show the design's
      name and "not rendering" in the card's own styling on the index. `DesignFrame`
      already receives `interactive` and can tell which it is.

17. **An `enum` option may be fat.** One name carrying several values that travel
    together — a typeface and its optical numbers, a density and the four spacings it
    implies. The design receives the bundle; state still records the name, which
    *strengthens* (7) rather than straining it: the handoff says `face: rockwell` and the
    numbers stay in the manifest where the agent wrote them, the same argument that put
    class strings there. Argued in full under the typeface section below, along with why
    presets — the other reading — were left.

    **Colour keeps its pair; bundles are `enum` only.** The collision that entry
    anticipated does not need resolving, because the control's *type* answers it: a
    record on a `color` is `{ value, swatch }`, a record on an `enum` is a bundle, and
    `resolve` branches on the tag rather than on the shape. Unifying was the tidier-looking
    option and is the wrong one — with `swatch` reserved and stripped, a colour option
    would have to unwrap a lone `value` to stay a string, so adding a second field to one
    would silently turn every `${solid.bg}` into `[object Object]`. That is a shape-
    dependent rule with a silent failure at the end of it, which is what (15) exists to
    prevent rather than something to introduce.

    **The cost that looked worst did not arrive.** (1) said a record in state would stop
    meaning one thing. It does not: state records the *name*, so a bundle exists only on
    the props side, which was already `Record<string, unknown>`. `reconcile`, `propsOf`'s
    scope walk, the panel's `set`, the URL codec and `--set` are all untouched, and
    `Values` still means *a record here is a scope*. The feature is a branch in `resolve`
    and a check.

    **The check is the point.** Every option of a fat enum must carry the same keys,
    anchored on the first declared option so a typo is one complaint rather than a
    complaint against every sibling. An option missing `tracking` hands the design
    `undefined` and the design draws — the failure class (15) exists for, and the reason
    this was worth building rather than writing in a convention. Alongside it: a bundle
    holding anything but strings, numbers and booleans; an enum mixing bundles with plain
    values; an empty bundle; and — newly worth saying now that a record means two things
    — a colour option missing `value` or `swatch`, which used to report as *cannot draw
    "undefined"* and sent you looking at the colour.

    What it does **not** do is nudging, and that is the whole difference from presets.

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
    and never imports a design, so a widget still thumbnails there as a speck. Both in
    `TODO.md`.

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

25. **The theme toggle is gone. Dark is a knob a design declares, or it is nothing.**

    CW's reading, and it is right: the toggle implied every design has a dark mode, and
    a knob is the cheaper surface for the ones that actually do. What the review turned
    up is that it was worse than an over-reach — it was three separate untruths stacked.

    **The chrome can never drive `prefers-color-scheme`, and never could.** `applyTheme`
    set `.dark` and `color-scheme` on the frame root. Verified against the running dev
    server: with `theme=dark`, `matchMedia('(prefers-color-scheme: dark)').matches` is
    `false`. That query is emulable only through DevTools or CDP, never from page JS. So
    a design written the media-query way had no dark state anyone could look at, and no
    amount of work inside `app/` was going to change that. **This is the load-bearing
    fact**: it is why the answer is deletion rather than a better toggle.

    **`atelier shot` disagreed with the gallery.** `shot` reaches the frame through
    Playwright's `colorScheme` context option, which *is* real emulation — so under the
    review loop both mechanisms fired and in dev only one did. Same design, two paths,
    two pictures, and the one an agent saw was the one the user could not reproduce.

    **And the class half was broken too, for exactly one commit.** `41a1e8b`'s
    variant→design rename swept a Tailwind at-rule name: `@custom-variant dark (…)` in
    `src/vite/config.ts` became `@custom-design`, which Tailwind does not know, so `dark:`
    silently fell back to `prefers-color-scheme` — false in the frame. The toggle was
    inert for every Tailwind design at the moment it was removed. Noted so nobody
    re-derives it from a confusing archive; the rule is restored, because it is now the
    mechanism a *design* uses.

    So `.dark` stays and changes hands. `@custom-variant dark (&:where(.dark, .dark *))`
    matches descendants, so a design with a dark knob puts the class on its own root and
    the harness has no opinion at all. Which is the general principle underneath this
    entry, and the one CW named when the same question came up for `shot`: **`--theme dark`
    was privileging one configuration switch over every other, and `--set` is already the
    general form.** `--set dark=true` needed no code — `parseSetValue` coerces booleans —
    and `--sweep dark=false,true` gives one labelled sheet with the pair side by side,
    which is strictly better than the two files `--theme` produced. `--theme` is gone.

    **The bezel is the one real cost, and it is a convention rather than machinery.** A
    widget's `pad` is painted by the harness, which has never heard of the design's knob,
    so a design that turns its own background dark would sit in a white bezel. Rejected
    letting the design push a ground up over the protocol: that is a message type and a
    re-layout path for a case with four designs in it. The rule is `pad: 0` — own your
    background, own your padding — written down in `templates/SKILL.md`.

    Gone with it: `Prefs.theme`, the `atelier:theme` message, `applyTheme`, the
    `?theme=` frame param, `data-design-theme`, the `sun`/`moon` glyphs, and the dark
    half of `--design-surface`, which is now one colour. `surface.css` survives on its
    other justification, which is untouched — an iframe whose `color-scheme` differs
    from its embedder gets an opaque UA canvas, so the frame must paint explicitly and
    the two documents must agree on what. One accidental win: `Thumb` no longer forces
    every preview to render live, because there is no dark index to be wrong for.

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

    **Two real gaps this leaves**, both in `TODO.md` rather than here: the sheet has no
    grouping, so a set needing section headers and prose between groups is still a page
    doing documentation; and the tiled surfaces degrade past about a dozen exhibits while
    the sheet itself does not.

27. **A design may write its own knob — `useTweak`, and it does not weaken (12).** Props
    stayed one-way for as long as designs were static specimens, and the pressure that
    broke it is exactly the one CLAUDE.md warns about: a design with a real tab strip in
    it has a state that wants to be *clicked* and a harness that only knows how to dial
    it. What the agent was doing about that — turning the tab into a panel-only knob and
    deleting the interaction — is the groove rather than the decision, and it produces a
    design that photographs correctly and cannot be used.

    The alternative already available was worse in a way that is easy to miss. A design
    holding `useState` has *two* truths: the panel says list, the screen says grid, and
    the saved handoff records whichever one the panel happens to hold. Nothing reports it,
    because nothing is wrong — both halves are behaving.

    So: one slot, written from both ends. `useTweak('view')` returns a setter; the frame
    applies it locally and posts `atelier:set` up; the chrome writes it where the panel
    writes and broadcasts it back to every frame of that design. The design still holds no
    state and is still a function of its props — this is the wire, not a store.

    **It does not make state a knob.** (12) is a rule about what a design *is* — a
    component design is a specimen sheet, every state visible at once — and this changes
    nothing about it: a knob you can also click is still one state on screen at a time, and
    the four states of a field still want four specimens. What it removes is the case (12)
    already allowed and the harness did not support: *a design may hold state when the
    design question is behavioural.* Now it can, without lying to the panel.

    Three things fall out, and the third is the reason it is this small:

    - **Write the option's name, not the value it resolves to.** State records `grid`; the
      design received whatever `grid` maps to, so a design cannot read its own prop back
      as a name — see the `VIEWS` list in `.atelier/2026-08/tweak-state/v1/segmented.tsx`,
      which is the whole ergonomic cost. Writing the resolved value throws from the click,
      because `resolve` passes an unrecognised value straight through: it would render,
      slightly wrong, with nothing said. That is the third failure mode this file keeps
      naming.
    - **A path that names no knob is a lint issue, not a throw.** The two go to different
      channels on purpose. A path is a *manifest* disagreement, knowable at load and
      reported where every other one is — the panel, the console, `atelier shot`. A bad
      write is only knowable on a click, long after the lint was read, so it throws and
      `window.onerror` (16) carries it. Neither is silent, and neither is fatal.
    - **`--set` and `?s=` are untouched**, which is what keeps the review loop honest: a
      state reachable only by clicking would be a state `atelier shot` cannot photograph.
      Because the click writes the same slot `--set` does, every state a design can be
      clicked into is still addressable without clicking it.

    The remaining tension is real and is not resolved by anything here: this makes it
    cheap for a design to put every state behind a click, where a specimen sheet would
    have shown all of them at once. The skill says to reach for it when the *interaction*
    is what is being judged, and to reach for specimens otherwise.


## Open

- **Dead knobs.** A control declared and never read — the user moves a slider and nothing
  happens. Detectable exactly, without parsing, by handing the component a Proxy over its
  props and recording reads during render; props-only (1) is what makes this answerable at
  all. Deferred because a knob behind a branch is not read in the other state, so it is a
  warning with real false positives, and (15) is free.
- **Click-to-edit.** (11) is the prerequisite, not the feature. Frame reports tagged
  elements' boxes over the existing postMessage channel; parent draws over the iframe. On
  hover or behind a toggle — never a permanent affordance, since looking at the design
  cleanly is the product.

### Found while designing the panel's own inputs

`2026-07/tweak-inputs` set out to design the five control types and turned up three
things about the harness on the way. All three come from the same root: a design that
holds several *candidates* has a manifest that is the union of several designs.

- **Saved state cannot carry a rule.** `saved/*.json` records knob values. Every decision
  taken in that study was structural and therefore unrecordable: *list to four then
  dropdown*, *flush with a hanging handle*, *grow rather than scroll*, *centre the switch
  against the label*. Each one had to arrive as a sentence alongside the JSON. (7) says
  the saved file is the artifact you implement from; four times out of four it was not
  sufficient on its own. This is the gap worth closing, and it is not the one that is
  most obvious from the outside.

- **`pick` — now (18), and built.** Kept here in full because the argument is the design,
  and the build changed none of it: what (18) adds is the one-per-manifest rule, the fact
  that the *link* must not be filtered, and the discovery in (19) that this is a
  workaround rather than a convention. The visible symptom is that pasted state
  carries knobs belonging to treatments that lost: `mark.radius` drove a checkbox next to
  the switch that won. The instinct is to filter, and both mechanical filters fail.
  **Read-tracking** (dead knobs, above) cannot help — the losing knob *was* read, by a
  design rendering two inches away. **Diffing against defaults** actively misleads: it
  would have dropped `flush` and `hanging` from the range handoff for agreeing with their
  defaults, and those were the decisions.

  Both fail because brevity was never the problem. The saved file was not too long, it
  was **ambiguous** — it did not say which candidate the values belonged to. A single
  field fixes that, and the reader does the filtering:

  ```json
  { "pick": "gauge", "gauge": { … }, "track": { … } }
  ```

  The handoff becomes the JSON plus a sentence — *"pick is gauge, and also centre the
  handle against the label"* — which is the shape every settle in that study took.

  **Two scales of choice, and only one of them needs this.**

  | | unit of choice | how the winner is recorded |
  |---|---|---|
  | between designs — two page designs | the design | already works: you save the one you want |
  | within a design — treatments of one control | a scope group | needs `pick` |

  So `pick` is not "for when the options are small". It is for when **the unit of choice
  is smaller than a design** — when the candidates share one file and therefore one
  saved state, so the state cannot say which one you meant. A page design wants one too
  if it offers two header treatments inside itself.

  **If the UI is to filter, `pick` needs a real type.** A note the reader filters needs
  nothing. A *Copy JSON* that emits the winner's scopes and drops the losers' has to know
  which scopes belong to which candidate, and that cannot be inferred — `gauge` and
  `handle` being one candidate's two parts is not visible from any render.

  ```tsx
  pick: {
    type: 'pick',
    options: { gauge: ['gauge', 'handle'], track: ['track'], stepper: [] },
    default: 'gauge',
  }
  ```

  Its own type, not an `enum`, because everywhere else an option's *value* is what the
  component receives; overloading it to mean "a list of scopes" would make `propsOf` lie.

  Three rules make the filtering safe, all of them silently wrong if guessed:

  1. **Unscoped root controls are never filtered.** They are the globals — they applied to
     every candidate, which is what made the comparison fair.
  2. **A scope no candidate claims is kept.** Shared parts (`label`, `field`, `value`)
     belong to everyone. The rule is *drop scopes claimed by a losing candidate*, so the
     failure mode is including too much rather than too little.
  3. **Panel filtering is not render filtering.** The panel may hide the losers' knob
     sections; the design keeps drawing every candidate. Hiding the columns themselves
     turns a specimen sheet into the knobbed state machine (12) exists to prevent, and
     spends the side-by-side, which is the only thing this tool has.

  Cost: a type in `templates/atelier.ts` and `app/lib/controls.ts`, a branch in
  `Tweaks.tsx` rendering it above the unscoped section — *which of these* precedes *how
  should this be* — a filter in the save and copy paths, and three checks in (15): every
  named scope exists and is a scope, no scope is claimed twice, `default` is a candidate.
  Filtering the saved file is safe: it is written and never read back, since the panel
  restores from localStorage and the URL.

  It answers *which candidate* and not *what rule*, so it closes half of the entry above.
  It implies **nothing** about where a design is in its life — see below.

- **"Settled" is a separate question, and it is open.** Four of the five designs in that
  study ended with their losers deleted, their tuning hard-coded, and a manifest of
  `defineControls({})` — the panel says there is nothing to tweak, which is the answer
  rather than a gap. The index cannot say so; you find out by opening one.

  Two markers suggest themselves and neither works alone:

  - **A saved file exists.** But *Copy JSON* is a legitimate handoff that writes nothing
    to disk. Every decision in that study was taken that way, and not one of them left
    a saved file.
  - **The manifest is empty.** But that means *nothing left to tune*, which a settled
    design has and so does a static specimen nobody ever put a knob on.

  Absence of `pick` is not a third signal: a page design being compared against another
  page design has no `pick` and is not settled in any sense — the comparison is simply
  happening one level up.

  So do not smuggle a lifecycle in as a side effect of something else. If the concept is
  worth having it should be designed on its own, and the first question is whether
  "settled" is a property of a *design* at all or of the *round* it sits in.

  **Do not automate the settle itself.** The mechanical half is deleting files; the half
  that matters is moving each loser's argument into the winner's `meta.why`, so the
  design still says what was rejected and why. That is judgement, and it is the only
  reason the record survives deletion.

### Found while choosing the chrome's own typeface

`2026-07/chrome-type` ran twice: `v1` put one face per design, `v2` put every typeface
decision on a knob. The second shape is the one that worked, and it turned up one thing
the manifest cannot say.

- **One name, several values — now (17), and built.** Picking a face should bring its numbers with it. A
  typeface is not a drop-in: Baskerville at 13px reads two steps smaller than Iowan at
  13px, a slab at 600 is a shout where an old-style face at 600 is emphasis, and a fixed
  pitch wants positive tracking where a book face wants negative. So `face` is one choice
  that implies a size, a weight and a tracking, and (6) lets it carry exactly one of them.
  In the bench that shows up as picking Rockwell and getting Xenon's numbers.

  The objection I expected does not exist: (1) made props the only contract, so there is
  no CSS-variable channel that has to flatten a record into `--face`. The shape is just:

  ```tsx
  face: {
    type: 'enum',
    options: {
      rockwell:          { family: "Rockwell, Georgia, serif", size: 34, weight: 400, tracking: -0.02 },
      'monaspace xenon': { family: "'Monaspace Xenon NF', monospace", size: 30, weight: 500, tracking: 0.01 },
    },
    default: 'rockwell',
  }
  ```

  State still records `"rockwell"`, which *strengthens* (7) rather than straining it — the
  handoff says the name and the numbers stay in the manifest where the agent wrote them,
  which is the same argument that put class strings there.

  Three costs were expected, and the first — the one that made this look expensive —
  turned out not to exist. See (17) for how each landed.

  1. **A record in state stops meaning one thing.** `Values` is
     `Primitive | Record<string, Primitive>` today, where the record means *scope*. After
     this it means scope **or** fat option, and every walk over state — `reconcile`,
     `propsOf`, the panel's `set` — currently tells them apart by shape. They would have
     to consult the manifest instead. That is a small change in exactly the code that is
     currently simple enough to hold in your head.
  2. **It collides with (6)'s `{ value, swatch }`.** Colour already has a two-field option
     with `value` designated. If any option may be a record, a colour option is ambiguous:
     is `value` the value, or a field called `value` in a bundle? Either keep colour's
     pair as the stated special case, or unify — the record passes through wholesale and
     `swatch` is a reserved key only the panel reads, which turns `colorSwatch()` from a
     branch into a lookup. Unifying is tidier and should be decided at the same time,
     because doing it later is a breaking change to every palette written in between.
  3. **(15) gains a check**: every option of a fat enum carries the same keys. An option
     missing `tracking` hands the design `undefined`, and the design *draws* — one face
     untracked, nothing announced. That is the failure class (15) exists for.

  **What it does not solve is nudging.** Fat values lock the bundle: once `rockwell` means
  34/400/−0.02, *yes but a point bigger* has nowhere to go — which is the question a bench
  exists to answer. That is a different feature.

- **Presets, which is the other reading and a bigger thing.** A control that *writes* its
  siblings when picked and then lets them be moved. It needs state the manifest has no
  room for — which knobs have been dirtied since the pick — a panel that can say
  *rockwell, modified*, and a decision about what the saved file means when it holds both
  the preset and values that no longer match it.

  | | the choice is | after picking |
  |---|---|---|
  | fat values | a bundle that travels together | nothing to adjust; the bundle *is* the decision |
  | presets | a starting point | every knob still live, and the pick remembers it was departed from |

  **Take fat values; leave presets.** Where a bundle is genuinely one decision — a face
  and its optical numbers, a density and the four spacings it implies — locking it is
  correct, and a design that needs to nudge afterwards can declare the override knob
  itself, which is one line and says out loud that it is an override. Presets buy
  convenience and pay for it in a state model, in a saved file that means two things at
  once, and in the panel's clearest rule — a knob shows its value — acquiring a second mode.

- **The answer for *this* instance was CSS, not a manifest feature.** The chrome's own
  typography never needed fat values: `font-size-adjust` normalises x-height across faces,
  so switching a face stops changing the apparent size and none of the numbers have to
  move. Fat values were built afterwards, for the general case, and the caution survives
  the build rather than being cancelled by it — the feature would have been built for a
  problem the browser already solves, and the mockup is where that surfaced. It is in
  SKILL.md as *check for a platform answer first*, next to the feature it argues against
  reaching for.

- **Settled, and one thing left open.** `saved/bench.json` is Rockwell for the chrome,
  Monaspace Neon for the labels and Verdana for the four reading places, at a 12px
  `--ui-size` with `font-size-adjust: 0.5`. It is in `app/chrome.css`. What is *not*
  decided is where the fonts come from: Rockwell ships with macOS and with Office,
  Monaspace ships with nothing, and only Verdana is everywhere — so on a machine without
  them the chrome is Georgia and SF Mono. The x-height normalisation keeps a fallback the
  same *size*, which is the only part of the problem CSS can solve. Bundling three
  families is a build decision — licences are fine (Monaspace is OFL, Rockwell is not
  redistributable) — and it is the reason this is written down rather than closed.

- **A fallback is silent, and the review loop cannot see it.** `SF Compact` sat in the
  candidate list looking fine and was rendering as `-apple-system`: Apple's system faces
  are not addressable by family name in Chromium. It was caught by rendering the same
  screen twice with different values and comparing the PNGs' hashes, which is a check the
  self-review step in SKILL.md does not describe and no amount of looking would have
  produced. The general form — *when a value can silently fail to apply, diff two renders
  rather than reading one* — belongs in the review step beside "read them, critique them
  honestly".

## What changed

| | |
|---|---|
| `templates/atelier.ts` | nested `Controls`/`Props`; five types; options as maps; the three presets deleted |
| `app/lib/controls.ts` | `cssVariables` gone; `sectionsOf` replaces `groupsOf`; `propsOf` resolves names to values |
| `app/lib/validate.ts` | new — the manifest checks and the scope/tag check (15) |
| `app/frame.tsx` | `applyVars` gone; props resolved through the options map; `error` + `unhandledrejection` (16) |
| `app/ui/DesignFrame.tsx`, `Thumb.tsx`, `Exploration.tsx` | quiet failure state away from focus (16); knob count reads through scopes |
| `app/ui/Tweaks.tsx` | scope headings; enum as segmented; colour options as swatches; one level of nesting in the value it edits |
| `app/main.tsx` | lint from the frames, named by design, to the console |
| `src/cli/shot.ts` | reads the lint off the page; `--set heading.size=32` reaches into a scope |
| `templates/design.tsx` | scoped example, `data-atelier`, units composed by the design, a fixture that breaks the row |
| `templates/SKILL.md` | the 2×2, the layer rule, copy-vs-import, scoping, the Tailwind fork, specimen sheets, fixtures |
| `README.md` | the design format section |

**`.atelier/` was left alone**, and that is where the 12 old designs stay:
`.atelier/CLAUDE.md` says not to refactor old explorations to match the app, because once
the tool moves on the mockup is the only record of what things looked like when the
decision was made. (16) is what makes that affordable — on the grid they read as
*"Foundry · not rendering"* in the chrome's own voice, and the gallery still looks like a
gallery. `2026-07/manifest-check` is the worked example in the new contract: `v1` open
space, `v2` closed.

### And then (17), the fat option

| | |
|---|---|
| `templates/atelier.ts` | `Bundle`; `EnumOption`; `ValueOf` reads an enum's props type off its own options |
| `app/lib/controls.ts` | `resolve` branches on the control type, so a record means a bundle or a swatch and never has to be guessed at; `Values` untouched, and the comment says why |
| `app/lib/validate.ts` | `checkBundles` — same keys, primitives only, no mixing, not empty; `checkSwatches` now names a missing `value` or `swatch` rather than reporting an undrawable colour |
| `app/ui/Field.tsx` | the colour readout reads `control.options`, since `optionsOf` answers for both types and cannot promise the pair |
| `templates/SKILL.md` | *One name, several values*: when to reach for it, the two rules, and check for a platform answer first |

Nothing in the panel changed, which is the shape of the feature: a bundle is invisible
there. `2026-07/manifest-check/v3` is the worked example — one click moves four values,
and `localStorage` holds `"face": "rockwell"`.

### And then (18), the pick and the furniture

| | |
|---|---|
| `app/lib/furniture.tsx` | new — `Sheet`, `Row`, `Case`, `Bench`. Inline styles; theme through a variable block injected once |
| `src/lib/paths.ts`, `src/vite/plugin.ts` | `atelier/furniture` resolved the way `atelier/inject` is, and deliberately *not* added to `shouldShim`'s exclusions, so a round can design the furniture |
| `templates/atelier.ts` | `PickControl`; `ValueOf` reads a pick's props type off its option *names*, where an enum reads its values; `export * from 'atelier/furniture'` |
| `app/lib/controls.ts` | `'pick'` in `CONTROL_TYPES`; `defaultValue` answers for it without going through `optionsOf`, whose options are values and a pick's are scopes; `pickOf`, `forPick` |
| `app/lib/validate.ts` | `checkPick` — one per manifest, at the root, candidates that exist, no scope claimed twice, `default` is a candidate |
| `app/ui/Field.tsx` | a pick wears the enum's control, because at that level both are a short list of names |
| `app/ui/Tweaks.tsx` | the pick lifted out of the unscoped section and put above all of them, uncollapsible; `forPick` on save and Copy JSON and **not** on the link |
| `src/cli/shot.ts` | `ensureInit`, which `dev` and `new` already did and this did not — see below |

`resolve` needed no branch, which is the shape of *this* feature: a pick's state is the
name, and the name is what the design receives, so it falls through with everything else
that has nothing to resolve against.

`2026-07/manifest-check/v4` is the worked example, and it is two designs rather than one
because (19) is the finding: `benched` is a comparison and `specimen` is a specimen, and
the point is that they are not the same shape.

**`atelier shot` was refreshing nothing.** `dev` and `new` both call `ensureInit`, which
rewrites the generated `.atelier/atelier.ts` when the package has moved on; `shot` starts
its own server and imports designs itself, and did not. Adding an export to the helper
therefore worked in the gallery and failed under the review loop, as *`does not provide an
export named 'Bench'`* — which reads like the design's mistake. Found in the first minute
of using the furniture, and it had been true of every contract change before this one.

How they actually fail, which is not uniform:

| | |
|---|---|
| `runs-list` a·b·c | import fails — `palette` is no longer exported |
| the eight `scaffold-chrome*` designs | render throws — a `select` reads as a scope, so its value arrives as `{}` and the design indexes a lookup with it |
| `chrome-menus` | **still renders**, degraded: same `{}` values, plus every `var(--…)` now resolving to nothing |

The third row is the one worth keeping in view. A contract change that leaves a design
*drawing* is more dangerous than one that stops it, because nothing announces it — which
is why the manifest checks (15) report `"select" is not a control type` whether or not
anything crashed.

## What using it turned up

`2026-07/tweak-inputs` is the first study written entirely against this contract — the
panel's own five control types, each explored as three candidates on one sheet, then
settled. Four of the five are decided; `colour` is still open. What it confirmed:

| | |
|---|---|
| (15) both directions | earned its keep in the direction that seemed least likely. Locking the shared knobs deleted the `label`/`field`/`value` scopes, and the check immediately failed all five sheets on tags that had outlived them |
| (12) states rendered | held for four of five. `colour` is the exception the decision allows: the question there is what happens when you reach for the control, so the sheet is clickable |
| (5) options-present | the whole open/closed distinction, expressed once, still reads correctly — settling the palette turned free `color` pickers into named options and then into constants, with nothing else to change |
| (11) hand-written tags | the cost is real and the check is what makes it survivable. Every scope removed left a tag behind, and the tag was found the same minute |

The one thing it argues against is a habit rather than a decision: **several candidates in
one design** makes the manifest a union, the panel a catalogue, and the saved JSON a
document you have to read past. See the three entries under Open.
