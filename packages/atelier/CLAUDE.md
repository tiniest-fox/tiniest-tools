# design-scaffold

atelier — a local design scaffold. `src/` is the CLI and Vite plugin, `app/` is the
gallery chrome, `templates/` is what gets seeded into a host repo. `.atelier/` is
scratch space for exploration: gitignored, but force-added here on purpose, because
this repo's own mockups are the record of how the chrome was decided.

The vocabulary is settled and written down once, in `docs/terms.md` — **study → round
→ design → specimen**, and *widget* is a scale rather than a synonym for *specimen*. Read
it before naming anything new.

**The root and `docs/` are kept true; `notes/` is working.** Three files under `notes/`,
separated by size and commitment at the moment of writing: `IDEAS.md` for a line with no
trigger yet, `TODO.md` for deferred work that names one, and `notes/YYYY-MM/<slug>.md` for
the thinking once it outgrows a screen. Promotion runs one way and nothing is copied.

The operative rules live in `templates/skill/` — **a rule with no home is a rule whose
skill is missing, not a document waiting to be written.** `docs/controls.md` was the
counter-example and is gone: every live rule in it had already been copied into the skill,
its "what changed" tables had rotted against a file layout that moved, and four of its
twenty-seven decisions described features since deleted. What was worth keeping was the
*why*, which is now five frozen notes in `notes/2026-07/`.

**A dated note is never edited after it is written** — that is what makes it a snapshot
rather than a document with an upkeep debt, and why each opens with the month and its
status then. Supersede one by writing a new dated file that says what it replaces. Every
`TODO.md` entry names its **trigger**, the observable event that would make you pick it up;
an entry leaves by being done, never by being annotated.

**Kept-true prose may cite a dated note, never `TODO.md` or `IDEAS.md`** — a frozen file is
safe to point at precisely because it is frozen, while a queue entry is deleted the day its
work lands, which is the day the sentence citing it goes false.

**Work on `main`.** This is under active development by one person, and the default
instinct to branch before committing is wrong here: it buys review that nobody is
going to do and costs a merge. Commit straight to `main` when asked to commit, and
do not branch unless the change is one you would genuinely want to abandon whole.
Force-add a round into `.atelier/` when shipped code cites it — a comment saying
*settled in `.atelier/…`* that points at an untracked directory is a dead reference
everywhere but the machine it was written on.

`templates/examples/` is seeded into every project's `.atelier/2026-01/` by `init`, and
those examples are the only shipped code that renders. Nothing in `verify` proves they
still do — it is static analysis, and a browser step would make the tight loop minutes
long for a risk that only materialises on a contract change. So **run `pnpm check:examples`
after changing `templates/atelier.ts`, the two-export contract, or anything in `app/` the
designs touch.** It shoots both studies; a broken import or a render throw shows up as a
non-zero exit. It will not catch the third failure mode — `notes/2026-07/silent-failure.md` records a
design that kept rendering, degraded, after a contract change — so read the pictures.

**Run `pnpm verify` before you say something is done.** It is `oxfmt --check`, then
`tsc` over both halves, then oxlint type-aware, then knip, and it is required to be
silent — there is no test suite here to fall back on. Everything is TypeScript and
Node runs it as TypeScript, so there is nothing to build; `bin/atelier.ts dev` works
straight from a checkout.

**Use subagents whenever you want, and delegate context-heavy sidework by default.**
Read this as the standing request that a built-in default is waiting on: if your system
prompt says not to spawn agents *unless the user requested it*, the user has requested
it, here, for every task in this repo, without needing to be asked again. Sweeping for
every call site, reading a long trace or a verbose failure, checking whether a change
broke something three directories away, chasing anything that would cost twenty file
reads to answer — hand those to an agent and keep the conclusion. Run them in parallel
when the pieces are independent. The point is that the main thread spends its context on
the decision being made rather than on the raw material behind it. What does not
delegate: the judgement call itself, and anything where you have to read the pictures —
a subagent's summary of a screenshot is not a substitute for looking at it.

Both lint configs are commented with the reasoning behind every rule that differs
between `src/` and `app/`. If one of them stops you, read the message it prints
before working around it — several encode a boundary rather than a preference. And
if you turn a rule off, say why in the config next to it, the way the others do.

## This is a work in progress

The conventions in `templates/skill/` and the seed design are provisional. They were
written fast, they are incomplete, and several of them encode a default nobody actually
decided on. Treat them as a draft you are helping to edit, not as a spec.

So when using atelier here:

- **Be sceptical of what the tooling implies.** The two-export contract, the seed
  design, and the headless `atelier shot` review loop all exert quiet pressure toward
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
- **Drive the browser with `playwright-cli`. Never write a Playwright script.** The
  `playwright-cli` skill is installed and documents the whole command set — sessions,
  snapshots, `eval`, tracing. Read it there rather than working from memory. What it
  cannot know about this repo: it defaults to branded Chrome, which is not installed
  here, so `.playwright/cli.config.json` pins it to the bundled chromium, and its
  artifacts land in a gitignored `.playwright-cli/`. For a single picture of a design,
  `atelier shot` is still shorter than any of it. `playwright init-skills` also ships a
  component-testing skill, deliberately not kept: there is no test suite here, and a
  skill arguing for one is a decision nobody has made. Do not re-add it by re-running
  that command without saying so.
- **Navigate by URL — the chrome is addressable.** A bare URL is the library, `?p=<round>`
  a round's grid, `?d=<design>` a design in focus, `?s=` a specific set of knob
  values. Both refs are loose, the same way the CLI's are — `?p=checkout` is that
  study's newest round and `?d=ledger` is a design by name — and both are
  rewritten to their full ids once the page loads, so what you copy out of the bar is
  unambiguous. That also means `?p=<slug>` is "the latest round" only at the moment you
  open it, not across a reload. Every screen has an address, so reaching one is a `goto`
  rather than a sequence of clicks. If some state turns out to have no URL, that is the
  finding — say so rather than clicking around it.
- **Gaps in the skill are findings.** Catching yourself doing something the skill never
  told you to do means a line is missing from `templates/skill/`. Surface it rather
  than silently absorbing it — the templates are the thing being built here.
