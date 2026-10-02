---
name: stillroom
description: Keep a data experiment in stillroom — a folder the agent writes and a read-only page the person reads — so its aim, phases, attempts, outputs and findings live in one place instead of scattered CSVs, notebooks and pasted stdout. Use when running, iterating on or reporting a data experiment, an evaluation, a backfill, an analysis or any long-running job whose outputs a person needs to look at.
---

# stillroom

stillroom is where a data experiment lives while an agent runs it. You write the experiment
as files under `.experiments/<name>/` and run your own code through `stillroom run`, which
keeps every output with how it was made. The person runs `stillroom open <name>` and reads
one page: what the experiment is for, every attempt in every phase, what each found, and
every row of every CSV or JSONL output, through views you prepared.

The page is **read-only for the person**. Every change — a new take, a note, the take of
record — goes through you. The code is yours and arbitrary; the page draws only what you
filed, never code written for it.

## Words

Use these words, with these meanings, when you talk to the person and in what you write.

| word | meaning |
|---|---|
| experiment | the folder `.experiments/<name>/`: everything the experiment has |
| aim | what the experiment is for, in `aim.md`. Rarely changed |
| phase | a top-level part you choose: a pipeline step, a question, a page covered. The page calls it a stage |
| take | one attempt within a phase: a folder with its code, inputs, lenses and runs |
| trial | a take on a subset, run to test an idea (`--trial`) |
| take of record | the take, on the full data, that a later phase reads. You mark it |
| take note | what the take was for and what happened, in `note.md`. Written after the run |
| run | one execution under `stillroom run`. A take may have several |
| exhibit | a file the latest run left in the take's `exhibits/` |
| input | a file in the take's `inputs/` that the code reads, such as a prompt template with `{{story}}` in it, or hand labels |
| call log | a JSONL exhibit, one line per model or API call: input, output, model, cost, time |
| lens | a view over one exhibit you prepare: which rows, in what order, which columns |
| how it works | how the take's code works, in `how.md`: an outline, and the lines of the real code that do it |
| gold set | labels written by hand, in an exhibit, each saying which split it is in: `tune` (used to choose) or `holdout` (never used to choose) |

## The folder

```
.experiments/
  .gitignore              # `*`, written by stillroom: nothing here is committed
  <experiment>/
    experiment.yaml       # title, asked, phases
    aim.md                # what the experiment is for
    glossary.yaml         # the experiment's words
    <phase>/
      phase.yaml          # title, purpose, record | no-record-because
      <take>/
        take.yaml         # label, created, scope, scope-note, reads, result, changed, measure
        note.md           # the take note
        how.md            # how the code works
        lenses.yaml       # views over this take's exhibits
        inputs.yaml       # one line on each input
        gold.yaml         # the gold set this take files, and its tables' joins to one
        inputs/           # what the code reads: one input per file
        …                 # your code, any layout
        exhibits/         # what the latest run left: one exhibit per file
        runs/<n>/         # written by `run`: run.json, stdout.log, stderr.log
```

Names of experiments, phases and takes are one path segment: letters, digits, `.`, `_`, `-`.

You write `experiment.yaml`, `aim.md`, `glossary.yaml`, each `phase.yaml`, and each take's
`note.md`, `how.md`, `lenses.yaml`, `inputs.yaml` and `gold.yaml` by hand. `stillroom take` writes `take.yaml`; `stillroom run` writes
`runs/`. Every YAML file is strict: a key not listed here is refused by name.

```yaml
# experiment.yaml
title: Reader interest by story
asked: "which stories do readers want next? stories, not headlines"   # the person's words, verbatim
phases: [cluster, label, score]     # in reading order; a folder not listed is not drawn
```

```yaml
# <phase>/phase.yaml
title: Cluster headlines into stories
purpose: one story per event, so counts are per story     # optional, one line
record: take-3                       # the take of record, once there is one
# no-record-because: each take answered its own question   # instead of record, when none will be
```

```yaml
# <phase>/<take>/take.yaml — `take` writes it; you may fill in the rest
label: embeddings, threshold 0.82
created: 2026-10-01T09:12:00.000Z
scope: full                          # or trial
scope-note: 60 of 2,431 stories      # what it ran on
reads: [cluster/take-3]              # <phase>/<take>: the takes of record it read
result: 412 stories from 2,431 headlines        # after it ran: what it found, in a line
changed: threshold 0.78 → 0.82                  # what differs from the take before it
measure: {label: stories, type: count, value: 412}   # the one number to compare across the phase
```

A measure's `type` is `count` (a whole number), `ratio` (`value` of `of`, as in
`{label: flagged, type: ratio, value: 6, of: 128}`), `percentage` (0 to 100) or `number`.
Give every take in a phase the same measure label and type: the phase's page lists its takes
in one table, one measure column, and `stillroom check` warns when they differ. Without a
`result`, the page shows the first sentence of the take note.

```yaml
# glossary.yaml
- term: story
  aliases: [stories]                 # every other form a reader would see
  definition: a group of headlines about one event
  not: headline                      # what it is easily confused with
```

## Lenses

A lens is declarative: which rows (`where`, every condition must hold), in what order
(`sort`), and which columns (`columns`; all when absent). It is applied on the server over
every row of the file, so its count is exact however large the file is. Prepare a lens for
each question the person asks of an exhibit, and quote their words in `question`.

```yaml
# <take>/lenses.yaml, keyed by exhibit name
stories.csv:
  - id: unread
    name: Never read
    description: stories no reader opened in the week
    question: "show me a given week, what we flagged"
    where:
      - {col: readers, op: eq, value: 0}
      - {col: week, op: eq, value: "2026-09-21"}
    sort: {col: headlines, dir: desc}
    columns: [story, headlines, readers]
```

Operators: `eq neq gt gte lt lte contains empty nonempty`. `gt`–`lte` compare as numbers;
`contains` ignores case; `empty` and `nonempty` take no value. `stillroom check` warns
about a lens naming a column its file does not have.

Exhibits a lens names come first on the page, in `lenses.yaml`'s order, then the rest by
name: key the exhibit that holds the answer first.

## Inputs

Every file in a take's `inputs/` is an input: the prompt template, the questions sent with
each call, the hand labels. CSV and JSONL are drawn as tables and other text as it is
written. Give each a line in `inputs.yaml` saying what it is and how the code uses it:

```yaml
# <take>/inputs.yaml, keyed by the file's path under inputs/
questions.json: The three questions, sent with every call as `questions`.
labels.csv: The hand labels, one row per pair, with its split and why.
```

The code reads them through `STILLROOM_INPUTS`. Nothing is copied into the take note: the
page shows the inputs beside the code.

## How it works

`how.md` says how the take's code works, so the person never has to read the code to know
what was run. Write it in markdown, with an outline or pseudocode in a plain code block, and
draw the lines of the real code that do the work with a snippet fence:

````markdown
```
score = same_behaviour × (1 − thin_binding)
flag  = extract if score ≥ 0.4, else keep
```

```yaml snippet
file: judge.mjs                    # a path in the take
ranges:
  - lines: 13-14                   # or one line: 13
    says: The score and the threshold.   # optional, one line above the range
  - lines: 36-45
    says: One call per pair.
```
````

The lines are read from the file whenever the page is drawn, so never paste code into
`how.md`. Ranges go in order and do not overlap. The page labels the tab `snippet` when
`how.md` draws code and `pseudocode` when it does not. `stillroom check` warns when a file
of the take's code changed after `how.md` did: when you change the code, say how it works
now. `take` keeps file times when it copies, so a fresh take is not stale.

## Gold sets

A gold set is an exhibit of labels you wrote by hand, keyed by the same column as the
tables it is compared with. It has the fixed columns `split` (`tune` or `holdout`),
`label`, and optionally `reason`. The take that files one says so in its `gold.yaml`; a
take whose tables are compared with it names the gold take, and the column holding its own
answer, per exhibit:

```yaml
# gold/take-2/gold.yaml — this take files the gold set
files: gold.csv                    # the exhibit
key: pair                          # its key column
```

```yaml
# judge/take-3/gold.yaml — this take's tables join to it, on the column named `pair`
joins:
  judgments.csv: {gold: gold/take-2, answer: flag}   # flag is compared with label
  calls.jsonl: {gold: gold/take-2}                   # marked by split, nothing compared
```

On a joined table the page stripes every labelled row by split, filters by Tuning,
Hold-out and Unlabelled, and, with an `answer`, by Disagrees, where the answer and the label
differ as text. Name the gold take, never "the take of record": a join stays on the labels
it was compared with. Choose with the tuning split; report the hold-out separately.

## Commands

When `stillroom` is not on PATH, do not install it yourself: ask the person to run
`./scripts/install.sh <a directory on PATH>` from `packages/stillroom` in a tiniestfox
checkout, which puts one `stillroom` command on the machine for every repository.

- `stillroom take <experiment>/<phase>/<take> [--from <take>] [--trial]` — start a take. It
  copies the phase's newest take (or `--from`, a take in this phase or `<phase>/<take>`):
  code, `inputs/`, `how.md`, `lenses.yaml`, `inputs.yaml` and `gold.yaml`, never the note,
  exhibits or runs. The first take of a
  phase starts empty.
- `stillroom run <experiment>/<phase>/<take> -- <command…>` — run your code. It empties
  `exhibits/`, runs the command **from the repository root**, passes its output through,
  and records the command, commit, dirty flag, timing, exit and output in `runs/<n>/`. It
  exits as the command did.
- `stillroom check <experiment>` — what is wrong with the files. Run it after every change
  you make by hand, and fix every error.
- `stillroom open [<experiment>]` — the person's page, served until stopped; with no name,
  the list of experiments. Tell the person to run it; do not run it yourself in the
  background.

Your code finds its folders through these variables, each an absolute path:

- `STILLROOM_TAKE` — the take's folder, for its code.
- `STILLROOM_INPUTS` — the take's `inputs/`, for what the code reads.
- `STILLROOM_EXHIBITS` — where to write every output the person should see.

```bash
stillroom run mite/score/take-2 -- python .experiments/mite/score/take-2/score.py
stillroom run mite/export/take-1 -- bin/rails runner .experiments/mite/export/take-1/export.rb
```

`PYTHONUNBUFFERED=1` is set for the command, so Python's output arrives as it is printed.
For code that needs the host application, keep the script in the take and run it through
the application's own runner (`bin/rails runner <script>`), rather than writing a task
elsewhere: the code that matters then stays in the take and is copied forward with it.

## Rules

- **The aim and every take note are written once and never edited.** stillroom does not
  enforce it; you do. A take note says what the take was for and what happened, after it
  ran. What you learn later goes in a later take's note. How the code works goes in
  `how.md` and its inputs in `inputs/`, never in the note: the page shows both beside it.
- **Fill in `result` and `changed` once a take has run**, and a `measure` where the phase
  has a number worth comparing. They are what a phase's page lists for each take; the note
  is where you say it at length.
- **A new idea is a new take.** Re-run a take to fix a mistake in it (a typo, a crash);
  try something different in a new take, so the board shows what was tried.
- **Write every output the person should see into `STILLROOM_EXHIBITS`.** CSV and JSONL are
  drawn as tables; any other file is listed by name and size. `run` empties the folder
  first, so it always holds the latest run's files.
- **Mark the take of record** in `phase.yaml` once a take on the full data is the one later
  phases build on, and list in `reads` every take of record a take read. Nothing orders or
  re-runs phases for you; the record of what was read is the point.
- **Log model and API calls as a call log**: a JSONL exhibit with one line per call and at
  least its input, output, model, cost and time.
- **Put every input in `inputs/`**, such as a prompt template, so a take's inputs are
  copied forward and visible beside its code, and read them through `STILLROOM_INPUTS`.
- **Write a `how.md` for every take you run**, and update it whenever you change the code.
- **Define every word the person might misread** in `glossary.yaml`. Marked terms on the
  page lead to their entries, and each entry lists the takes whose notes use it.
- Nothing under `.experiments/` is committed, and nothing is exported or published.
