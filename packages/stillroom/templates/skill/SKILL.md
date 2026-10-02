---
name: stillroom
description: Keep a data experiment in stillroom — a folder the agent writes and a read-only page the person reads — so its aim, phases, attempts, outputs and findings live in one place instead of scattered CSVs, notebooks and pasted stdout. Use when running, iterating on or reporting a data experiment, an evaluation, a backfill, an analysis or any long-running job whose outputs a person needs to look at.
---

# stillroom

stillroom is where a data experiment lives while an agent runs it. You write the experiment
as files under `.experiments/<name>/`, and each take's work as steps in its `pipeline.yaml`.
`stillroom run` runs the steps and owns the plumbing around your code: reading and writing
tables, other takes' outputs, running rows in parallel, API calls and their responses, failed
rows, and re-running only what changed. It keeps every output with how it was made, so your scripts hold only the logic. The person runs `stillroom open <name>` and reads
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
| trial | a take on a subset, run to test an idea: a `sample` step in its pipeline keeps fewer rows than it reads |
| take of record | the take, on the full data, that a later phase reads. You mark it |
| take note | what the take was for and what happened, in `note.md`. Written after the run |
| pipeline | a take's `pipeline.yaml`: the tables it reads, then the steps that make its exhibits |
| step | one entry in a pipeline: `sample`, `script` (a table at once), `map` (row by row) or `call` (one request per row). Each writes one table |
| run | one execution of a take's pipeline under `stillroom run`. A take may have several |
| exhibit | a table a step wrote to the take's `exhibits/` |
| input | a file in the take's `inputs/` that the code reads, such as a prompt template with `{{story}}` in it, or hand labels |
| error row | a row a step could not make: the input row as it was, with `_error` saying why and `_from` saying which row |
| call log | a JSONL exhibit, one line per model or API call: what was sent, what came back, whether it was cached, the time. A `call` step's table is one |
| response cache | the experiment's store of call responses, shared by its takes, so a repeated request is not sent again |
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
        take.yaml         # label, created, result, changed, measure
        pipeline.yaml     # inputs, then steps
        note.md           # the take note
        how.md            # how the code works
        lenses.yaml       # views over this take's exhibits
        inputs.yaml       # one line on each input
        request.yaml      # a call step's request; any name, named by the step
        gold.yaml         # the gold set this take files, and its tables' joins to one
        inputs/           # what the code reads: one input per file
        …                 # your code, any layout
        exhibits/         # one <table>.jsonl for each step, written by `run`
        runs/<n>/         # written by `run`: run.json, stdout.log, stderr.log
```

Names of experiments, phases and takes are one path segment: letters, digits, `.`, `_`, `-`.

You write `experiment.yaml`, `aim.md`, `glossary.yaml`, each `phase.yaml`, and each take's
`pipeline.yaml`, `note.md`, `how.md`, `lenses.yaml`, `inputs.yaml` and `gold.yaml` by hand. `stillroom take` writes `take.yaml`; `stillroom run` writes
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
# <phase>/<take>/take.yaml — `take` writes it; you may change the label and fill in the rest
label: embeddings, threshold 0.82
created: 2026-10-01T09:12:00.000Z
result: 412 stories from 2,431 headlines        # after it ran: what it found, in a line
changed: threshold 0.78 → 0.82                  # what differs from the take before it
measure: {label: stories, type: count, value: 412}   # the one number to compare across the phase
```

What a take reads and what it ran on come from its pipeline: the takes its inputs name, and
how many rows its `sample` steps kept. Writing `reads`, `scope` or `scope-note` by hand in a
take with a pipeline is refused. A take from before pipelines keeps its own.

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

## Pipelines

A take's work is a list of steps in `pipeline.yaml`. Each step reads tables by name and
writes one table, `exhibits/<writes>.jsonl`. Every intermediate table is kept, so the person
can follow a row from the first step to the last.

```yaml
# <phase>/<take>/pipeline.yaml
inputs:
  pairs: candidates/take-2/candidates.jsonl   # <phase>/<take>/<exhibit>: one exact take's exhibit
  labels: inputs/labels.csv                   # or a file in this take's inputs/
steps:
  - sample: pairs                              # built in: the same rows on every run
    limit: 50
    order: random                              # or first; random is the default
    seed: 7                                    # optional; a fixed default otherwise
    writes: picked
  - script: node $STILLROOM_TAKE/gold.mjs      # a table step: one process
    reads: [picked, labels]
    writes: gold
  - map: python $STILLROOM_TAKE/judge.py       # a row step: long-lived workers
    reads: gold
    writes: judgments
    parallel: 4                                # workers at once; 4 by default
    cache: never                               # only for a step that reads something undeclared
```

- **An input names one exact take**, never "the phase's take of record", so a run always
  reads what it says it read. `check` warns, and the page marks the read, when that take is
  no longer its phase's take of record or its contents changed after your latest run read
  them. Nothing re-runs on its own: copy the take forward and point it at the new one.
- **Every table stillroom writes is JSONL.** CSV is read only as an input, such as hand
  labels from a spreadsheet, and every cell arrives as a string: convert it in your code.
- **A command runs through `sh -c` from the repository root**, with `STILLROOM_TAKE` set to
  the take's folder and `PYTHONUNBUFFERED=1`. Data goes on stdout and logs on stderr.
  stillroom keeps every step's stderr in `runs/<n>/stderr.log`, each line prefixed by the
  step's table name. A line on stdout that is not what the step owes fails the step with the
  line quoted, so send every log line to stderr, and keep a runner's boot warnings off stdout.
- **A `script` step** receives `{"inputs": {"<name>": {"path", "rows", "errors"}}}` as JSON on
  stdin and prints its table as JSONL on stdout, one object per line. A step with no `reads`
  is a source: it gets `{"inputs": {}}`. `rows` never holds an error row; those arrive in
  `errors`, and stillroom appends them to the step's table for you, so a join or a count
  cannot miscount by forgetting them.
- **A `map` step** starts `parallel` workers. A worker reads one JSON row per line on stdin
  and answers each with exactly one line on stdout, flushed: an array of rows (`[]` drops the
  row, several expand it), or `{"_error": "why"}`. It gets the next row only once it has
  answered, so keep it simple: read a line, answer it, repeat until stdin ends. stillroom
  writes the table in input order whichever worker finished first, and tags each row with
  `_from`, the input row's number. A worker that exits without answering a row has crashed,
  whatever its exit code, and a new worker starts. When the one that crashed had answered
  rows before, the row goes to the new worker again, because that worker may have ended
  before reading it. A row that crashes a fresh worker becomes an error row. Three
  fresh-worker crashes in a row with no answer between them fail the step, so two bad rows
  in a row are two error rows, and a command that never answers fails. Error rows from
  earlier steps are never sent to a worker: they pass through.
- **A step is reused when nothing it depends on changed**: all of the take's code (every file
  but stillroom's own, `inputs/` included), the step's own entry in the pipeline, and the
  contents of the tables it reads. Change any file of code and every step runs again; change
  one step's entry and only it and what reads it do. A step that reads anything its inputs do
  not say — a database, an API, the clock, a file outside the take — is marked
  `cache: never`, or its first result is reused for ever. When such a step's output comes out
  the same, the steps after it are still reused.
- **A `call` step** sends one request per row, `parallel` at a time (4 by default), from a
  request file in the take, and needs no script. Its table is the call log, described below.
- **`exhibits/` always matches the pipeline.** A run deletes every exhibit no step writes.
  When a step fails, nothing after it runs, and its exhibit and theirs are removed.
  `stillroom run` says how each step went — run, reused and from which run, or failed and
  why — and `runs/<n>/run.json` keeps it, with each input's hash and each table's row and
  error counts.

## Calls

A `call` step sends an HTTP request for each row it reads. Write no network code: a step
before it prepares one row per call, and a step after it parses the responses.

```yaml
# pipeline.yaml
  - call: request.yaml                         # a file in the take
    reads: prepared
    writes: calls
    parallel: 8                                # calls in flight; 4 by default
```

```yaml
# <take>/request.yaml
url: https://api.example.com/v1/judge           # placeholders here are URL-encoded
method: POST                                    # POST with a body, GET without, by default
headers:
  Authorization: Bearer {{env.JUDGE_KEY}}       # a secret comes only from the environment
cache: 7d                                       # how long a response is kept: 30m, 12h, 1d (the default), or none
retry: 2                                        # sends again after a 429, a 5xx or a network failure; 2 by default
body:                                           # a YAML tree, sent as JSON
  code: '{{a_code}}'                            # a whole value: the row's value as it is, quotes and all
  pair: '{{pair.id}}'                           # a dotted path reaches into a nested value
  questions: '{{questions}}'                    # an array or an object stays one
  note: 'pair {{pair.id}} of {{total}}'         # inside a longer string: the value's text
```

- **Build the body as a tree, never as text.** A placeholder that is a whole value is
  replaced by the row's value, so source code full of quotes cannot break the request. A row
  without a value a placeholder names becomes an error row.
- **Its table is the call log**: one row per call, with `_from`, the `url` and `body` sent,
  the `status`, the `response` (parsed when it is JSON), `cached` and `ms`. Headers are never
  written. A call that still fails after its retries, or that the server refuses with a
  4xx, becomes an error row with the status in `_error`. Join the call log back to the rows
  it was sent from on `_from`, their line number.
- **Responses are cached for the experiment**, keyed on the method, the url, the body and the
  headers, so a request already answered is not sent again, by any take in it: try an idea
  on a sample, then run the full take and pay only for the new rows. A failure is never
  cached. The cache is the hidden `.experiments/<experiment>/.responses/`; set `cache: none`
  for a call whose answer must be fresh every time.
- **Put every secret in the environment and name it as `{{env.NAME}}`.** stillroom refuses
  to run the step when one is not set, and writes `{{env.NAME}}` in its place everywhere it
  would appear: the call log, a response that echoes it, an error, a log line and the cache.
  Never write a key into the request file or into a row.
- **A call step is reused like any other step**: when the take's code, its entry and its
  input are unchanged, no request is sent at all. Editing `request.yaml` is a change to the
  take's code, and the response cache decides which requests are sent again.

## Lenses

A lens is declarative: which rows (`where`, every condition must hold), in what order
(`sort`), and which columns (`columns`; all when absent). It is applied on the server over
every row of the file, so its count is exact however large the file is. Prepare a lens for
each question the person asks of an exhibit, and quote their words in `question`.

```yaml
# <take>/lenses.yaml, keyed by exhibit name
stories.jsonl:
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

A table the pipeline reads is named in its `inputs`; anything else, such as a prompt
template, your code reads from `$STILLROOM_TAKE/inputs/`. Nothing is copied into the take
note: the page shows the inputs beside the code.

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

A gold set is a table of labels you wrote by hand, keyed by the same column as the
tables it is compared with. Keep the labels in `inputs/` and have a step write them as its
table: a run deletes any exhibit no step writes. It has the fixed columns `split` (`tune` or `holdout`),
`label`, and optionally `reason`. The take that files one says so in its `gold.yaml`; a
take whose tables are compared with it names the gold take, and the column holding its own
answer, per exhibit:

```yaml
# gold/take-2/gold.yaml — this take files the gold set
files: gold.jsonl                  # the exhibit
key: pair                          # its key column
```

```yaml
# judge/take-3/gold.yaml — this take's tables join to it, on the column named `pair`
joins:
  judgments.jsonl: {gold: gold/take-2, answer: flag} # flag is compared with label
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

- `stillroom take <experiment>/<phase>/<take> [--from <take>]` — start a take. It copies the
  phase's newest take (or `--from`, a take in this phase or `<phase>/<take>`): code,
  `pipeline.yaml`, `inputs/`, `how.md`, `lenses.yaml`, `inputs.yaml` and `gold.yaml`, never
  the note, exhibits or runs. The first take of a phase starts empty: write its
  `pipeline.yaml`. For a trial, add a `sample` step.
- `stillroom run <experiment>/<phase>/<take>` — run the take's pipeline. Steps whose code,
  entry or inputs changed run; the rest are reused. It records the commit, dirty flag,
  timing and every step's outcome in `runs/<n>/`, and exits non-zero when a step failed.
- `stillroom check <experiment>` — what is wrong with the files. Run it after every change
  you make by hand, and fix every error.
- `stillroom open [<experiment>]` — the person's page, served until stopped; with no name,
  the list of experiments. Tell the person to run it; do not run it yourself in the
  background.

A step's command finds the take through `STILLROOM_TAKE`, its absolute path:

```yaml
steps:
  - script: bin/rails runner $STILLROOM_TAKE/export.rb   # the host application's own runner
    writes: stories
    cache: never                                         # it reads the database
  - map: python $STILLROOM_TAKE/score.py
    reads: stories
    writes: scores
```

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
- **Make every output the person should see a step's table.** A step writes only to stdout;
  `exhibits/` holds one table per step and nothing else.
- **Mark `cache: never` on every step that reads something its inputs do not name.** A step
  that queries a database, or calls an API from a script, without it reuses its first answer
  on every later run. A `call` step needs it only when its answer can change; then set the
  request file's `cache` too.
- **Mark the take of record** in `phase.yaml` once a take on the full data is the one later
  phases build on, and point the next phase's inputs at it. Nothing orders or re-runs phases
  for you; the record of what was read is the point. When `check` says an input is not of
  record or has changed, start a new take that reads the current one.
- **Send model and API calls with a `call` step**, never with `fetch` in a script: it
  retries, caches, logs every call and keeps secrets out of what it writes. When a call
  cannot be one, log it as a call log yourself, with at least its input, output, model, cost
  and time.
- **Put every input in `inputs/`**, such as a prompt template, so a take's inputs are
  copied forward and visible beside its code.
- **Write a `how.md` for every take you run**, and update it whenever you change the code.
- **Define every word the person might misread** in `glossary.yaml`. Marked terms on the
  page lead to their entries, and each entry lists the takes whose notes use it.
- Nothing under `.experiments/` is committed, and nothing is exported or published.
