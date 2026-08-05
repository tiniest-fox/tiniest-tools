# Step 3 was split, and the numbering moved under it

*August 2026 — built, in `7d8b76c`.* Supersedes `reviewing-a-round.md`, which opens
*"designed, not built"* and has been wrong about itself since that commit. Read this one for
what shipped; read that one for the argument, which is unchanged and still the reason.

One half of it did not ship, and saying which is most of the point of writing this down.


## What shipped

`templates/skill/SKILL.md`'s step 3 is now three sub-steps, and step 4 is named as the
terminal state rather than the last of four chores. The framing survived intact: 3c asks
**where does this design fail its own argument**, against the rubric each design wrote about
itself in `meta.claim` and `meta.why`; it reports problems and never a score; it runs once and
stops. The two measurements the note leaned on are in the skill text, in the place a reader
meets the instruction rather than in a note nobody in a host repo can see — about a fifth of
expert recall, and severity ratings agreeing at near chance.

The reconciliation the note asked for landed too. Step 3's old subagent bullet was framed as a
token saving for routine looks, which pointed the wrong way at exactly the look that decides
most; it now reads *"not to save tokens, but for accuracy … It buys no tokens and that is
fine."*


## The numbering moved, and the reason is worth keeping

The note specced **3a** as *check what you built* — the cheap read, moved back into step 2 —
and **3b** as the review. What shipped is:

| | |
|---|---|
| 3a | `atelier check` — did it render, is the manifest valid, does every knob move something |
| 3b | the read, while you are still writing |
| 3c | the one-pass review against the claim |

So the note's 3a and 3b became 3b and 3c, and a new 3a took the front. That is not a
renumbering for tidiness. `atelier check` shipped in the same commit as an *ordered* gate that
stops at the first stage that fails, and it has to run before anything looks at anything: a
screenshot of a design that threw is a picture of a stack trace, and a read of one reports
`0 text nodes` as though that were an answer. The note wrote its numbering before there was a
command with that property, so it had nowhere to put it.


## Two things the skill says that the note did not

Both are consequences nobody wrote down in advance, and both narrow the gate rather than widen
it:

- **Skip 3c when the round is not offering a choice.** A repair, or a v2 dialling in a
  direction the user already picked, has no claim on trial — nothing for a reviewer to hold a
  design against, and so no reason to shoot either.
- **3c is the only place a round shoots at all.** That falls out of *read the values, photograph
  the composition*: every other question in the loop has a determinate answer and a cheaper
  instrument. It is also the one place a picture is *not* optional, since whether the emphasis
  lands where the claim says it does is exactly what an image is the right instrument for.


## What did not ship

**Step 2 still has one agent writing every design.** The note's second half proposed that
authoring fan out — the main agent fixes the axis *with the user*, writes `shared.tsx` and the
fixtures, then hands each subagent one declared position on that axis — and it flagged itself
as *"the part to argue before building"*. It was not argued and it was not built. Step 2 today
says to make the designs genuinely different directions and leaves the doing to one context.

The reason to keep this visible rather than let it sit in a frozen note: the safety property is
the *order*, not the fan-out. Subagents each told "build a design" from one prompt is precisely
the condition measured to produce individually-creative and collectively-similar output, so
fanning out without fixing the axis first would make the exact failure the axis rule exists to
prevent, and it would make it faster. There is a `TODO.md` entry for it now with the trigger
that would settle it.

The rule the whole thing rests on is unchanged and worth restating, because it is what stopped
this from becoming a loop: **check the determinate, judge the tasteful once, then stop.**
Nothing here iterates.
