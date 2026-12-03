A trial: does the request work, what does a call cost, and does the judge say anything other than keep.

30 calls, all 200, 56,314 input tokens, which comes to a fraction of a cent at $0.042 per million. The judge sent 2 of the 30 to the kit: atelier's `publish/naming.ts#ownerName` (use-kit, 0.88) and stillroom's `Marked` (extract, 0.27). walkdown's `cli/init.ts#init`, identical to stillroom's, came back keep at confidence 0.25, the first sign that the verdict is cautious where the probabilities are split.

Re-run on 2026-10-03, after the call log gained attempts and token columns; the response cache was gone, so all 30 calls were sent again: 30 attempts, no retries, 56,314 tokens in, 2,401 out. The judge now sends 1 of 30 to the kit (atelier's ownerName, use-kit); stillroom's Marked, an extract last time, now keeps.
