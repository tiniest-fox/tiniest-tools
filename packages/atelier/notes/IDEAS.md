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

- A **group feedback round**: an export that strangers can pin on. It has no server by
  construction, so a reviewer's pins live in their own browser storage and leave as a JSON
  blob they copy out and send back, which an agent re-imports into `notes.md`. The pass is
  already a copyable list, so the transport exists — what is new is many passes, each
  needing to say who left it and against which export.
- `atelier export <ref>` — one self-contained HTML file holding the shots, the brief, each
  design's claim and why, the saved values and the notes, openable by someone with no Node
  and no checkout. The survey found nothing else that produces this.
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
- A machine-readable failure format for `atelier check`, so a hook or a CI step can read
  what broke rather than parsing the text. `--json` already emits it; nothing consumes it.
- Click-to-edit: selecting a region opens the knobs scoped to it — the frame reports tagged
  elements' boxes over the existing postMessage channel and the parent draws over the
  iframe. On hover or behind a toggle, never a permanent affordance, since looking at the
  design cleanly is the product. The pin shipped and took the cheap half with it: a pin
  already names the knobs filed under whatever it hit, so what is left here is the *jump*
  to them. `notes/2026-08/pointing-at-a-design.md` says what to watch for before building it.
