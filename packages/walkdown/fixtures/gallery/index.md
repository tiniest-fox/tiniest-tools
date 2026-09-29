---
# INVENTED. Not the walkdown of a real change. Written to exercise the gallery figure, with
# five screenshots of an invented site's logo band, drawn for this fixture.
#
# `base..head` is a diff of the fixture repository (`scripts/fixture-repo.ts` builds it from
# `fixtures/repo/`) only so that `check --repo` and `build --repo` resolve it. The record names no code, so every hunk of that diff is
# reported uncovered, as a warning.
walkdown: 1
slug: gallery
base: 7e5ebfaaae5c5e7bf72f390e8e4d36c3672627a2
head: 0d3b641ff1a35cea751be4dd6c9c6ce0a8b67315
# Invented too: there is no such pull request.
prs:
  - https://example.invalid/site/pull/64
change: feature
motivation: A logo row that scrolled whatever it held looked broken with three logos.
before: Every logo row scrolled as a marquee, however few logos it held.
after: A row that fits its container stands still and centred; one that does not keeps the marquee.
title: The logo row scrolls only when its logos do not fit
line: Whether it scrolls is measured from the loaded logos, not counted.
claims:
  - row
  - narrow
---

**Invented**, with screenshots drawn for it, so a gallery has a record to be seen in.
