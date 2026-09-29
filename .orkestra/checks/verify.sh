#!/bin/bash
# ---
# description: >
#   Runs every package's `verify` — for each package under packages/, each stage of
#   its own chain — stopping at the first failure. Attach to any step that changed
#   files. It names each stage as it starts and again when it passes; on failure it
#   adds the failing command's own output and nothing else.
# timeout_seconds: 900
# ---

# Stages rather than `exec pnpm verify`, so a passing stage's output is thrown
# away and the reader sees only the one that failed. The stages are read from each
# package's own `verify` script rather than copied here: a copy drifts, and a stage
# added there and not here would never gate anything.
#
# The budget covers every package on a busy machine — the person's editor and other
# traks run beside this — so only a stage that is not going to finish reaches it.
#
# Progress goes to stdout: Orkestra shows a check's stdout live and holds stderr
# until exit. No durations anywhere — the engine compares one failure's text to
# the last to tell whether an agent is repeating itself.
set -uo pipefail

MAX_LINES=200

stage() {
  local dir=$1 out status count
  shift
  printf '→ %s: %s\n' "$dir" "$*"
  out=$(cd "$dir" && "$@" 2>&1)
  status=$?
  if [ $status -eq 0 ]; then
    printf '✓ %s: %s\n' "$dir" "$*"
    return 0
  fi
  printf '`%s` in %s failed, and nothing after it ran.\n\n' "$*" "$dir"
  # node --test and oxfmt both print timings; strip them so two runs of the same
  # failure read the same.
  out=$(printf '%s\n' "$out" | grep -vE '^> |ELIFECYCLE|^ℹ duration_ms|^Finished in ' | sed -E 's/ \([0-9.]+m?s\)$//')
  count=$(printf '%s\n' "$out" | wc -l | tr -d ' ')
  if [ "$count" -gt "$MAX_LINES" ]; then
    printf '%s\n' "$out" | head -n "$MAX_LINES"
    printf '\n(%d more lines. Run `%s` in %s to see them.)\n' "$((count - MAX_LINES))" "$*" "$dir"
  else
    printf '%s\n' "$out"
  fi
  exit 1
}

for dir in packages/*/; do
  dir=${dir%/}
  chain=$(node -p "require('./$dir/package.json').scripts?.verify ?? ''" 2>/dev/null)
  if [ -z "$chain" ]; then
    printf '%s has no `verify` script, so nothing gates it. Add one.\n' "$dir"
    exit 1
  fi
  # `a && b && c`, and nothing else: a chain using `;` or `||` would mean something
  # this loop does not run, so it refuses rather than guess.
  if printf '%s' "$chain" | grep -qE ';|\|\|'; then
    printf '%s `verify` is not a plain `&&` chain, so this check cannot run it:\n  %s\n' "$dir" "$chain"
    exit 1
  fi
  while IFS= read -r cmd; do
    read -ra words <<<"$cmd"
    # `--no-config-hints` is knip's advice about knip.json, printed whether or not
    # it found anything and never what a step has to fix.
    if [ "${words[*]}" = "pnpm knip" ]; then words+=(--no-config-hints); fi
    stage "$dir" "${words[@]}"
  done < <(printf '%s\n' "$chain" | sed 's/ && /\n/g')
done
