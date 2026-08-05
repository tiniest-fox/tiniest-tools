# TODO

Work we decided not to do at the time we found it. **Every entry names its trigger** — the
observable event that would make you pick it up. Something with no trigger is a worry, not
work, and belongs in `IDEAS.md`.

It is a queue: an entry leaves by being **done**, not by being annotated. Keep an entry to
what breaks and what settles it — the case for deferring is a decision already made, and
anything longer than a screen is a dated note with a pointer from here.

Cite the skill by file and section, never by line number. Six of the references here once
did the latter and all six had drifted off their target before anyone noticed.

---

## `atelier shot` never exits non-zero, so `check:examples` cannot fail

`printResults` (`src/cli/shot.ts`) reports that no PNG was written and returns normally;
`bin/atelier.ts` only exits 1 on a thrown error. So `pnpm check:examples` passes when every
example fails to render, and a guard that cannot fail is not a guard.

Bounded, though: the examples have to be looked at either way, so the exit code was never
going to catch the failure mode that actually matters. This buys a cheap signal, not a
safety net.

One line: set `process.exitCode` when any result came back blocked. Note this is *not*
solved by `reading-a-render.md`, which deliberately has no exit code.

**Settles when:** a blocked render makes the command exit non-zero.

## `--all` ignores the positional ref, so `check:examples` shoots everything twice

`shot` takes the `--all` branch before the positional (`src/cli/shot.ts`), so
`shot example-field-states --all && shot example-marketing --all` runs every round in the
repo, twice. The ten minutes the entry below complains about is roughly double what the
work requires.

**Settles when:** `--all` is scoped to the ref beside it, or the script stops passing both.

Decided 2026-08-04: **stop reaching for `--all`, and expect to remove it.** Shooting by ref
— `shot example-field-states/v1` — costs one boot per round and says which round you meant,
which is the whole of what the flag was for. It stays for now because removing it is a
separate change from stopping using it, and `check:examples` is still passing both.

## `atelier shot` boots a server per invocation, so the only guard on the examples is ten minutes long

`templates/examples/` is the only shipped code that renders and `pnpm verify` deliberately
does not prove it still does. Measured: five designs across three rounds, over ten minutes —
because `shot` takes one ref, so covering two studies means two boots. A command nobody
waits for is a command nobody runs.

Cheapest fix is `shot` accepting several refs; a month-level ref would also work, since
`discover` already treats `YYYY-MM` as real everywhere except in a ref. Worth deciding
alongside: whether a host repo shoots the examples at all, given `.shots/` is gitignored
and nobody looks.

**Settles when:** one invocation covers both studies, or the entry above makes the current
runtime tolerable.

## `--scope` should crop to any tag, not only a declared scope

`checkTags` (`app/lib/validate.ts`) warns on every `data-atelier` that is not also a
declared control scope, so aiming a camera at a region costs you an invented knob group. In
the `atelier-icon` round it fired on every design, on every shot, all round — while
producing the crop anyway, which is worse than failing.

Cheapest fix is deleting the check: the reverse one already catches the typo case.
`reading-a-render.md` makes this considerably more urgent — if `--scope` is how an agent
addresses its own questions, the warning is fighting the primary use case.

Either way `templates/skill/SKILL.md` needs a line under the `--scope` row of the looking
table saying what you are allowed to tag.

**Settles when:** tagging a region for a crop stops producing a warning.

## The sheet cannot group a set, so a long inventory still becomes a page

`notes/2026-07/the-exhibit.md` makes an inventory a first-class specimen set, but the sheet has no
structure above a specimen — no section headers, nowhere to write a paragraph between two
groups. Twenty-two exhibits falling into six meaningful groups have nowhere to say so, and
the honest answer today is a page doing documentation, which costs the whole specimen layer.

Cheapest shape: an optional `group?: string` on a specimen, plus a `note?: string` for the
prose. Read with the entry below — a heading per group is what would make a long tile
readable.

**Settles when:** a round wants an inventory whose groups matter.

## The tiled surfaces degrade past about a dozen specimens

The sheet is fine at any count. Everything that tiles a set into one picture was built for a
handful and nothing warns you: `atelier shot` gives five unreadable columns at n=22, the
exploration cell gives eleven rows inside one grid cell, the index thumb gives a wall of
specks. `--specimen` is the escape hatch for the shot; the other two have none.

The exploration cell has a defect rather than a cost — it scales by CSS transform, which is
width-only, so the block keeps its unscaled height under `overflow: hidden` and the cell is
taller than it draws in.

**Settles when:** a round runs past about a dozen specimens.

## A widget still thumbnails as a page on the index

`ExplorationsIndex` spans every study and never imports a design, so it has no `meta` to
read a frame off, and a widget renders as a speck in a scaled-down page. Bounded, because
the common path there is the saved PNG. Both fixes cost: put the frame in the manifest
(needs the CLI to parse a `.tsx`, and its whole parsing budget is one regex), or have the
index render lazily from imported modules (which is what it was built to avoid).

**Settles when:** someone is looking at an index of mostly widgets.

## `atelier new` should carry the round's fixtures forward

A new round almost always keeps the previous round's `shared.tsx` and `_`-prefixed files;
the skill teaches a `cp` gesture and calls retyping a 20KB `shared.tsx` the most expensive
habit available here. A shell command the agent has to remember is the one thing a context
clear reliably destroys.

Carry by default with `--fresh` to opt out. `IGNORED_VARIANT` (`src/lib/paths.ts`) already
defines "not a design", so carry exactly what it excludes and there stays one definition.
`--empty` is about seeding designs, not fixtures, so it should still carry. If it ships,
Workflow step 1 loses the `cp` recipe.

**Settles when:** a round is opened and its fixtures are retyped or lost.

## Nothing helps you feed a live host its props

`templates/design-inject.tsx` ends the seeded design at `return <__HOST__ />` under a
comment telling you to give the host realistic props — naming the work at the moment it
declines to help. A real round paid for it with a twenty-prop `Chrome` wrapper read out of
the host by hand, none of which is design.

The cheap fix is a skill section, not a feature: the agent is already reading the host file,
so tell it to read the props type too and say what a good harness looks like. Seeding the
object from the type needs a real checker in `dependencies` against a parsing budget of one
regex, and one round is not enough evidence it would be right often enough to edit rather
than replace.

Record either way: an injection round imports its host live, so a `Chrome` rots when the
host's props change and the round stops rendering. That is in real tension with
`.atelier/CLAUDE.md`'s "do not refactor old explorations", and nothing resolves it.

**Settles when:** a second repo hits the same wrapper.

## A host that fetches its own data has no answer

Invisible here and fatal in a real repo: atelier's own `app/` has no data layer, so every
round gets away with props. The first host component that calls a hook, reads a context or
hits a store renders empty or throws, and `atelier shot` is headless so it fails without
saying why.

Most of it is already solved and merely unwritten — `inject()` matches on component
identity, so the component that *fetches* is as replaceable as the one that draws, and a
provider-shaped host just needs the design body to return `<Providers><Host /></Providers>`.
Only module-scope `fetch` and prebundled singletons need a mechanism.

If that mechanism is ever built it **must be round-local**. `atelier.config.json`'s `css`
key already applies to finished rounds and `existing-code.md` calls that out as re-styling
the archive; a repo-wide mock is that problem again and worse, because data changes shape
more often than styles do.

**Settles when:** a round injects a component that fetches.

## The settled vocabulary never reaches a host repo

`docs/terms.md` says its purpose is to make the code, the chrome and `templates/skill/`
read as one vocabulary, and `CLAUDE.md` calls it the single settled source — but `docs/` is
not in the package's `files`, so it ships to nobody. A host-repo agent gets *study → round
→ design → specimen* as one line inside `references/specimens.md` and the page/widget
distinction in a few places; **`study` and `round` are used throughout `SKILL.md` and
defined nowhere in it.** The four-level table, the inventory-versus-comparison distinction
and the addressing table exist only here.

Either the definitions move into `templates/skill/` and `docs/terms.md` stops claiming to
be canonical, or `docs/` ships. The first is almost certainly right, and would leave `docs/`
empty — which is its own answer.

**Settles when:** someone in a host repo has to guess what a round is.

## Nothing documents `frame.html?d=<id>`, the render's own address

The gallery embeds it, but it is a standalone top-level document — `shot` and `manifest`
both navigate straight to it. So any browser tool can reach a design directly with no frame
boundary to cross, and `src/cli/shot.ts` even reasons about "a person poking at
`frame.html`". The skill teaches `?p=`, `?d=` and `?s=` and never mentions it.

**Settles when:** someone needs to query a render and reaches for the gallery URL.

## A knob gated by another knob is invisible to the panel and to `read`

Full note: `2026-08/dependent-knobs.md`, costed in `2026-08/dependent-knobs-build.md`,
drawn in `.atelier/2026-08/panel-inert/v1`. None of the five fields in `app/ui/fields/` has
a disabled or inert state, so a knob that cannot currently do anything looks exactly as live
as every knob beside it. The treatment is already decided and built for header chrome
(`notes/2026-07/the-exhibit.md`, `app/ui/header/Cell.tsx`) — but it transfers as a look and
not as a mechanism: `Cell` kills its tab stop by swapping its tag, and a field has no
equivalent single lever, so the stamp is one edit and the behaviour is five.

The panel treatment is now **decided**: Withheld, saved in that round's
`saved/withheld.json` — a knob that cannot act is not drawn, and a two-column list at the
foot of its section names each absent knob against what it is waiting on. That is the
opposite of what the header does, deliberately: `the-exhibit.md` chose inert-rather-than-
hidden for a fixed cell row, where removing a cell moves the layout, and a scrolling list
has no such cost. What remains unbuilt is the declaration underneath it.

**Settles when:** a design ships a toggle that gates another control.

## A widget that imports the live chrome is photographed at the viewport's height

`@app/chrome.css` sets `html, body, #root { height: 100% }` — right for the gallery, wrong
for a widget, because `atelier shot` sizes a widget by measuring its mount. So a widget
round that imports the real chrome reports the viewport height rather than the design's, and
the shot comes back as the design sitting on a few hundred pixels of dead ground.

`silent-failure.md`'s class: the design renders perfectly and only the frame is wrong, so
nothing is printed and the picture looks merely roomy. `.atelier/2026-08/panel-inert/v1`
patches it locally with `height: auto`; `colour-escape/v1` and every other widget round
reaching for `@app/chrome.css` has it untreated.

Cheapest fix is probably the frame scoping that rule to the gallery rather than every round
working around it. Whichever way it goes, `existing-code.md` should say what importing the
chrome into a widget costs.

**Settles when:** a widget round imports `@app/chrome.css` and its shot has dead ground under it.

## An agent has no cheap way to check what it just built

Full note: `2026-08/reading-a-render.md`. `atelier read` — a paint-level read of the render,
so confirming the header actually went red costs about thirty tokens instead of a
screenshot. An instrument, not a gate; no exit code by design.

**Settles when:** a session spends more on pictures than on writing the designs, which the
skill already reports at 30–43%.

## Step 3 is one gate doing three jobs

Full note: `2026-08/reviewing-a-round.md`. "Read them, critique them honestly, and fix what
is wrong" is unaided self-diagnosis of a render, and it is also the only gate in the
workflow. Depends on the entry above, which is what its first half would call.

**Settles when:** `read` exists.
