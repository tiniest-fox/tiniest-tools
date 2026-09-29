---
# A claim with no supporting claims is one file, named for its id.
title: The instruction is written into the plan
# `(#step.lead)` names a claim anywhere in the record: a click opens it.
line: The composer writes one instruction per step, which [the prompt now leads with](#step.lead); nothing here changed.
---

````yaml excerpt
# Four backticks, because the text holds a line of three that would end a shorter fence.
src: captured # or `derived`: worked out from the code
where: quiet-emerald-capybara · log.jsonl line 27
text: |-
  { "agent": "ui-prototype", "instruction": "Prototype the pitch card…" }
  ```
````

```yaml gallery
groups: # named groups, each drawn under its heading, three shots across
  - name: The card
    caption: The instruction leads at either width.
    shots:
      - label: desk · 1440 # what tells this shot from the others
        src: shots/wide.svg # relative to this file
        alt: The pitch card at desk width, with the step's instruction on its first line.
      - label: phone · 390
        src: shots/narrow.svg
        alt: The same card at phone width, the instruction still first.
        caption: Drawn only when the shot is opened full screen.
```
