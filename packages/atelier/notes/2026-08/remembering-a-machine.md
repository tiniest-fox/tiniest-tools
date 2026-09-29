# Every local file shares one drawer

*August 2026 — built.* Adds to `sealing-an-export.md`, which put a password on an export and
left it asking every single time. This is the memory on top, and the one browser fact that
shaped it.

## The measurement

`localStorage` works from `file://` — present, writable, readable, surviving a browser restart,
in Chromium and in WebKit. That much was expected.

What was not: **every `file://` page shares one storage bucket.** `location.origin` is the bare
string `file://` with no path in it, so the whole local filesystem collapses to a single
partition. Two probe files in one directory, never linked to each other, and the second read
back what the first had written under an unqualified name.

That is not a curiosity, it is the design constraint. Two locked exports sitting in somebody's
Downloads folder would read and overwrite each other's entry. **Anything stored has to be
namespaced per file, and the namespace cannot be the path.**

It is namespaced by the **salt**, which is freshly random on every seal. The obvious alternative
is `location.pathname`, and it is worse in both directions: renaming or moving a file orphans
its memory, while the salt travels inside the file and keeps working wherever it lands. The salt
also expires the memory for free — a re-exported round has a new salt, so the old entry is
unreachable rather than being a key that no longer fits.

The WebKit here is Playwright's build and **not Safari**, which is the engine most likely to
diverge and has historically been the one that *throws* on `localStorage` from `file://`. So
every access is wrapped, `SHELF` comes back null when the store refuses, and the offer to
remember is withdrawn from the form rather than left as a promise the page cannot keep.

## What is kept, and why it is not the password

The **derived key**, never the password. Both open this one file and neither is more secret than
the other, so the choice looks arbitrary until you remember that people reuse passwords: one
sitting in a browser profile reaches further than the round it was minted for, while a raw AES
key opens exactly this export and nothing else, ever. Same code either way.

That means deriving it `extractable`, which reads like a downgrade and is not — anything able to
read the store can equally read the page once it is open.

Storing anything at all does create exposure that was not there before: profile access now
yields file access. That is inherent to *remember me*, identical whichever of the two is kept,
and it is why the box can be unticked and why `?forget` exists. Once a machine stops being
prompted there is no screen left to press anything on, so the way back has to be something you
can type at the file.

## The check that ate what it was checking

The first build never remembered anything, and the reason is worth keeping. Storage has to be
probed rather than assumed — some engines throw on the property instead of reporting it absent —
and the probe wrote and deleted **the real key** to prove the store worked:

```js
s.setItem(VAULT, s.getItem(VAULT) || '')
s.removeItem(VAULT)
```

It runs at parse time, before anything reads the vault, so every load deleted the memory and then
found none. The write worked, the expiry was right, the key was correct — and none of it survived
the next load, with **no error anywhere**, because nothing had failed. Probing with a scratch key
is the fix and the whole of it.

Two things made it invisible rather than obvious. The failure looked exactly like the feature not
being reached yet, and the fallback on that path is *silently show the prompt*, which is the right
behaviour for a reader and perfect cover for a defect. It now leaves a `console.debug` on the way
past — the same lesson as the wrong-password message in `sealing-an-export.md`, arriving from the
other direction: **a path that cannot be told apart from working needs a trace, or a fault there
can never be reported by anyone.**

One more consequence of the single bucket, pre-existing and left alone: the gallery's own
`atelier:v1:prefs` is shared by every export opened from a disk, so viewport and zoom carry
between two unrelated locked rounds. Saved knob values do not — those are keyed by design id,
which is unique per round.
