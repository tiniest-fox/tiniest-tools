Which fix for thin wrappers works: the static exclusion (static/take-2), the reworded questions (judge/take-3), or both? Each combination with its own threshold, chosen on tune. This take reads takes that are not of record on purpose, so check's warnings about it are expected.

| combination | threshold | hold-out P / R / F1 | all rows F1 | shortlist |
|---|---|---|---|---|
| static/take-1 + judge/take-2 | 0.18 | 0.75 / 1 / 0.86 | 0.80 | 47 |
| static/take-2 + judge/take-2 | 0.18 | 0.86 / 1 / 0.92 | 0.86 | 36 |
| static/take-1 + judge/take-3 | 0.12 | 0.67 / 1 / 0.80 | 0.76 | 60 |
| static/take-2 + judge/take-3 | 0.12 | 0.67 / 1 / 0.80 | 0.76 | 55 |

The static exclusion helps. It removes two false positives from the gold rows (both `launch`es) and eleven rows from the shortlist, and the top of what remains is the real duplicates: `slugify`, both `refreshSkill`s, the `init.ts` pairs and both `Marked`s. The reworded questions hurt: they push the `writeSkill` positives under, so the threshold chosen on tune drops to 0.12 and lets more through.

The gold set holds only two thin wrappers, so most of the static exclusion's effect shows in the shortlist's size rather than in the scores.

Re-run on 2026-10-03 against the re-run judge takes. The static exclusion with judge/take-2's questions still scores hold-out F1 0.92, now with a 37-row shortlist. The reworded questions (judge/take-3) now score 0.86 on either static take, at a threshold of 0.13, up from 0.80.
