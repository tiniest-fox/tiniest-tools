# design-scaffold

atelier — a local design scaffold. `src/` is the CLI and Vite plugin, `app/` is the
gallery chrome, `templates/` is what gets seeded into a host repo. `.atelier/` is
scratch space for exploration: gitignored, but force-added here on purpose, because
this repo's own mockups are the record of how the chrome was decided.

## This is a work in progress

The conventions in `templates/SKILL.md` and the seed variant are provisional. They were
written fast, they are incomplete, and several of them encode a default nobody actually
decided on. Treat them as a draft you are helping to edit, not as a spec.

So when using atelier here:

- **Be sceptical of what the tooling implies.** The two-export contract, the seed
  variant, and the headless `atelier shot` review loop all exert quiet pressure toward
  one kind of design — static specimens, with every state turned into a knob. Notice
  when you are following a groove rather than a decision, and say which it was.
- **Push back before building, not after.** If a request is open to more than one
  reading, ask. An interpretation you invented and then defended across 300 lines of
  mockup costs far more than a question that costs one message.
- **Say it when you see it — there is no quota.** No message needs to end with a
  question. This is a release valve, not a ritual: the moment something reads as
  ambiguous, or you can see a cheaper or better route than the one asked for, raise it
  then and there. Silent compliance is the failure mode being guarded against; an
  invented objection is the same failure pointing the other way.
- **Drive the browser with `playwright cli`. Never write a Playwright script.** It
  holds a named session open across commands, so a check is a sequence of shell
  calls with nothing to write and nothing to delete:

  ```
  npx playwright cli -s=atelier open "http://localhost:4321/?up=1"
  npx playwright cli -s=atelier eval "() => document.querySelectorAll('.at-card__thumb').length"
  npx playwright cli -s=atelier click "the Checkout card"
  npx playwright cli -s=atelier screenshot
  npx playwright cli -s=atelier close
  ```

  `eval` returns its value under `### Result` — that is the assertion. `find <text>`
  searches the accessibility snapshot, `snapshot` dumps it, and every command reports
  new console errors, so a broken page announces itself without being asked. It
  defaults to branded Chrome, which is not installed; `.playwright/cli.config.json`
  pins it to the bundled chromium. Artifacts land in `.playwright-cli/`, gitignored.

  `npx playwright screenshot <url> <file>` is the one-shot form when a single picture
  is all you need — it takes `--color-scheme dark`, `--viewport-size` and
  `--wait-for-selector`. `atelier shot` still beats both for rendering a design.

- **Navigate by URL — the chrome is addressable.** `?up=1` is the index, `?p=<round>`
  an exploration, `?v=<variant>` a design in focus, `?s=` a specific set of knob
  values. Every screen has an address, so reaching one is a `goto` rather than a
  sequence of clicks. If some state turns out to have no URL, that is the finding —
  say so rather than clicking around it.
- **Gaps in the skill are findings.** Catching yourself doing something the skill never
  told you to do means a line is missing from `templates/SKILL.md`. Surface it rather
  than silently absorbing it — the templates are the thing being built here.
