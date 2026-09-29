#!/bin/bash
# ---
# description: >
#   Runs everything `pnpm verify` runs — formatting, types, lint, dead code and
#   the build — stopping at the first failure. Attach to any step that changed
#   files under bin/, src/, app/ or templates/. This is the gate a change must
#   pass. It names each stage as it starts and again when it passes, so its
#   console fills as it goes; on failure it adds the failing command's own
#   complaint and nothing else about it.
# timeout_seconds: 900
# ---

# **The budget is set against a busy machine, not an idle one.** The machine that
# runs this is also running the person's editor and every other trak in parallel, so
# the same stages, all passing, come in either side of a tight number depending only
# on what else is in flight. What a tight budget times out on is the load, and the
# step it sends back has nothing to fix.
#
# So the number is not this chain's cost plus a margin, which is the version that
# produces exactly that failure. It is loose enough that only a stage which is not
# going to finish reaches it.
#
# `pnpm verify` chains five commands and only the one that failed is worth reading.
# This runs the same five and prints, of what the tools themselves say, ONLY that
# one's output — and what it prints is the whole of what a human at the gate and the
# agent both read, because the engine cuts only at a backstop far above it. How much
# of a failure is worth carrying is decided in this file.
#
# On top of that it names each stage as it starts and again when it passes, which is
# the only reason a gate's console is not blank for the minutes this takes, and the
# only thing left in it once the run has passed. See `began` below.
#
# Running them here instead of `exec pnpm verify` is what makes that possible: a
# command's output is captured and thrown away when it exits 0, so "all files are
# formatted" never reaches the reader. Filtering the whole chain's output instead
# would mean knowing what every tool says when it SUCCEEDS, which is the longer and
# more fragile list — and the failing tool's own message is usually already the whole
# answer.
#
# The cost is that the stage list is a copy of a package.json script, and a copy can
# silently stop running something. `same_chain` is the guard: it compares the script
# to what this file expects and refuses to run if it moved.
set -uo pipefail

# Above any failure worth reading in one sitting, and far below what a runaway
# tool emits. A cut says how much it cut and how to see the rest — a silently
# truncated report reads as a complete one.
MAX_LINES=200

# The stage record: what ran, and what got past.
#
# The tools' own output is swallowed, so without these two the reader has nothing at
# all until the script exits. **On stdout, and that is the whole point** — Orkestra
# shows a check's stdout while the check is still running and holds its stderr until
# the process exits, so this is the only stream that fills a gate's console live. It
# is also the only thing in that console after a pass, since a pass has no report. A
# person running the script by hand reads the same lines, which is why neither of
# these has a terminal-only branch.
#
# **These lines are part of a stored failure**, ahead of the report below, because
# the engine hands the agent everything the script printed. So: no durations, and
# nothing else that would differ between two runs stopping at the same stage.
# Orkestra decides whether an agent is repeating itself by comparing one failure's
# text to the last — the timing rules in `drop_noise` exist for that, and these lines
# are under the same rule.
began() {
  printf '→ %s\n' "$*"
}

passed() {
  printf '✓ %s\n' "$*"
}

# Lines that would be there whatever happened, dropped from the failing
# command's output.
#
# Matched against the line with its ANSI escapes removed, and the ORIGINAL line is
# what gets printed. Every pattern below anchors on a line's opening characters and a
# tool may colour them — pnpm's ELIFECYCLE badge is the one that does today — so
# matching has to happen on the stripped text, while the drawer renders the colour
# and wants the bytes intact. The timing rules at the end are the one place that
# edits a line instead of dropping it, and they edit the original for the same
# reason.
#
# Each pattern is written against the format of the tool named above it, not against
# a prefix that happens to be unused: a prefix nothing emits today is a prefix the
# next dependency upgrade can claim.
#
# Timings go for a second reason. Orkestra decides whether an agent is repeating
# itself by comparing one failure's text to the last, so a duration in the output
# makes every failure look new and that check never fires. Where the rest of the line
# is what the reader needs — the file oxfmt names — the duration is cut out and the
# line kept.
#
# **There are no vitest or playwright rules here, because atelier has no test
# runner.** The day a step adds one, `same_chain` below refuses to run until the
# stage list is updated, and the rules for whatever it prints belong in the same
# change.
drop_noise() {
  awk '
    function bare_of(line) { gsub(/\033\[[0-9;?]*[A-Za-z]/, "", line); return line }
    {
      bare = bare_of($0)

      # pnpm: the two-line preamble naming the script and the command it expands
      # to, and the postmortem that adds nothing to the exit code. The report
      # already names the command.
      #
      # Matched on the header shape rather than on a bare "> ", because "> " is
      # also the marker @babel/code-frame puts against the offending line. The
      # header is "> NAME@VERSION SCRIPT /abs/dir" and the expansion is whatever
      # "> " line sits directly under it. VERSION is allowed to be empty, because
      # a workspace package has no version.
      #
      # NOTE: no apostrophes below — this awk program is single-quoted.
      if (bare ~ /^> [^ ]+@[^ ]* [^ ]+ \//) { preamble = 1; next }
      if (preamble && bare ~ /^> /) { preamble = 0; next }
      preamble = 0
      if (bare ~ /ELIFECYCLE|ERR_PNPM_|^Exit status /) next
      # ...and the bare absolute directory pnpm names above
      # ERR_PNPM_RECURSIVE_RUN_FIRST_FAIL. An absolute path with no spaces and
      # nothing after the colon; the tsc location line "src/x.ts:1:14 - error" is
      # relative and carries a column, so it does not match.
      if (bare ~ /^\/[^ ]*:$/) next

      # oxfmt: what it is doing, and how long it took to do it.
      if (bare ~ /^Checking formatting\.\.\.$/) next
      if (bare ~ /^Finished in /) next

      # A duration on the end of a line whose beginning the reader needs, so the
      # tail goes and the line stays. oxfmt prints "src/x.ts (0ms)" for each file
      # it would reformat, and the name is the whole of what there is to act on.
      #
      # Matched on the ms-or-s tail rather than on a bare parenthesis, because a
      # code frame and an assertion message carry parentheses too. The tail is cut
      # out from between the escapes that surround it rather than to end of line,
      # because a tool may dim it — taking the closing ESC[22m with it would leave
      # everything after that line dim.
      if (bare ~ / \([0-9]+(\.[0-9]+)?m?s\)$/) sub(/ \([0-9]+(\.[0-9]+)?m?s\)/, "")

      # That rule reads the line with its escapes gone and edits the line with them
      # intact, so what the blank-line rule below reads has to be taken again.
      bare = bare_of($0)

      # Leading blank lines, and runs of them left behind by the rules above.
      if (bare ~ /^[[:space:]]*$/) { if (started) blank = 1; next }
      if (blank) { print ""; blank = 0 }
      started = 1
      print
    }
  '
}

report() {
  local command=$1 status=$2 body count
  body=$(printf '%s\n' "$3" | drop_noise)

  # What ran before this passed; what comes after is unknown, and saying so is
  # the difference between "one thing to fix" and "the first of N".
  printf '`%s` failed, and nothing after it ran.\n\n' "$command"

  if [ -z "$body" ]; then
    printf 'It exited %d and printed nothing this check could show you.\n' "$status"
    return
  fi

  count=$(printf '%s\n' "$body" | wc -l | tr -d ' ')
  if [ "$count" -gt "$MAX_LINES" ]; then
    printf '%s\n' "$body" | head -n "$MAX_LINES"
    printf '\n(%d more lines. Run `%s` to see them.)\n' "$((count - MAX_LINES))" "$command"
  else
    printf '%s\n' "$body"
  fi
}

# Run one command. Its output is kept only long enough to find out whether it
# mattered.
stage() {
  local out status
  began "$*"
  out=$("$@" 2>&1)
  status=$?
  if [ $status -eq 0 ]; then
    passed "$*"
    return 0
  fi
  report "$*" "$status" "$out"
  exit 1
}

# The stage list below is a copy of a package.json script. This is what makes the
# copy safe to have: a stage added to the real chain and not to this file would
# otherwise never run here, and the gate would pass work it should have caught.
same_chain() {
  local file=$1 want=$2 got
  got=$(node -p "require('./${file}').scripts.verify" 2>/dev/null)
  if [ "$got" = "$want" ]; then return 0; fi

  printf 'This check is out of date — `%s` no longer runs what it ran.\n\n' "$file"
  printf '  it runs:      %s\n' "$got"
  printf '  this expects: %s\n\n' "$want"
  printf 'The stages in .orkestra/checks/verify.sh are a copy of that chain, so\n'
  printf 'anything added there is not being run here. Update both.\n'
  exit 1
}

same_chain package.json \
  'pnpm fmt:check && pnpm check && pnpm lint && pnpm knip && pnpm build'

stage pnpm fmt:check
stage pnpm check
stage pnpm lint
# `--no-config-hints` is knip's advice about knip.json, which it prints whether
# or not it found anything and which is never what a step has to fix.
stage pnpm knip --no-config-hints
stage pnpm build
