#!/bin/bash
# ---
# description: >
#   Runs everything `pnpm verify` runs — formatting, types, lint, dead code, the
#   page bundle and tests — stopping at the first failure. Attach to any step that changed files.
#   It names each stage as it starts and again when it passes; on failure it adds
#   the failing command's own output and nothing else.
# timeout_seconds: 300
# ---

# Stages rather than `exec pnpm verify`, so a passing stage's output is thrown
# away and the reader sees only the one that failed. The cost is that the stage
# list is a copy of the `verify` script; `same_chain` refuses to run when the two
# have drifted, because a stage added there and not here would never gate anything.
#
# Progress goes to stdout: Orkestra shows a check's stdout live and holds stderr
# until exit. No durations anywhere — the engine compares one failure's text to
# the last to tell whether an agent is repeating itself.
set -uo pipefail

MAX_LINES=200

stage() {
  local out status count
  printf '→ %s\n' "$*"
  out=$("$@" 2>&1)
  status=$?
  if [ $status -eq 0 ]; then
    printf '✓ %s\n' "$*"
    return 0
  fi
  printf '`%s` failed, and nothing after it ran.\n\n' "$*"
  # node --test and oxfmt both print timings; strip them so two runs of the same
  # failure read the same.
  out=$(printf '%s\n' "$out" | grep -vE '^> |ELIFECYCLE|^ℹ duration_ms|^Finished in ' | sed -E 's/ \([0-9.]+m?s\)$//')
  count=$(printf '%s\n' "$out" | wc -l | tr -d ' ')
  if [ "$count" -gt "$MAX_LINES" ]; then
    printf '%s\n' "$out" | head -n "$MAX_LINES"
    printf '\n(%d more lines. Run `%s` to see them.)\n' "$((count - MAX_LINES))" "$*"
  else
    printf '%s\n' "$out"
  fi
  exit 1
}

want='pnpm fmt:check && pnpm check && pnpm lint && pnpm knip && pnpm bundle && pnpm test'
got=$(node -p "require('./package.json').scripts.verify" 2>/dev/null)
if [ "$got" != "$want" ]; then
  printf 'This check is out of date — package.json `verify` no longer runs what it ran.\n\n'
  printf '  it runs:      %s\n  this expects: %s\n\n' "$got" "$want"
  printf 'The stages in .orkestra/checks/verify.sh are a copy of that chain. Update both.\n'
  exit 1
fi

stage pnpm fmt:check
stage pnpm check
stage pnpm lint
stage pnpm knip --no-config-hints
stage pnpm bundle
stage pnpm test
