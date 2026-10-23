#!/bin/bash
# ---
# description: >
#   longhand's browser over this checkout: every file read as a document, in the working
#   tree or as its change since the merge base with `main`. The open file redraws as it is
#   saved.
# page: true
# ready_seconds: 60
# ---

# The checkout's own longhand rather than the launcher on PATH, which runs main's: a trak
# that changes the reader, the view or the page sees its change here. `serve` reads the
# page from `dist/page/`, which is built and ignored, so a fresh worktree has none until it
# is bundled, and a change to the page takes a restart after `pnpm bundle`. The reader runs
# from source, so a change to it shows on the next request.
set -euo pipefail

pnpm --silent --filter longhand bundle
exec node packages/longhand/bin/longhand.ts serve --port "$PORT"
