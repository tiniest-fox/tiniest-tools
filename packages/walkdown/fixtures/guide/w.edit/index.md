---
kind: tradeoff
title: Appending is checked by the dates in the file, not enforced by the file system
line: Nothing stops an edit to `notes.jsonl`; `check` notices one only when it leaves a note dated before the one above it.
claims:
  - w.edit.clock
  - w.edit.tool
---

```yaml compare
heading: how an edit to the notes is kept out
options:
  - name: Dates in order
    chosen: true
  - name: A read-only file
    fails: Survives a fresh checkout
    because: git keeps no write bit a checkout could not undo, so the guard would be gone on the next clone.
aspects:
  - name: Catches a reordered or back-dated note
    cells:
      - verdict: yes
        mark: yes
      - verdict: yes
        mark: yes
  - name: Catches a note reworded in place
    cells:
      - verdict: no
        mark: no
      - verdict: yes
        mark: yes
  - name: Survives a fresh checkout
    cells:
      - verdict: yes
        mark: yes
      - verdict: no
        mark: no
cost: An edit that keeps every time as it was goes unnoticed.
```

Signing each line was the third way, and costs more than it would catch here: the reader is
the person who owns the folder.
