# CLAUDE.md

A pnpm workspace of small tools for agentic workflows. Each tool is a package under
`packages/`, with its own `CLAUDE.md` saying how to work in it — read that before
changing anything inside a package, and follow it.

| package | what it is |
|---|---|
| `packages/kit` | what every tool shares: its command line, argv, errors, package root, skill install, browser launch, and the tsconfig and lint bases — reach for it before writing one of those again |
| `packages/atelier` | design harness: an agent writes screen variants, a person tweaks them live |
| `packages/walkdown` | walks a merged change from its headline down to the hunks it touched |

## Before you finish

**`pnpm verify` at the root must pass with zero warnings.** It runs each package's own
`verify` in turn.

## The workspace

- **One lockfile, at the root.** Add a dependency with `pnpm --filter <package> add`;
  never run `pnpm install` inside a package directory.
- **Node runs every package's `.ts` directly**, through the workspace links too: Node
  resolves a linked package to its real path under `packages/`, which is outside
  `node_modules`, so it still strips the types. A package imported by another can export
  its `src/*.ts` as it is.
- **Both histories were rewritten under `packages/<name>` when they moved in**, so a
  commit id from before 2026-09-29 names a commit in the old atelier or walkdown
  repository, not this one.
