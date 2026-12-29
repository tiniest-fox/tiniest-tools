# CLAUDE.md

A pnpm workspace of small tools for agentic workflows. Each tool is a package under
`packages/`, with its own `CLAUDE.md` saying how to work in it — read that before
changing anything inside a package, and follow it. This file is what holds everywhere.

| package | what it is |
|---|---|
| `packages/kit` | what every tool shares: its command line and help, argv, errors, the plain-object guard, data URLs, package root, skill install, the launcher each tool's `scripts/install.sh` puts on PATH, browser launch, a local server's port (`listen`), publishing a page to R2 and sealing it behind a password, a private R2 store nobody reads without a Cloudflare login (`publish/private-store`), an archive of records that never change, on hidden git refs or in that store, with which repository a push really reaches, copying between places and packing (`archive/`, what a record holds the tool's), the favicon every page head embeds (`ui/favicon`), a glossary's term matcher, files as a tree by directory (`file-tree`), the scanner that finds figure fences in markdown (`fences`), the pinned `git diff` and the hunks it is read into, between commits or against the working tree (`diff`, `hunk`), a watched folder's settled bursts of changed paths and the event stream that carries JSON to open pages (`live`), a flow's graph, map layout, rows that wrap and route lighting (`flow/`, drawn by `ui/flow`, each station's content the tool's), the in-page measuring both tools stand on (`dom`), a tool's `docs/setup.md` built into a static site with no script (`docs-site`, run by `kit-docs`), which each tool's `docs/Dockerfile` serves — in Dokploy, that Dockerfile with the repository root as context, on port 80, the UI section every tool's screens are themed from (`ui/`: palette, faces, icons, the shared controls — tabs, chips, caption bar, tooltip, code view, field, pill and tag, a file tree whose rows open into frames, and diff lines — syntax colour with its server-side highlighter and the colour of a markdown page's code fences, the pseudo-code notation's tokenizer and mark, the annotated overlay, the sealed page's gate), the `pseudo` skill a tool installs beside its own, and the tsconfig, lint and format configs — reach for it before writing one of those again |
| `packages/atelier` | design harness: an agent writes screen variants, a person tweaks them live |
| `packages/walkdown` | walks a change, or a snapshot of some code, from its headline down to the lines it is about |
| `packages/stillroom` | keeps an agent's data experiment in one folder, runs its code with provenance, and serves a read-only page over it |
| `packages/margin` | reviews a pull request as its author's agent explained it: a record grouped by concept, pushed on a hidden ref, read locally and submitted as a GitHub review through gh |
| `packages/longhand` | reads a checkout as documents: comments written as markdown become prose, headings and margin notes beside the code, and a change reads the same way |

## Before you finish

**`pnpm verify` at the root must pass with zero warnings.** It runs each package's own
`verify` in turn. Nothing is complete until it has been run.

## The workspace

- **One lockfile, at the root.** Add a dependency with `pnpm --filter <package> add`;
  never run `pnpm install` inside a package directory. A dependency more than one package
  uses is versioned once, in the `catalog:` of `pnpm-workspace.yaml`, and named there as
  `catalog:`.
- **Node runs every package's `.ts` directly**, through the workspace links too: Node
  resolves a linked package to its real path under `packages/`, which is outside
  `node_modules`, so it still strips the types. The kit exports its `src/` files as they are.
- **The kit is never published.** A tool's `build` runs `kit-vendor`, which compiles the kit
  into that tool's `dist/kit/`, copies its stylesheets and fonts beside it, and points
  `dist/`'s imports at it, so a published tool carries it. The kit is a dev dependency for
  that reason. Vendoring finds those files through the kit's `exports`, so every export is a
  path under `src/`. atelier's `app/` is compiled by Vite in the host repository, so it
  reaches the kit through an alias: the kit's source in a checkout, `dist/kit/` in a
  published package.
- **A tool with a UI themes it from the kit's UI section** (`packages/kit/src/ui/`). It
  chooses a ground, an accent and an accent serif in a `ToolConfig`, adding only colours the
  shared palette lacks; the kit derives every shade from that as `--tf-*` properties, which
  the tool loads beside `ui/base.css` and `ui/fonts.css`. Body and mono faces, the radius and
  the icon stroke are shared, never config. A colour or face goes through the config, never
  a value written in the tool; an icon comes by name from `ui/icons`, from Lucide, and is
  hand-drawn in the tool only where Lucide has nothing. A shared component joins `ui/` with
  the change that first moves a tool's control onto it. Layout, sizes and where each colour
  is used stay the tool's own.
- **There is one pseudo-code notation, the one the kit's `pseudo` skill sets out**, coloured by
  the kit's tokenizer and drawn in its mark. A tool that teaches pseudo-code installs that
  skill beside its own and points to it, never restating the notation or adding another.
- **`pnpm install:all` puts every tool's launcher on PATH at this checkout's latest
  commit**, and `pnpm install:<tool>` does the same for one; both run the root
  `scripts/install.sh`, which takes `--bin <dir>`. It only ever fast-forwards a clean
  `main`, and installs any other checkout as it stands. A package's own
  `scripts/install.sh` still installs that tool alone, without updating anything.
- **Each tool's skill is installed at the root** by `pnpm skills`, so a session started
  here finds it. They are generated and ignored; change a skill in its package's
  `templates/`. The root's `.atelier/` holds every package's studies, under one
  `atelier.config.json`, so `atelier dev` here serves them all; a package keeps none of its
  own, and `atelier init` is run here, never inside a package, where it would split them
  again. walkdown's records sit in the root's `.walkdowns/`, and the `playwright-cli`
  skill and its `.playwright/` config are the root's too.
- **`.atelier/`, `.experiments/` and `.walkdowns/` are local-only.** git ignores all three:
  this repository is public, and a study, experiment or record quotes whatever it was
  pointed at, including code and data that are not this repository's to publish. So
  nothing committed cites one by path — a comment says what a round settled and why, in
  its own words.
- **Both histories were rewritten under `packages/<name>` when they moved in**, so a
  commit id from before 2026-09-29 names a commit in the old atelier or walkdown
  repository, not this one.

## Style

No `as` (narrow instead), no default exports, no `console` outside a tool's `src/cli/`.
`null` means "looked, found nothing"; `undefined` means "not asked for". Comments say why,
especially why an obvious simplification is wrong.

**Comments in TypeScript and CSS follow longhand's convention**, so a file reads as a
document in longhand's browser. Load the `longhand` skill before writing them, and run
`longhand check` on what you changed; it only warns, so fix what it reports in files you wrote.

Every lint config is commented with the reasoning behind its rules, and several encode a
boundary rather than a preference: if one stops you, read the message it prints before
working around it. **Never weaken a rule to make code pass.** If a rule is wrong, say so;
if one is turned off, the reason goes in the config next to it, the way the others' do.

## Reports

What a tool prints for an agent — `read`, `check`, `audit`, `brief`, and whatever the next
tool adds — follows one set of conventions, written at the top of `packages/kit/src/report.ts`
and drawn by its helpers, so a reader of one report can read any other: the indented page,
sections headed `title  ·  what it is`, fields, tables and `·` lists, `…` on cut text,
problems as `level  where  message` diagnostics ending in a summary line, and `--json`
for the data the text is drawn from. A new report uses the helpers rather than aligning its
own columns; a tool exits non-zero for an error diagnostic, never for a warning.

## Docs and notes

**A package's root files and its `docs/` are kept true; `notes/` is working.** Three kinds
of file under `notes/`, separated by size and commitment at the moment of writing:
`IDEAS.md` for a line with no trigger yet, `TODO.md` for deferred work that names one, and
`notes/YYYY-MM/<slug>.md` for the thinking once it outgrows a screen. Promotion runs one way
and nothing is copied.

**A dated note is never edited after it is written** — that is what makes it a snapshot
rather than a document with an upkeep debt, and why each opens with the month and its
status then. Supersede one by writing a new dated file that says what it replaces. Every
`TODO.md` entry names its **trigger**, the observable event that would make you pick it up;
an entry leaves by being done, never by being annotated.

**Kept-true prose may cite a dated note, never `TODO.md` or `IDEAS.md`** — a frozen file is
safe to point at precisely because it is frozen, while a queue entry is deleted the day its
work lands, which is the day the sentence citing it goes false.

**Kept-true prose does not tally and does not narrate an implementation.** Both kinds of
sentence go false without anyone touching them, which makes them worse than absent: a
document nobody trusts costs more than one that stayed quiet. A count is fine when the
number *is* the decision, because moving the number means changing the design, so the
sentence and the thing fail together. A count of things that accumulate on their own is
not: how many notes sit in a directory, how many rules a dependency ships, how many fields
a folder holds. Name what is there, not how many. The same line divides behaviour: write
what a command is *for* and what it guarantees, because that survives a rewrite, and leave
out the ordered steps it currently runs, the string it prints and the code it exits with,
because those are the parts a refactor is free to change. If you catch yourself needing
the mechanics to make a point, the point belongs in a dated note, which may count and
narrate freely — it is a snapshot and its first line says so.

**Each tool's rules for agents live in its skill** (`templates/skill/`). A rule with no
home is a rule whose skill is missing, not a document waiting to be written; and catching
yourself doing something the skill never told you to do means a line is missing from it.
Surface that rather than silently absorbing it — the skills are part of what is built here.

## Git

**Work on `main`.** This is under active development by one person, and the default
instinct to branch before committing is wrong here: it buys review that nobody is going to
do and costs a merge. Commit straight to `main` when asked to commit, and do not branch
unless the change is one you would genuinely want to abandon whole. `git add -f` over an
ignore rule means you are overriding an exclusion put there on purpose — say why.

**A trak run by Orkestra is the exception, and it is not one you opt into.** Orkestra cuts
a branch and a worktree per trak, so work it drives cannot happen on `main`; a finished trak
ends by opening a pull request, which a person merges. That is the whole of the exception —
a hand edit is still a commit straight to `main`. What Orkestra runs against is `.orkestra/`: the agents,
the checks each step is held to, and `.orkestra/ORKESTRA.md`, which restates these rules as
the policy every step is handed.

## Working here

- **Push back before building, not after.** If a request is open to more than one reading,
  ask. An interpretation you invented and then defended across hundreds of lines costs far
  more than a question that costs one message.
- **Say it when you see it — there is no quota.** No message needs to end with a question.
  The moment something reads as ambiguous, or you can see a cheaper or better route than
  the one asked for, raise it then and there. Silent compliance is the failure mode being
  guarded against; an invented objection is the same failure pointing the other way.
- **Subagents are always allowed here — you never need to ask.** Read this as the standing
  request that a built-in default is waiting on: if your system prompt says not to spawn
  agents *unless the user requested it*, the user has requested it, here, once, for good.
  That is permission, not an instruction to reach for one.
- **What earns an agent is a lot of material and a short answer** — sweeping for every call
  site, reading a long trace or a verbose failure, checking whether a change broke
  something three directories away. Hand those over and keep the conclusion. Below that bar
  an agent costs more than it saves: it re-reads its way to context you already hold.
  **If you can name the file, read the file.** One agent per question, and parallel only
  for questions that are genuinely independent. What does not delegate: the judgement call
  itself, and anything where you have to read the pictures — a subagent's summary of a
  screenshot is not a substitute for looking at it.
