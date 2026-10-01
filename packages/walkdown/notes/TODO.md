# TODO

Deferred work, each entry with the event that would make someone pick it up.

- **`walkdown audit` reports a text thumbnail's lines as clipped text.** A row's preview
  of an excerpt, a before-after, cases or a sketch draws its lines in an SVG cut at the
  tile's edge on purpose, and the probe's `clipped-text` counts every cut line on the page
  holding the row: a record with one plain before-after on its top page gets a warning.
  Trigger: an audit whose real defects are hard to find among these, or the next change to
  `src/audit/probe.ts`.
