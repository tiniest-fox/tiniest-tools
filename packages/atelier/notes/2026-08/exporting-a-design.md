# A design leaves alone when the reader is being shown, not asked

*August 2026 — built.* `exporting-a-round.md` settled what leaves the machine: the gallery
itself, live, on the saved values. That answered one reader and left another unserved. This
records the second one, and why the file for them is a different artifact rather than a flag
on the first.


## Two readers, and only one of them was being answered

The round export is for someone **choosing**. It carries the library, the round's other
designs, each claim and why, the notes and — with `--tweakable` — the panel. All of that is
the argument, and a person who has to pick needs the argument.

The reader who turned up next is being **shown**. A client, a stakeholder, the person the
work is for: for them the other three directions are noise, and the internal reasoning is
somebody else's. Handing them the gallery is handing them the studio. The request that
produced this said it exactly — *"share just the design itself rather than all the ideas"*.

The two are not the same file with a switch. What the second one removes is not chrome, it
is the record: the claim, the why, the notes, the siblings. Adding a `--bare` flag to the
first would have been a mode that deletes most of what the first exists to carry.


## The frame document was already the answer

`app/frame.html` renders one design into its own page, and every handshake in it is guarded
by `parent === window` — it was built to stand up with `atelier shot` driving it and no
chrome above. So the whole of a design export is: build that entry alone, inline it, and
tell it which design at which values.

There was nothing to write. What had to be **decided** was smaller and had two parts.

**Where the query goes when there is no URL.** A round's export hands each frame a `blob:`
URL and steers them apart with `#d=…`, because a blob's content is fixed and cannot carry a
query. A design's export has no host document at all — it is opened off a disk, out of an
email — so there is no address to put anything on. It is written onto the window before the
bundle runs, as `__atelierStandalone`, beside the two globals a round's export already
writes. Its presence doubles as the signal that nothing is around this document, which the
second decision needs.

**How the design sits in the window.** The frame does not lay itself out in the gallery: the
paper does, from the design's declared frame. Standing alone, the mount has to. The rule is
the design's own claim about how wide it is, not a preference of the harness:

- a **page** fills the window — it declared no width because it takes the viewport's;
- a **fit** fills it too — it is measured rather than sized, so a number here would be
  invented;
- a **declared width** is centred at that width, on its own ground and padding, because
  stretching it would show something that never exists;
- a **specimen sheet** fills, for the same reason `__atelierFrame` reports null for one —
  what is on screen is the set, and a set is page-shaped however its members are framed.

Which is the paper minus the caption, the rule and the shadow. Those are the gallery
presenting a design, and this file is meant to arrive looking like the design rather than
like a tool's screenshot of one.


## The ref decides, and no flag does

`atelier export <round>` is the gallery; `atelier export <design>` is the design alone.

That is the grammar the chrome already speaks — `?p=` is a round and `?d=` is a design — and
a second way of saying the same distinction would be a second thing to remember. It costs
one reading: naming a design used to export the round holding it, which was never useful,
only what fell out of `roundFrom` throwing the name away.

`--tweakable` is **refused** rather than ignored, because the panel is the gallery and there
is none here; silently dropping the flag would hand back a file that is not the one asked
for. `--password`, `--out` and `--r2` all apply unchanged.


## What it cost to make it the size of the thing it shows

A build inlines every dynamic import it can see, so scoping the manifest to one round —
which `exporting-a-round.md` introduced for a different reason, to stop one rotted sibling
failing the whole build — was not enough on its own. A file holding one design would still
have carried every sibling's code: never executed, never reachable, paid for on every open.
So the manifest narrows to a design as well as to a round, and the same narrowing removes
the same failure one step further: a sibling that no longer imports cleanly no longer takes
down the export of a design that runs.

Measured on this repo's own rounds: 250–512 KB against a round's ~470–800 KB, and there is
one bundle rather than two, because there is no chrome and React is built once.
