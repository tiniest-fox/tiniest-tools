Asked: why not add a judge question that asks whether a symbol is a thin wrapper with no meaningful functional additions? judge/take-3 asked one, but it also reworded the verdict, so the question's own effect was never seen. This take keeps judge/take-2's questions exactly and adds `thin_wrapper` alone, on the same 295 candidates.

295 calls, all 200, 582,340 input tokens, about $0.024. The question separates cleanly:

- 11 symbols score 0.85–0.96: atelier's four `publish/naming.ts` wrappers, all three `PKG_ROOT`s, both `launch`es and both `writeSkill`s.
- The next symbol scores 0.49 (stillroom's `tokensCss`), and walkdown's `tokensCss` scores 0.45.
- atelier's `seal`, three lines combining two kit calls, scores 0.09.

The `writeSkill`s really are thin wrappers. What makes them kit candidates is that the same wrapper is written twice, which this question does not ask about.

Adding a question moved the verdict's own probabilities on 142 of 295 rows: median 0, 90th percentile 0.03, at most 0.15. It flipped three verdicts near the boundary to a kit verdict: walkdown's `Marked`, stillroom's `InitResult` and walkdown's `CLAIM_KINDS`. The questions in a request are not independent of one another in practice.

The gold set holds symbols the static pass did not flag, and this take judges only flagged ones, so check warns that some gold keys match no row of judgments.jsonl. That is expected.

Re-run on 2026-10-03, after the call log gained attempts and token columns; the response cache was gone, so all 295 calls were sent again: no retries, 582,340 tokens in, 28,626 out. The same 11 symbols score 0.83–0.96 on thin_wrapper; stillroom's tokensCss is next at 0.55, walkdown's at 0.48, and atelier's seal scores 0.10. 13 kit verdicts against take-2's 14 on its re-run: the three flips above did not recur, take-2's walkdown Marked and CLAIM_KINDS keep here, and stillroom's Run is a new use-kit. Which verdicts near the boundary flip changes between runs, so the questions' effect on one another is smaller than one run showed.
