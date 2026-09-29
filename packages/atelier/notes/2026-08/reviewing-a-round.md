# Step 3 is one gate doing three jobs, and does the one it is worst at

*August 2026 — designed, not built.* Depends on `reading-a-render.md`, which is what step 3a
would call. Like that note, an earlier version of this one specced 3a as a loop and was
wrong; the closing paragraph records the reversal.


`templates/skill/SKILL.md`, Workflow step 3, says: *"Read them, critique them honestly, and
fix what is wrong."* That is unaided self-diagnosis of a render, which models are measured
to be poor at and which does not improve on iteration. It is also the only gate in the
workflow, and it silently carries three separate jobs: does this *work*, does it *deliver
what it claims*, and do these designs *actually differ*. It performs the first two by
eyeballing a screenshot and never attempts the third.

The split, once `read` exists:

- **3a, check what you built.** Not a gate and not a phase — a habit that belongs back in
  step 2, while the design is being written. `read` the region you just changed and
  confirm the intention survived; it costs about thirty tokens, so the rule "do not shot
  while writing the first pass" inverts into *do read while writing*. The reason step 3
  currently comes after everything is that looking was expensive, and once it is not, the
  check moves to where the change is.

  This is the row that changes the looking table, and it goes above every existing row:
  the cheapest look is not looking.
- **3b, review.** One pass, no loop, dispatched to a subagent that has not seen the designs
  get written and is handed the shots and `atelier brief`. Its question is not *is this
  good* but **does this design deliver the claim it makes, and where does it fail its own
  argument** — a rubric each design wrote about itself in `meta.claim` and `meta.why`.
  Never a score, and the evidence for that is stronger than "models rate badly in the
  abstract": on real heuristic evaluation of interfaces a frontier model found **21.2%** of
  what human experts found, and severity judgements across models score a
  Krippendorff's α near **zero** — which is to say the severity number carries no
  agreement at all and would be noise printed with a decimal point. Iterating the pass is
  separately measured to be flat at best and harmful at worst. So it runs once, it reports
  problems rather than ratings, and then it stops.

  Set expectations accordingly in the skill: at roughly a fifth of expert recall this pass
  is a filter, not a gate. It exists to catch the design that fails its own stated claim
  before a person spends attention on it, and the honest framing is that most of what is
  wrong will still be found by the human in step 4.
- **4, the human gate.** Already exists; needs naming as the terminal state it is.

Step 2 changes too, and this is the part to argue before building. Authoring fans out — the
main agent fixes the axis *with the user*, writes `shared.tsx` and the fixtures, then hands
each subagent one declared position on that axis. The axis-first order is the whole safety
property, not a nicety: subagents each told "build a design" from one prompt is precisely
the condition measured to produce individually-creative and collectively-similar output.
They read `shared.tsx` and never write it, and each owns one `.tsx`, so there is no
contention to isolate.

The rule underneath all of it: **check the determinate, judge the tasteful once, then
stop.** An earlier draft of this entry said "loop on the checkable" and specced 3a as a
gate spinning until clean. That was wrong in the same way `reading-a-render.md` was wrong: the
agent does not need to be prevented from proceeding, it needs to be able to see what it
just did without paying for a picture. Nothing here loops.

One thing to reconcile while editing: step 3's existing subagent bullet is framed as a
token saving for *routine* looks and ends "Look yourself when the answer decides
something." That points the wrong way here — the most decision-laden look is exactly the one
being delegated, and for accuracy rather than for cost. It buys no tokens.

Edits land in `templates/skill/` only. `ensureSkill` (`src/cli/init.ts`) re-syncs the tree
into `.claude/skills/atelier/` on every command, so the local copy is not edited by hand.
