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
| `src/cli/shot.js` | reads the lint off the page; `--set heading.size=32` reaches into a scope |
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
