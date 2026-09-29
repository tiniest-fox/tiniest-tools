# Fixtures, and the context a component needs

**August 2026. Built — fixtures, the wrapper, and the broken screen all ship.**

Measured against one real client (`orkestra-ts`), whose catalogue had **60 entries with 34
of them blocked and not a single preview written**. Blocking was the common case, not a
tail, and the question was whether anything cheaper than a preview-per-component existed.

## What the checker turned out to be able to do

`typescript/unstable/sync` exposes `isTypeAssignableTo`, and it is **exact**. Two
predictions were made against it before trusting it and it was right both times where the
prediction was wrong:

- The client has *two* Trak DTOs sharing only `id`, `description` and `state`; one carries
  custody and a log, the other carries running and touched. They are not interchangeable
  and it said so.
- `proposal` is genuinely absent from `StepOutput`'s union and present in
  `ComposerOutput`'s. It distinguished them.

Arrays unwrap through `isArrayType` and `getTypeArguments`, so one `Turn` reaches both
`turn: Turn | undefined` and `turns: readonly Turn[]`.

**Matching by type *name* was never possible and that is the load-bearing finding.** These
props are Schema-derived and print as a page of structure rather than as `Trak`, so a
registry keyed on a printed name would have matched nothing. Assignability was not the
clever option, it was the only one — which also removed the unwrap-rule guessing that would
otherwise have been the main source of silent wrong answers.

## The count, and the correction to it

The first pass reported **22 fixture values would clear all 34 blocked entries**. That was
wrong, and the error is worth recording because it is easy to repeat: the scan took only
the *first* blocking prop per entry, and unblocking one reveals the next. `ArtifactCard`
wanted `document` and then wanted `decisions`.

Counting every blocking prop: **54 of them across the 34 entries, needing 34 fixture
values.** The leverage at the top is real — the two Traks cover eight entries between them,
`bands` three, `failed` three — and the tail is one-to-one.

So **the file-count argument is roughly a wash against previews, and was never the case for
this.** The case is that a preview supplies one frozen value where a fixture set becomes a
*control*: `Trak.state` is a twenty-member tagged union that seven components branch on,
and a preview freezes one of the twenty on each of them. That is a capability the preview
path structurally cannot have, and it is why this shipped.

## Two mechanisms, deliberately different

Fixtures are **discovered** by filename; the wrapper is **declared** in config. The rule
underneath is cardinality: many scattered things need a convention because declaring twenty
paths is a list somebody maintains, and exactly one app-wide thing is better named, because
naming costs a line and removes every ambiguity a search introduces.

The constraint that decided where fixtures live is that they must sit inside the host's
TypeScript project or they have no type and match nothing. That is also what ruled out
`.atelier/` — which is outside the host tsconfig by design — and what ruled out pointing at
a directory beside the tests, since a root `test/` is typically a *different* project from
the client's.

The wrapper had the opposite constraint: the config that names it is read in **Node**, to
build the Vite config itself. A config module exporting a React component would have to be
evaluated by Node to learn the include paths, which means importing a router and a
stylesheet to read an array of strings. Hence a declared path rather than an exported
component, and hence the config stays JSON.

## Blocked, broken, and what a walk may claim

The catalogue gained a second failure state and they must not be confused. **Blocked** is
static and known before anything runs. **Broken** is only knowable by rendering, and there
is no static signal that separates a hook needing a provider from one that does not —
which is why detecting it ahead of time was rejected rather than deferred. Every route to
it is either a maintained list of provider-requiring packages, which is the thing the
catalogue exists to avoid, or a heuristic wrong in both directions.

What is possible is diagnosing it *afterwards*, and better than a prediction would have
been: the frame now carries the stack back, and the screen reads the failing dependency off
it. `Cannot read properties of null (reading 'isServer')` names nothing; `@tanstack/react-router`
names the fix.

The CLI's summary changed from *"n render from types alone"* to *"n not blocked"* in the
same pass. It is static analysis and it has not drawn anything, and four of the entries it
was calling renderable demonstrably did not.

## What the wrapper cost, and the trap in it

Every entry renders inside it, including the ones that already worked — there is no honest
way to wrap selectively, since "does this need providers" is the unanswerable question
above. So a wrapper that throws breaks everything, and a wrapper that *draws* silently
reframes everything.

The trap is specific and the obvious first move walks into it: reaching for the app's real
router means reaching for `routeTree`, which in this client is rooted at `AppChrome` — so
borrowing it would have wrapped every entry in the application's own chrome. `RouterProvider`
renders the router's tree rather than its children, so the wrapper has to build a throwaway
route whose component *is* the children.

Known cost, not yet paid down: that route is rebuilt when children change, so an entry
remounts on every knob turn. Invisible for a static specimen and a state-reset for anything
holding its own.

## Two silent failures met on the way

Both are the shape `notes/2026-07/silent-failure.md` describes — it ran, it looked fine, it
was wrong — and both were caught only by looking at a picture.

- The stack sat visible *underneath* the screen explaining it. `.at-stage` sets `display`
  in the stylesheet, which beats the `hidden` attribute's user-agent rule.
- The broken screen named no package, because the dependency-path regex was anchored on
  Vite's default cache location and atelier points `cacheDir` somewhere else.

And one operational trap worth knowing rather than fixing: adding an export to the virtual
manifest while a server has run against the old one fails as *"does not provide an export
named …"*, which reads like a code bug and is a stale cache.
