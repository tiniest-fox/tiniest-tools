# What choosing the chrome's own typeface turned up

*July 2026 — built.* `2026-07/chrome-type` ran twice: `v1` put one face per design, `v2`
put every typeface decision on a knob. The second shape is the one that worked, and it is
where the fat enum `(17)` came from.

It also holds the SF Compact incident — a knob set, a design rendered, a plausible picture,
and the value silently doing nothing. That is the case
`notes/2026-08/reading-a-render.md` exists to make mechanically detectable.


`2026-07/chrome-type` ran twice: `v1` put one face per design, `v2` put every typeface
decision on a knob. The second shape is the one that worked, and it turned up one thing
the manifest cannot say.

- **One name, several values — now (17), and built.** Picking a face should bring its numbers with it. A
  typeface is not a drop-in: Baskerville at 13px reads two steps smaller than Iowan at
  13px, a slab at 600 is a shout where an old-style face at 600 is emphasis, and a fixed
  pitch wants positive tracking where a book face wants negative. So `face` is one choice
  that implies a size, a weight and a tracking, and (6) lets it carry exactly one of them.
  In the bench that shows up as picking Rockwell and getting Xenon's numbers.

  The objection I expected does not exist: (1) made props the only contract, so there is
  no CSS-variable channel that has to flatten a record into `--face`. The shape is just:

  ```tsx
  face: {
    type: 'enum',
    options: {
      rockwell:          { family: "Rockwell, Georgia, serif", size: 34, weight: 400, tracking: -0.02 },
      'monaspace xenon': { family: "'Monaspace Xenon NF', monospace", size: 30, weight: 500, tracking: 0.01 },
    },
    default: 'rockwell',
  }
  ```

  State still records `"rockwell"`, which *strengthens* (7) rather than straining it — the
  handoff says the name and the numbers stay in the manifest where the agent wrote them,
  which is the same argument that put class strings there.

  Three costs were expected, and the first — the one that made this look expensive —
  turned out not to exist. See (17) for how each landed.

  1. **A record in state stops meaning one thing.** `Values` is
     `Primitive | Record<string, Primitive>` today, where the record means *scope*. After
     this it means scope **or** fat option, and every walk over state — `reconcile`,
     `propsOf`, the panel's `set` — currently tells them apart by shape. They would have
     to consult the manifest instead. That is a small change in exactly the code that is
     currently simple enough to hold in your head.
  2. **It collides with (6)'s `{ value, swatch }`.** Colour already has a two-field option
     with `value` designated. If any option may be a record, a colour option is ambiguous:
     is `value` the value, or a field called `value` in a bundle? Either keep colour's
     pair as the stated special case, or unify — the record passes through wholesale and
     `swatch` is a reserved key only the panel reads, which turns `colorSwatch()` from a
     branch into a lookup. Unifying is tidier and should be decided at the same time,
     because doing it later is a breaking change to every palette written in between.
  3. **(15) gains a check**: every option of a fat enum carries the same keys. An option
     missing `tracking` hands the design `undefined`, and the design *draws* — one face
     untracked, nothing announced. That is the failure class (15) exists for.

  **What it does not solve is nudging.** Fat values lock the bundle: once `rockwell` means
  34/400/−0.02, *yes but a point bigger* has nowhere to go — which is the question a bench
  exists to answer. That is a different feature.

- **Presets, which is the other reading and a bigger thing.** A control that *writes* its
  siblings when picked and then lets them be moved. It needs state the manifest has no
  room for — which knobs have been dirtied since the pick — a panel that can say
  *rockwell, modified*, and a decision about what the saved file means when it holds both
  the preset and values that no longer match it.

  | | the choice is | after picking |
  |---|---|---|
  | fat values | a bundle that travels together | nothing to adjust; the bundle *is* the decision |
  | presets | a starting point | every knob still live, and the pick remembers it was departed from |

  **Take fat values; leave presets.** Where a bundle is genuinely one decision — a face
  and its optical numbers, a density and the four spacings it implies — locking it is
  correct, and a design that needs to nudge afterwards can declare the override knob
  itself, which is one line and says out loud that it is an override. Presets buy
  convenience and pay for it in a state model, in a saved file that means two things at
  once, and in the panel's clearest rule — a knob shows its value — acquiring a second mode.

- **The answer for *this* instance was CSS, not a manifest feature.** The chrome's own
  typography never needed fat values: `font-size-adjust` normalises x-height across faces,
  so switching a face stops changing the apparent size and none of the numbers have to
  move. Fat values were built afterwards, for the general case, and the caution survives
  the build rather than being cancelled by it — the feature would have been built for a
  problem the browser already solves, and the mockup is where that surfaced. It is in
  SKILL.md as *check for a platform answer first*, next to the feature it argues against
  reaching for.

- **Settled, and one thing left open.** `saved/bench.json` is Rockwell for the chrome,
  Monaspace Neon for the labels and Verdana for the four reading places, at a 12px
  `--ui-size` with `font-size-adjust: 0.5`. It is in `app/chrome.css`. What is *not*
  decided is where the fonts come from: Rockwell ships with macOS and with Office,
  Monaspace ships with nothing, and only Verdana is everywhere — so on a machine without
  them the chrome is Georgia and SF Mono. The x-height normalisation keeps a fallback the
  same *size*, which is the only part of the problem CSS can solve. Bundling three
  families is a build decision — licences are fine (Monaspace is OFL, Rockwell is not
  redistributable) — and it is the reason this is written down rather than closed.

- **A fallback is silent, and the review loop cannot see it.** `SF Compact` sat in the
  candidate list looking fine and was rendering as `-apple-system`: Apple's system faces
  are not addressable by family name in Chromium. It was caught by rendering the same
  screen twice with different values and comparing the PNGs' hashes, which is a check the
  self-review step in SKILL.md does not describe and no amount of looking would have
  produced. The general form — *when a value can silently fail to apply, diff two renders
  rather than reading one* — belongs in the review step beside "read them, critique them
  honestly".

