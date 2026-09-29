#!/bin/bash
# ---
# description: >
#   Installs every package's dependencies into a fresh worktree from the one root
#   lockfile, so that the checks a step declares have something to run against.
#   Runs once, before the composer's turn.
# timeout_seconds: 300
# ---

# A `git worktree` has the tracked files and nothing else, so without this
# `pnpm verify` fails on the first import rather than on the work. `install`
# rather than a symlink to the parent's `node_modules`: a step may change
# dependencies, and a shared directory would leak that into the main checkout.
# Run at the root, it installs every workspace package at once.
set -euo pipefail

exec pnpm install --frozen-lockfile --prefer-offline
