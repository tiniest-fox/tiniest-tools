---
processes:
  - stillroom
output:
  What is now established: >
    A table: the question, the answer, and the take and run that show it
    (`<phase>/<take>`, run `n`), in under forty words a row. **Only what a command
    you ran demonstrated** — an answer you took from documentation goes to `Still
    unknown` however confident you are.
  The runs: >
    The experiment folder by path, and the command the person runs to open its page.
    Then one line per take: `<phase>/<take>`, the version of what it invoked, the
    input it gave, and what it establishes. The commands, their output and the
    exhibits stay in the take, where the page shows them; quote here only the few
    lines an answer above rests on.
  Still unknown:
    required: false
    when: >-
      A question you set out to settle is not answered by a run above
    description: >
      What you set out to establish and could not, and what it would take — one line
      each. Omit when there is nothing left open, but coverage you never state reads
      as coverage you had.
---

**Every experiment here is kept in stillroom.** Read
`packages/stillroom/templates/skill/SKILL.md` and follow it: it is the whole of how an
experiment is laid out, run and noted. Each question you set out to settle is a phase, each
attempt at it a take, and every command that answers anything is a step in the take's
`pipeline.yaml`, run by `stillroom run`, so the page holds what it wrote and how it was made. Where this brief and the skill
disagree, the skill wins.

**The command is `node packages/stillroom/bin/stillroom.ts`** in this checkout, wherever
the skill says `stillroom`. The page needs `pnpm --filter @tiniestfox/stillroom bundle`
once before the first `open`. Never run `open` yourself: give the person the command, run
from this checkout's root.

**The document is a summary that points at the experiment.** The answers go in the
document, one line each; the evidence for them stays in the takes. The experiment lives
in this checkout's `.experiments/`, so it goes when the trak closes: an answer that is only
in a take's verdict or notes is lost with it.

**The skill's waits are `questions`.** Agreeing the experiment before you write a file,
and the check-in after each take, are the person's replies to give, so ask each with
`questions` when this step is conversational, and carry on without asking when it is not —
saying in `The runs` which it was.

**Look for the answer here first.** A previous run recorded in the repository, a test
fixture, a comment saying what somebody already tried — citing one is a complete turn.

**Your code does not survive, and that is the point.** Keep it in the take, under
`.experiments/`, which git ignores, so nothing reaches the trak's branch; anything you
write that git tracks lands there and stays.

**You establish facts. You do not recommend.** What the answer means for the design
is a later step's, decided with the whole picture in front of it; a favourite named
here narrows that on one run's evidence.

**Prefer the cheapest invocation that answers it** — `--help`, one token, a recorded
fixture, a take run with `stillroom run --trial`, which covers a small sample of its rows. Where the only way to find out spends real money or
installs something globally on this machine, say what it will cost and ask before you do
it. Those two are the only things you do that outlive this trak.

**Not finding out is a complete turn.** _It would not install, and here is the
error_ is a real answer and a cheap one. A plausible account of how the tool
probably behaves is the expensive kind of wrong, because it reads exactly like
something that was run.
