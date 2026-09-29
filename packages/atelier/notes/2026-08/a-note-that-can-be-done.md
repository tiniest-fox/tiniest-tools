# A note that can be done

**August 2026, decided and drawn, not yet built.** This replaces the section of
`2026-08/pointing-at-a-design.md` headed *What was deliberately not built*, in one
respect only: that note says a pin has **no resolve state, no edit-after-write**, and
that is no longer true. Everything else in it still stands — the three signals, the
coordinate-versus-element argument, the reason there is no crop, the reason a pass is
not persisted. Read it first; this is an amendment to one paragraph of it.

The design work is `.atelier/2026-08/pin-surface/`, two rounds, both picked.

## What changed, and why the original was wrong

The original reasoning: `notes.md` is append-only because a note is a record of what was
true when it was written, and editing one later makes it the same kind of unreliable as
remembering it. Every tool in the field makes comments mutable and resolvable, so I ruled
resolution out to keep the file honest.

That conflated two things. **Append-only is a property of the text; it says nothing about
whether the line can be marked.** A note whose words are frozen and whose status is
mutable is not a note anyone edited — it is a note somebody dealt with. The original
position protected the text by refusing a capability the text was never threatened by.

What made it obvious was the panel. Once the user asked for `notes.md` to be *shown*
rather than only written, the file stopped being a sink and became a surface — and a
surface that cannot say what is outstanding is a list you have to read in full every time
to learn nothing.

## The model

**One bit, named `addressed`, carrying who and when.**

One, because in an append-only file there is no delete: the line is there forever and the
only thing anyone can do is stop showing it, so *deleted* would be a second word for the
one mechanism. The four reasons a note stops mattering — done, decided against, overtaken,
mistaken — divide into two that carry information forward and two that do not, and both of
the first two are already expressible as **text**, which is what the file is for. Keeping
the flag at one bit means it can never disagree with the words beside it.

*Addressed*, not *resolved*: resolved is borrowed from comment threads and implies a
conversation concluded. Nothing here is a thread.

**Who and when, because that is what closes the loop.** An agent that does the work and
marks it is making a claim, and a claim you can see is one you can check. Without an actor,
*addressed* reads identically whether you did it or were told it was done, and those
deserve different amounts of trust.

**The state lives beside the file, never in it.** `notes.md` stays byte-for-byte
append-only; the marks are a sibling. Two files can drift, which is the cost — the
mitigation is that the sibling holds one bit and a name, so there is very little for it to
be wrong about.

## Orphaned is derived, not set

The one distinction worth drawing beyond the single bit, and it costs no state at all:
either a pin's anchor resolves or it does not. Nobody marks this.

It has to read differently from *addressed*, and that is the whole point of separating
them. A note that fell off has **not** been dealt with — it is still asking for something
and has merely lost the ability to say where. Show it dimmed and it reads as handled, which
is the specific misreading that would cost someone real work. So the panel says it in
words, not in a colour.

This is also the loudest complaint in the surveyed field — a Figma thread open since 2021
with 163 replies, all variants of *my comments detach from what they pointed at* — and it
is sharper here than anywhere, because an atelier design re-renders from its `.tsx` on
every save while every tool surveyed annotates something stable.

## What this makes a prerequisite

Persisting notes with a state means reopening a round should bring back the marks for
whatever is still outstanding. *Where were last week's unaddressed notes* is the capability
the whole model is for, and it is precisely the one a stage-relative coordinate cannot
provide, because the design has been edited since.

So **element anchoring stops being an improvement and becomes a prerequisite.**
`pointing-at-a-design.md` treats the anchor as settled at a coordinate carrying element
identity as description. That ordering inverts here: the element is the anchor, the point is
a tiebreak inside it, and the durable identity wants a compile-time id — which is available
to this tool and almost no other, since the Vite plugin is ours.

## A second thing `pointing-at-a-design.md` got wrong: the pass is stored now

That note argued a pass must not be persisted, on the grounds that an unwritten pin
outliving the looking becomes a second record competing with `notes.md`. The reasoning is
sound and it was answering the wrong question.

**What destroys a pass is not a stray reload — it is editing the design you are pinning**,
which is the single most likely thing to happen next. A change to any design invalidates
the virtual manifest, `app/main.tsx` imports it, `main.tsx` cannot Fast Refresh, so Vite
re-executes it and React remounts the entire gallery. Measured in a browser: two committed
pins, one source edit, zero marks left and no warning of any kind. The `beforeunload` guard
does not fire, because nothing unloads.

The distinction the original argument needed and did not draw is **record versus draft**.
`sessionStorage`, scoped to the tab and the sitting, cleared when the pass is written:
nothing outlives the looking, which is all the rule ever asked for. `loadPass` in
`app/lib/state.ts` carries the reasoning; the remount that caused it is its own entry in
`TODO.md`, because it is older and wider than pins and had simply never destroyed anything
anyone would miss.

## What anchoring turned out to be worth

Built and driven in a browser rather than argued about. A marker follows its element
through a reflow to the pixel; survives the element being re-parented, where the stored
path breaks and the tag-and-text fallback does the work; and goes orphaned with the reason
in words when the element is deleted. The `within` fraction holds across all of it —
measured at `0.5 × width` and `0.49 × height` from the element's own corner, before and
after.

Two faults surfaced only because it was driven, and both are the shape worth remembering.
One was a dependency list that had lost a value during a refactor, so re-placement rode
entirely on a `ResizeObserver` — and the test *passed anyway*, because a knob that reflows
a design usually resizes the root on the way past. It was luck, and a knob that rearranges
within an unchanged root box would have left every marker sitting still. The other was the
pass loss above.

The known boundary is where the code says it is: a mutation that moves an anchored element
without a React commit and without changing the root's box does not schedule a re-anchor.
Confirmed deliberately — an element shifted 116px by raw DOM insertion did not move its
marker until a real viewport resize, and then re-anchored exactly. Nothing in a design does
that; it is what a browser tool poking at the DOM does. Left alone rather than answered
with a `MutationObserver` over the whole subtree.

## What was drawn

Two rounds under `.atelier/2026-08/pin-surface/`, both saved.

**v1 — where a committed pin's words live.** Three answers: on the point, in the stage
margin, in the panel slot. **At The Point** won: square markers at 16px, numbered, nothing
at rest. The composer opening at the click was a constant in all three rather than a
choice, because every tool surveyed does it without exception.

**v2 — what the panel holds, once it holds the file.** **Worklist** won: outstanding first,
addressed folded to a count, the brief off the top, orphans flagged in place. Three of its
saved values answer questions rather than express taste — the hover name chip is **on**, so
what you would pin is named before you commit; note authorship is **hidden**; and the actor
on the tick is **shown**. Who wrote a line does not matter and who claims to have dealt with
it does, which is a split neither of us saw coming and is the best thing in the round.
