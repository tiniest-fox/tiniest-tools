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
# that changes the page or the renderer sees its change here. The fixtures, not
# `.walkdowns/`, because every record there names another repository's commits and would
# only ever list as failing; the fixtures name this repository's. `serve` reads the page
# from `dist/page/`, which is built and ignored, so a fresh worktree has none until it is
# bundled, and reads it once, so a change to the page takes a restart.
set -euo pipefail

pnpm --silent --filter walkdown bundle
exec node packages/walkdown/bin/walkdown.ts serve packages/walkdown/fixtures --port "$PORT"
