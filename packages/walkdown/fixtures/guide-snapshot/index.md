---
# Written to exercise the guide figure with no diff: a snapshot of the fixture repository at
# the commit that added `stillroom note`, read as a guide to how a take's notes work. No `base`,
# so every line is a source reference and nothing is new, changed or deleted.
#
# Kept on purpose: `cli/note.ts` lists no lines, so it opens whole.
walkdown: 1
slug: guide-snapshot
head: ed521a715135ee6896b28e3d97480a5218797f44
motivation: A take's notes are written by one command and read by one function, in two places a reader new to stillroom would not think to look.
title: How stillroom keeps a take's notes
line: '`stillroom note` appends each note to a file the loader reads a line at a time.'
claims:
  - n.history
  - n.write
  - n.read
---

```yaml flow
steps: [n.write, n.read]
```

```yaml guide
concepts:
  - claim: n.write
    files:
      - path: packages/stillroom/src/experiment/note.ts
        says: '`appendNote` stamps a note with the time and the take''s latest run, and appends it as one line.'
        lines:
          - packages/stillroom/src/experiment/note.ts:20-26
          - packages/stillroom/src/experiment/note.ts:28-44
      - path: packages/stillroom/src/cli/note.ts
        says: The `note` command, which hands its two arguments to `appendNote`.
  - claim: n.read
    files:
      - path: packages/stillroom/src/experiment/format.ts
        says: '`noteLine` is the schema of one line of `notes.jsonl`.'
        lines:
          - packages/stillroom/src/experiment/format.ts:98-104
      - path: packages/stillroom/src/experiment/load.ts
        says: '`notesOf` reads the file into the take and reports a line that is out of order.'
        lines:
          - packages/stillroom/src/experiment/load.ts:389-414
```
