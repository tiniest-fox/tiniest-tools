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

The page is **read-only for the person**. Every change — a new take, a verdict, the kept
take — goes through you. The code is yours and arbitrary; the page draws only what you
filed, never code written for it.

## Words

Use these words, with these meanings, when you talk to the person and in what you write.

| word | meaning |
|---|---|
| experiment | the folder `.experiments/<name>/`: everything the experiment has |
| aim | what the experiment is for, in `aim.md`. Rarely changed |
| phase | a top-level part you choose: a pipeline step, a question, a page covered. The page calls it a stage |
| take | one attempt within a phase: a folder with its code, inputs, lenses and runs |
| run kind | which rows a run covered, chosen each time you run a take: `trial`, `labelled` or `full`. A take keeps only its latest run's tables, and its verdict and measure describe that run |
| trial | a run on a small sample of the pipeline's `rows` table, to see that the code works: `stillroom run <take> --trial` |
| labelled | a run on only the rows of the `rows` table that the take's gold set labels, both splits, to see how well the take scores: `stillroom run <take> --labelled` |
| full | a run on every row, and the default. Only once the person says so |
| kept take | the take, with a full latest run, that a later phase reads. You mark it |
| outtake | any take in a phase other than its kept take. Its tables stay and can still be read |
| intent | what a take tries, in one sentence, compared with the take it came from, in its `take.yaml`. A take's only descriptive text besides its verdict. Written when the take is made, before it runs |
| verdict | what a take's latest run showed, in a line, in its `take.yaml`: how it compares with the take it was copied from and with the kept take. Rewritten after each run |
| notes | a take's running notes, in `notes.jsonl`: anything longer than a line, each added with `stillroom note` and dated. Only ever added to |
| pipeline | a take's `pipeline.yaml`: the tables it reads, then the steps that make its exhibits |
| step | one entry in a pipeline: `script` (a table at once), `map` (row by row) or `call` (one request per row). Each writes one table |
| run | one execution of a take's pipeline under `stillroom run`. A take may have several |
| exhibit | a table a step wrote to the take's `exhibits/` |
| input | a file in the take's `inputs/` that the code reads, such as a prompt template with `{{story}}` in it, or hand labels |
| error row | a row a step could not make: the input row as it was, with `_error` saying why and `_from` saying which row |
| `_from` | a row's position in the table its step read, from 1. A position, never a key: join on a key column you carry |
| call log | a JSONL exhibit, one line per model or API call: what was sent, what came back, whether it was cached, the time, how many times it was sent, the token counts where the request file says a response keeps them, and the row's columns the step keeps. A `call` step's table is one |
| response cache | the experiment's store of call responses, shared by its takes, so a repeated request is not sent again |
| lens | a view over one exhibit you prepare: which rows, in what order, which columns |
| files.yaml | what you say about the files of a take, keyed by each one's path in it: a note on any file, which code reads an input, a sentence on each column of an exhibit, and ranges of lines with a line on each |
| gold set | labels written by hand, in an exhibit, each saying which split it is in: `tune` (used to choose) or `holdout` (never used to choose) |

## The folder

```
.experiments/
  .gitignore              # `*`, written by stillroom once: nothing here is committed unless you except it
  <experiment>/
    experiment.yaml       # title, asked, phases
    aim.md                # what the experiment is for
    glossary.yaml         # the experiment's words
    <phase>/
      phase.yaml          # title, purpose, kept | none-kept-because
      <take>/
        take.yaml         # created, from, intent, verdict, measure
        pipeline.yaml     # inputs, then steps
        notes.jsonl       # running notes, appended by stillroom note
        files.yaml        # what each file is for, its readers, columns and ranges
        lenses.yaml       # views over this take's exhibits
        request.yaml      # a call step's request; any name, named by the step
        gold.yaml         # the gold set this take files, and its tables' joins to one
        inputs/           # what the code reads: one input per file
        …                 # your code, any layout
        exhibits/         # one <table>.jsonl for each step, written by `run`
        runs/<n>/         # written by `run`: run.json, stdout.log, stderr.log
```

Names of experiments, phases and takes are one path segment: letters, digits, `.`, `_`, `-`.

You write `experiment.yaml`, `aim.md`, `glossary.yaml`, each `phase.yaml`, and each take's
`pipeline.yaml`, `files.yaml`, `lenses.yaml` and `gold.yaml` by hand. `stillroom take` writes `take.yaml`; `stillroom note` appends to `notes.jsonl`; `stillroom run` writes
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
kept: take-3                         # the kept take, once there is one
# none-kept-because: each take answered its own question   # instead of kept, when none will be
```

```yaml
# <phase>/<take>/take.yaml — `take` writes it; you fill in the rest
created: 2026-10-01T09:12:00.000Z
from: cluster/take-2                           # the take `take` copied it from
intent: raise the threshold from 0.78 to 0.82, to stop unrelated headlines merging    # when you make it
verdict: 412 stories, down from 455; the merges take-2 showed are gone, at the cost of 3 split stories   # after each run
measure: {label: stories, kind: yield, value: 412}   # the one number to compare across the phase
```

`from` is what the page marks each file's change against; leave it as `take` wrote it. What a
take reads comes from its pipeline, the takes its inputs name, and what it ran on from its
latest run: its kind, and how many rows the cut kept. Writing `reads`, `scope` or `scope-note`
by hand in a take with a pipeline is refused. A take from before pipelines keeps its own.

A measure's `kind` says what its number is, and the page draws each kind its own way:

| kind | what it is | as in |
|---|---|---|
| `yield` | how many came out, a whole number; neither way is better | `{label: stories, kind: yield, value: 412}` |
| `pass` | how many got through of a whole, `value` of `of` | `{label: flagged, kind: pass, value: 6, of: 128}` |
| `labels` | what a labelled take found of a whole, `value` of `of` | `{label: positives, kind: labels, value: 14, of: 78}` |
| `score` | from 0 to 1, higher better, such as an F1 | `{label: hold-out F1, kind: score, value: 0.86}` |

A measure is never a cost: tokens, money and time are what a run spent, not what a take
measures, and the call log already shows them. Give every take in a phase the same measure
label and kind: the Bench names the measure once, on the phase's tab, from the kept take,
and shows the phase's takes as cards side by side under it, each marked against the kept
take, and `stillroom check` warns when they differ. A take's intent and verdict
are shown when the person points at its card, which is how they compare the takes of a
phase: say in the verdict what a reader of the cards needs, and put the rest in a note.
`label` and `changed` are retired from `take.yaml`, and so is a measure's `type`; `check`
refuses them. Fold what they said into `intent`.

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
rows: pairs                                    # the one table a trial or labelled run cuts
trial:                                         # optional: how a trial cuts it
  size: 40                                     # rows, or a percentage such as 5%; 10% and at most 25 by default
  by: [source, kind]                           # columns to spread the sample across; at random otherwise
  seed: 7                                      # optional; a fixed default otherwise
steps:
  - script: node $STILLROOM_TAKE/gold.mjs      # a table step: one process
    reads: [pairs, labels]
    writes: gold
  - map: python $STILLROOM_TAKE/judge.py       # a row step: long-lived workers
    reads: gold
    writes: judgments
    parallel: 4                                # workers at once; 4 by default
    cache: never                               # only for a step that reads something undeclared
```

- **An input names one exact take**, never "the phase's kept take", so a run always
  reads what it says it read. The page marks the read when that take is no longer its
  phase's kept take or its contents changed after your latest run read them. `check`
  warns about the second always, and about the first only in a kept take, because a
  take that is not one, such as a comparison, may read an older take on purpose. Nothing
  re-runs on its own: copy the take forward and point it at the new one.
- **Every table has its own name, and a cut keeps it.** `rows` names an input or a table a
  step writes, and a trial or labelled run cuts it as it is read or written, before any step
  reads it, so the steps after it are the same in every kind. Name one table only: the one
  whose rows are the units the take judges, never a lookup table read beside it. Cut as late
  as the pipeline allows, since every step after the cut runs again when the kind changes. A
  cut input is written to `exhibits/` under its own name, so the rows a run kept are there to
  read. A subset meant to last, rather than chosen per run, is a `script` step.
- **A trial picks the same rows every run.** With `by`, it takes one row from each
  combination of those columns' values in turn, so a small sample holds every kind of row
  before it holds two of one. Name the columns whose kinds the code treats differently.
- **A labelled run keeps the rows whose key is in the gold set** that the take's
  `gold.yaml` joins name, both splits. The `rows` table needs the gold set's key column, or
  the run fails naming it.
- **Carry a key column through every step**, and join tables on it: a script step's own
  join, a gold set's, a call log's. `_from` is a row's position in the table its step read,
  which a cut or a filter before it changes.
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
- **`exhibits/` always matches the pipeline and the latest run.** A run deletes every exhibit
  no step writes, and a take keeps only its latest run's tables, whatever its kind.
  When a step fails, nothing after it runs, and its exhibit and theirs are removed.
  `stillroom run` says how each step went — run, reused and from which run, or failed and
  why — and `runs/<n>/run.json` keeps it, with the run's kind, each input's hash and each
  table's row and error counts.

## Calls

A `call` step sends an HTTP request for each row it reads. Write no network code: a step
before it prepares one row per call, and a step after it parses the responses.

```yaml
# pipeline.yaml
  - call: request.yaml                         # a file in the take
    reads: prepared
    writes: calls
    keep: [pair]                               # the row's columns copied into the call log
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
tokens:                                         # where a response keeps its token counts, as dotted paths
  in: usage.input_tokens
  out: usage.output_tokens
body:                                           # a YAML tree, sent as JSON
  code: '{{a_code}}'                            # a whole value: the row's value as it is, quotes and all
  pair: '{{pair.id}}'                           # a dotted path reaches into a nested value
  questions: '{{questions}}'                    # an array or an object stays one
  note: 'pair {{pair.id}} of {{total}}'         # inside a longer string: the value's text
```

- **Build the body as a tree, never as text.** A placeholder that is a whole value is
  replaced by the row's value, so source code full of quotes cannot break the request. A row
  without a value a placeholder names becomes an error row.
- **Its table is the call log**: one row per call, with `_from`, the columns the step keeps,
  the `url` and `body` sent, the `status`, the `response` (parsed when it is JSON), `cached`,
  `ms`, and `attempts`, how many times it was sent: 0 when the cache answered it. With
  `tokens` in the request file, it also has `tokens_in` and `tokens_out`, read from each
  response at those paths; name them whenever the API reports its tokens, because the page
  draws them. Headers are never written. A call that still fails after its retries, or that
  the server refuses with a 4xx, becomes an error row with the status in `_error`.
- **Keep the row's key in the call log** with `keep: [id]`, and join the log back to the rows
  it was sent from on it. A kept column a row lacks is written empty, and one the log
  already has, such as `status`, is refused.
- **Responses are cached for the experiment**, keyed on the method, the url, the body and the
  headers, so a request already answered is not sent again, by any take in it: a labelled run
  pays only for the rows the trial did not send, and a full run only for the rest. A failure is never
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
written. A table the pipeline reads is named in its `inputs`; anything else, such as a prompt
template, your code reads from `$STILLROOM_TAKE/inputs/`. Nothing is copied into the notes:
the page shows the inputs beside the code. Say what each one is in `files.yaml`.

## Describing the files

`files.yaml` says what each file of the take is, so the person can read the take's code and
inputs without guessing at them. Key it by each file's path in the take; every key is
optional, and so is every file:

```yaml
# <take>/files.yaml
pipeline.yaml:
  note: Prepares one state per pair, asks the judge, and parses its verdict.
inputs/questions.json:
  note: The three questions, sent with every call as `questions`.   # markdown
  read-by: [prepare.mjs]               # the code that reads it, by its path in the take
prepare.mjs:
  note: Builds each pair's state from its two symbols.
  ranges:
    - lines: 13-14                     # or one line: 13
      says: The nearest match is sent only above 0.3 similarity.   # optional
      hash: "3f2a9c01"                 # what check printed for these lines, in quotes
    - lines: 36-45
      hash: "b7e0d412"
exhibits/judgments.jsonl:
  note: One verdict per pair.
  columns:                             # one sentence on each column you want explained
    verdict: extract, use-kit or keep, whichever is likeliest.
    thin_wrapper: How likely the symbol is only a call into a kit import.
```

- **A `note`** on any file says what it is for, in markdown. Say what the code does, never
  paste it, and write no outline or pseudocode: the page shows the code itself.
- **`read-by`** names the files of code that read an input. The page puts each input just
  before the first file that reads it, so give every input you do not name in the
  pipeline's `inputs` a `read-by`. An input the pipeline names is read by the steps that read
  it already.
- **`columns`** gives a sentence on each column of an exhibit you wrote, shown when the person
  hovers on it. A call log's own columns, from `_from` to `tokens_out`, stillroom describes
  itself: describe only the columns the step keeps.
- **`ranges`** point at the lines of a file of code or an input that do the work. The lines
  are read from the file whenever the page is drawn, so never paste them. Ranges go in order
  and do not overlap. Each carries the `hash` of the lines it was written against: write a
  range without one, run `check`, and copy the hash it prints. `check` warns when the lines
  no longer match, because an edit above a range moves other code under it; point the range
  at the lines it means, then write the new hash.
- `check` also warns when a file `files.yaml` describes changed after `files.yaml` did: when
  you change a file, say what it does now. `take` keeps file times when it copies, so a fresh
  take is not stale.
- **`notes.md` is retired**, and `check` refuses a take that still holds one: add its
  contents with `stillroom note`, then delete it.
- **`how.md` and `inputs.yaml` are retired**, and `check` refuses a take that still holds
  either one. Move each snippet's file and ranges into `files.yaml` under the file, the prose
  about a file into its `note`, and each `inputs.yaml` line into the `note` of
  `inputs/<file>`. Drop the outline and pseudocode, and delete both files.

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
differ as text. Name the gold take, never "the kept take": a join stays on the labels
it was compared with. A labelled run covers both splits: choose with the tuning split, and
report the hold-out separately in the verdict.

`check` warns about gold keys no row of a joined table has, and about a label the answer
column never takes, such as `yes` against an answer of `true`: either means the join
compares less than it seems to. A take whose latest run is a trial is left out, since its
sample holds only some of the rows; a labelled run is not, since it holds every labelled row.
A table that holds fewer rows than the gold set on purpose keeps the warning;
say why in a note.

## Commands

When `stillroom` is not on PATH, do not install it yourself: ask the person to run
`./scripts/install.sh <a directory on PATH>` from `packages/stillroom` in a tiniestfox
checkout, which puts one `stillroom` command on the machine for every repository.

- `stillroom take <experiment>/<phase>/<take> [--from <take>]` — start a take. It copies the
  phase's newest take (or `--from`, a take in this phase or `<phase>/<take>`): code,
  `pipeline.yaml`, `inputs/`, `files.yaml`, `lenses.yaml` and `gold.yaml`, never its notes,
  exhibits or runs, and records the take it copied as `from`. The first take of a phase starts
  empty: write its `pipeline.yaml`. Write the take's `intent` in its `take.yaml` before you run
  it.
- `stillroom run <experiment>/<phase>/<take> [--trial | --labelled]` — run the take's
  pipeline, as a trial, a labelled run, or with neither, in full. Steps whose code, entry or
  inputs changed run; the rest are reused. It records the commit, timing and every
  step's outcome in `runs/<n>/`, prints the take's link on the page, and exits non-zero
  when a step failed.
- `stillroom note <experiment>/<phase>/<take> "<markdown>"` — add a note to the take, dated
  and placed after its latest run; `-` in place of the text reads it from stdin. Write one
  whenever you learn something about the take that its verdict has no room for. Notes are
  never edited: a correction is a later note.
- `stillroom check <experiment>` — what is wrong with the files. Run it after every change
  you make by hand, and fix every error.
- `stillroom open [<experiment>]` — the person's page, served until stopped; with no name,
  the list of experiments. Tell the person to run it; do not run it yourself in the
  background. Each experiment has a port of its own, the same on every `open`, so the link
  `run` prints stays good. When another experiment holds that port, `open` takes the next
  free one: give the person the address it printed instead.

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

## Working with the person

- **Agree the experiment in chat before you write a file.** Propose the aim, the phases with
  a line each, what each phase hands the next, the gold set, and the measure each phase is
  judged by. Then wait: the agreement is a reply, not a silence you read as one. Write the
  experiment only once they have answered, and in the first take of each phase, say in its
  intent or notes what the phase hands on and how it is measured.
- **Run each take in order: trial, then labelled, then stop.** Run a trial, fix the code and
  run it again until it works; then run it labelled, write the verdict, and stop. A take
  with no gold set to join stops after the trial. Tell the person the verdict, give them the
  link `run` printed, and propose the next take's intent. One reply covers both: what they
  think of this take, and whether to run that one. Re-running a take to fix a mistake in it
  needs no stop.
- **Run a take in full only once the person says so.** A full run costs every row; the
  labelled run is what they decide on. When it has run, rewrite the verdict and measure for
  it.
- **When the person asks for several variants at once**, propose each one's intent, run
  them all, and check in once, with every verdict and link.

## Rules

- **The aim and an intent are written once and never edited**, and notes are only ever
  added to: `stillroom note` appends each one with its time and run, and `check` refuses
  `notes.jsonl` edited by hand. The aim and intent stillroom does not enforce; you do. What you learn later goes in a later take.
  A verdict and a measure describe the take's latest run, so rewrite them after each run, and
  say in the verdict which kind of run it was. What each file is for goes in `files.yaml` and
  the inputs in `inputs/`, never in the notes: the page shows both beside them.
- **Write `intent` when you make a take, and `verdict` after each run**, with a `measure`
  where the phase has a number worth comparing. Intent is one sentence: what this take tries,
  against the take it came from. They are what the page shows for each take; a note is
  where you say it at length. `check` warns about a take
  with no intent, or one that has run with no verdict.
- **A new idea is a new take.** Re-run a take to fix a mistake in it (a typo, a crash);
  try something different in a new take, so the board shows what was tried.
- **Try a change in the cheapest place first.** A change that could go in more than one
  phase, such as dropping a kind of row, goes where it costs least to try, often a filter in
  a late phase. Move it upstream only once it wins there, and then start one new take in
  each phase after it, each reading the one before.
- **Make every output the person should see a step's table.** A step writes only to stdout;
  `exhibits/` holds one table per step and nothing else.
- **Mark `cache: never` on every step that reads something its inputs do not name.** A step
  that queries a database, or calls an API from a script, without it reuses its first answer
  on every later run. A `call` step needs it only when its answer can change; then set the
  request file's `cache` too.
- **Mark the kept take** in `phase.yaml` once a take whose latest run is full is the one
  later phases build on, and point the next phase's inputs at it. `check` refuses a kept
  take whose latest run is a trial or labelled, and warns about any take reading one. Nothing orders or re-runs phases
  for you; the record of what was read is the point. When `check` says an input is an
  outtake or has changed, start a new take that reads the current one.
- **Send model and API calls with a `call` step**, never with `fetch` in a script: it
  retries, caches, logs every call and keeps secrets out of what it writes. When a call
  cannot be one, log it as a call log yourself, with at least its input, output, model and
  time. Where cost matters, extract it from the responses in a step, like any other value.
- **Put every input in `inputs/`**, such as a prompt template, so a take's inputs are
  copied forward and visible beside its code.
- **Describe every take you run in `files.yaml`**: a note on each file of code and each
  input, `read-by` on each input, and ranges on the lines that do the work. Update it
  whenever you change a file it describes.
- **Define every word the person might misread** in `glossary.yaml`. Marked terms on the
  page lead to their entries, and each entry lists the takes whose intent, verdict or notes
  use it.
- **Nothing under `.experiments/` is committed unless the person asks for it**, and nothing
  is exported or published. To commit one experiment, add an exception to
  `.experiments/.gitignore`, which stillroom writes only when it is missing, and keep the
  response cache out:

  ```
  !.gitignore
  !<experiment>/
  !<experiment>/**
  <experiment>/.responses/
  ```

  `run` keeps the repository root out of `stderr.log`, so a committed log names no one's
  home directory.
