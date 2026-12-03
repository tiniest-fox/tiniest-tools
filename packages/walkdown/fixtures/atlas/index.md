---
# Written to exercise the atlas figure, about walkdown's own first commit: each entry is one
# of the parts that commit added, and its excerpt is that part's code there. A snapshot, so
# `head` is that commit, as the fixture repository holds it (`scripts/fixture-repo.ts` builds
# it from `fixtures/repo/`), and `check --repo` and `build --repo` resolve every excerpt.
#
# Breakers kept on purpose: `coverage` has no `Prints` value and a kind, `init` is a leaf
# with no code (so its card has no Open link and no files), `hunks` has no excerpt, and one
# supporting claim, `fixture`, is outside the atlas, so the page has a row under it.
walkdown: 1
slug: atlas
head: b42d74b1c550d491c6ea73646fb60aa13b3d369f
motivation: The first commit laid down every part walkdown still has, and a reader new to it needs the parts before the lines.
title: walkdown's first commit is six parts in three groups
line: The record and its checks, the view `read` prints, and what sits beside them.
claims:
  - walk
  - fixture
---

Each part below is one file or two. Pick one to see what it reads and what it prints.
