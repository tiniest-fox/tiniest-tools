# The gate is on the positions, not on the designs

*August 2026 — argued, nothing built.* This is the unbuilt half of
`reviewing-a-round.md`, which proposed the authoring fan-out and flagged itself as *"the
part to argue before building"*. `reviewing-a-round-built.md` records which half shipped.
The `TODO.md` entry and its trigger are unchanged by this note: what follows is the
argument, not a decision to build.


Step 2 of `templates/skill/SKILL.md` has one context writing every design in a round, and
it asks that context to fill in `meta.claim` and `meta.why` *as you go, not at the end*.
Two things follow from that which nobody chose. The user never sees a position until it is
a rendered design, so rejecting one costs the 300–500 lines `references/controls.md`
budgets for a self-contained design plus the shot in 3c. And the rubric 3c grades against
is written by the same context that wrote the thing being graded.

The proposal is to move the approval upstream to the cheapest artifact that carries the
decision: **the user approves the positions before any design exists, and each approved
position is then handed to one subagent.**


## Two changes, and the first stands alone

They are separable, and separating them is most of the value:

1. **Positions are proposed and approved before `atelier new`.** Skill text only. Fixes
   the self-set rubric in 3c whether one context writes the round or five.
2. **Each approved position is dispatched to one subagent.** Needs the axis, `shared.tsx`
   and the fixtures settled first, and needs the four decisions answered in the handoff.

The first is independently correct and cheap. Ship it first if either ships, because it
turns the second into a dispatch mechanism rather than a new convention to argue about.


## The fan-out is not what buys the variety

The intuition that N agents produce more varied designs than one agent is the thing the
measurement contradicts. `field-survey.md` records it: Doshi & Hauser (*Science Advances*
2024, 293 writers) found AI assistance makes individuals more creative and the collective
output measurably **more similar**, and their "here are five AI ideas" condition did not
rescue diversity. N subagents each handed *build a design* from one prompt is that
condition exactly.

What the same survey names as the way out is the thing this note is about: *"Dow's benefit
came from a human generating divergent options. An agent generating them sits on the wrong
side of that line unless the human has real authorship over where the alternatives go."*
An approval gate on the positions is that authorship in its cheapest form. It is a
stronger version of the property `references/comparing.md`'s declared axis already carries
— the axis makes the round comparable, and approving the positions on it makes the
alternatives the user's rather than the agent's.

So the honest split of benefits: **the gate buys the variety; the fan-out buys the
context.** Each design gets a full context to do one job, and the main thread keeps its own
for the axis and the conversation. Do not argue for the fan-out on diversity grounds — that
is the claim the evidence declines to support.


## The skill already contains the test this makes free

Step 2: *"If you cannot say what a design argues for, it is not a direction — it is a
nudge, and it should probably be a knob on another design instead."* That test runs today
while the design is being written, when failing it costs a file. Run before writing, it
costs a sentence, and the fix — demote it to a knob — is free rather than a deletion.


## Do not call it a brief

`brief` is spent. It is the round's question: singular, one line, stated at the end of
*Before you open a study*, written with `atelier note`, and printed by `atelier brief`. A
second plural per-design artifact under the same word would leave the vocabulary with two
briefs at two altitudes.

Nothing new needs naming, because the format already exports the right pair. `meta.claim`
is the position and `meta.why` is what it gives up. The change states in full as:

> Move `meta.claim` and `meta.why` from *written as it goes by whoever builds the design*
> to *proposed, approved, and handed to whoever builds the design.*

That closes the loop 3c leaves open. 3c grades each design against `meta.claim`, dispatched
to a subagent that did not watch the designs get written — but the claim it grades against
was written by the builder. Approving the claims first makes the rubric independent of the
builder, which is what 3c was reaching for in the first place.


## One gate, not two

*Before you open a study* already ends in an approval-shaped move: ask in closed choices,
state the settled brief, write it down. A separate claims review after it means the user
answers twice before seeing anything, which is the cost that section exists to control.

Fold it into the existing gate. The brief settles the axis, the positions sit on that axis,
and both go in the same message. The positions are **proposed, not solicited** — the
closed-choice rule holds here unchanged, the proposal is the default, and the answer is
allowed to be a shrug. Adding a position or striking one is the edit.

The command shape already fits. `atelier new --names "Quiet Ledger,Split Rail,One Sheet"`
takes the names at creation, and SKILL.md already says *the names you pass it are already
the fourth answer*. Approving the claims alongside the names is the same gesture, one step
earlier.


## What the handoff carries, and what it must say

The approved claim lives in the main agent's context and goes into the subagent's prompt.
There is no CLI change and no seeding step: the subagent writes `meta.claim` into its own
file as part of writing the design, which step 2 already asks for. Two lines in the handoff
do the work a mechanism would otherwise have to:

- **The claim goes into `meta.claim` verbatim.** The subagent is transcribing an approved
  position, not summarising what it built. Left loose this is the drift the whole thing is
  meant to prevent: the design wanders, the builder writes a claim describing where it
  wandered to, and 3c grades the design against the drifted claim. Nothing catches it,
  because builder and reviewer now agree.
- **A position that turns out wrong is reported, not rewritten.** An agent handed a spec
  satisfies it, so the escape hatch has to be explicit. A subagent that finds its assigned
  position is not worth building stops and says so. That is a finding about the axis and it
  goes to the user.

The handoff also carries the four decisions as *answers*. `SKILL.md`'s table says to settle
them from the brief rather than by inference; three subagents each reading the skill fresh
will each settle them, and can each settle them differently. A round whose designs disagree
about whether they adopt real components or mock them is not comparing anything.

**The positions belong in `atelier note` as well as in context.** Not for the subagent —
for the clear. The brief is the only part of this that survives a compaction, and nothing
reconstructs it from the `.tsx`. `atelier note` is already being run at that moment to
record the brief, so this is one more sentence in a command that is already happening.


## There is nothing to isolate

The worry that parallel authors build conflicting shared utilities is answered by the file
layout as it already stands. `shared.*` and `_`-prefixed files are not designs; a round's
files are self-contained; a design is one `.tsx`. So: **the main agent writes `shared.tsx`
and the fixtures before the fan-out, each subagent reads it and never writes it, and each
owns exactly one file.** No merge, no worktree, no conflict — because no subagent holds
write access to anything shared.

For the residual case — a subagent wants a helper that is not in `shared.tsx` — it writes
the helper into its own design file. Duplication across three files in a round costs
nothing, and a helper promoted early costs the merge this arrangement exists to avoid. The
same helper appearing in all three is a finding for the next round's `shared.tsx`.

The order is the safety property and it is worth stating as one line: **axis, then
fixtures, then positions, then fan out.** Fanning out before the axis is fixed commits the
failure `references/comparing.md` exists to prevent, and commits it three times in
parallel.


## Rejected on the way here

- **A `--claims` flag on `atelier new`.** The claim reaches the file through the subagent's
  prompt, so the CLI has nothing to do. Revisit only if the by-hand path proves lossy.
- **Seeding the approved claim into each `.tsx` before dispatch.** Same reason, plus it
  puts the main agent in every file the subagents own.
- **A second approval round-trip for the claims.** Folded into the existing gate instead.
- **Arguing the fan-out on variety.** It is a context argument. See above.


## What is still open

The `TODO.md` trigger has not fired — no round has run a context out, and none has come
back as several designs with one idea between them. This note argues the shape; it does not
claim the moment.

Two things it does not establish. Whether the gate plus the fan-out produces more varied
rounds than one context is not measured anywhere cited here — the evidence says fan-out
alone does not, and the gate is defensible on its own footing, but the combination is an
inference. And the escape hatch is untested: an approved claim is a spec, and whether a
subagent will actually stop and report rather than quietly satisfying it is exactly the
behaviour that has to be watched the first time this runs.
