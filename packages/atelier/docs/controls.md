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
   `variant="outline"`, so it serves one of the four cells and every other design reads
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
   `pad`, `radius`, `text`. Designing the modal → the button is `variant="outline"` and its
   padding is a different project.

3. **Copy the subject, import its neighbours.** Never recreate from memory — you copy the
   thing you are changing precisely because you need to reach inside it. Follows from (2)
   and means closed-space projects are aliased into the host repo by default, not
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
   tell: a project needing `accent` narrowed to five brand tokens is not overriding a
   preset, it is writing a different manifest. They become snippets in SKILL.md that get
   copied and edited. The harness ships types; taste comes from the codebase.

10. **Tailwind's division of labour forks by space.** Open: values through props, inline
    styles. Closed: class names through props — and the strings must be literal, because
    the JIT cannot see a class built at runtime. Inline styles in a closed project are the
    smell that someone is inventing a value the system does not have. The rule almost
    written into SKILL.md — *Tailwind for structure, inline styles for anything a knob
    drives* — is only correct in an open space.

11. **`data-atelier="<scope>"`, hand-written and required.** Automatic tagging cannot work:
    a scope is never spread onto an element (`bg="brand"` is not a button attribute), so
    the hook would fire almost nowhere. One attribute on the element you would click.
    **Scoping is the opt-in, not tagging** — declaring a scope asserts there is a thing on
    screen, so it must be named there, and click-to-edit works by construction rather than
    sometimes. Not an id: a scope appearing in four cells of a specimen grid tags all four.

12. **States are rendered, not knobbed.** A component variant is a specimen sheet — every
    state visible at once. Storybook varies the states of one design; atelier varies
    designs, and making state a knob costs the side-by-side, which is the only thing
    atelier has. A variant *may* hold state when the design question is behavioural.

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
    fires for an error a boundary handled, so `atelier shot` photographed eight variants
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

16. **A failing variant fails quietly, and only in its own frame.** Three layers already
    hold: the chrome imports each variant lazily and catches (`main.tsx:106`), the frame
    catches render errors (`Boundary`) and import errors (`failure`), and an iframe has no
    route to the parent's JS context. Two gaps to close:

    - **Post-mount errors are uncaught** — error boundaries do not see event handlers,
      effects or timers, so a variant that throws on click dies silently. Add
      `window.onerror` / `unhandledrejection` in the frame, reported over the existing
      `atelier:error` channel. Newly relevant: this barely mattered while variants were
      static specimens, and (12) allows them to hold state.
    - **The error UI predates the index.** A red stack trace on `#fef2f2` is right in
      focus, where you are debugging; among nine cards it reads as *atelier* being broken
      rather than one design being mid-edit. Keep the stack in focus, show the variant's
      name and "not rendering" in the card's own styling on the index. `VariantFrame`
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
things about the harness on the way. All three come from the same root: a variant that
holds several *candidates* has a manifest that is the union of several designs.

- **Saved state cannot carry a rule.** `saved/*.json` records knob values. Every decision
  taken in that project was structural and therefore unrecordable: *list to four then
  dropdown*, *flush with a hanging handle*, *grow rather than scroll*, *centre the switch
  against the label*. Each one had to arrive as a sentence alongside the JSON. (7) says
  the saved file is the artifact you implement from; four times out of four it was not
  sufficient on its own. This is the gap worth closing, and it is not the one that is
  most obvious from the outside.

- **`pick` — a convention, not a feature.** The visible symptom is that pasted state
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
  handle against the label"* — which is the shape every settle in that project took.

  **Two scales of choice, and only one of them needs this.**

  | | unit of choice | how the winner is recorded |
  |---|---|---|
  | between variants — two page designs | the variant | already works: you save the one you want |
  | within a variant — treatments of one control | a scope group | needs `pick` |

  So `pick` is not "for when the options are small". It is for when **the unit of choice
  is smaller than a variant** — when the candidates share one file and therefore one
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
  project ended with their losers deleted, their tuning hard-coded, and a manifest of
  `defineControls({})` — the panel says there is nothing to tweak, which is the answer
  rather than a gap. The index cannot say so; you find out by opening one.

  Two markers suggest themselves and neither works alone:

  - **A saved file exists.** But *Copy JSON* is a legitimate handoff that writes nothing
    to disk. Every decision in that project was taken that way, and not one of them left
    a saved file.
  - **The manifest is empty.** But that means *nothing left to tune*, which a settled
    design has and so does a static specimen nobody ever put a knob on.

  Absence of `pick` is not a third signal: a page design being compared against another
  page design has no `pick` and is not settled in any sense — the comparison is simply
  happening one level up.

  So do not smuggle a lifecycle in as a side effect of something else. If the concept is
  worth having it should be designed on its own, and the first question is whether
  "settled" is a property of a *variant* at all or of the *round* it sits in.

  **Do not automate the settle itself.** The mechanical half is deleting files; the half
  that matters is moving each loser's argument into the winner's `meta.why`, so the
  design still says what was rejected and why. That is judgement, and it is the only
  reason the record survives deletion.

### Found while choosing the chrome's own typeface

`2026-07/chrome-type` ran twice: `v1` put one face per variant, `v2` put every typeface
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
| `app/ui/VariantFrame.tsx`, `Thumb.tsx`, `Exploration.tsx` | quiet failure state away from focus (16); knob count reads through scopes |
| `app/ui/Tweaks.tsx` | scope headings; enum as segmented; colour options as swatches; one level of nesting in the value it edits |
| `app/main.tsx` | lint from the frames, named by design, to the console |
| `src/cli/shot.ts` | reads the lint off the page; `--set heading.size=32` reaches into a scope |
| `templates/variant.tsx` | scoped example, `data-atelier`, units composed by the design, a fixture that breaks the row |
| `templates/SKILL.md` | the 2×2, the layer rule, copy-vs-import, scoping, the Tailwind fork, specimen sheets, fixtures |
| `README.md` | the variant format section |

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

`2026-07/tweak-inputs` is the first project written entirely against this contract — the
panel's own five control types, each explored as three candidates on one sheet, then
settled. Four of the five are decided; `colour` is still open. What it confirmed:

| | |
|---|---|
| (15) both directions | earned its keep in the direction that seemed least likely. Locking the shared knobs deleted the `label`/`field`/`value` scopes, and the check immediately failed all five sheets on tags that had outlived them |
| (12) states rendered | held for four of five. `colour` is the exception the decision allows: the question there is what happens when you reach for the control, so the sheet is clickable |
| (5) options-present | the whole open/closed distinction, expressed once, still reads correctly — settling the palette turned free `color` pickers into named options and then into constants, with nothing else to change |
| (11) hand-written tags | the cost is real and the check is what makes it survivable. Every scope removed left a tag behind, and the tag was found the same minute |

The one thing it argues against is a habit rather than a decision: **several candidates in
one variant** makes the manifest a union, the panel a catalogue, and the saved JSON a
document you have to read past. See the three entries under Open.
