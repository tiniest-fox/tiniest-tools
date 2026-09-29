---
kind: breaking
title: Anything that reads `## The request` out of `trak.md` stops finding it
line: The heading is renamed with no alias, so a script or prompt matching the old one gets nothing back and says nothing.
---

**Who sees it.** Anything outside Orkestra that parses `trak.md` by heading. Nothing inside does: `recordText` keeps its own copy.

**What to do.** Match `## How this work was asked for`, or read the log rather than the file.
