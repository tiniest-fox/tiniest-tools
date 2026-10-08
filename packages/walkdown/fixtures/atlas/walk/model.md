---
title: view model
line: Record to pages to rows, which `read` prints and the page draws.
code:
  - packages/walkdown/src/view/model.ts:1-60
  - packages/walkdown/src/view/text.ts:30-36
---

The view model is the contract between `read` and the renderer: a level `read` shows is a level the page has.

```yaml table
columns: [Reader, What it gets]
rows:
  - [read, the view as text]
  - [the page, "the same view, drawn"]
```
