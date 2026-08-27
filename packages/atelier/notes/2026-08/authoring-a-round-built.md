# Both halves shipped, and the gate turned out to be the smaller edit

*August 2026 — built.* What `authoring-a-round.md` argued, now in
`templates/skill/SKILL.md`. That note is the argument and stays as written; this records
what shipped, what was decided at build time, and the one thing it changed about the
skill that the argument did not anticipate.

The `TODO.md` entry *"Authoring a round does not fan out, and the order is what would make
it safe"* is gone, deleted by being done. Its trigger never fired — no round has run a
context out and none has come back as several designs with one idea between them. It was
built ahead of the trigger deliberately.


## What shipped

**The gate, in *Before you open a study*.** The positions are proposed in the same message
as the brief, in the same closed-choice shape the section already used: named designs with
a claim each, edited by striking one, adding one, or moving one along the axis. The
approved positions are recorded with `atelier note` beside the brief, for the clear rather
than for the writer. `atelier new --names` then takes the approved names.

**The fan-out, in step 2.** A self-contained round is written one subagent per position.
The order is stated as the safety property in its own sentence — *axis, then fixtures, then
positions, then dispatch* — and the handoff is a literal prompt block in the skill, so
nobody has to reconstruct what it carries.

**The count is asked at the gate.** `references/comparing.md` already held the principle —
*"the count is a judgement, not a default"* — but only inside its one-design case, and
framed as the agent's judgement rather than the user's answer. The gate now proposes three,
says the number is adjustable in both directions, and names what sets the ceiling: a thin
round over a fat `shared.tsx` can carry another candidate almost free, a self-contained one
costs a few hundred lines and a context apiece, and **the fan-out makes those concurrent
rather than cheaper** — it buys latency, not a bigger round. Three is recorded as
conventional rather than measured; what the evidence supports is *more than one*.

**Three consequential edits elsewhere**, all of which follow from the gate:

- Step 2's `meta` paragraph inverted. It used to say fill in `meta.claim` and `meta.why`
  *as you go, not at the end*. It now says they are the approved position, written in
  verbatim, with the drift failure spelled out: a claim edited to match the design it
  ended up describing is a design nobody approved, graded against a rubric it wrote for
  itself.
- 3c no longer says it grades *the rubric each one wrote about itself*. That sentence was
  true when it was written and the gate makes it false.
- *When they come back with something* says a round opened from the second row goes
  through the same gate, and that the user's own words are usually one position but not
  the others.


## Decided at build time

Three questions the argument left open, each answered before any editing:

- **Both halves, gate written to stand alone.** The gate reads correctly whether one
  context or five write the round, so the fan-out sits on top of it rather than inside it.
- **The fan-out attaches to self-contained rounds only.** This uses the split
  `references/controls.md` already draws rather than inventing a threshold: a few hundred
  lines a design is worth a context apiece, thirty lines a design is not — a handoff long
  enough to be safe would be longer than the file it asks for.
- **A subagent reads its seeded file, not the skill.** `atelier new` seeds a working
  design, so the contract is already in the file the subagent opens; `shared.tsx` is the
  round's fixtures, and `.atelier/CLAUDE.md` arrives on its own. The skill says explicitly
  that anything past that — `specimens`, an injection, a design owning its own dark ground
  — has to be named in the prompt, because the seed does not show it. The rejected
  alternative was each subagent reading *The design format* and a reference file, which
  costs the read per subagent and lets three of them answer the four decisions three ways.


## The one thing the argument did not anticipate

The gate makes step 2 a smaller job, not just an earlier-gated one. Its opening used to
carry the whole burden of *make them genuinely different directions* — a rule aimed at a
context that was about to invent the directions. Once the positions are approved, that
sentence is addressed to nobody: the writer is not choosing what to differ about, it is
delivering one position. So step 2 now opens by saying that, and the *different directions*
instruction moved upstream into the thing that produces them.

That is worth noting because it is the pattern rather than an accident. Moving a decision
earlier does not add a step; it takes the decision out of the step that was carrying it
badly. Anywhere else in this skill where a late instruction is really a decision made in
the wrong place, the same edit is available.


## What is still unwatched

Both open questions from the argument survive the build, because neither is a thing the
edit could settle:

- **Whether the escape hatch is used.** An approved claim is a spec, and the skill now
  asks a subagent to stop and report rather than quietly satisfying one. That is the
  behaviour to watch the first time this runs. Nothing checks it — `atelier check` sees a
  design that renders, and 3c sees a design that matches its claim, which is exactly what a
  quiet drift produces once the claim has been edited to fit.
- **Whether the fan-out plus the gate produces more varied rounds than one context.** The
  skill states plainly that the fan-out buys context and not variety, which is the honest
  version. The combination is an inference and remains one.
