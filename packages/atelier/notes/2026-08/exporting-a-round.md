# A round leaves the machine as the gallery, not as a picture of it

*August 2026 — built.* `field-survey.md` argued for `atelier export` and specified it as
*"the shot pipeline plus `brief --json` plus a template"*. That specification was wrong, and
this records why, because the wrong version is the one anybody would build again.


## The reasoning that had to be undone

The plan for this was a page of screenshots with each design's claim typed underneath, and it
survived a long way — a whole design round was opened to settle its layout — before the
question that killed it: *why would the export have a different information architecture from
the tool?* atelier already has one, settled in `docs/terms.md` and decided in rounds.

Every argument the screenshot version needed turned out to be an argument against it:

- **A shot is a picture of the defaults.** `atelier shot` never reads `saved/<design>.json`
  (`src/cli/shot.ts`). So a document pairing a stored PNG with a table of saved values shows
  one state beside a description of another, and nothing announces it.
- **`.shots/` is gitignored twice over.** The root `.gitignore` excludes
  `.atelier/**/.shots/` *specifically* so a repo force-adding `.atelier/` still leaves them
  out. They may simply not exist.
- **A stale shot is the failure this repo already named.** `.atelier/CLAUDE.md`: *"a round
  whose imports have rotted still has its old screenshot on disk, so the gallery shows a
  healthy-looking picture of a design that no longer runs."*
- **It is bigger.** The whole tool plus three designs is ~470 KB of JS, CSS and fonts. Three
  retina screenshots are about the same on their own, and each further design costs ~2 KB
  live against ~150 KB as a picture.

And it is worse at the job: baked text cannot be selected or searched, nothing reflows on a
phone, and `meta.desktopOnly` would have needed its own answer instead of inheriting
`minWidthOf` from the chrome.


## What it is instead

A `vite build` of the gallery, scoped to one round, inlined into a single HTML file. The
designs are live. The only thing removed is Save, because there is nowhere for a static file
to write.

Four things the spike measured rather than assumed, in Chromium and WebKit both:

- An **inline** `<script type="module">` runs from `file://`. An external one does not — it is
  CORS-blocked — so inlining everything is a requirement and not a tidiness preference. A
  directory build does not run at all.
- Iframes work. Chromium runs their JS but isolates a `blob:` frame's origin; WebKit is more
  permissive and reaches the parent from one. **Chromium is the binding constraint.**
- `blob:` is therefore the technique, and it costs nothing: the parent↔frame channel was
  already pure `postMessage` with `'*'`, with no `contentDocument` access anywhere, because
  the dev server always put a real origin boundary there. One blob, N iframes, told apart by
  the **fragment** — the only part of a blob URL that may vary while the blob does not.
- The design frame stays a separate document, so a design still gets a real viewport and its
  width media queries still fire honestly. That is why React is built twice, once into each
  document, and it is most of the ~200 KB.


## The finding worth keeping

**A build is whole-program where the dev server is not.**

`buildManifest` emits `() => import(...)` for every design in the repo. The gallery imports
lazily and catches per design, so a round that has rotted against today's `atelier.ts` breaks
its own frame and nothing else — the behaviour `.atelier/CLAUDE.md` describes and wants.
Rollup resolves every one of those imports statically, so the same rot fails the entire build.

`.atelier/2026-08/bench-case/v1` imports a `Sheet` that `atelier.ts` no longer exports. On its
own, that one round made every export in this repo impossible.

So the manifest is scoped to the round being exported, and a rotted round now **fails loudly**,
naming the file, the symbol and the line, with a non-zero exit. That is the right way round.
An export is read by someone who cannot check it, which makes it the worst possible artifact
to let go stale quietly — this is `silent-failure.md` inverted, and it is the one place in the
tool where refusing to produce anything is better than producing something plausible.


## The other thing that would have been silently wrong

Live knob state lives in `localStorage` (`app/lib/state.ts`), not in `saved/`. A file opened by
someone who has never run atelier finds that store empty, so every design would have drawn at
its declared defaults — a picture of a design nobody chose, which is the same failure as the
stale screenshot arriving by a different route. The export bakes `saved/<design>.json` in and
`loadValues` falls back to it. A design with no save is absent from that map and opens at its
defaults, which is then the truth about it.


## Two modes, one flag

`atelier export <ref>` is the record and has no panel — not a disabled one, since
`.atelier/2026-08/panel-inert/v1` already settled that a knob which cannot act is not drawn.
`--tweakable` leaves the panel live for a reader who should be able to explore rather than
only be shown. Save is gone from both.


## Unverified

The spike used Playwright's WebKit, which is not shipping Safari. Nothing has opened one of
these in a real Safari, or in Firefox.
