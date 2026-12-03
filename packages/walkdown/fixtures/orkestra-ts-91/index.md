---
# INVENTED. Not the walkdown of a real change. Written for the flow round in #78's voice, so
# a flow that forks, joins and loops can be built, read and looked at, and since extended
# with a fan (`readers`), label steps (`envelope`, `route.gate`), lenses (`route`,
# `route.gate`, `readers`), a payload per lens round a loop (`route`) and spans (`route`,
# `route.answer`). None of it describes real code.
#
# The top page's rows are split by a section, and three claims say where they run
# (`context`), so the outline's section labels and the breadcrumbs have a record to be seen in.
#
# `base..head` is a diff of the fixture repository (`scripts/fixture-repo.ts` builds it from
# `fixtures/repo/`) only so that `check --repo` and `build --repo` resolve it. The record
# names no code, so every hunk of that diff is reported uncovered, as a warning.
walkdown: 1
slug: orkestra-ts-91
base: 7e5ebfaaae5c5e7bf72f390e8e4d36c3672627a2
head: 0d3b641ff1a35cea751be4dd6c9c6ce0a8b67315
# Invented too: there are no such pull requests. Two, so the header has several to draw.
prs:
  - https://example.invalid/walkdown/pull/91
  - https://example.invalid/walkdown/pull/93
motivation: A flow that forks, joins and loops needs a record to be seen in.
before: No record had a flow with a fork, a join or a loop.
after: This one has all three, and a fan, label steps and nested spans.
context: [a step finishing a turn]
title: A turn’s envelope decides where the step goes next
line: "Invented, in #78’s voice, so a flow that forks, joins and loops can be seen. None of it is a real change."
claims:
  - envelope
  - route
  - section: What stays and what breaks
  - stored
  - readers
---

**Invented.** This record exists to exercise the flow figure. The route a turn takes
after it ends forks three ways, two of the ways come back, and the finishing gate forks
and joins again.
