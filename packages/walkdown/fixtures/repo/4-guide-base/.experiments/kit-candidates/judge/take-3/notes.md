Asked: could the judge be told to recognise thin wrappers instead? Same 295 candidates as judge/take-2. The verdict now says a call into a kit import already uses the kit, and a fourth question, `wraps_kit`, asks for it directly.

295 calls, all 200, 578,210 input tokens, none cached because every request's questions changed. That costs about $0.024. The wrappers moved: every `publish/naming.ts` wrapper, `PKG_ROOT`, `launch` and `tokensCss` now comes back keep with `wraps_kit` 0.57–0.96.

The fix overshoots. Both `writeSkill`s, true positives, also read as wrappers (`wraps_kit` 0.89 and 0.87) and move to keep at 0.84 and 0.75. The judge cannot tell a wrapper the tool needs from one written twice, because the state shows the twin only through `nearest_in_other_tool`. Only 4 candidates keep a kit verdict, down from 13. atelier's `seal` is now `use-kit` with `wraps_kit` 0.24, although it is three lines over the kit's `sealText` and `gateScript`.

The gold set holds symbols the static pass did not flag, and this take judges only flagged ones, so check warns that some gold keys match no row of judgments.jsonl. That is expected.

Re-run on 2026-10-03, after the call log gained attempts and token columns; the response cache was gone, so all 295 calls were sent again: no retries, 578,210 tokens in, 29,502 out. The same 4 symbols keep a kit verdict, against take-2's 14 on its re-run. The wrappers still keep, and both writeSkills keep with wraps_kit 0.88 and 0.89.
