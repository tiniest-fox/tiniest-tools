# A gallery is a checkout, so the chrome switches rather than merges

*August 2026 — built.* Adds to `who-owns-the-server.md`, and revises exactly one sentence
of it: that nothing but the user's shell may start a gallery. Everything else it decided
still holds.

The question, as it arrived: I have a git worktree with atelier things in it, and now I'd
have to run atelier *in* the worktree — what if the UI could browse worktrees?

## The constraint that picked the answer

A gallery is bound to a **checkout**, not to a directory. `createViteConfig` derives all of
this from one `dir` and its `hostRoot`:

| | |
|---|---|
| `resolve.alias` | `atelier` → `<dir>/atelier.ts`, plus every entry in `atelier.config.json` resolved against the checkout |
| Tailwind entry | `@source` globs over `<dir>` and over the alias targets, written into `<dir>/.cache/entry.css` |
| `hostModulesPlugin` | the roots a bare specifier gets a second chance from — the alias targets and the repo root |
| `server.fs.allow` | that `.atelier` and that repo root, and nothing else |
| `cacheDir` | `<dir>/.cache/vite` |

Every one of those is single-valued. One server rendering two worktrees means threading
"which root is this importer in" through resolution, alias and Tailwind — and Tailwind
cannot be threaded at all, because the entry stylesheet is one file with one `@source` set.
It also re-opens the identity problem `who-owns-the-server.md` closed, where a gallery reads
the wrong repository's designs and every picture comes back looking fine.

So three shapes were on the table, and only one of them is small:

**Merge them.** A workspace level above study, both checkouts' rounds in one collection.
Costs per-importer resolution, a fifth segment in every id, URL and CLI ref, and a change to
the hierarchy in `docs/terms.md` that four levels have so far survived.

**Share one `.atelier`.** Resolve it through `git rev-parse --git-common-dir` so every
worktree opens the same gallery. No UI at all, and tempting, because `init` gitignores
`.atelier/` — a worktree gets its own by accident of git rather than because anyone decided
design work is branch-scoped. But `hostRoot` would then be the *main* checkout, so a design
made in a branch's worktree to preview that branch's component silently renders main's. That
is `silent-failure.md` again, in the one direction this repo has already been burned in.

**Switch between them.** One server per checkout, each with its own single-valued answers,
and the chrome links across. Nothing in the hierarchy moves, no id changes, no resolution
becomes plural. This is what was built.

The deciding fact was which of the two the *designs* were: they import the branch's code.
Had they been self-contained, the shared `.atelier` would have been the better trade — no
UI, no processes, one line in `paths.ts`. Worth re-asking if that ever stops being true.

## What switching costs, which is nearly nothing

`who-owns-the-server.md` already measured it: `startServer` is 21 ms, the dep pre-bundle
survives on disk under `.atelier/.cache/vite`, and the only real prize for attaching to a
warm server is ~300 ms of first-transform. A second gallery is not an expense to be
avoided. What was expensive was not knowing which URL meant what, and that was fixed by the
record plus `/__atelier/whoami`.

That machinery turns out to be exactly what a switcher needs. `findRunning(dir)` already
takes an arbitrary `.atelier` directory, reads its record, and confirms over HTTP that the
listening server serves *that* directory before believing it. Pointing it at a sibling
worktree is a supported use rather than a stretch — and it is what makes "attach to the
gallery the user started by hand" safe rather than hopeful.

Proof it earns its keep, found while testing this: port 4321 on the machine was answering
`whoami` with a `.atelier` under an entirely different repository's worktree. The main
gallery declined to attach and took 4322. Without the identity check that would have been a
switcher that silently showed another project's designs.

## The one thing this revises

`who-owns-the-server.md` dissolved the ownership question rather than managing it: the user
runs `dev`, the agent runs `dev`, whoever is second is told where the first one is, and
nobody owns anything. A switcher that only *links* would have preserved that perfectly and
also left the original complaint standing — you would still be going to a terminal, which is
the thing that was being asked about.

So `dev` can now start a gallery for another checkout, and owns what it started. Three rules
keep that from growing into a lifecycle:

- **Attach before spawn.** `open` calls `findRunning` first. A gallery someone else started
  is reused and is never killed here.
- **Only children are killed.** `galleries()` tracks what it spawned and nothing else;
  `closeAll` runs from `dev`'s existing shutdown.
- **The path is never trusted.** Any page on localhost can POST to a dev server, and this
  route starts a process. The requested root has to be one `listWorktrees` already
  returned — a checkout of this repository that already holds an `.atelier/`.

The child is spawned from `PKG_ROOT/bin/atelier.ts` with `process.execArgv` passed through,
so it runs the same harness the same way. That has a side effect worth naming: in a host
repo where atelier is a dependency, the sibling gallery runs the *parent's* copy of atelier
rather than one installed in the worktree, so a worktree needs no `pnpm install` of its own
to be openable. The designs still resolve against their own checkout, because `dir` and
`hostRoot` come from the child's cwd.

## What was deliberately left out

**The CLI does not switch.** `atelier list`, `brief`, `shot` and `read` all still follow the
directory they are run in. That asymmetry is on purpose — an agent working in another
worktree should be *in* it, so that the files it edits and the server it reads are the same
checkout — and `templates/skill/SKILL.md` now says so where it explains `dev`.

**Nothing eager.** No `dev --all`, no gallery started before someone asks for one. A
worktree added mid-session appears in the list on the next fetch, which is on mount and on
window focus, and the note beside each row (`live` / `start`) is allowed to be stale because
the server re-probes before it starts anything.
