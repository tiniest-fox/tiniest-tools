---
title: A cached answer is served only when the judge rates it 0.45 or more and finds no mismatch
line: One request per cached candidate, two judgments in it; below 0.45, or on a mismatch, the answer is excluded and the route decided again.
claims:
  - hit.query
  - hit.score
  - miss.query
  - miss.mismatch
  - none.chunks
  - none.route
---

Three turns from a dry run with `judge_sufficiency` on. The pool's weekend hours are cached; whether they answer the question depends on what was asked.

```yaml cases
cases:
  - name: Cache hit
    blocks:
      - src: captured
        where: Judge::Request · cached_answer · turn t_91c4
        lang: json
        text: |
          {
            "component": "cached_answer",
            "candidate_id": "q_4f81c2",
            "query": "What time does the pool open on Saturdays?",
            "candidate": {
              "question": "When does the pool open on weekends?",
              "answer": "The pool opens at 7 a.m. on Saturdays and 8 a.m. on Sundays."
            }
          }
        annotations:
          - { lines: 4, claim: hit.query }
      - src: captured
        where: Judge::Response · 212 ms
        lang: json
        text: |
          {
            "candidate_id": "q_4f81c2",
            "probabilities": { "cached_answer": 0.91, "cached_answer_mismatch": 0.04 }
          }
        annotations:
          - { lines: 3, claim: hit.score }
  - name: "Miss: a different date"
    blocks:
      - src: captured
        where: Judge::Request · cached_answer · turn t_92a0
        lang: json
        text: |
          {
            "component": "cached_answer",
            "candidate_id": "q_4f81c2",
            "query": "Is the pool open on Labor Day?"
          }
        annotations:
          - { lines: 4, claim: miss.query }
      - src: captured
        where: Judge::Response · 198 ms
        lang: json
        text: |
          {
            "candidate_id": "q_4f81c2",
            "probabilities": { "cached_answer": 0.38, "cached_answer_mismatch": 0.71 }
          }
        annotations:
          - { lines: 3, claim: miss.mismatch }
  - name: No match
    blocks:
      - src: derived
        where: Judge::Request · answerability · turn t_93f7
        lang: json
        text: |
          {
            "component": "answerability",
            "query": "Can I bring my dog to the lap pool?",
            "evidence": ["chunk_88104", "chunk_88112", "chunk_90377"]
          }
        annotations:
          - { lines: 4, claim: none.chunks }
      - src: captured
        where: Judge::Response · 241 ms
        lang: json
        text: |
          {
            "probabilities": { "answerable": 0.06, "partially_answerable": 0.11 }
          }
        annotations:
          - { lines: 2, claim: none.route }
how: Captured from a dry run on staging, request and response as the judge logged them; the no-match request is rebuilt from the audit's ids.
```
