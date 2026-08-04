# TODO

Things noticed while using atelier that atelier should fix. One heading each; delete an
entry when it ships, and move it into `docs/` instead if it turns into a real decision.

Cite the skill by file and section, never by line number. Six of the references here once
did the latter and all six had drifted off their target before anyone noticed.

## The sheet cannot group a set, so a long inventory still becomes a page

`docs/controls.md` (26) makes an inventory a first-class specimen set — every state one
thing has to survive, all of them kept. What it could not fix in prose is that the sheet
has no structure above a specimen. A caption is `name`, `claim` and a `why` clamped to
three lines; there are no section headers and nothing to write a paragraph in between two
groups.

So a set of twenty-two exhibits that falls into six meaningful groups — gates, terminal
states, the ones that look like errors and are not — has nowhere to say so, and the honest
answer today is a page doing documentation, which is what
`templates/skill/references/specimens.md`, "A set that co-exists", tells you to choose out
loud. That is a real answer and it costs the whole layer: no per-exhibit ground, no
caption, no `--specimen` crop, no `json` per exhibit.

Cheapest shape that would fix it: an optional `group?: string` on a specimen, with the
sheet drawing a heading per run of specimens sharing one, in the chrome's own faces the way
captions already are. Ordering comes free — the export is already an ordered object. A
`note?: string` on the group is the second half, and is what carries the paragraph.

Two things to decide before building. Whether a group is a flat label or a declared list
with its own prose, which is the difference between a one-field change and a second
export. And whether the exploration cell and `atelier shot` respect groups at all, given
the entry below — a heading per group is exactly what would make a twenty-cell tile
readable, so the two entries should be read together.

## The tiled surfaces degrade past about a dozen specimens

The specimen sheet is fine at any count: it is a wrapping row of real papers at 1:1 and it
scrolls. Every surface that *tiles* a set into one picture was built for a handful, and
nothing warns you:

| | what it does | at n=22, 900px wide |
|---|---|---|
| `atelier shot` (no `--specimen`) | `ceil(√n)` columns into a fixed-width sheet | 5 columns; each exhibit at about a third of size, unreadable |
| the exploration cell | tiles all of them, at most 2 columns | 11 rows inside one grid cell |
| the index thumb | renders the all-at-once view into a card | a wall of specks |

The exploration cell is the one with a defect rather than a cost: it scales the tile block
by CSS transform, which is width-only, so the block keeps its *unscaled* layout height
under an `overflow: hidden`. A long set therefore takes a cell far taller than it draws in.

`--specimen <name>` is the answer for the shot, costs ~150 tokens, and is now in the
`shot` help and the skill's looking table. The other two have no escape hatch. Options, in
order of how much they cost: cap the tile at the first N and say so on the cell; scale
height with the transform so the cell is at least honest; or have both surfaces draw a
representative exhibit rather than the set, which is a different picture and a real
decision — a design's cell currently promises to show you everything it produces.

## `--scope` should crop to any tag, not only a declared scope

`atelier shot <ref> --scope <name>` is the cheapest look the tool has — in the
`atelier-icon` round it cost ~200 tokens against ~1,500 for the full sheet, a 7×
difference on a check that gets run dozens of times a round. But the only sanctioned way
to mark a crop region is `data-atelier`, and `checkScopes` treats every tag that is not
also a declared control scope as a problem:

    app/lib/validate.ts:222   data-atelier="mark" is not a declared scope

So pointing a screenshot at a region costs you an invented knob group. In that round the
specimen chrome wanted to crop to the hero icon and to the wordmark lockup — neither of
which is a thing anyone tweaks, and neither of which should appear in the panel. The
warning fired on every design, on every shot, for the whole round.

It is only a warning: the crop is produced and the PNG is written. That is arguably worse
than failing, because the useful thing works while telling you off for doing it.

**The two concepts are not the same and should stop sharing an attribute.** A *scope* is a
panel section and must exist on screen. A *crop target* is somewhere to aim a camera. The
first implies the second; the second implies nothing.

Two ways out:

1. **Drop the tag-with-no-scope check.** The reverse check — `scope "x" has no
   data-atelier="x" on screen` — already catches the typo case, since a misspelled tag
   leaves its scope untagged and that still fires. What is lost is catching a tag you
   *meant* to be a scope and never declared, which is a much rarer mistake than the one
   the rule currently punishes. Cheapest fix, one deletion.
2. **Give crop targets their own attribute** — `data-atelier-crop="hero"` — and have
   `--scope` accept either. Keeps both checks honest at the cost of a second concept in
   the skill.

Recommend 1. If 2, `--scope` is then the wrong flag name for what it mostly does.

Either way `templates/skill/SKILL.md` needs a line under the `--scope` row of the looking table
saying what you are allowed to tag, because right now it teaches `--scope` as the cheap
look and teaches `data-atelier` as a scope-only obligation, and never reconciles them.

## `--scope` has shrunk to a much narrower flag than it reads as

Read with the entry above, which it changes the answer to. Two things now do most of what
`--scope` was for, and neither needs a tag: a widget-framed design is captured at its own
box because `meta.frame` says how wide and the frame reports how tall, and `--specimen`
picks one widget out of a set. What is left for `--scope` is cropping to *part* of one
specimen — a hero icon inside a lockup — which is a real thing to want and a fraction of
what the flag's name promises.

So the entry above probably resolves by **shrinking** `--scope` rather than widening it:
if it only ever means "part of one specimen", the tag-with-no-scope check has less to
answer for, and a separate `data-atelier-crop` starts looking like the honest shape after
all. Re-read after using `--specimen` for a round or two; the case for option 1 there was
built when `--scope` was carrying work that has since moved.

## A widget still thumbnails as a page on the index

`ExplorationsIndex` spans every study and never imports a design, so it has no `meta` to
read a frame off — the manifest is built in Node from the filesystem, which is why
`atelier brief` boots a browser to get at `meta` at all. A widget therefore renders as a
speck in a scaled-down page in the three-thumb strip.

Bounded, because the common path there is the saved PNG rather than a live frame. Two ways
out, neither free: put the frame in the manifest (needs the CLI to parse a `.tsx`, and its
entire parsing budget today is one regex — see `IMPORT_RE`), or have the index render
lazily from an imported module the way the exploration screen does (needs the index to load
every study's modules, which is what it was built to avoid).

## `atelier new` should carry the round's fixtures forward

First of three entries about fixtures, and the word covers three different problems. The
skill only means the first of them:

| | today |
|---|---|
| **domain sample data** — the rows a design draws | a literal in `shared.tsx`, carried between rounds by hand (this entry) |
| **harness props** — what a live host needs to render at all | hand-written per round (next entry) |
| **a host that fetches its own data** | nothing at all (entry after that) |

Worth settling once, because it keeps coming back as *"should fixtures be a JSON blob the
harness loads?"*: **no**, and `templates/skill/references/specimens.md`, "Several candidates are
several specimens", has already decided the general version of it. The furniture is the ground; the contexts a round is actually about belong
to the round. Fixtures are contexts. They are also the one thing in a round that is pure
host domain, and the package has no domain — which is exactly why `Sheet` could move into
`app/lib/furniture.tsx` and a `runs` array cannot follow it. On top of that, a `.tsx`
literal is typed, holds JSX and functions, and carries the comments saying *why* a row
exists; `.atelier/2026-08/design-tabs/2026-08-01-v1/shared.tsx:7-11` is four rows chosen
to break the layout and a paragraph explaining that, which is the payload. JSON drops all
of it.

So the residue is not a format, it is a copy. `templates/skill/SKILL.md`, Workflow step 1,
already says a new
round "almost always keeps the previous round's `shared.tsx` and `_`-prefixed files",
teaches the `cp` gesture, and calls retyping a 20KB `shared.tsx` the single most expensive
habit available here. `.atelier/2026-08/handoff-copy/` is five rounds whose `shared.tsx`
runs 180 → 198 → 247 → 247 → 287 lines, so it does get carried — by a shell command the
agent has to remember, which is the one thing a context clear reliably destroys.

Two ways out:

1. **Carry by default.** `atelier new` against an existing study copies the previous
   round's non-design files, `--fresh` to opt out. The exclusion rule already exists as
   `IGNORED_VARIANT` (`src/lib/paths.ts:109`) — carry exactly what it excludes, so there
   stays one definition of "not a design". `src/cli/new.ts:63-71` already finds the
   previous round; the copy goes in beside the seeding, byte-for-byte, with no rewriting,
   because a carried `shared.tsx` starts as the record of what the last round used.
2. `--carry` as an opt-in flag. Leaves the failure intact: the agent that forgot `cp` is
   the agent that will not pass the flag.

Recommend 1. Note the two edges — a first round has nothing to carry from, and `--empty`
is about seeding designs, not about the fixtures, so it should still carry.

If it ships, Workflow step 1 loses the `cp` recipe and gains a sentence saying
the files come across on their own.

## Nothing helps you feed a live host its props

`.atelier/2026-08/design-tabs/2026-08-01-v1/shared.tsx:45-87` is the exhibit: a `Chrome`
wrapper whose entire job is handing the real `Header` twenty-odd props so that it will
render — `onTheme={() => {}}`, `viewportLabel="Full"`, `zooms={NUMS}`, `zoomLabel="100%"`.
None of it is design. All of it was read out of `Header.tsx` and typed by hand. And
`templates/design-inject.tsx:82-83` ends the seeded design at `return <__HOST__ />`
under a comment telling you to give the host realistic props — naming the work at the
exact moment it declines to help with it.

This is the row where *automatic* is a real idea rather than a wish, because the host's
props type already says what is needed. Three ways out, and the price is the whole story:

1. **A skill section, not a feature.** The agent is already reading the host file to write
   the injection rule; what is missing is a line telling it to read the props type too,
   and what a good harness looks like — callbacks as no-ops, arrays holding the cases that
   break the layout, one required prop per branch the design has to see. Free.
2. **Seed the prop object from the type**, so `atelier inject` emits a filled-in call.
   Costly in a way that has to be said out loud: `adopt` and `inject` do all their source
   analysis with one regex (`IMPORT_RE`, `src/cli/adopt.ts:113`) and `typescript` is a
   devDependency. A real props type means a checker in `dependencies`, resolving the host
   repo's own tsconfig, on a tool whose current parsing budget is that regex.
3. Do nothing, and pay for a fresh `Chrome` every closed-space round.

Recommend 1 now and leave 2 unbuilt until a second repo has hit this — the seeded object
is only worth its dependency if it is right often enough to edit rather than replace, and
one round is not enough evidence.

One thing to record either way: an injection round imports its host **live**, so a
`Chrome` rots when the host's props change — the round stops rendering. That is in real
tension with `.atelier/CLAUDE.md`'s "do not refactor old explorations to match the app",
and nothing resolves it today. A round that injects is not frozen and does not say so.

The skill has no guidance on harness props at all. Its "Fixtures must include what breaks
layouts" rule (`templates/skill/SKILL.md`, Rules) is about content, and says nothing about
the props a live host needs in order to exist.

## A host that fetches its own data has no answer

Invisible here and fatal in a real repo. atelier's own `app/` has no data layer, so every
round in `.atelier/` gets away with props; the first host component that calls a hook,
reads a context or hits a store renders empty or throws, and `atelier shot` is headless so
it fails there too, without saying why. This is the row Storybook needed two mechanisms
for, neither of them a fixture: MSW for network, and module mocking in SB8 for data layers
— both added because prop-level fixtures never reach a component that fetches for itself.

Most of it is already solved and merely unwritten:

1. **Inject the fetching leaf.** `inject([[Sidebar, () => <SidebarView rows={rows} />]])`
   works today — injection matches on component identity, so the component that fetches is
   as replaceable as the one that draws. It is strictly more capable than a decorator
   here, and it lands on the existing seams argument (`existing-code.md`, "Leave seams") from a new
   direction: **a component that fetches is a seam**. Free, and the recommendation.
2. **Wrap in providers.** For provider-shaped context there is no mechanism to build — the
   design body returns `<Providers><Host /></Providers>` and that is all. Needs a
   sentence, not a feature.
3. **Round-local module mocking**, for what 1 and 2 genuinely cannot reach: a module-scope
   `fetch`, an imported singleton, anything inside a prebundled `node_modules` dependency
   (`existing-code.md`, "Changing something inside a live component", already says
   injection cannot reach those).

If 3 is ever built it **must be round-local**. `atelier.config.json`'s `css` key already
applies to every round in the repo including finished ones, and `existing-code.md` calls
that out as re-styling the archive. A repo-wide mock or fixture alias is that
problem again and worse, because data changes shape more often than styles do: it would
silently break rounds that exist to be frozen records, and the entry file's Rules sell
a round as self-contained precisely so that cannot happen. Reject the repo-wide version
explicitly when writing this up — it is the shape everyone proposes first.

## `atelier shot` boots a server per invocation, so the only guard on the examples is ten minutes long

`templates/examples/` is the only shipped code that renders, and nothing in `pnpm verify`
proves it still does — deliberately, since `verify` is static analysis and a browser step
would make the tight loop minutes long. `pnpm check:examples` is the deliberate command
instead, and `CLAUDE.md` says to run it after a contract change.

Measured today: five designs across three rounds, **over ten minutes**. The cost is not
the rendering, it is that `shot` takes exactly one ref, so covering two studies means two
invocations and two dev-server boots. A command nobody will wait for is a command nobody
runs, which puts the examples back where they started.

Three ways out, cheapest first:

1. **`shot` accepts several refs** — `atelier shot a b c`. One server, one boot. The
   argument parsing already separates refs from flags, and `--all` already means "every
   design under this ref", so the shape is a widening rather than a new mode.
2. **A ref that names a month**, so `atelier shot 2026-01 --all` covers everything seeded.
   `discover` already skips non-`YYYY-MM` directories, so the month level is a real
   addressable thing everywhere except in a ref.
3. **A `--check` mode that renders without writing PNGs** and exits non-zero on a throw.
   Fastest, and it drops the one thing worth having: `docs/controls.md` records a design
   that kept rendering, degraded, after a contract change — no exit code catches that,
   which is why the current advice is to read the pictures.

Worth deciding alongside this: whether the examples are shot at all in a host repo, or
only here. A host has no reason to regenerate pictures of code it did not write, and
`.shots/` is gitignored, so today every host that runs the command pays for shots nobody
looks at.
