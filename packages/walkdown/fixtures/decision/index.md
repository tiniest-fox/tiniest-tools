---
# INVENTED. Not the walkdown of a real change. Written for the walkthrough, in the shape the
# decision-figure round drew: a scoring step, two questions, a second scoring step and four
# outcomes, one reached two ways. None of it describes real code.
#
# A snapshot: `head` is the fixture repository's first commit (`scripts/fixture-repo.ts`
# builds it from `fixtures/repo/`) only so that `check --repo` and `build --repo` resolve
# it, and the key lines are source references
# to a file there that has nothing to do with the prose. A snapshot has no diff, so nothing
# is uncovered, and its header is its motivation alone.
walkdown: 1
slug: decision
head: b42d74b1c550d491c6ea73646fb60aa13b3d369f
motivation: The legacy sufficiency step decided with one prompt, and nobody could say why a turn went the way it did.
title: Decide sufficiency from the judge's scores behind the `judge_sufficiency` flag
line: The judged path makes its own decision, returns the same tool-result shapes, and records every request it made.
claims:
  - score
  - cached
  - kept
  - answerability
  - recorded
---

```yaml walkthrough
steps:
  - score
  - { label: a cached answer applies?, claim: cached }
  - { label: any evidence kept?, claim: kept }
  - answerability
  - { label: exact }
  - { label: no_match }
  - { label: near }
  - { label: insufficient }
hops:
  - from: score
    to: a cached answer applies?
    means: The scores are in; the first question reads them.
  - from: a cached answer applies?
    to: exact
    label: applies
    rule: applicability ≥ 0.45 and mismatch < 0.50
    means: A cached answer is about this question and answers it, so it is served as it stands.
    narrows:
      answer 1.applicability: "≥ 0.45"
      answer 1.mismatch: "< 0.50"
      answer 1.verdict: applies
      answer 2.verdict: not needed
      chunk 1.verdict: not looked at
      chunk 2.verdict: not looked at
      answerable: never looked at
      partially_answerable: never looked at
      route: exact
  - from: a cached answer applies?
    to: any evidence kept?
    label: "no"
    rule: no answer passes both
    means: "None of the cached answers fits: each is off-topic, or answers a different question."
    narrows:
      answer 1.applicability: "< 0.45"
      answer 1.verdict: off-topic
      answer 2.applicability: "≥ 0.45"
      answer 2.mismatch: "≥ 0.50"
      answer 2.verdict: other question
  - from: any evidence kept?
    to: answerability
    label: kept
    rule: relevance ≥ 0.50 for at least one chunk
    means: Some retrieved chunks are on-topic; those are kept and the rest dropped.
    narrows:
      chunk 1.relevance: "≥ 0.50"
      chunk 1.verdict: kept
      chunk 2.relevance: "< 0.50"
      chunk 2.verdict: dropped
  - from: any evidence kept?
    to: no_match
    label: none kept
    rule: every chunk under 0.50
    means: Nothing retrieved is on-topic enough to keep.
    narrows:
      relevance: "< 0.50"
      chunk 1.verdict: dropped
      chunk 2.verdict: dropped
      answerable: never asked
      partially_answerable: never asked
      route: no_match
  - from: answerability
    to: near
    label: answerable
    rule: answerable ≥ 0.70
    means: The kept chunks answer the question outright.
    narrows: { answerable: "≥ 0.70", route: near }
  - from: answerability
    to: insufficient
    label: partly
    rule: answerable < 0.70, partially_answerable ≥ 0.30
    means: The kept chunks answer part of it.
    narrows: { answerable: "< 0.70", partially_answerable: "≥ 0.30", route: insufficient }
  - from: answerability
    to: no_match
    label: not answerable
    rule: partially_answerable < 0.30
    means: The kept chunks are on-topic but do not answer it.
    narrows: { answerable: "< 0.70", partially_answerable: "< 0.30", route: no_match }
code:
  score: { key: ["packages/walkdown/src/cli/hunks.ts:14"] }
table: tables/route.yaml
```
