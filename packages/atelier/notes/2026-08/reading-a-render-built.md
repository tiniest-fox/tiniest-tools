# What `atelier read` turned out to be, against what it was designed to be

*August 2026 — built.* Supersedes nothing. `reading-a-render.md` and
`reviewing-a-round.md` stay as they are; this records where the build agreed with them,
where it did not, and what was left out on purpose. It also settles the question
`who-owns-the-server.md` left open.

Both of those notes were right about the shape and right about the argument. The
instrument-not-a-judge framing survived contact intact: there is no exit code, no score,
no assertion syntax, and no threshold anywhere in the walk. What follows is only the
places where writing it taught something the design could not have known.

## The three numbers, measured

The design asserted three contrast figures out of the shipped examples. All three came
back exactly, which is the strongest evidence available that the compositing is right —
they were derived by hand from the source, and the walk arrives at them from the DOM.

| | asserted | measured |
|---|---|---|
| `off` label, `#18181b` under `opacity: 0.55` | 3.94:1, painted about `#808082` | 3.94:1, painted `#808082` |
| `onPanel` hint, `muted` on the `#eef1f6` tint | 4.27:1 | 4.27:1 |
| the same `muted` on white, six specimens | 4.83:1 | 4.83:1 |

The `off` specimen turns out to be worse than the note knew. Its *hint* is `muted` at the
same 0.55, which paints `#b1b1b6` and comes back at **2.14:1** — the worst thing in either
example round, and nothing had ever named it.

## Where the design was wrong

**Clipping needs no `expect` field, and the residue the note reserved for one is empty.**
`reading-a-render.md` reasoned that a design scaffold is the one place intent is declared,
and kept a declared `expect` alive for the case where truncation is the point. Intent for
this check is already declared — in the CSS. A design that wrote `text-overflow: ellipsis`
has said so; one that wrote plain `overflow: hidden` has not. Reporting a *kind* rather
than a boolean reproduces the note's own table exactly, with nothing added to the manifest.
The probe round has both specimens side by side and only the undeclared one is flagged.

**`AllSpecimens` was unaddressable, and the design-scale table was not obtainable at all.**
A React `key` is not a DOM attribute, so nothing in the document said which section was
which specimen. The alternatives were trusting DOM order to match `specimensOf` — the
silently-wrong class — or one page load per specimen, in the command whose whole argument
is that it is cheap. It cost one attribute, `data-atelier-specimen`, and the note could not
have known because it never got as far as the markup.

**Rooting the walk at the mount would have poisoned every report.** `AllSpecimens` puts
harness chrome inside the design's own document: a 10px monospace caption at `opacity:
0.45` over every cell, and a container with its own gap and padding. A census rooted at
`#root` reports the harness's type stack as the design's, and that caption is a real
sub-4.5 text node that would have been flagged on every design in every round — a
permanent false positive attached to the tool rather than to anything anyone wrote.

**A widget rendered alone reports the viewport, not itself.** The same specimen came back
260 wide inside its set and 1280 on its own, which is the divergence `app/frame.tsx`
already had to fix once for `__atelierFrame`. Narrowing the window to the declared width
is what `captureDesign` does for the same reason, so a read and a shot now describe the
same object.

**The Proxy that `IDEAS.md` proposed for dead knobs cannot work, and that entry is gone.**
It read: detect a dead knob with a Proxy over the design's props, recording which are
actually read during render — "exact, no parsing, and only possible because props are the
whole contract." `app/frame.tsx` renders `<Design {...props} />`, and a JSX spread
enumerates every key before the component is called; specimens hand the whole object over
and designs destructure it in the parameter list. Either way every key is read, so the
Proxy would report every knob as live, always. It was struck rather than deferred.

**`--css font-family` does not answer the question it was added for, on its own.**
`getComputedStyle` returns the whole declared stack and never says which member won, so
the flag added for `chrome-typeface.md`'s silent fallback would have reported the stack and
nothing else. `document.fonts.check()` is no help — it answers true for a family that is
not installed, because system fallback counts as available. Canvas measurement against the
generics is what works, and the census counts the *painted* family for the same reason: a
design using one face and a missing one would otherwise tally as using two.

## Where the design was right and it is worth saying so

**`elementsFromPoint`, plural, is the whole check.** The probe round carries a transparent
click-catcher precisely because the singular API cannot descend past it, and it would have
put a flag on every text node under any modal in any design. The three-way probe — banner
at `z-index: 99`, at `-1`, and at 99 with `pointer-events: none` — reports covered, clear,
and clear. The third is the stated blind spot and there is no API that closes it, so the
report names it rather than letting someone discover it.

**A gradient gets a bound rather than a shrug.** axe returns *incomplete* for text over any
gradient, which reads as a pass. Compositing each colour stop and reporting the range costs
a few dozen lines; the probe's grey-across-white-to-near-black comes back `3.67–4.83:1`,
and it is ranked on the bottom of that range, because what matters about that text is the
end where it disappears.

## The server question, settled

`who-owns-the-server.md` said to settle this while `read` was being designed rather than
after. `read` attaches to a running `dev` and boots its own when there is none; `dev` is
now idempotent, records `{port, pid}` under `.cache/`, and a second one prints the first
one's URL and exits successfully. The ownership question dissolves at the call site instead
of being managed.

The measured saving is smaller than that note's framing implies — attaching is quicker but
not dramatically, because the dep cache already survives across processes and Chromium
launch dominates what is left. The reason to keep it is not the milliseconds: it is that
`atelier dev` is now safe to run without knowing whether one is up, which is the thing that
was actually broken.

**The identity probe is the part that matters.** A stranded record plus a reused port is
how you attach to another repo's gallery and read the wrong designs confidently — the
silent-failure class exactly. `/__atelier/whoami` answers which `.atelier` is being served,
and the probe was checked against five cases including a live atelier for a different
directory, which it refuses. It probes `localhost` and never `127.0.0.1`: the server binds
the IPv6 loopback alone, so the IPv4 literal would have concluded "nothing is running"
every time and the feature would have done nothing while appearing to work.

## `atelier check`, and the cost estimate that was wrong

The knob sweep was nearly cut for being expensive. It is not expensive, and the reasoning
that said it was is worth recording because it was wrong twice over.

The estimate was one page load per knob. Nobody had asked why a knob needed a page load —
the answer was only that the frame had no setter on it, because the panel drives values by
`postMessage` and that handshake is not registered when the page is opened top-level. With
a setter added, the cost fell to 33 ms a knob; and *that* turned out to be entirely the
wait for a frame, since React batches. `flushSync` removes the wait. Measured on the widest
design here, 27 knobs:

| | |
|---|---|
| reload per knob | 5,113 ms |
| in-page, waiting a frame | 902 ms |
| in-page, `flushSync`, one round-trip | **59 ms** |

So there was no expensive half, and the free-versus-costly split the design had been built
around dissolved. What survived was a better reason to keep the gate a separate command:
it is **ordered**, and ordering is the whole of it.

**A wall of findings with one cause is how a gate gets switched off.** Two rounds in this
repo's own `.atelier/` proved it in one afternoon. `scaffold-chrome-v2/v1/foundry` renders a
`TypeError` and therefore reports all twenty of its knobs as dead — nothing is on screen for
a knob to move. `chrome-menus/v1/menus` has a manifest predating the current control types,
so none of its knobs is wired to a prop and all twenty-seven read as dead. Swept blind, one
cause becomes twenty findings. So `check` asks *did it render*, then *is the manifest valid*,
then *do the knobs move anything*, and stops at the first stage that fails.

`when` pays for itself here immediately: `example-field-states` v2 declares `reserve` gated
on `hint` being off, and a naive sweep calls it dead — correctly, at defaults, which is the
entire point of having declared the dependency. Satisfying the gate before flipping the knob
turns that false positive into a pass.

**It found a real defect on its first run against shipped code.** `example-marketing`'s
`broadsheet` took a `radius` knob from the shared control factory and never read it, so the
slider moved nothing while the other two designs in the round used it three times each. The
fix was to apply it, with the design's square-cornered position kept as the default: a
control that does nothing when you drag it is worse than one that is absent.

## One departure from `reading-a-render.md`

That note says `read` has no exit code, and it now has one — narrowly. The line moved from
"read never fails" to **the design is broken versus something about the design is
questionable**, and only the first is determinate. A read of a design that never mounted
reports `0 text nodes` and exits 0, which reads as an answer; `atelier shot` had already
drawn exactly this line by refusing to write a PNG for a design showing a stack trace, and
only ever lacked the exit code. Everything the note was actually arguing about — contrast,
clipping, occlusion, sprawl — is still reported and never enforced.

## Nothing was watching the console

`page.on('console')` was wired nowhere in the repo. React reports a missing `key`, an
invalid prop, a hydration mismatch and a failed effect through `console.error` and never
throws, so a design could log a stack trace on every render while every command called it
fine. It is watched now, and it is what caught `foundry`'s `TypeError` with its stack.
**Errors only** — `app/frame.tsx` writes its own manifest lint out through `console.warn`,
so watching warnings would be the harness reporting itself.

## Left out on purpose

**Spatial divergence.** Scout compared variants of one layout, where elements correspond;
a round holds different files with different trees, so the metric needs a pairing rule and
the only candidate is `data-atelier` name. Today's density makes that vacuous:
`example-field-states` carries no tags and all three `example-marketing` designs carry
exactly one, the same one. It is circular — divergence-by-tag only works once `read` has
made tagging a habit, which is what this build is for — so it wants to come after, on
evidence.

**axe-core in the frame, and contrast as a check rather than a fact.** The note left both
open and neither is settled here. Contrast ships as a fact.

## Knock-on, as predicted

`--scope` is now how an agent addresses its own questions, so `checkTags` no longer warns
about a tag that is not a declared scope. That warning fired on every design in a real
round, on every shot, while producing the crop anyway — and under this reframe it was
fighting the primary use case rather than catching a mistake. The skill now says to tag
liberally.

`--all` is gone from `shot`, which is the entry that said it would go. It was read before
the positional, so `shot <ref> --all` ignored the ref and swept the repo;
`pnpm check:examples` went from over ten minutes to about nine seconds, which confirms that
entry's own second paragraph — sweeps, not boots — against its headline.

The skill's looking table gains a row above every other, step 3 splits into checking, one
dispatched review pass, and the human gate, and "do not shot while writing the first pass"
inverts into *do read while writing*.

## The fixture

`.atelier/2026-08/read-probe/` is force-added and is not a design. Four of these checks fail
*silently* — occlusion, the transparent scrim, the missing font, undeclared clipping — so an
empty report is not evidence that any of them work. It is the only thing that makes them
speak, and without it nobody can re-verify the walk after changing it.
