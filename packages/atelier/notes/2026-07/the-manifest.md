# The control manifest, and what it declined to be

*July 2026 — built.* Why the manifest is shaped the way it is: props as the only contract,
five types, options as maps, and the fat enum. The operative rules live in
`templates/skill/references/controls.md`; this is the reasoning behind them and the
alternatives that were rejected.

Numbered as they were in the original decision log, so `(1)`, `(17)` and the rest keep
meaning what they meant. Paths were true in July and some have since moved — that is what a
frozen note is, and the code is the answer to what exists now.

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


8. **No prop inference.** Inference returns `onClick`, `id`, `children`, `aria-*`, then
   needs a filter to get back to "worth investigating" — and that filter is the design
   judgement. The agent runs in the codebase; it reads the union type and picks three. If
   it is trusted to write components there it is trusted to read them.


9. **The presets stop being functions.** `withDefaults` overriding only `default` is the
   tell: a study needing `accent` narrowed to five brand tokens is not overriding a
   preset, it is writing a different manifest. They become snippets in SKILL.md that get
   copied and edited. The harness ships types; taste comes from the codebase.


14. **Previewability test.** A type can preview iff its preview is data the chrome can
    render with no host-repo access. Colour is a hex — free. Order is a position — free.
    An icon is markup, so `icons` would put design-authored markup in the chrome's own
    DOM, the one place not sandboxed. Use `enum` for icons; `arrow-right` reads fine.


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
