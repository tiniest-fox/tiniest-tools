A gold set to score both passes against, labelled by hand after reading each symbol's source and, for a similar pair, its counterpart.

The first two strata were random draws of 30 flagged and 30 unflagged symbols. Of those 60 only 2 are positives (stillroom's `Marking` and walkdown's `CodeTerm`), too few to score a judge on positives. A third stratum therefore takes every row the static pass called similar to another package's, 18 new rows, and holds 12 of the 14 positives. Positives are concentrated where similarity is, so the gold set over-represents that stratum on purpose. Its precision and recall are true of this mix, not of a random draw.

Two labels are calls a reader could make the other way:

- atelier's `sendJson` is labelled keep. stillroom's server writes JSON inline, but four lines are not worth a kit module.
- `TermView` is labelled keep in both tools. Each adds its own field to the shared core, the kit's `Worded`.

The pairs from the similar stratum straddle splits: one of walkdown's and stillroom's identical `init.ts` symbols can be in tune and its twin in holdout. So the holdout split is not independent of tune for those rows.
