---
title: Answerability accepts a single settling fact and rejects near misses
line: Both criteria were tuned against 36 hand-labelled turns; the tuned judgment matches the reviewer on 23.
claims:
  - criteria.fact
  - criteria.near
---

```yaml excerpt
src: captured
where: answerability_prompt.rb · prompt · 7a10c3e → e94b2d1
before: |
  Judge whether the evidence answers the member's question.

  answerable: the evidence fully answers the question.
  partially_answerable: the evidence answers some of the question.

  Answer with a probability for each, between 0 and 1.
after: |
  Judge whether the evidence answers the member's question.

  answerable: the evidence fully answers the question. A single fact
    that settles it counts as a full answer.
  partially_answerable: the evidence answers some of the question.

  Evidence about a different event, date, place, product or person does
  not answer the question, however close its wording.

  Answer with a probability for each, between 0 and 1.
annotations:
  - { lines: 3-5, claim: criteria.fact }
  - { lines: 8-9, claim: criteria.near }
```
