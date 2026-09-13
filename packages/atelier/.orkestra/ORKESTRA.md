# Working in atelier

Project guidance injected into every step. This is policy — the equivalent of a
CLAUDE.md for agents working under Orkestra. Orkestra's own framing of a turn is
its business, not this file's.

## What this repository is

atelier: a local design harness, published as `@tiniestfox/atelier`. `src/` is the
CLI and the Vite plugin, `app/` is the gallery chrome, `templates/` is what gets
seeded into a host repo, and `bin/atelier.ts` is the entry point a checkout runs
directly. Everything is TypeScript and Node runs it as TypeScript, so there is
nothing to build to work here.

`CLAUDE.md` is the entry point and is kept current — read it before anything else.
The vocabulary is settled and written down once, in `docs/terms.md` — **study →
round → design → specimen**, and *widget* is a scale rather than a synonym for
*specimen*. Read it before naming anything new. A **proof** sits beside that
hierarchy rather than in it: one throwaway file looking at a component the source
tree already has.

The operative rules live in `templates/skill/` — **a rule with no home is a rule
whose skill is missing, not a document waiting to be written.**

## Non-negotiables

- **`pnpm verify` must pass, and be silent.** It runs fmt:check → check → lint →
  knip → build. **There is no test suite here to fall back on**, which is what makes
  the silence the whole of the guarantee. A change is not finished until it passes;
  do not report success without running it.

- **Run `pnpm check:examples` after changing `templates/atelier.ts`, what a design
  exports, or anything in `app/` the designs touch.** `verify` is static analysis and
  proves nothing about whether the shipped examples still render. **Look at what came
  back rather than at whether the command finished** — a broken import is loud, but
  the failure this exists to catch is not. `notes/2026-07/silent-failure.md` records a
  design that kept rendering, degraded, after a contract change. Read the pictures.
  No shipped example renders a `RemoteComponent`, because `check:examples` has no host
  server to ask. So a change to that component, to the dev server's forward to the
  host, or to what `export` captures is checked against a stand-in host server reached
  through a `port` command, and an export of it is opened with both servers stopped.

- **No check draws the chrome.** A `check:examples` shot is of a design alone, so the
  header is in none of them, and nothing static runs an export. A change to a gallery
  control, the Export cell included, is proved by driving the live gallery and doing
  the thing — for that cell, exporting from it. A running `atelier dev` picks up an
  `app/` change on reload but not a new route under `src/vite/`, so restart it before
  believing a route is missing.

- **Never weaken a lint rule to make code pass.** Both configs are commented with the
  reasoning behind every rule that differs between `src/` and `app/`, and several
  encode a boundary rather than a preference. If one stops you, read the message it
  prints. If it seems wrong, say so in your output — do not edit the config.

- **`.claude/skills/atelier/` and `.claude/skills/atelier-proof/` are generated and
  are not ours to edit.** The CLI rewrites both from `templates/skill/` on the next
  command anyone runs, so an edit there is lost silently. A rule that belongs to the
  shipped skill goes in `templates/skill/`. `HOUSE.md` is the exception the CLI
  never overwrites.

- **A file under `.atelier/proof/` is this trak's evidence — never delete one.** It
  is read again by the step that opens the pull request, and that holds for a proof
  another step left as much as for your own. `atelier` says the opposite, in the
  `rm -rf .atelier/proof` it prints and in the `.atelier/proof/CLAUDE.md` it
  generates and auto-loads; this overrides both until the pull request is open.

- **Drive the browser with `playwright-cli`. Never write a Playwright script.** The
  skill is installed and documents the whole command set. `.playwright/cli.config.json`
  pins the bundled chromium, because branded Chrome is not installed here. Artifacts
  it names itself land in a gitignored `.playwright-cli/`; **the ones you name do
  not** — `--filename` resolves against the working directory, so pass an absolute
  path under `.playwright-cli/` whenever you name a file.

- **A trak works on its own branch, and `CLAUDE.md`'s "work on `main`" is about hand
  edits.** Orkestra cuts a branch and a worktree per trak; there is no way to run one
  on `main`. A plan that changes a tracked file ends in a pull request against
  `tiniest-fox/atelier`. Nothing here needs force-adding, and `git add -f` under
  `.atelier/` means you are overriding an exclusion that was put there on purpose —
  say why.

## How we like a document to read

Orkestra's own contract says how to write one. These are the two rules on top of
it, and they are both about the numbers a section description carries.

- **A width is a cap; a count is an expectation.** *Under forty words* is what
  you write under, and nothing asks you to reach it. *Three rows is the
  expectation* is the number a section of that kind usually runs to, not a
  quota — one row is a finished section, and going over costs the line above the
  table saying why.
- **Get under it by cutting whole points, never by compressing prose.** Delete a
  sentence rather than telegraphing it — a row squeezed under forty words by
  dropping the articles and stacking the nouns is shorter and harder to read.
  Where the point has to stay, relocate it: a fenced block below the table, a
  `###` of its own, the section that carries the detail. Where it fits nowhere,
  exceed the cap and say in a line that you did.

**Then cut it, before you file it.** One pass back over the finished artifact,
putting every sentence, clause and example to four questions. A no on any one is a
cut rather than a rewrite, and this pass is expected to remove whole paragraphs.

| Ask | Cut when |
|---|---|
| Does the reader already know this? | it is the request, your instruction, or the step before yours, said back to them |
| Would removing this phrase change what anyone does? | it is emphasis, a stake-raiser, or the point made a second time |
| Does this example clarify, or fill a slot? | it is invented. One taken from what you actually ran or read earns its place |
| Is it already in the diff, or in a document this reader is handed? | that copy is the true one; yours is the one that will go stale |

Short is not a standard you draft to; it is what is left.

## This is a work in progress

The conventions in `templates/skill/` and the seed design are provisional. They
were written fast, they are incomplete, and several encode a default nobody
actually decided on. Treat them as a draft you are helping to edit, not a spec.

- **Be sceptical of what the tooling implies.** What a design exports, the seed
  design, and the headless `atelier shot` review loop all exert quiet pressure
  toward one kind of design — static specimens, with every state turned into a
  knob. Notice when you are following a groove rather than a decision, and say
  which it was.
- **Gaps in the skill are findings.** Catching yourself doing something the skill
  never told you to do means a line is missing from `templates/skill/`. Surface it
  rather than silently absorbing it — the templates are the thing being built here.
- **Ask `atelier read` before you reach for a picture.** It reports what is
  actually on screen — computed colour against the backdrop actually painted
  behind it, real geometry, what is clipped or covered — as text, for a fraction of
  what an image costs. A screenshot is the right instrument for a question about
  composition and the wrong one for any question with a determinate answer.
- **Navigate by URL — the chrome is addressable.** A bare URL is the library,
  `?p=<round>` a round's grid, `?d=<design>` a design in focus, `?s=` a specific
  set of knob values. If some state turns out to have no URL, that is the finding.

## Habits that fit this codebase

- **Kept-true prose does not tally and does not narrate an implementation.** A
  count is fine when the number *is* the decision — four levels in the hierarchy,
  one `.tsx` per design — because moving the number means changing the design. A
  count of things that accumulate on their own is not. Write what a command is
  *for* and what it guarantees; leave out the ordered steps it currently runs and
  the string it prints, because those are what a refactor is free to change.
- **A dated note under `notes/YYYY-MM/` is never edited after it is written.** That
  is what makes it a snapshot rather than a document with an upkeep debt. Supersede
  one by writing a new dated file that says what it replaces.
- **Kept-true prose may cite a dated note, never `TODO.md` or `IDEAS.md`.** A queue
  entry is deleted the day its work lands, which is the day the sentence citing it
  goes false. Every `TODO.md` entry names its trigger; an entry leaves by being
  done, never by being annotated.
- Read the neighbouring file before adding one.
- Prefer deleting an abstraction to adding a flag to it.
- When a document records a decision that your change contradicts, update the
  document in the same change. What the work establishes for *everything built
  after* it is a different job and a later step's — do not half-write it here.
- Comments explain *why*, especially why an obvious-looking simplification is
  wrong.
