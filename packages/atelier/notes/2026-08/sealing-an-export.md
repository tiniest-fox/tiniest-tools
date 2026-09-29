# The lock goes in the file, not in front of it

*August 2026 — built.* `exporting-a-round.md` got a round out of the machine as one HTML file.
This is the next question that file raises — *what stops the wrong person opening it?* — and it
records why the answer turned out to be nothing to do with hosting, which is where the whole
first day of it was spent.

The bar set was deliberately low, and saying it plainly is what made the rest cheap: **a gate to
make it harder for someone to see your designs if you would rather they did not.** Not a
control on a determined reader. Everything below follows from taking that at face value instead
of quietly upgrading it.


## The wrong shape, priced out

The obvious build is: upload the export somewhere, and turn on that host's password. Every
mainstream static host offers exactly that, and every one of them charges for it.

| | password? | what it costs |
|---|---|---|
| tiiny.host | a toggle, no config | Solo plan |
| Netlify, site password | dashboard | Pro |
| Netlify, `Basic-Auth` in `_headers` | a file in the upload | Pro — *"available on all Pro and Enterprise plans"* |
| Vercel deployment protection | toggle | Pro |
| Cloudflare Access | not a password at all | free to 50 users |

The Netlify `_headers` route was the one worth wanting, because the password would have been
just another file in the same upload — the gesture the export already makes. It is Pro-only.

Cloudflare Access is free and is the trap. It is *identity*, not a shared secret: every viewer
must be an address somebody authorised in advance, and they collect a one-time code to get in.
Worse for automating, its Pages integration protects **preview deployments only** — reaching
the production `pages.dev` means a hand-run dashboard procedure that deletes a wildcard from a
subdomain field, and a custom domain needs a second application built by hand. None of that is
something a CLI flag can arrange on someone's behalf.

Two things were probed live rather than read off a marketing page, both worth keeping:

- `POST https://ext.tiiny.host/v1/upload` is real. `x-api-key` answers *"Requires Solo or Pro
  plan"* — so the API is a paid gate, confirmed from the service and not inferred. A bare
  `x-email` gets past auth entirely and fails on the missing file, which is the anonymous
  publish, free and expiring in about an hour.
- Netlify's API refuses an anonymous deploy: `401 Access Denied` with no token and with a bad
  one alike. There is no account-free path.

Netlify's free tier had also moved under the earlier recommendation and was still being cited
from memory: it is credits now — 300 a month, a production deploy costing 15 — so it is about
twenty publishes, not the old unmetered-feeling 100 GB. Bandwidth is irrelevant at this file's
size either way. **The lesson is the boring one: free tiers move, so read them at the moment of
deciding, not from recall.**


## What the low bar actually bought

The export is already one self-contained file with no external requests. So the gate can go
*inside* it: encrypt the document, ship a prompt in front of the ciphertext, and the guarantee
stops being a property of wherever the file is sitting.

That is strictly better here, and not by a little:

- It holds on every free host, and equally over email, a shared drive, a stick, or a double-click
  off the disk — which is how an export mostly travels. A hosting password protects exactly one
  of those routes.
- It costs nothing, permanently, and needs no account anywhere.
- It made the hosting question **disappear** rather than answering it. Half a conversation went
  into ranking hosts by their password features; once the file gates itself, they rank by
  nothing that matters and the choice can wait until there is evidence about which one gets
  used. `atelier export --publish` was deliberately not built.

Mechanically: gzip, then AES-GCM with a key from PBKDF2 at OWASP's current floor for
SHA-256, then base64, wrapped in a shell that prompts and calls `document.write` with what comes
back. Compressing before encrypting more than pays for base64 on the way out, so **a sealed
export is smaller than an open one** — 410 KB against 727 KB for the same round.


## Measured, not assumed

- `crypto.subtle` is present and a real 600k-iteration PBKDF2 derive plus AES-GCM round-trip
  completes **from `file://`, in Chromium and WebKit both**. `file://` reports
  `isSecureContext: true` in both engines. `CompressionStream` is there too, so the gzip step
  needs no library shipped alongside it.
- The scheme that actually breaks it is not `file://` but **plain `http://` on anything but
  loopback**, where WebCrypto is absent outside a secure context. `127.0.0.1` is itself a
  trustworthy origin, so a loopback server proves nothing about this — worth knowing, because
  that was the control that was run first and it was the wrong one. The gate tests for
  `crypto.subtle` and says which of the two fixes applies rather than leaving a prompt that
  would refuse every password ever typed into it.
- Nothing outside the ciphertext names the work. On the sealed marketing round the visible
  surface is under 5 KB of gate, and the study, round, design and brand names all occur zero
  times. Decrypting that same file recovers the gallery whole, brand names and all — which is
  the demonstration that the emptiness above is the encryption working and not the round being
  thin.
- **An inline `<script type="module">` still runs after `document.write`.** This was the one
  assumption the whole shape rested on, and it had a plausible failure — modules written into a
  reopened document silently not executing, leaving a blank page behind a correct password. It
  executes, in Chromium and WebKit, from `file://` and over HTTP: React mounts, three frames
  paint, the title changes to the round's, cards navigate. Zero console messages in either.
- The address survives too, which is why `document.write` was chosen over swapping the page for
  a blob URL: after unlocking, the location is still the original `file://…-locked.html`, now
  carrying the `?p=` the gallery added itself. A blob would have cost the chrome the
  addressability that the whole URL scheme depends on.
- The 600k iterations cost about 60 ms against Node's WebCrypto and 150–200 ms in a browser —
  not the half-second the number suggests. Cheap enough that raising it would be free at the
  door and pointless anyway: an attacker gets the same speed, roughly five guesses a second per
  core, and it is the password's own sixty bits that the arithmetic turns on.

A clarification the earlier note invites without quite committing: *"Chromium isolates a `blob:`
frame's origin"* was measured under `file://` and is a property of **that scheme**, not of the
technique. Served over `http(s)`, a `blob:` URL inherits the page's origin and the parent can
read `contentDocument` freely. Nothing depends on it either way — the channel was always
`postMessage` — but the sentence reads as universal and is not.


## What it is not

The whole ciphertext is in the reader's hands, so guesses are unlimited, free and unobserved.
There is no server to notice a million of them and no account to lock. That is why the password
is **generated rather than asked for**: iterations raise the cost of a guess, but nothing rescues
a password someone chose themselves from a wordlist run at leisure. Sixty bits of Crockford
base32, grouped in fours because it will be read aloud at least once.

There is no logout, no per-person revocation, and no changing the password without exporting
again. Anyone who unlocks it can save what they got. All of that is fine against *should not
wander in* and none of it is fine against *determined*, and the flag is sized for the first.


## One thing the gate must never say

Everything after the password is checked is kept on a separate branch from the password being
wrong, and the wording differs. The temptation is one handler for the lot — a failure is a
failure and *"that is not the password"* covers every route to a page that did not open.

It is exactly wrong, and the reason is that the message is an instruction. A fault in the
inflate, reported as a bad password, is a bug that can never be found: the reader retypes the
one thing that was already correct, gets the same sentence back, and concludes they were told
the truth. **A wrong password is the reader's problem and everything past the tag is ours**, and
a gate that cannot tell you which one you have is a gate that swallows its own defects. This was
caught by a test being wrong for an unrelated reason — the sealed file was rebuilt mid-run, so a
correct password met a stale payload and the screen said the password was wrong. It was not.
