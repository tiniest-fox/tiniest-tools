Score the static flag, the judge's verdict and a threshold on kit_score against the 78 hand labels.

On hold-out (39 rows, 6 positives):

- The static flag catches every positive and is mostly wrong: precision 0.25, recall 1.
- The judge's verdict is precise and misses half: precision 1, recall 0.5.
- kit_score ≥ 0.18, the threshold that scored best on tune, gets precision 0.75, recall 1, F1 0.86.

On tune the same threshold scores F1 0.75 and the verdict 0.20, so the verdict's hold-out score rests on few rows.

The verdict and the probabilities disagree because most positives sit at kit_score 0.44–0.53. The judge splits its probability between keep and a kit verdict, so the argmax lands on keep. The identical `init.ts` pairs are the clearest case. Both term-marking `Marking` types score low (0.10 and 0.18), and walkdown's `CodeTerm` scores 0.03, so a threshold that catches those would flag much more.

The shortlist over all 295 candidates at kit_score ≥ 0.18 holds 47 rows. Its top nine are seven thin wrappers that already call the kit, plus atelier's `slugify` (a real use-kit) and walkdown's `refreshSkill`. The gold set holds only two thin wrappers (both `launch`), so the gold precision overstates the shortlist's. The shortlist also holds pairs no gold row covers, such as walkdown's and stillroom's `parseCsv`.

Re-run on 2026-10-03 against judge/take-2's re-run. The tuned threshold is 0.17, not 0.18; every hold-out F1 is unchanged, and the shortlist is 48 rows.
