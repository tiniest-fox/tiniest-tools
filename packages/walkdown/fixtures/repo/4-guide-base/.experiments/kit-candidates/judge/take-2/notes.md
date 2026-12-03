Every candidate, with the trial's request unchanged.

295 calls, all 200, 543,695 input tokens, with 30 answered from the response cache the trial filled. That costs about $0.023. The judge sent 13 to the kit: 10 use-kit and 3 extract.

Most use-kit verdicts land on thin wrappers that already call the kit. Examples are atelier's `publish/naming.ts` (`repoName`, `slug`, `bucketFor`, `ownerName`, each a one-line call to the kit's own with atelier's name), every tool's `PKG_ROOT` (`packageRoot(import.meta.url)`) and walkdown's `launch`. The judge reads a wrapper beside the kit function it wraps as the tool keeping its own copy. The three extracts are both `refreshSkill`s and stillroom's `Marked`, all real.

The gold set holds symbols the static pass did not flag, and this take judges only flagged ones, so check warns that some gold keys match no row of judgments.jsonl. That is expected.

Re-run on 2026-10-03, after the call log gained attempts and token columns; the response cache was gone, so 265 calls were sent again and 30 came from the cache judge/take-1 had just refilled: no retries, 543,695 tokens in, 23,611 out. The judge now sends 14 to the kit, 11 use-kit and 3 extract. The extracts are both refreshSkills and walkdown's Marked rather than stillroom's; walkdown's CLAIM_KINDS is a new use-kit.
