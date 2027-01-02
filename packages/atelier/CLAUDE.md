# atelier

The workspace's `CLAUDE.md` holds what is true everywhere — style, docs and notes, git,
working here. This file is what is particular to atelier.

atelier — a local design harness. `src/` is the CLI and Vite plugin, `app/` is the
gallery chrome, `templates/` is what gets seeded into a host repo. The workspace root's
`.atelier/` is scratch space for exploration, the chrome's studies among every other
package's. In this repository it is **local-only**: the root `.gitignore` excludes it,
because the workspace is public and its studies quote work that is not, so no comment
cites a study by path; it says what the round settled and why, in its own words. A host
repo set up from new gets the same from `init`, which lets only `atelier.config.json` back
in, since that file names the archive its studies go to. One already set up keeps its own
rule, and may commit its studies, so nothing here can assume either. What is never
committed is what is not the record: the derived directories, the examples this package
seeds, and `.atelier/proof/`, which holds throwaway looks at components that already exist —
a look argues nothing. **`prune` deletes only what is in git or the archive**
(`src/archive/kept.ts`), and any doubt counts as not kept; that check is what makes ignoring
studies safe, so never loosen one without the other.

**An archived record is permanent**, so three things hold for any change that touches one.
What `src/archive/record.ts` writes may gain a field and never change one, and a reader
copes with records from before the field. A change to how a design renders is proved on the
page and pictures `archive` stores as well as in the live gallery, because a bad one can
never be corrected. And a record reaches only the readers somebody chose. The archive's bucket
is never public: a new way to publish gets its bucket from `bucketFrom` (`src/cli/bucket.ts`),
which refuses the archive's. Nothing is pushed to a git remote until somebody has confirmed
that repository, and nothing here stores a credential, for Cloudflare or git. `atelier history`
and the gallery's library read one listing, `listRecords`, so neither shows a record the other
does not.

**An archive is in one of three places** — refs in the clone, refs on a remote, an R2 bucket —
and the kit's `archive/shelf` chooses between them. The kit holds everything about an archive
that does not know what a study is; `src/archive/shelf.ts` tells it, and is what every command
and the gallery go through. Storing, listing and reading are the same to all of them, so a
difference between places belongs in its `RecordStore` (the kit's `archive/store`), not in a
branch where one is used. On git, the names of the refs are as
permanent as the records: a ref is only ever created, never moved or forced, and a clone's own
records stay apart from fetched ones. What `--confirm` agrees to is the repository git would
push to, so any new way to send a record goes through `remoteOf` (the kit's `archive/remote`), and
two addresses that could be different repositories get different names.

The vocabulary is settled and written down once, in `docs/terms.md` — **study → round
→ design → specimen**, and *widget* is a scale rather than a synonym for *specimen*. Read
it before naming anything new. A **proof** sits beside that hierarchy rather than in it:
one throwaway file looking at a component the source tree already has.

**A study's references are working material about other people's sites**, so two things hold for
any change that shows or sends them. An export carries nothing of the set, neither a tab nor
its data in the file. And *not approved* is never worded, coloured or handed to an agent as a
dislike: approving is the only verdict, and there is no reject.

The operative rules live in `templates/skill/`. `docs/controls.md` was the counter-example
to keeping them anywhere else and is gone; what was worth keeping from it was the *why*,
which is now the frozen notes in `notes/2026-07/`.

`templates/examples/` is seeded into every project's `.atelier/2026-01/` by `init`, and
those examples are the only shipped code that renders. Nothing in `verify` proves they
still do — it never renders them, and a browser step that did would make the tight loop minutes
long for a risk that only materialises on a contract change. So **run `pnpm check:examples`
after changing `templates/atelier.ts`, what a design exports, or anything in `app/` the
designs touch.** It renders the shipped examples and writes their shots. **Look at what came
back rather than at whether the command finished** — a broken import is loud, but the
failure this exists to catch is not: `notes/2026-07/silent-failure.md` records a design that
kept rendering, degraded, after a contract change. Read the pictures. No shipped example
renders a `RemoteComponent`, because `check:examples` has no host server to ask. So a
change to that component, to the dev server's forward to the host, or to what `export`
captures is checked against a stand-in host server reached through a `port` command, and
an export of it is opened with both servers stopped.

**Almost no check draws the chrome.** A `check:examples` shot is of a design alone, so the
header is in none of them, and nothing static runs an export. A change to a gallery control,
the Export cell included, is proved by driving the live gallery and doing the thing — for
that cell, exporting from it. The exceptions boot the gallery in Chromium, each for a
question only a browser settles: `test/panel-scroll.test.ts` measures the tweaks panel
holding a manifest too long for it, since how nested flex boxes share a height is no
reading of a stylesheet; `test/index-scroll.test.ts` holds the index still while
a live thumbnail scrolls inside itself, since whether a frame's scroll reaches the chrome
is the browser's call; `test/frame-load.test.ts` counts what a crowded view costs to open
and which frames it keeps as it scrolls, since that is what a browser asked for and
nothing else can say; `test/phone.test.ts` drives the phone shell below 640px —
which shell renders, where the drawer stops, the 44px targets, the swipe, a specimen sheet one specimen at a time,
the bar and the lists it goes to, a design expanded — since which
branch draws is the media query's call, and a tap inside a frame reaches the chrome only in a browser; `test/ignored-studies.test.ts` reads what a class
computes to in a study git ignores, live, built and exported, since a class Tailwind never
generated fails nowhere else; `test/archive-gallery.test.ts` lists, opens and restores
archived studies under `dev` and `dev --built`, since a restored study reaches the page by
reloading it and each server decides when; `test/previews.test.ts` fills a library with pictures,
retires them, and opens an unbuilt study at both sizes, since a picture is a browser's and so is what
stands in for a design until it draws; `test/previews-causes.test.ts` breaks what a picture is of from outside its
round, the app's code, a linked package, `atelier.ts` and a host that is late, and mends it, since whether a design draws is the browser's to say; `test/inspiration-gallery.test.ts` approves, adds and
pins on a study's references under both, and changes a set under somebody still typing, since a
change to a set reaches an open page without reloading it and an open page must not keep the server from closing;
`test/survey-start.test.ts` holds the catalogue's survey and opens a page under both, since a server that
starts before its catalogue owes it to a page already open. Each guards its one thing, and is not a reason to believe any other
part of the chrome is covered. A running `atelier dev` picks up an `app/` change on reload but
not a new route under `src/vite/`, so restart it before believing a route is missing.

**The dev server serves `app/` bundled, not file by file** (`src/vite/runtime.ts`): the chrome
and the frame are one module each, so a crowded view costs a handful of requests a frame
rather than one per `app/` file. An `app/` edit rebuilds the bundle and reloads the page
rather than hot-updating a component. The chrome carries its own production React, so
React's warnings about the chrome are off; a frame keeps the development React the designs
share. An export is still a Rollup build over the source, and never sees the bundles.

**`atelier dev --built` is a second way to serve the same gallery** (`src/built/`, with the
chrome's side in `app/built/`): rounds served as builds, for a gallery behind a slow proxy,
while plain `dev` stays live. It is still a Vite dev server, so every
`/__atelier/*` route serves both; a change to a dev-server feature — save, notes, read,
the catalogue, `RemoteComponent`'s forward, opening a worktree, the archive — is not done until it works
under `--built` too, and a frame there has no Vite socket to lean on. The chrome and frame
are built once as the server starts, so an `app/` change under `--built` needs a restart.
`test/built-rebuild.test.ts` boots one and holds a failed round to rebuilding once fixed.

**Only what is likely to be opened is prepared as a gallery starts**, live or built
(`src/lib/activity.ts`): the newest round of the studies last edited or opened, and the proofs.
Nothing else may be built or transformed until somebody opens it, which is what keeps a large
library starting like a small one, so anything new that wants every round at start-up breaks that.
A command that is about to draw a design still prepares them all.
`test/likely.test.ts` holds both.

**The library's pictures are a cache of what a round's folder holds** (`src/lib/previews.ts`),
keyed by its content, never by time, and kept in `.atelier/.cache/`. Taking them is work
nobody is waiting for: it gives way to any page that is loading, and a picture that cannot be
taken costs the gallery nothing but the picture. **Only a fault in the folder itself is marked on
disk**, since only the folder's change clears the mark: `src/lib/reads.ts` says whether anything
outside it could be at fault, and then the design waits for that to change instead. The rule has
no list of causes: every file outside the folder counts, bar atelier's own just as they ship. A new way for a
design to reach outside its round has to be one that file can see.

**The catalogue is surveyed in a child process, once per server** (`src/lib/surveys.ts`). The
checker's API is synchronous, so a survey run in the server's own process stops it answering
for as long as the walk takes, whenever it is started. Anything that wants the catalogue on a
server reads that one result, and nothing waits for it before the port opens.

**The chrome's colours, faces and radius come from the kit.** `src/lib/theme.ts` is
atelier's config — paper, plum and Zilla Slab — and the Vite plugin appends what the kit
derives from it to `app/chrome.css`, in a checkout and a packed install alike. A chrome
colour reads a `--tf-*` property, or is an addition in that config; the sealed export's
gate reads the same config. Zilla Slab, `--tf-font-serif`, is atelier's own; Instrument
Sans, the reading face, and Monaspace Neon, the mono, are shared with walkdown. Icons come by
name from the kit's map, and only `Mark` is drawn here. The type and spacing scales
(`--text-*`, `--space-*`) are atelier's own, not the kit's.

**`pnpm verify` here covers formatting, types across both halves, lint, dead code, the
build and the tests under `test/`**, which are `node:test` over the CLI's logic — refs,
`--set`, `init` — and, those browser tests apart, never render anything; rendering is
what `check:examples` is for. `bin/atelier.ts dev` works straight
from a checkout. Both lint configs are commented with the reasoning behind every rule that
differs between `src/` and `app/`.

## This is a work in progress

The conventions in `templates/skill/` and the seed design are provisional. They were
written fast, they are incomplete, and several of them encode a default nobody actually
decided on. Treat them as a draft you are helping to edit, not as a spec.

So when using atelier here:

- **Be sceptical of what the tooling implies.** What a design exports, the seed
  design, and the headless `atelier shot` review loop all exert quiet pressure toward
  one kind of design — static specimens, with every state turned into a knob. Notice
  when you are following a groove rather than a decision, and say which it was.
- **Drive the browser with `playwright-cli`. Never write a Playwright script.** The
  `playwright-cli` skill is installed at the workspace root and documents the whole
  command set — sessions, snapshots, `eval`, tracing. Read it there rather than working
  from memory. What it cannot know about this repo: it defaults to branded Chrome, which
  is not installed here, so the root's `.playwright/cli.config.json`, which it finds by
  looking upward from wherever it runs, pins it to the bundled chromium, and the artifacts
  it names itself land in a gitignored `.playwright-cli/`. **The ones you
  name do not** — `--filename` resolves against the working directory, so a bare
  `--filename=shot.png` drops a PNG in the repo root. Pass an absolute path under
  `.playwright-cli/` whenever you name a file. For a single picture of a design,
  `atelier shot` is still shorter than any of it. `playwright init-skills` also ships a
  component-testing skill, deliberately not kept: the tests here are `node:test` over the
  CLI's logic, the one that measures the panel in a browser is there for a bug nothing else
  could show, and a skill arguing for browser component tests is a decision nobody has made. Do not re-add it by re-running
  that command without saying so.
- **Ask `atelier read` before you reach for a picture.** It reports what is actually on
  screen — computed colour against the backdrop actually painted behind it, real geometry,
  what is clipped or covered — as text, for a fraction of what an image costs. A
  screenshot is the right instrument for a question about composition and the wrong one
  for any question with a determinate answer. That does not soften *read the pictures*
  above: the two answer different questions, and only one of them has an arithmetic
  answer.
- **Navigate by URL — the chrome is addressable.** A bare URL is the library, `?p=<round>`
  a round's grid, `?p=<study>/inspiration` a study's references and `/<n>` after it one of them
  opened, `?d=<design>` a design in focus, `full` beside it that design
  expanded to the whole window (on a phone `full` may only name the specimen shown, and `bare`
  beside it is what expands it), `?s=` a specific set of knob
  values, and `?r=<record>` an archived record, named as `atelier history` names one. The refs are loose, the same way the CLI's are — `?p=checkout` is that
  study's newest round and `?d=ledger` is a design by name — and all are
  rewritten to their full ids once the page loads, so what you copy out of the bar is
  unambiguous. That also means `?p=<slug>` is "the latest round" only at the moment you
  open it, not across a reload. Every screen has an address, so reaching one is a `goto`
  rather than a sequence of clicks. If some state turns out to have no URL, that is the
  finding — say so rather than clicking around it.
