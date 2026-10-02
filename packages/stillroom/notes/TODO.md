# TODO

Deferred work, each entry with the event that would make someone pick it up.

- **A JSONL exhibit's first column can take most of the table's width.** On kit-candidates'
  `judge/take-5`, `judgments.jsonl` under All rows draws its `id` column about 1,800px wide,
  so the other ten columns sit off to the right and the table reads as one column. It does
  the same on the Bench before its redesign, so it is `ExhibitTable`'s, not the layout
  around it. Trigger: the next change to `src/page/table.tsx` or to the exhibit table's
  styles.
