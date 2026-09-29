#!/bin/bash
# ---
# description: >
#   Installs this project's dependencies into a fresh worktree and regenerates the
#   two skill directories the repository does not track, so that the checks a step
#   declares have something to run against and an agent can read the workflow it is
#   told to follow. Runs once, before the composer's turn.
# timeout_seconds: 300
# ---

# A `git worktree` is a checkout, not a copy: it has the tracked files and nothing
# else, so `node_modules` is absent and `pnpm verify` — which is what
# `checks/verify.sh` runs — fails on the first import rather than on the work.
#
# `install` rather than a symlink to the parent's `node_modules`: a step is allowed
# to change dependencies, and a shared directory would make that change leak into
# the checkout the human is sitting in. pnpm's store makes the copy hardlinks, so
# the cost is much closer to a link than to a download.
set -euo pipefail

pnpm install --frozen-lockfile --prefer-offline

# `.claude/skills/atelier/` and `.claude/skills/atelier-proof/` are in `.gitignore`
# — this repository ships them, and dogfooding regenerates them, so a tracked copy
# would be a second one going stale against `templates/`. A worktree therefore has
# neither, and several agent briefs tell a step to read one before it touches a
# component. `ensureInit` is documented idempotent and every other command calls it,
# so this is the same thing the next `atelier` invocation would have done, done
# early enough for an agent's first turn to find the files.
#
# `bin/atelier.ts` directly rather than the built `dist/`: `dist/` is gitignored too
# and `pnpm build` has not run yet at this point.
exec node bin/atelier.ts init
