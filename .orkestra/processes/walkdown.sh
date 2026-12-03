#!/bin/bash
# ---
# description: >
#   walkdown's index of the fixture records in `packages/walkdown/fixtures`, each record's
#   live page under `/<name>/`, redrawn on every save to it. A record that fails check is
#   listed as failing, with check's errors on its page.
# page: true
# ready_seconds: 60
# ---

# The checkout's own walkdown rather than the launcher on PATH, which runs main's: a trak
# that changes the page or the renderer sees its change here. The fixtures, because their
# commits are ones anyone can make: `scripts/fixture-repo.ts` builds the repository they
# name from `fixtures/repo/`, with fixed authors and dates, and they are served against
# that. `serve` reads the page from `dist/page/`, which is built and ignored, so a fresh
# worktree has none until it is bundled, and reads it once, so a change to the page takes a
# restart.
set -euo pipefail

pnpm --silent --filter walkdown bundle
repo="${TMPDIR:-/tmp}/walkdown-fixture-repo-$PORT"
node packages/walkdown/scripts/fixture-repo.ts "$repo"
exec node packages/walkdown/bin/walkdown.ts serve packages/walkdown/fixtures --repo "$repo" --port "$PORT"
