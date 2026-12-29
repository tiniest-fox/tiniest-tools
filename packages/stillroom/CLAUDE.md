# CLAUDE.md

The workspace's `CLAUDE.md` holds what is true everywhere — style, docs and notes, git,
working here. This file is what is particular to stillroom.

`README.md` says what stillroom is. The skill (`templates/skill/SKILL.md`) is the format and
the rules an agent works by; it is the format's only description, so a change to the format
changes the skill with it.

## Before you finish

**`pnpm verify` must pass with zero warnings.** It is `fmt:check → check → lint → knip →
build → test`. `build` bundles the page into `dist/page/`, which the server tests serve.

## The code

Node runs `bin/stillroom.ts` and everything under `src/` directly, stripping the types, so
relative imports end in `.ts`. `tsconfig.build.json` emits `dist/` for the published
package only. `scripts/bundle-page.ts` (`pnpm bundle`, and part of `pnpm build`) bundles
the page's script and stylesheet into `dist/page/`, with the typefaces inlined; `open`
serves them from there, so a checkout runs `pnpm bundle` before its first `open`.

| directory | what it holds | imports |
|---|---|---|
| `src/cli/` | one file per command; the only place that prints | everything below |
| `src/experiment/` | the format (`format.ts`: file names and strict schemas; `cards.ts`: an overview's and Results' cards), what the page is sent (`model.ts`, values only, because the page imports it), the loader that reads a folder into it with every problem found, `as-of` and what overtakes the agent's text, the take's own files in reading order with what `files.yaml` says about each, `check`, the `take` scaffold, `pipeline.yaml`'s reader, a call step's request file and its response cache, what an experiment remembers about being archived (`leftout.ts`), and the runner with its steps and content hashes | `exhibit/` |
| `src/exhibit/` | the files of a take's `exhibits/` and `inputs/`, the RFC 4180 CSV parser, the one-file cache of parsed rows and each column's profile beside it, gold sets in a cache of their own, lenses and gold filters applied over every row, and precision, recall and F1 against a gold set | `experiment/model.ts` |
| `src/archive/` | whole experiments as dated records on the kit's archive: what a record holds and may leave out, the config that names the place, the agreement a remote or bucket waits for, and restoring or fetching one | `experiment/`, `exhibit/`, `page/stages.ts` for a record's strip, the kit's `archive/` |
| `src/serve/` | the server `open` runs, for one experiment or for every one under an index: the page and its read-only routes, among them what the page cannot work out from rows it holds a batch at a time — a file as lines of syntax, the colour of the code fences in prose, what changed since another take, a run's output cut into its steps, and an Overview's or Results' cards with their numbers, which `check` reports on too; and what the archive holds, with a past copy of any record served by the same routes under `/~archive/` | `experiment/`, `exhibit/`, `archive/` |
| `src/page/` | the page: Board (with Results), Bench and Glossary under one header, the index of every experiment (`index.tsx`, with the archived ones from `archive.tsx`), the line over a past copy (`past.tsx`), the Bench's take tabs (Overview, Exhibits, Method, Log, Notes), the cards Overview and Results share (`cards.tsx`, with a flow card's map in `flow.tsx` and its geometry and lighting in `flowmap.ts`, on the kit's flow base), the pieces all three draw with (`parts.tsx`: profile pictures, the data grid, a run's step segment, a call step's blocks), a file read by its ranges' pseudo (`pseudo.tsx`), term marks and prose with its fences coloured; `config.ts` is stillroom's `ToolConfig` and `tokens.css` is generated from it (`pnpm tokens`); checked by `tsconfig.page.json`, while lint reads its `.tsx` without `noUncheckedIndexedAccess` or ES2023, so a record is read through `entryOf` and a sort lives in `lookups.ts` | `experiment/model.ts`, the kit's `ui/` and `flow/` |
| `src/lib/` | the package's own paths | the kit |
| `templates/skill/` | what `stillroom init` writes | copied as text |

**A command imports the library, never the reverse.** Lint enforces it.

**The server only reads.** Every route is a GET, and a test holds the experiment folder
unchanged across all of them. The page is read-only for the person; a route that wrote
would be a second way to change the experiment that is not the agent. The one thing serving
writes is a fetched record, in a hidden cache beside the experiments and never among them.

**Nothing leaves this machine before a person agrees to that experiment going to that place.**
The store itself refuses, so a new command that stores cannot skip the question. What they agree
to is what `stillroom archive` shows them, so a field added to the manifest is announced there too;
a test compares the two.

**An archived record is permanent.** What `src/archive/record.ts` writes may gain a field and never
change one, and a reader copes with records from before the field.

**A left-out file is followed only as far as stillroom looks.** `.archive.json` keeps its path and
the hash of what it held, and `rememberLeftOut` gives any other file holding the same a path of its
own there, before an edit hides it. So a command that copies, moves or rewrites an experiment's
files calls it before and after. A file stillroom comes to read by name joins those that cannot be
left out (`src/archive/contents.ts`), and whatever draws a file that can be says when it was left
out, never that it is missing.

**The page draws only what was filed.** Lenses are declarative and applied on the server;
nothing an agent writes is ever run by the page.

**The design is the review round's**, the Bench's is the bench-directions round's with its
stages as the phase-rail round's tabs, its takes as the takes round's cards, and its take tabs
are the Exhibits, Inputs, Method and Log rounds'. Overview and Results are the overview
round's. A flow card's map is the flow-map round's, in rows that wrap as the flow-wrap round
settled. The header as a row of tabs, and every Bench tab row nested in the one above it, is
the tab-nesting round's. A stage's folder name as a tag on its Bench tab, tab tip, Board row
and findings card is the stage-name round's. The index of every experiment, a row of name,
title and a strip of its stages, is the index round's. Tabs,
chips, the caption, tooltips, the code view and field, pill and tag are the kit's controls
(`ui/controls.css`), placed by their custom properties and never restyled.
A colour or face comes from the kit through `config.ts`; `page.css` reads `--tf-*` and
writes none out. Change the config and run `pnpm tokens`; a test fails until you do.
