# Ideas

Things worth speccing, one line each, **no trigger yet** — that is the whole difference
between this file and `TODO.md`. An idea leaves here by being promoted: to `TODO.md` when
it acquires an observable event that would make you pick it up, or to a dated note when it
acquires a design worth arguing with.

**No headings, and twenty entries.** A line that needs a heading is not loose any more and
is due for promotion; full means delete one to add one, and git keeps whatever left.

The argument for and against most of these is `2026-08/field-survey.md`, which also rejects
three outright — an absolute design score, ingesting the host's design tokens, and a CI gate
over frozen rounds.

- `atelier export <ref>` — one self-contained HTML file holding the shots, the brief, each
  design's claim and why, the saved values and the notes, openable by someone with no Node
  and no checkout. The survey found nothing else that produces this.
- A pin on a specimen that appends to `notes.md`, carrying the design, the specimen and the
  region it landed in — so the user's own words reach the record without the agent retyping
  them, and the pointing survives.
- Click-to-edit: selecting a region opens the knobs scoped to it. Larger than the pin, and
  probably obvious or unnecessary once the pin exists.
- A `refs/` directory inside a round for comps, listed by `atelier brief` — the skill says
  to ask for comps and there is nowhere to put them.
- `atelier land <ref> --print` — the saved values as a constants object, CSS custom
  properties or a Tailwind fragment. The values are lossless; the components are not, and
  emitting those invites shipping a mockup.
- A principles file seeded per repo for an evaluator to retrieve against. DesignRepair's
  228 do/don't strings are Apache-2.0 and are the shape, though its detection turns out to
  be entirely LLM judgement.
- axe-core inside the frame, reported down the channel the manifest lint already uses —
  105 rules for one dependency, but only about five of them are render-dependent.
- A machine-readable round manifest for agents, distinct from the human-facing export.
  `atelier brief --json` already seeds it.
- `read --text` — each specimen's text in order, for copy regressions and vanished content.
  Generic as a DOM read; "per specimen, in order" is the part only atelier knows.
- `read --eval` — an escape hatch into the frame, since atelier ships playwright as a
  dependency and a host repo has the browser but not the ergonomic CLI.
- Scout's spatial-divergence metric as a standalone report over a round, to catch three
  directions that are one design with different padding.
- Detect a dead knob with a Proxy over the design's props, recording which are actually
  read during render — exact, no parsing, and only possible because props are the whole
  contract. Deferred once already because a knob behind a branch is not read in the other
  state, so it has real false positives; `2026-08/reading-a-render.md` reaches the same
  question from the render side instead.
- Click-to-edit: the frame reports tagged elements' boxes over the existing postMessage
  channel and the parent draws over the iframe. On hover or behind a toggle, never a
  permanent affordance, since looking at the design cleanly is the product.
