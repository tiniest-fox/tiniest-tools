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

## Editing any design remounts the whole gallery

A change to a design invalidates the virtual manifest, `app/main.tsx` imports it, and
`main.tsx` cannot Fast Refresh — so Vite re-executes it, `createRoot` runs a second time
on a container that already has a root, and React throws away the mounted tree. The
console says so on every design edit: *"You are calling ReactDOMClient.createRoot() on a
container that has already been passed to createRoot() before."*

It went unnoticed for as long as it did because almost nothing in the chrome held state
worth losing — viewport, zoom and knob values are all in `localStorage` and come straight
back. The pin pass was the first thing that did not, which is how it surfaced: two pins,
one source edit, zero marks and no warning of any kind. `storePass` now brings the pass
back, so the symptom is gone and the cause is not.

What it still costs: a full remount and re-render of every frame on the grid on every
keystroke-triggered rebuild, plus scroll position and focus. The fix is either to keep
`main.tsx` off the manifest's importer chain, or to give it an `import.meta.hot.accept`
that re-renders an existing root instead of creating one — the second is a few lines and
does not on its own preserve React state, because a re-executed module gives `App` a new
identity.

**Settles when:** something else in the chrome holds state across an edit, or the remount
cost is felt on a round with many frames.

## A note written on a seeded example is destroyed by the next command

`refreshGenerated` (`src/cli/index.ts`) runs `ensureInit` before every command, which
rewrites `templates/examples/` over `.atelier/<month>/example-*` wherever the contents
differ — and a note appended to one of those rounds *is* a difference. So the line lands,
`notes.md` reads correctly, and the next `atelier list` silently reverts it. Verified on
`example-marketing` with both `atelier note` and the chrome's pin route; the two behave
identically, which is the point — this is older than the pin and not caused by it.

It matters more now than it did. `atelier note` is written by the agent, which does not
generally leave notes on the worked examples; the Pin cell is written by the *user*, and the
examples are the first thing there is to point at in a fresh repo. So the first pin somebody
ever drops is the one most likely to vanish.

Cheapest honest fix is probably for `ensureInit` to leave a round's `notes.md` alone once it
differs — seeding is about the code teaching the right shape, and the notes are the one file
in there a person may have added to. Refusing the write outright would be worse: the examples
have to stay renderable against today's contract, which is the whole reason for the refresh.

**Settles when:** someone pins on a seeded example and loses it — or an example's notes are
worth keeping for any other reason.

## Pin mode is the one screen state with no address

`docs/terms.md` says every screen has an address and `CLAUDE.md` calls a state with no URL a
finding rather than an omission. Pin mode is one: it is a header toggle and nothing in the
bar says it is on, so it cannot be reached with a `goto` and an agent cannot put the user
into it. The pass itself is correctly unaddressable — it is ephemeral by design, see
`notes/2026-08/pointing-at-a-design.md` — but the *mode* is a boolean and a boolean is a
parameter.

Cheap, and deliberately not done in the first cut: nothing has yet wanted to open a gallery
already pinning, and a parameter added before there is a caller is a parameter whose shape
was guessed.

**Settles when:** something needs to hand someone a link that opens in pin mode — a skill
step telling the user to go point at something, or a second person being asked to review.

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

**Settles when:** a round runs past about a dozen specimens.

## A widget still thumbnails as a page on the index

`StudiesIndex` spans every study and never imports a design, so it has no `meta` to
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

## A widget that imports the live chrome is photographed at the viewport's height

`@app/chrome.css` sets `html, body, #root { height: 100% }` — right for the gallery, wrong
for a widget, because `atelier shot` sizes a widget by measuring its mount. So a widget
round that imports the real chrome reports the viewport height rather than the design's, and
the shot comes back as the design sitting on a few hundred pixels of dead ground.

`silent-failure.md`'s class: the design renders perfectly and only the frame is wrong, so
nothing is printed and the picture looks merely roomy. One round
patches it locally with `height: auto`; every other widget round
reaching for `@app/chrome.css` has it untreated.

Cheapest fix is probably the frame scoping that rule to the gallery rather than every round
working around it. Whichever way it goes, `existing-code.md` should say what importing the
chrome into a widget costs.

**Settles when:** a widget round imports `@app/chrome.css` and its shot has dead ground under it.

## Round divergence needs tags nobody has written yet

`2026-08/reading-a-render.md` wants Scout's spatial metric over a round. Scout compared
variants of *one* layout, where elements correspond; a round holds different files with
different trees, so it needs a pairing rule, and `data-atelier` name is the only candidate.
Measured at the time of writing: `example-field-states` carries no tags at all and all three
`example-marketing` designs carry exactly one, the same one. One paired region computes
nothing.

Circular, and that is why it waits: divergence-by-tag works only once `read` has made
tagging a habit. `2026-08/reading-a-render-built.md` records the reasoning.

**Settles when:** a round's designs carry enough shared tags to pair, and three directions
turn out to be one design with different padding.

## An export still has to be carried somewhere by hand

`atelier export` writes a file and stops. Getting it in front of anyone is a drag onto a host,
an attachment, or a copy into a shared drive, done by a person every time.

Deliberately not built, and `notes/2026-08/sealing-an-export.md` records why the obvious version
was worse: an upload built against whichever host looked best that week commits the tool to that
host's account, tier and quirks before there is any evidence about which one gets used. Sealing
removed the pressure that made it feel urgent — the file is safe to put anywhere now, so the
choice is a convenience rather than a prerequisite. When it does get built, the thing to check
first is that the free tier still says what it said: Netlify's moved to credits under an earlier
recommendation in this very repo, and the note has the probes to redo.

**Settles when:** the same round gets carried to the same host by hand often enough to be a
chore — or a host gets chosen for some other reason and the upload is a few lines on top.

## A gallery the switcher started dies with the one that started it, silently

`galleries()` (`src/lib/galleries.ts`) kills its children from `dev`'s shutdown, which is the
right default — a detached gallery nobody can Ctrl-C is worse. But the tab you are *in* may be
one of those children. Stop the first gallery while looking at the second and the page stays up,
looking healthy, until the next navigation fails.

Cheap fix on the chrome side rather than the process side: the switcher already refetches on
window focus, so the same fetch failing against your own origin is the signal, and a line in the
header saying which gallery went away is enough. Do not make the child outlive the parent to
avoid this — `notes/2026-08/switching-checkouts.md` records why ownership is where it is.

**Settles when:** someone loses a page this way and cannot tell what happened.

## The switcher's list is scanned from scratch on every fetch

`switchable` (`src/lib/worktrees.ts`) hashes every `.tsx` in every round of every checkout to
decide which rows are worth showing, synchronously, on mount and on every window focus. It is
tens of milliseconds across a few checkouts today and it scales with checkouts times files.
`notes/2026-08/only-what-differs.md` records why the comparison has to read contents rather than
trust a cheaper signal, so the room is in *when* it runs, not in what it reads: the per-checkout
walks are independent and could go concurrent, and a result could survive until something under
one of those directories changes.

**Settles when:** opening the Worktree cell after coming back to the tab feels like it waited.

## A catalogue entry that only breaks when rendered is invisible until you click it

The index bands entries by what the walk knows, and the walk has not drawn anything — so a
component that resolves every prop and then throws for want of a provider sits in the same band
as one that works. `notes/2026-08/fixtures-and-context.md` records why predicting it statically
was rejected rather than deferred.

Rendering every entry is the only way to know, and it is minutes rather than milliseconds, so it
cannot go on the dev server's path. The shape is a command that renders each entry headlessly —
`src/cli/check.ts` already renders, waits for ready and records what threw, so most of it exists.
A **band** in the index needs more than that: it needs the result persisted, which is a cached
artifact that goes stale against every source edit, and `src/lib/catalogue.ts` opens by refusing
exactly that. Decide those two separately; the command is cheap and honest, the band is not.

**Settles when:** a catalogue has enough broken entries that finding them by clicking is the slow
part — or a wrapper change breaks entries nobody notices.

## The catalogue wrapper remounts every entry on every knob turn

A router renders its own matched route rather than its children, so the wrapper has to bake the
children into a throwaway route — which means rebuilding it whenever they change. Invisible for a
static specimen and a state-reset for anything holding its own, so the cost lands exactly on the
components most worth twiddling.

The fix is a stable router with the children passed through a context instead. Whether a route
component re-renders on an outer context change is the thing to verify first; it was not, which
is why the seeded wrapper takes the simple version and says so.

**Settles when:** an entry with internal state is worth sweeping and loses it on every move.

## `?s=` does not survive the load, so knob state is not addressable

`CLAUDE.md` and `docs/terms.md` both promise `?s=` carries a specific set of knob values, and
the URL is documented as the way to reach any state. It does not hold. Navigating to a URL with
`?s=<encoded>` renders the right values once, and then the chrome rewrites the query to `?p=…&d=…`
— dropping `s` — after which the design reverts to its defaults. Changing a knob in the panel
never writes `s` back either, so there is no way to produce such a URL by hand or by copying one
out of the bar.

Found while measuring a header round from the outside: a headless pass that
wanted the focus screen could not ask for it by address and had to click the enum in the panel.
That is the shape of the cost — anything driving the chrome from outside has to reach state
through the UI, which is the thing an address exists to avoid, and `atelier shot --set` exists
precisely because this does not work.

The second half is smaller and related: with two rounds in one study, `?p=<slug>&d=<design>`
resolved `p` to the *newest* round while `d` still named a design in the older one, and the page
rendered the round grid rather than the design. The full ref `?d=<month>/<study>/<round>/<design>`
was reliable. A loose `d` and a loose `p` can disagree, and nothing notices.

**Settles when:** something outside the chrome needs to reach a knob state by URL — a shared
link to a tweaked design, or a headless check that reads more than `--set` can express.

## The dev gallery never reads `saved/*.json`

`loadValues` (`app/lib/state.ts`) reads `localStorage` and falls back to `exported?.values`,
and `app/lib/exported.ts` opens with *"Null under `atelier dev`"* — so the fallback only
exists inside a file `atelier export` built. Saved state comes back from `localStorage`,
which is per-machine.

The consequence is that a fresh checkout, another machine, or a cleared store opens every
design at its **defaults**. `exported.ts` already argues why that is wrong, for the export
case, in words that apply verbatim to a colleague who clones the repo: drawing the defaults
is *"a picture of a design nobody chose"*. With `?s=` also not surviving a load (below),
there is currently no route in the dev gallery to the state that was settled on.

`atelier pick` sidesteps it for one design per study by baking the values into a settled
round, which is why this stopped being urgent rather than stopped being true.

**Settles when:** someone opens a colleague's round and sees the defaults — or a second
person needs to look at a saved state that has not been picked.


## `SKILL.md` is loaded whole, and a third of it is about work that has not happened yet

The file runs to 64KB and loads in full whenever the skill fires. Steps 4, 5 and 6 of the
Workflow — serve and hand over, when they pick one, stop using this skill — are together
about 300 lines that mean nothing until the user has already seen a round, which is usually
turns later and often past a compaction that reloads the skill anyway. Step 5 alone is the
largest block in the file and the most self-contained: nothing in steps 1–3 depends on it,
and it does not vary with any of the four decisions.

The split, if it is ever made, is by **phase and not by round type**. One skill per type
cannot work — a skill is chosen by its description before the four decisions have been
answered, so it would need a router skill that is exactly the front half, and the round type
is a matrix rather than a list. `references/` already decomposes on those four axes and is
the working version of that idea. Step 5 to `references/settling.md`, with what it
guarantees left in place and a pointer, is the whole of what is available.

The cost that would justify it is attention rather than context. Sixteen thousand tokens is
less than two screenshots, so the file is not expensive; a rule nobody reads because it is
on line 600 is.

**Settles when:** a rule from Workflow steps 4–6 is skipped by someone who had the skill
loaded — `atelier pick` got wrong, or a handover made without the URL.

## `playwright-cli goto` refuses a `file:` URL, and nothing here says so

Opening an export from disk — the one way to prove it works offline — fails at the CLI
with *Access to "file:" protocol is blocked*. The way through is
`PLAYWRIGHT_MCP_ALLOW_UNRESTRICTED_FILE_ACCESS=1` in the environment when the session is
*opened*, and neither the `playwright-cli` skill nor `.playwright/cli.config.json` records
it, so every look at an export rediscovers it.

**Trigger:** the next time anyone opens an export in `playwright-cli`. Settle it with a
line in `CLAUDE.md` beside the other things the skill cannot know about this repo, or a
config key if the CLI grows one.

## A fit or widget taller than the viewport is silently cut at it

Both modes crop to a clip of their measured height, and Playwright trims a clip without
`fullPage` to the viewport. A 9600px fit under `.atelier/proof/` came back as a 1280×900
PNG with no note, and `--full` is ignored for both modes by design, so there is no flag
that gets the rest. A page taller than its capture now says so on the line that reports
the file; these two modes still read exactly like a picture of the whole thing.

**Trigger:** a fit or widget that is taller than 900px, or the first time a proof of a
long list comes back short. Settle it by taking those clips with `fullPage` the way the
`--full` ceiling clip is taken in `src/cli/shot.ts`, and reading the picture that comes
back.

## A worktree's gallery opened from another checkout draws that checkout's chrome

The Worktree cell starts a gallery for a checkout that has none by running the *current*
checkout's `bin/atelier.ts dev` with the other checkout's `.atelier/` as its directory.
`findRunning` then answers for it, because identity is the `.atelier/` path — so an
`atelier dev` run inside the worktree says *already running* and stops. The gallery is
real and the designs are the worktree's, but `app/` is the checkout that opened it, which
for a branch changing the chrome is exactly the wrong one, and nothing on screen or in the
banner says so. Found while proving the state-knob panel: the panes were unchanged until
the gallery was stopped by pid and restarted from the worktree's own `bin/`.

**Settles when:** a second trak changes the chrome and proves it against a gallery the
Worktree cell started, or `whoami` grows a field naming the `bin/` that is serving.

## `pick` refuses a wireframe because the kit writes its own knobs

`WirePicker`, `WireSteps`, `WireOverlay` and `WireCheck` call `useTweak` inside
`app/lib/wire.tsx`, on a path the design never names, so `pick` has no call in the
design's source to turn into a setter. A picked wireframe would render and throw on the
first click, which is the dead control `pick` exists to refuse — so it refuses the design,
naming the parts. The state knobs the kit declares are exactly the ones `pick` now keeps
live for a design that writes them itself; the kit is the one writer it cannot reach.

**Trigger:** the first time someone wants a settled wireframe rather than a screenshot of
one. Settle it by giving the picked file a `TweakContext` binding whose writer lands in
the design's `useState`, or by the kit parts taking an `onChange` the design can hand them.

## In dark, a scope heading gets fainter under the pointer

`.at-tweaks__paneName:hover` paints the accent at 14% over transparent whatever the
scheme, and the dark `--wash` is the accent at 18%. So in dark a scope heading is
lighter at rest than hovered, and the hover reads as a fade rather than a lift. Read off
`?d=split` on 2026-09-21: the `step` band went from `accent / 0.18` to `accent / 0.14`
when hovered. Light is fine, where the wash is 8%. The `view` band is not affected; it
hovers through `--pane-ground-hover`, which mixes ink into `--sunk` and deepens in both.

**Settles when:** the hover tint is written against `--wash` rather than a fixed
percentage, or the dark wash drops below the hover's.

## A host component in a folder git ignores loses its classes

Tailwind stays out of folders git ignores below the one a glob starts in. The designs are
named file by file for that reason, and the host's source is not: `hostSources`
(`src/vite/entryCss.ts`) still globs each alias, because an alias may point at a whole
repository and the ignore rules are what keep its build output unread. So a design that
imports a generated component from, say, an ignored `src/generated/` renders without the
classes only that component uses, and nothing says so.

Naming the files the round's designs actually import, off the module graph, would read the
one without the other.

**Settles when:** a repository's designs import live from a folder it ignores.

---

## A design's written pins come back without their marks

A pin on a design is written with its words and the design it is on, and nothing about the
point. So after **Write**, or on another machine, the note is in the panel and nothing is
marked on the design. A pin on a reference is stored with its point and does come back.

**Trigger:** somebody reopens a round and cannot tell which part of a design a pinned note
was about. What settles it: `writePass` in `app/main.tsx` sending each pin's anchor, stored
through the note's `state` as a reference's is, and the design's overlay reading it back.

---

## An export of a design that imports a picture is blank

An exported page is one file, and a picture a design imports is built as a file beside it and
addressed from `import.meta.url`. That is a `blob:` address in an export, so building the link
throws and every design of the round goes blank. Nothing is said while exporting. The cause is
`assetsInlineLimit: 0` in `src/vite/bundle.ts`, whose comment means the opposite of what it does.

**Trigger:** somebody exports a round whose designs import a photograph or a screenshot. What
settles it: a limit that inlines every asset, and a test that opens such an export.

---

## The phone's filled buttons have dark words

`.at-phone button` in `app/ui/phone/phone.css` puts every button back to its parent's colour,
and it outranks the one class a filled button takes its own colour from. So **Save** in the
drawer and **Add** under a pin draw ink on plum. The export sheet and the archive's buttons
each put theirs back by hand.

**Trigger:** somebody finds either hard to read, or a third filled button is added to the
phone. What settles it: the reset written as `:where(.at-phone) button`, the hand-written
corrections deleted, and every phone screen looked at again, since other buttons lean on it.
