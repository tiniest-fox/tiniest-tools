#!/bin/bash
# ---
# description: >
#   Inverted — passes only when at least one test FAILS. Attach to a step whose
#   deliverable is a test demonstrating a bug, so "I wrote a failing test" is
#   enforced rather than claimed. A green suite means the bug was not
#   demonstrated, and this check says so. **This repository has no test runner
#   yet**, so the first step to hit this check has to add one; it says so rather
#   than passing.
# timeout_seconds: 300
# ---

# The whole point is the inversion, so the exit codes are swapped deliberately
# rather than by accident: a test runner exits non-zero when something fails, which
# is exactly the state this step is supposed to leave the repository in.
#
# **Which is why the missing-runner guard below has to come first.** atelier has no
# `test` script. `pnpm test` against a script that does not exist exits non-zero,
# and non-zero is what this check treats as success — so without the guard, every
# step attached to this check would pass by having written nothing at all. That is
# a silent false pass, and it is the one failure mode an inverted check has that an
# ordinary one does not.
#
# Known imprecision, accepted for now: a runner also exits non-zero on a
# compilation error, and that is not a demonstrated bug. Distinguishing them means
# parsing the runner's output, which is a contract that would break on an upgrade —
# whereas a step that leaves the repo unable to compile is going to fail its review
# anyway.
#
# **Neither suite's output is shown, in either direction.** Failing, it is the thing
# this check wanted and nobody has to read it; passing, it is a screen of green
# tests confirming the one thing that is the problem. What the step is owed is the
# sentence below, and a run that prints a page ahead of it buries it — see
# `verify.sh`, which makes the same argument at length. Naming the suite as it
# starts and again if it got through is the exception that argument allows: without
# it nothing reaches a gate's console until the whole check has exited.
set -uo pipefail

# Which suite is running, and which one got through.
#
# **On stdout, and that is the whole point** — Orkestra shows a check's stdout while
# the check is still running and holds its stderr until the process exits, so this
# is the only stream that reaches a gate's console live, and it stays there
# afterwards above whichever of the messages below the run settled on.
#
# No durations. These lines are part of a stored failure, ahead of the message
# below, and Orkestra compares one failure's text to the last to decide whether the
# agent is repeating itself — see the same rule in `verify.sh`.
began() {
  printf '→ %s\n' "$*"
}

passed() {
  printf '✓ %s\n' "$*"
}

# What a person running this by hand needs and a captured run does not: the
# announcements above say a suite is running, not what it is finding. Nothing
# reaches stderr when stderr is not a terminal, which keeps a stored failure to the
# stage record and the message below.
quiet() {
  if [ -t 2 ]; then "$@" >&2; else "$@" >/dev/null 2>&1; fi
}

suite() {
  began "$*"
  quiet "$@" || return 1
  passed "$*"
}

# ----------------------------------------------------------------------------
# Is there a runner at all?
# ----------------------------------------------------------------------------

# Asked of package.json rather than by running anything, because the answer has to
# be told apart from a failing suite and both look the same from an exit code.
if [ "$(node -p "require('./package.json').scripts.test || ''" 2>/dev/null)" = "" ]; then
  echo "There is no \`test\` script in package.json, so nothing here can fail and"
  echo "nothing here can demonstrate the bug."
  echo
  echo "This step owes a test that FAILS because of the cause you found, which means"
  echo "it also owes the runner to run it. Add one, add a \`test\` script, and add the"
  echo "stage to \`verify\` in package.json — then add the same stage to"
  echo ".orkestra/checks/verify.sh, whose \`same_chain\` guard will refuse to run until"
  echo "you do. Write the failing test and commit it; do not fix the code — the fix is"
  echo "the next step."
  exit 1
fi

# ----------------------------------------------------------------------------
# The inversion
# ----------------------------------------------------------------------------

if suite pnpm test; then
  echo "Every test passes, so nothing here demonstrates the bug."
  echo "This step owes a test that FAILS because of the cause you found."
  echo "Write it, commit it, and do not fix the code — the fix is the next step."
  exit 1
fi

echo "At least one test fails, which is what this step was for."
exit 0
