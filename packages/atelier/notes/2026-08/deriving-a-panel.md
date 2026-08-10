# Deriving a panel is the easy half; the sweep is what says which knobs are real

*August 2026 — spiked against one host repo, nothing built into atelier.* Written while
answering a different question — how far atelier is from owning lightweight Storybook —
and kept because the measurements survived and several of the findings were only
available by running the thing.

Everything below was measured against `orkestra-ts/client`: 54 non-test `.tsx` files, 56
exported components, a real router and query client, and DTOs that come out of Effect
Schema. Numbers are from that one repo and nowhere else. The scripts live in a scratch
directory and are not part of this package.

## Why this was worth a spike at all

The question was whether a persistent, kept-working component library could sit beside
the study/round hierarchy. The design settled in conversation was: entries discovered
automatically from a directory rather than authored one file at a time; the control
panel derived live from each component's TypeScript props type; missing data synthesised
and flagged; anything underivable breaking loudly, with preset / options / exclude as
the three ways out; a red build when an entry stops rendering; and a separate gate
command the host wires up, so a frozen round and a maintained catalogue never share an
exit code.

Live derivation from types is the keystone, and it is also the part the field has
already tried — Storybook derives controls this way. The purpose of the spike was to
find out whether it works well enough on real code to build on.

## TypeScript 7 removed the API this needs, and shipped a different one

The `typescript` package at 7.0.2 is the native compiler. `ts.createProgram` is
`undefined` and `node_modules/typescript/lib` holds only `tsc.js`, `getExePath` and a
version file. Anything written against the old compiler API does not run.

What exists instead is an unstable API over IPC to the Go binary, exported as
`typescript/unstable/sync`. It carries a full `Checker` — `getExportsOfModule`,
`getPropertiesOfType`, `getTypeOfSymbol`, `getSignaturesOfType`, `getParameterType`,
`getNonNullableType`, `typeToString`, `isTypeAssignableTo` — and `UnionOrIntersectionType`
exposes `getTypes()`. Several methods take arrays as well as single nodes, which reads as
deliberate batching to amortise the process hop.

**Cold boot 229ms; a full type-walk of all 56 components 655ms.** Whatever else is true,
performance is not the objection. A derived panel can be rebuilt on every dev boot
without anyone noticing.

The obvious cost is the word `unstable`. Both this repo and the host are on TypeScript 7
already, so there is no version to retreat to.

## Coverage, measured twice, and the two numbers disagree in a way that matters

The same codebase was measured by a checker-driven walk and, independently, by reading
every component by hand. On props they agree closely:

| | walk | hand-read |
|---|---|---|
| directly drawable knobs | 44.4% | 45.0% |
| needs a real fixture | 29.6% | 32.2% |

On *components* they diverged, and the hand-read was right. The walk counted 29 as
needing no fixture work; the honest figure is about **23 of 56 (41%)**. Two corrections
account for the gap. Six components have zero props and are routed pages — `App`,
`AppChrome`, `TrakDetailPage`, `TraksListPage`, `NewTrakPage`, `EngineStream` — and
**zero props is not zero setup**: each wants a router, a query client, or both. And a
component whose only prop is `children` renders degenerately when that is filled with a
text placeholder, which counts as covered and looks like nothing.

The props number is the flattering one and the component number is the one that decides
whether pointing at a directory produces a catalogue. Record both, quote the second.

## What the type gives you for free is better than expected

The enums are the argument for the whole idea. These came out of the types with no
authoring at all:

```
Button.variant = danger | ghost | primary | quiet      Chip.tone  = bad | good | neutral | waiting | working
Button.size    = lg | md | sm                          StepBar.level = map | step | trak
TrakIcon.name  = activity | archive | chevronRight | circleDashed | … (11)
```

That is exactly what a person would type into `defineControls`, and it cannot drift,
because it is read from the declaration every time.

Across 24 generated designs the derivation produced **88 knobs** with the right control
per type: a select for a five-way union, radio buttons for a two-way, a stepper and
slider for a number, a toggle for a boolean, a text field for a string or a `ReactNode`.

## Six things that only appeared by building it

**Filtering `node_modules` is load-bearing, not tidying.** `Button` has 7 authored props
and **278 inherited** from `ComponentProps<'button'>`. Unfiltered, 63% of every prop in
the codebase is ARIA and DOM noise and the panel is unusable. `Symbol.declarations[0].path`
makes this a two-line filter, and nothing works without it.

**A union props type returns only its common properties.** `getPropertiesOfType` on
`Loading | Stated` returns `shape` alone, so `EmptyState`'s required `icon` was invisible.
The component passed every check and then threw at render. This is the dangerous shape:
a static check that is confidently wrong. The fix is to split the union and treat each
branch as its own entry — which is also, exactly, how you get variants. The bug and the
feature are one mechanism.

**A branch is usually an intersection, not an object.** `Loading` is `Shared & { loading:
true }`. Filtering union constituents for `TypeFlags.Object` silently drops every branch
and the split never happens, with nothing printed.

**A no-op must return `null`, never `undefined`.** A component-valued prop
(`icon: LucideIcon`) has a call signature, so it classifies as a callback; stubbing it
with `() => {}` returns `undefined` and React refuses it.

**And a null-returning stub is safe but not inert.** `Chip`'s `icon` *replaces* the dot,
so supplying a stub silently disabled the `dot` knob. An optional component-valued prop
has to be **absent**, not stubbed. Distinguish the two by the return type of the
signature: a component returns a node, an event handler does not.

**A literal is a discriminant, not a control.** `loading: true` selects a branch. Emitted
as a toggle it both violates the type and moves nothing on screen.

**Provider needs are transitive.** `TrakHeader` never imports the router; the `Button` it
renders does. Scanning a component's own imports is not enough.

**And what a catalogue needs is `Providers({ children })`, which a host does not have.**
The host's `live.tsx` exports `App({ at })` — it mounts the router and renders *routes*.
That is the right shape for an injection round and the wrong one for an entry that has
to wrap arbitrary children. A router in particular cannot be provided this way at all,
which makes "renders a `<Link>`" its own rejection category rather than a bug.

## The sweep was the most valuable part, and it is already built

Once the derived knobs were live, `atelier check` swept them and reported **11 of 88 knobs
move nothing anywhere**. Not noise — every one had a specific cause, and the causes sort
into a small set:

| why a derived knob is dead | seen on | what would fix it |
|---|---|---|
| it only moves the accessibility tree | `Field.label`, `TabBar.label`, `ChatBar.label` — all `aria-label` | reading the a11y tree, which nothing here does |
| it only sets a DOM attribute | `Field.id`, `StepBar.prev` / `next` (a link destination) | nothing; genuinely invisible |
| another knob's value hides it | `placeholder`, under a `value` synthesised non-empty | `when`, which already exists |
| it needs an interaction to be visible | `FinishedMenu.disabled`, inside a menu that starts closed | forced pseudo-states, deliberately out of scope |
| the synthesis broke it | a stubbed component prop; a literal emitted as a toggle | fixed above |

The first two rows are the interesting ones. **The dead-knob check compares a visual
fingerprint**, so any prop that moves only the accessibility tree or an attribute reads
as dead. That is not a fault in the check; it is a concrete trigger for the axe-core idea
the ideas file has been holding without one, and it arrived from a direction nobody was
looking in.

The third row is the general shape of the problem: **a type describes a prop space, and a
design has a smaller live surface.** Derivation cannot know the difference. The sweep can.
So the honest loop is derive → sweep → drop or gate whatever moves nothing, and the
derived manifest should be treated as a first draft that the sweep edits.

Final state of the generated round: 24 designs, 88 knobs, 17 designs clean, and
`atelier check` exits 1. The red-build gate that was specified turns out to exist already
and to work per component, with no new code.

## Two failures that are about frames, not types

`trak-header` fails because it renders a router `Link`. Expected, and a category.

`drawer` fails differently and more interestingly: it does not throw, it **never signals
ready**. It is `fixed inset-y-0 right-0 top-11`, so it is out of flow, its mount has
nothing to measure, and the frame waits. The same component, placed on a shared sheet
with twenty others during an earlier pass, painted a 780px panel over two-thirds of the
document while its own row sat empty — and every count said all twenty-two had rendered.

That is what settled one entry per component rather than one sheet. atelier already gives
every design its own iframe and already fails a broken one in its own frame, so the
isolation is free, and each entry gets an address as a side effect.

## `fit` is the wrong frame for a catalogue

`fit` exists so a proof need not declare a width: the design lays out at the full viewport
and only the *picture* is cropped to what was painted. In a round that means a 90px chip
sitting on a full-page stage, and a grid of twenty-four such tiles is twenty-four mostly
empty rectangles. The grid's left column — name, source path, the derived summary, the
knob count — reads very well. The previews beside it are useless.

The fix is cheap and pleasing: **derive, render once, measure the painted box, regenerate
with that width baked in as a widget frame.** atelier already computes that measurement
for a `fit` shot, so the number exists and is being thrown away.

Two smaller things the pictures showed. The designs rail collides into unreadability past
about a dozen entries, which is the same class as the to-dos' entry about tiled surfaces
degrading at that count, arriving on a different surface — and a catalogue makes it
permanent rather than occasional. And the grid footer prints "1 knobs".

## Effect Schema turns the hardest third into the easiest

19 of 56 components take a prop from `@orkestra/shared`, accounting for 26 of the 39
hard props. Every one of those types is `Schema.Schema.Type<typeof X>` over an Effect
Schema. `effect` ships `Arbitrary` and `FastCheck`, and generating a value from the
schema works on all of them — `TrakSummaryDto`, `RefusalDto`, `StepOutputDto`,
`RecordedDto`, `DocumentDto` — including nested tagged unions and a record with an index
signature, which is the case no type-walker handles. Of 13 blocking DTO type names, 12
have a runtime schema among the 104 exported from the host's DTO module; the thirteenth
is an `Extract<>` alias over one that does.

Two things to hold on to. The generated values are adversarial by default — `"k%y/Q~{^$,"`,
`-2.8e-45` — so they are valid and unreadable, and a catalogue wants the opposite; validity
is the hard half and it is free, readability is tuning. And **this is a host-specific
adapter, not a general mechanism**: a repo with plain TypeScript types gets nothing from
it. Whatever synthesis layer gets built should be pluggable, with "if the host has
schemas, use them" as one implementation rather than the design.

## What this says about the library idea

Promising, and cheaper than it looked from outside, on three specific grounds: the type
walk is fast and reaches imported and workspace types cleanly; the enums it produces are
the ones a person would have written; and the gate, the per-entry isolation and the
dead-knob check are all already built and already correct.

The parts that are genuinely unbuilt are smaller than expected and different from what
was predicted. Not "can we read types" — that works. It is: measuring a frame so a grid
is worth looking at, a pluggable synthesis layer, and a rail that survives two dozen
entries.

The part with no answer is unchanged and is the same one the to-dos have been circling:
a routed page. Six components here have zero props and need a router, a query client and
a matched route, and nothing about deriving a props type touches that.

## Not verified

- That `react-docgen-typescript` is the flaky part of Storybook's control derivation.
  Stated in conversation as prior art and never checked. If the plan ever leans on it as
  evidence, check it first.
- That `placeholder` and `FinishedMenu.disabled` are dead for the reasons given. Both are
  inferences from reading the component next to the sweep's verdict, not from isolating
  the cause.
- Anything about a second host repo. Every number here is one client, one team's house
  style — 47 of 56 components declare props as an inline anonymous object type, and none
  use `React.FC`, `PropsWithChildren` or `forwardRef`. A codebase that reaches for those
  may derive very differently.
