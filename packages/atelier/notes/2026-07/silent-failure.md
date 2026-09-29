# A design that keeps drawing is more dangerous than one that crashes

*July 2026 — built.* The argument this repo returns to more than any other, and the one
`CLAUDE.md` points at when it says to read the pictures. A crash announces itself; a
contract change that leaves a design rendering *slightly wrong* announces nothing, and
every check here exists because of that asymmetry.

`notes/2026-08/reading-a-render.md` is the later attempt at the mechanical half of it.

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

