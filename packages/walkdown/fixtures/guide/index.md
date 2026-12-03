---
# Written to exercise the guide figure on a change, about the commit that gave stillroom
# `stillroom note`, as the fixture repository holds it (`scripts/fixture-repo.ts` builds it
# from `fixtures/repo/`). `check --repo` and `build --repo` against that repository resolve it.
#
# Kept on purpose: `w.edit` has claims outside its figures, so it opens its own page among
# rows that open in place; `cli/note.ts` and every file under `s.moved` list no lines, so
# each opens whole; `s.skill` lists no claims; `t.dates` is a title alone, which opens
# nothing; and the change adds, changes and deletes files.
walkdown: 1
slug: guide
base: a70380174a2fd4aa2696f9f96cf060f8893cb47d
head: ed521a715135ee6896b28e3d97480a5218797f44
change: feature
motivation: A take's notes were one markdown file an agent rewrote, so the page could not say when anything in them was written, or which run it was about.
before: A take kept its notes in `notes.md`, which the page showed whole under the take's intent and verdict.
after: '`stillroom note` appends each note to `notes.jsonl` with its time and the take''s latest run, `check` refuses a file that was edited, and the Notes tab shows the notes alone, oldest first.'
title: A take's notes are appended one at a time, each with its time and run
line: A new command writes them, the loader reads them and refuses an edit, and the page draws them as a dated list.
claims:
  - w.retired
  - w.edit
  - s.append
  - s.read
  - s.page
  - s.moved
  - s.skill
  - s.tests
---

```yaml flow
steps: [s.append, s.read, s.page]
```

```yaml guide
concepts:
  - claim: s.append
    files:
      - path: packages/stillroom/src/experiment/note.ts
        says: New. `appendNote` stamps a note with the time and the take's latest run and appends it as one line.
        lines:
          - packages/stillroom/src/experiment/note.ts#1:20-26
          - packages/stillroom/src/experiment/note.ts#1:28-44
      - path: packages/stillroom/src/cli/note.ts
        says: New. The `note` command; it reads its arguments itself and takes `-` for stdin.
      - path: packages/stillroom/src/cli/index.ts
        says: Registers `note` with its usage line.
        lines:
          - packages/stillroom/src/cli/index.ts#2:4-14
  - claim: s.read
    files:
      - path: packages/stillroom/src/experiment/format.ts
        says: '`notes.jsonl` takes the `notes` name, `notes.md` becomes retired, and `noteLine` is the schema of one line.'
        lines:
          - packages/stillroom/src/experiment/format.ts#1:4-7
          - packages/stillroom/src/experiment/format.ts#3:4-14
      - path: packages/stillroom/src/experiment/load.ts
        says: '`notesOf` reads the file a line at a time; a take still holding `notes.md` is an error.'
        lines:
          - packages/stillroom/src/experiment/load.ts#3:4-5
          - packages/stillroom/src/experiment/load.ts#4:4-10
          - packages/stillroom/src/experiment/load.ts#5:9-34
      - path: packages/stillroom/src/experiment/model.ts
        says: A take's `notes` are a list of `Note`, no longer one string.
        lines:
          - packages/stillroom/src/experiment/model.ts#1:4-11
          - packages/stillroom/src/experiment/model.ts#2:4-7
      - path: packages/stillroom/src/experiment/hash.ts
        says: '`notes.md` stays out of a step''s hash, so moving off it re-runs nothing.'
  - claim: s.page
    files:
      - path: packages/stillroom/src/page/bench.tsx
        says: The Notes tab counts the notes and draws each under its date and run; intent and verdict leave it.
        lines:
          - packages/stillroom/src/page/bench.tsx#1:4
          - packages/stillroom/src/page/bench.tsx#2:24-47
      - path: packages/stillroom/src/page/lookups.ts
        says: A glossary term's uses are found in each note's text.
      - path: packages/stillroom/src/page/page.css
        says: A comment follows the tab's new contents.
  - claim: s.moved
    files:
      - path: .experiments/kit-candidates/compare/take-1/notes.jsonl
        says: The take's notes as one entry, dated when they were moved and placed after its latest run.
      - path: .experiments/kit-candidates/compare/take-1/notes.md
        says: Deleted; its text is the entry in `notes.jsonl` beside it.
      - path: .experiments/kit-candidates/compare/take-2/notes.jsonl
        says: The take's notes as one entry, dated when they were moved and placed after its latest run.
      - path: .experiments/kit-candidates/compare/take-2/notes.md
        says: Deleted; its text is the entry in `notes.jsonl` beside it.
      - path: .experiments/kit-candidates/compare/take-3/notes.jsonl
        says: The take's notes as one entry, dated when they were moved and placed after its latest run.
      - path: .experiments/kit-candidates/compare/take-3/notes.md
        says: Deleted; its text is the entry in `notes.jsonl` beside it.
      - path: .experiments/kit-candidates/gold/take-1/notes.jsonl
        says: The take's notes as one entry, dated when they were moved and placed after its latest run.
      - path: .experiments/kit-candidates/gold/take-1/notes.md
        says: Deleted; its text is the entry in `notes.jsonl` beside it.
      - path: .experiments/kit-candidates/judge/take-1/notes.jsonl
        says: The take's notes as one entry, dated when they were moved and placed after its latest run.
      - path: .experiments/kit-candidates/judge/take-1/notes.md
        says: Deleted; its text is the entry in `notes.jsonl` beside it.
      - path: .experiments/kit-candidates/judge/take-2/notes.jsonl
        says: The take's notes as one entry, dated when they were moved and placed after its latest run.
      - path: .experiments/kit-candidates/judge/take-2/notes.md
        says: Deleted; its text is the entry in `notes.jsonl` beside it.
      - path: .experiments/kit-candidates/judge/take-3/notes.jsonl
        says: The take's notes as one entry, dated when they were moved and placed after its latest run.
      - path: .experiments/kit-candidates/judge/take-3/notes.md
        says: Deleted; its text is the entry in `notes.jsonl` beside it.
      - path: .experiments/kit-candidates/judge/take-4/notes.jsonl
        says: The take's notes as one entry, dated when they were moved and placed after its latest run.
      - path: .experiments/kit-candidates/judge/take-4/notes.md
        says: Deleted; its text is the entry in `notes.jsonl` beside it.
      - path: .experiments/kit-candidates/judge/take-5/notes.jsonl
        says: The take's notes as one entry, dated when they were moved and placed after its latest run.
      - path: .experiments/kit-candidates/judge/take-5/notes.md
        says: Deleted; its text is the entry in `notes.jsonl` beside it.
      - path: .experiments/kit-candidates/static/take-1/notes.jsonl
        says: The take's notes as one entry, dated when they were moved and placed after its latest run.
      - path: .experiments/kit-candidates/static/take-1/notes.md
        says: Deleted; its text is the entry in `notes.jsonl` beside it.
      - path: .experiments/kit-candidates/static/take-2/notes.jsonl
        says: The take's notes as one entry, dated when they were moved and placed after its latest run.
      - path: .experiments/kit-candidates/static/take-2/notes.md
        says: Deleted; its text is the entry in `notes.jsonl` beside it.
  - claim: s.skill
    files:
      - path: packages/stillroom/templates/skill/SKILL.md
        says: Says notes are added with `stillroom note`, never edited, and that `notes.md` is retired.
        lines:
          - packages/stillroom/templates/skill/SKILL.md#8:4-7
          - packages/stillroom/templates/skill/SKILL.md#9:4-8
  - claim: s.tests
    files:
      - path: packages/stillroom/test/note.test.ts
        says: New. Appending, the two refusals of `appendNote`, and the three things `check` refuses.
        lines:
          - packages/stillroom/test/note.test.ts#1:18-20
          - packages/stillroom/test/note.test.ts#1:60-62
      - path: packages/stillroom/test/support.ts
        says: The shared experiment's take holds one note in `notes.jsonl`.
      - path: packages/stillroom/test/bench.test.ts
        says: A take built for the Bench has a list of notes.
      - path: packages/stillroom/test/check.test.ts
        says: The file `check` is shown as unknown is no longer `notes.md`.
      - path: packages/stillroom/test/routes.test.ts
        says: The served experiment's takes carry `notes.jsonl`.
```
