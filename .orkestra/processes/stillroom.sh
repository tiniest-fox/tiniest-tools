#!/bin/bash
# ---
# description: >
#   stillroom's read-only page for this checkout: an index of every experiment under
#   `.experiments/`, each experiment's own page under `/<name>/`. It reads the folders on
#   every request, so a reload shows the latest run and any experiment created since.
# page: true
# ready_seconds: 60
# ---

# The checkout's own stillroom rather than the launcher on PATH, which runs main's: a trak
# that changes the page sees its change here. `open` serves the page from `dist/page/`,
# which is built and ignored, so a fresh worktree has none until it is bundled.
set -euo pipefail

pnpm --silent --filter stillroom bundle
exec node packages/stillroom/bin/stillroom.ts open --port "$PORT"
