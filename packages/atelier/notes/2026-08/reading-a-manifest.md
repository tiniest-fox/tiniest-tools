# The chrome stopped importing designs, so it stopped wearing them

*August 2026 — built.* Supersedes the `TODO.md` entry *"The chrome imports every design
into its own document, and wears its CSS"*, which is deleted. It argued for widening the
`atelier:controls` message so the visible frames announce their own manifests; that is not
what was built, and the reason is below.

## What was wrong

`app/main.tsx` read every design's `controls`, `meta` and `specimens` by importing the
module into the gallery's own page. Nothing was rendered there — but importing a module
executes it, and a design that pulls in a global stylesheet injects that stylesheet into
whatever document did the pulling. Found in a host repo whose designs import a game's
`app.css`: both sheets declare `:root { --ink; --panel }` and a `body` rule, the design's
arrived second, and the whole tool came up in the game's palette on the game's near-black
ground, no longer scrolling because `body { overflow: hidden }` is right for a game and
wrong for a gallery.

Invisible in atelier's own repo, because every round here imports `@app/chrome.css` — the
chrome's own sheet — so leaking it changes nothing. The four rounds in the host repo each
work around it by importing the sheet `?inline` and drawing it, one line per `shared.tsx`,
which works and is not a fix: a design that imports a live *component* does not own that
component's `import './x.css'` and has nothing to convert.

## Why not the wire

The entry proposed having each frame post its own declarations up. Reading `Grid.tsx`
killed it:

```tsx
{set ? <SpecimenPreview cells={set} … /> : <Preview … />}
```

`set` is `specimensOf(meta, specimens)`. **How many iframes a cell opens is a function of
the declarations**, so asking the thing that draws for the thing that decides what to draw
inverts the order. Concretely: open one frame, be told it is four specimens, tear it down,
open four — and for a design that exports `specimens` and no default the discarded first
frame renders *"design has neither a default export nor specimens"* on the way past. The
entry called the ordering "the work". It is not work, it is a property of asking the wrong
document.

Also considered and rejected: having the plugin serve a CSS-stripped variant of each module
to the chrome. It has to strip transitively — the case that matters is a host component
importing its own sheet, several hops down — and it still executes the design in the
chrome, so a module-scope `document.body.classList.add` walks straight through. An iframe
boundary is categorical; a transform is a list of things somebody remembered.

## What was built

A **reader**: a document that imports designs for their declarations and draws nothing.
`app/lib/declare.ts`, mounted by `app/ui/Reader.tsx` as one zero-sized iframe per round,
addressed by `readerUrl` and answering with one `atelier:declared` per design. The chrome's
data flow is otherwise untouched — it still holds every declaration before it lays anything
out, and `main.tsx` fills the same four maps it always did.

Three things that made it small:

**It is `frame.html`, not a new document.** `bundle.ts` builds exactly two entries and
`atelier export` hands the frame out as one shared `blob:` URL. A third entry would have
been a third build and a second blob for a page with nothing on it. `frame.tsx` branches at
the mount instead: `?declare=<ids>` reads, anything else draws. `frameUrl` already knew the
one difference between the dev server and an export, so the reader inherited it for free —
in an export the ids ride the fragment, like everything else.

**The ids travel in the address, not in a handshake.** `parseMessage` refuses any message
without a `designId`, which is a rule worth keeping; a reader asking "what should I read?"
would have been the first message with nothing to name. So the chrome writes the list into
the URL and the reader starts on load. One list holds both kinds — a `cat:` prefix marks a
catalogue entry, exactly as `frameUrl` marks one — so the catalogue went down the same wire
in the same change rather than staying dirty behind a fixed gallery.

**A manifest was already cloneable, and a specimen set was not.** `Options` is
`Record<string, string | Record<string, Primitive>>` by type, so `controls` crosses
`postMessage` as it stands; only `Specimen.render` could not, and it is precisely the field
the chrome has no use for. Hence `SpecimenDeclarations = Record<string, Omit<Specimen,
'render'>>`, which `Specimens` is assignable to, so the frame's own path did not change at
all. The projection that looked like it would ripple through `Field.tsx`, `sectionsOf` and
`pin.ts` turned out to be one `Omit` and two type imports.

The one thing that can still fail is a design that casts its way past the checker and puts a
component in an option. That throws `DataCloneError` at the post, and a design that silently
gets no panel and no specimens is the exact shape `notes/2026-07/silent-failure.md` is
about, so the catch reports it as a lint issue on the channel the chrome already prints.

## Two things that came with it

`frame.tsx` posted `atelier:controls` with the key `id` where `parseMessage` requires
`designId`, so that message had never once been delivered in either of the two places it
was sent from. Both are deleted rather than repaired: the reader is what announces now.

`Grid.tsx` opens nothing until a design has declared. It used to mount a single `Preview`
against an empty `metaMap` and swap it for the specimen set a beat later — a mount and a
remount on every specimen design, which was invisible only because the chrome's own import
resolved at about the speed the iframes booted. The cell's text needs none of it: name,
claim and basename are in the manifest, so nothing is blank while it waits.

## How it was checked

`pnpm verify`, `pnpm check:examples` and the shots read rather than the exit code. Then the
case that produced the entry, in the host repo that produced it: a proof importing the
game's `app.css` plainly, no `?inline`. In the chrome's document `--ink` is `#1f1e1b`,
`--gold` is empty and `body` still scrolls; inside the design's frame `--gold` is
`#c8a24a` and the ground is the game's `#0b0a09`. The reader has the game's palette too,
which is the point of it. Catalogue entries were checked against a temporary
`catalogue.include` in this repo — `app/ui/fields`, five props derived and marked — and an
export was opened over `http://` rather than `file://`, because the browser driver refuses
the file protocol; the blob and its fragments behave the same either way.
