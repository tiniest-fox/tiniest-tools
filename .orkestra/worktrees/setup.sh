#!/bin/bash
# ---
# description: >
#   Installs every package's dependencies into a fresh worktree from the one root
#   lockfile, so that the checks a step declares have something to run against, and
#   writes the tools' skills at the root for the agents that read them. Runs once,
#   before the composer's turn.
# timeout_seconds: 300
# ---

# A `git worktree` has the tracked files and nothing else, so without this
# `pnpm verify` fails on the first import rather than on the work. `install`
# rather than a symlink to the parent's `node_modules`: a step may change
# dependencies, and a shared directory would leak that into the main checkout.
# Run at the root, it installs every workspace package at once.
#
# Then the tools' skills, which are generated and ignored, so a worktree has none until
# they are written: an agent here is told to read one before it touches a component.
#
# Then atelier's config. `.atelier/` is ignored, so a worktree starts without one, and a
# proof of a walkdown component reaches it through these aliases. Written only when
# missing, so a checkout's own config is never replaced.
set -euo pipefail

pnpm install --frozen-lockfile --prefer-offline
if [ ! -f .atelier/atelier.config.json ]; then
  mkdir -p .atelier
  cat > .atelier/atelier.config.json <<'JSON'
{
  "alias": {
    "@app": "packages/atelier/app",
    "@page": "packages/walkdown/src/page",
    "@view": "packages/walkdown/src/view",
    "@record": "packages/walkdown/src/record",
    "@fixtures": "packages/walkdown/fixtures"
  }
}
JSON
fi
exec pnpm skills
