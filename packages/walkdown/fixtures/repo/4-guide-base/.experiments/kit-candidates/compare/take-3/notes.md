Does the judge's `thin_wrapper` question do the static wrapper rule's job? The filter drops a candidate with `thin_wrapper` ≥ 0.5 unless it is 0.9 or more similar to another tool's symbol, the same exemption as the static rule. 0.5 was not tuned: it sits in the gap between 0.85 and 0.49. This take reads static/take-1 and judge/take-4, which are not of record, on purpose to make the comparison, so check's warnings about them are expected.

| combination | threshold | hold-out P / R / F1 | shortlist |
|---|---|---|---|
| static/take-2 + judge/take-5 (record chain) | 0.17 | 0.86 / 1 / 0.92 | 42 |
| static/take-1 + judge/take-4, thin_wrapper filter | 0.17 | 0.86 / 1 / 0.92 | 44 |
| static/take-2 + judge/take-5, thin_wrapper filter | 0.17 | 0.86 / 1 / 0.92 | 42 |

On the gold rows the question and the rule are indistinguishable. Over all candidates they differ by two rows: the question keeps atelier's `seal` and walkdown's `tokensCss`, which the static rule drops. Using both is the static rule alone.

The record chain's shortlist is 42 rows, where compare/take-2's static/take-2 + judge/take-2 was 36. The verdict probabilities moved when the question was added, and the threshold chosen on tune moved from 0.18 to 0.17.

Re-run on 2026-10-03 against the re-run judge takes. Every combination still scores hold-out kit_score F1 0.92, at threshold 0.18; shortlists are 40, 42 and 40. The judge's verdict alone now scores 0.50 on hold-out in every combination, down from 0.80; judge/take-4 and take-5 now send 13 and 4 symbols to the kit, against 16 and 7.
