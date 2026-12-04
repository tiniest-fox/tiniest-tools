---
# #78 and its commits are from the private history of Orkestra
# (https://github.com/tiniest-fox/orkestra) before it was published, so the record names
# no pull request: neither is in the public repository.
#
# The walkdown of #78 (291b2ffe), written from the real diff and from the log of the trak
# it fixes, quiet-emerald-capybara. Rewritten from the hand-laid prototype without its
# scenario picker: the worked example's values only.
#
# Captured: the trak's opening message (log.jsonl line 1), the ui-prototype step's
# instruction (line 27), the two requirements filed before that step ran (line 22), the
# step's reply (line 30) and the person's answer (line 31). The walkthrough's prompts were
# rendered through the real prompt builder at 17fa58df and 291b2ffe over the trak's own
# log. Everything else marked derived was worked out by reading the code.
#
# Two claims are invented, in #78's voice, so the fixture has a kind #78 never needed:
# `m.words` (measured, its figures made up) and `names.break` (breaking).
walkdown: 1
slug: orkestra-ts-78
base: 17fa58df4bba015d4eb5a03a710c8cb39464051a
head: 291b2ffe9919e661da2b06ae1240ef0555499e7d
change: fix
motivation: >-
  In quiet-emerald-capybara the trak opened on a question, and the ui-prototype step
  answered the question instead of doing its own job.
before: >-
  A step's prompt opened on the trak's opening message; its instruction sat about 1,900
  words down.
after: >-
  A step's prompt opens on `# This step` and its instruction; the opening message follows
  as where the work started.
title: Open each step's prompt on its own instruction, not the trak's opening message
line: "Two related but independent changes, shipped together because both answer one run: the reordering puts the step's job first, and the renamed heading makes the message read as where the work started rather than as the question on the table."
questions:
  - Why was this change made, and what went wrong in the run that prompted it?
  - What does a step's prompt open on now, and where did its instruction sit before?
  - Where does the trak's opening message go in each prompt and file, and under what heading?
  - When does "It started as:" appear, and what guards it?
  - What changed for the composer prompt and for trak.md?
  - What was decided, and what was set aside?
  - Where would a bug in this change hide?
  - What is left unfinished?
claims:
  - change-1
  - change-2
  - walkthrough
  - i.client
---

```yaml shift
before: >-
  A step's prompt opened on `# The request` and the trak's opening message.
  Its own instruction sat about 1,900 words down, under the plan and the previous step's
  document. When the opening message was a question, the step answered the question.
after: >-
  A step's prompt opens on `# This step` and its instruction. The opening
  message follows under `## How this work was asked for`, with the requirements filed
  since, and "It started as:" dates it.
```
