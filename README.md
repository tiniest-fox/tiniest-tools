# tiniest-tools

Small tools for working with coding agents. Each one gives an agent a place to put its
work in a shape a person can read: a design to tweak, a change to walk through, an
experiment to follow, a pull request to review, a checkout to read as documents.

| tool | what it is |
|---|---|
| [atelier](packages/atelier) | a design harness: an agent writes screen variants, a person tweaks them live and saves the state they like |
| [walkdown](packages/walkdown) | walks a change, or a snapshot of some code, from its headline down to the lines it is about |
| [stillroom](packages/stillroom) | keeps an agent's data experiment in one folder, runs its code with provenance, and serves a read-only page over it |
| [margin](packages/margin) | reviews a pull request as its author's agent explained it, grouped by concept, and submits the review through `gh` |
| [longhand](packages/longhand) | reads a checkout as documents: comments written as markdown become prose, headings and margin notes beside the code |

`packages/kit` is what the tools share. It is never published on its own; each tool's
build carries a copy.

Each tool's README says what it does and how to use it, its `docs/setup.md` says what it
needs and the ways it runs, for an agent setting it up, and each installs a skill that
tells an agent how to work with it.

## Installing

The tools run on Node 22.18 or later, with [pnpm](https://pnpm.io). From a checkout:

```bash
pnpm install:all          # every tool's launcher on PATH
pnpm install:walkdown     # or one of them
```

Both take `--bin <dir>` for where the launchers go.

## Working on it

A pnpm workspace, one package per tool, with one lockfile at the root. `pnpm verify` runs
every package's checks and tests. `CLAUDE.md` at the root, and in each package, says how
the code is written and where things go.

## License

MIT, in [LICENSE](LICENSE). The Zilla Slab fonts under `packages/atelier/app/fonts/` are
under the SIL Open Font License, beside them, and the `playwright-cli` and
`playwright-trace` skills under `.claude/skills/` are under Playwright's Apache 2.0 license,
beside each.
