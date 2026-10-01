---
# INVENTED. Not the walkdown of a real change. Written for the flow round
# (.atelier/2026-09/flow/) in #78's voice, so a flow that forks, joins and loops can be
# built, read and looked at, and since extended with a fan (`readers`), label steps
# (`envelope`, `route.gate`), lenses (`route`, `route.gate`, `readers`), a payload per lens
# round a loop (`route`) and spans (`route`, `route.answer`). None of it describes real code.
#
# The top page's rows are split by a section, and three claims say where they run
# (`context`), so the outline's section labels and the breadcrumbs have a record to be seen in.
#
# `commit` is a real commit of this repository (walkdown's first) only so that
# `check --repo .` and `build --repo .` resolve it. The record names no code, so every hunk
# of that commit is reported uncovered, as a warning.
walkdown: 1
commit: 5520618d3cfde4dc26acec1659fb995bb9d44568
# Invented too: there is no such pull request.
pr: https://example.invalid/walkdown/pull/91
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
