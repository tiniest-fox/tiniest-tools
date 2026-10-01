---
# INVENTED. Not the walkdown of a real change. Written to exercise every evidence figure —
# a sketch, an annotated excerpt, an annotated diff, cases, a before-after with a language,
# and data tables with a bar chart, a line chart and none — in the shape the evidence rounds
# drew: query timings, a judge's scores and daily error counts, every number made up. None
# of it describes real code.
#
# A snapshot: `head` is the fixture repository's first commit (`scripts/fixture-repo.ts`
# builds it from `fixtures/repo/`) only so that `check --repo` and `build --repo` resolve
# it, and the sketch's groups link to files
# there that have nothing to do with the prose.
walkdown: 1
slug: evidence
head: b42d74b1c550d491c6ea73646fb60aa13b3d369f
motivation: One LLM call decided whether search results, a cached answer or client context answered a query, and nobody could say why a turn went the way it did.
title: Sufficiency is decided from the judge's typed judgments, and the slow admin queries start from an index
line: Each judgment is a probability with a fixed threshold, every request is recorded, and the queries that read too much now read what they need.
claims:
  - group.tasks
  - group.run
  - group.decide
  - plan
  - criteria
  - cached
  - config
  - section: Measured
  - timings
  - sentry
  - picking
---

```yaml sketch
outlines: EvaluateWithJudge, in outline
text: |
  each kind in {the candidate kinds present in the retrieval}
    tasks = tasks + judge(kind)
  if CategoryCache::Lookup misses
    tasks = tasks + classify(query)
  parallel
    results = run(tasks)  # every result, kept past a failure
  if any task failed
    return {the first failure, raised again}
  while no route is reached
    route = decide(results)
    if route serves a cached answer that cannot be served
      exclude that answer
  return build(route)
annotations:
  - { lines: 1-4, claim: group.tasks }
  - { lines: 5-8, claim: group.run }
  - { lines: 9-13, claim: group.decide }
```
