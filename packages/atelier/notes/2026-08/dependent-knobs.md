# A knob can be gated by another knob, and nothing anywhere knows

*August 2026 — designed, not built.* Two defects behind one cause: the panel invites a drag
that cannot do anything, and `read` reports a correctly-inert knob as dead. The panel half
stands alone and is the one worth doing first.


Give a design `showIcon: toggle` and `iconType: enum`. With `showIcon` false, dragging
`iconType` does nothing — correctly. Two separate things break on that, and only one of
them is about validation.

**The panel invites a drag that cannot do anything.** None of the six fields in
`app/ui/fields/` — `Colour`, `Enum`, `Options`, `Range`, `Text`, `Toggle` — has a disabled
or inert state. So `iconType` sits there looking exactly as live as every knob beside it,
the user drags it, nothing moves, and nothing says why. That is `notes/2026-07/silent-failure.md` (15)'s
silent-failure class arriving through the panel instead of through the manifest, and it is
the one route into that class currently unguarded.

The treatment is already decided and already built. `notes/2026-07/the-exhibit.md` (21) settles that
viewport and zoom go "`inert` for a widget rather than hidden", and `app/ui/header/Cell.tsx`
implements it — an `inert` prop that renders a `div` instead of a `button` and stamps
`data-inert`. The decision, the reasoning and the visual vocabulary all exist. They are in
header chrome and the panel's own fields cannot express any of it.

**And it makes `reading-a-render.md`'s knob check cry wolf.** `iconType` moves nothing at
defaults, so the read reports it dead while the design is correct. Nothing breaks — that
entry deliberately has no gate to hang — but an advisory flag that is wrong on every design
using a dependent knob is worse than no flag, because the cost of a report is entirely in
whether it is worth reading.

The check already has the shape needed. It is "moves something *somewhere*" across
specimens, because `danger` legitimately only reaches `error` and `wrapped`. A dependency
widens *somewhere* from specimen-space into knob-space — the same question over a bigger
search. And the search is affordable for the reason the whole read is affordable: compute
is free and only findings cost tokens. Re-testing each apparently-dead knob against every
toggle and enum flipped is about a hundred renders for ten knobs, seconds of wall clock,
and no output at all if it resolves.

**Ask first whether it should be one control.** `icon: { type: 'enum', options: ['none',
'chevron', 'arrow'] }` makes the dependency structurally impossible, costs a knob rather
than a manifest field, and adds no concept. It is not always right — it loses "remember my
icon choice while it is switched off" — but it is the cheaper fix and it should be tried
before a new field is introduced.

So: **infer, then suggest the declaration.**

```
knobs moving nothing:
  iconType   inert at defaults; live when showIcon=true
             → declare `when: { showIcon: true }`, or fold both into one enum
```

No false positive, and the report says which of the two fixes is wanted. A declared `when`
then pays three consumers rather than one: `read` skips the knob honestly, the panel
renders it inert, and `--sweep` refuses to sweep a knob in a state where it cannot move.

Two things to decide. Whether `when` is a manifest field at all, given
`templates/skill/SKILL.md`'s "The manifest is one level deep" — a `when` clause is
arguably still one level, but it is the first field that refers to *another* control, which
is a new kind of thing for `Control` (`templates/atelier.ts`) to hold. And whether an
inferred dependency is enough on its own, leaving `when` unbuilt: the report stops lying
either way, and only the panel half actually needs the declaration.

Worth noting the panel half stands alone. It is a real defect today, on designs that will
never call `read` at all.

