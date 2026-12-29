# stillroom

A local place where an agent's data experiment lives and where a person reads it.

An agent running a long data experiment leaves its results in many places: CSVs versioned
by filename, a notebook, stdout pasted into chat. The person keeps asking what the goal of
this step was, which output is current, and out of how many. stillroom puts all of it in one
folder the agent keeps, `.experiments/<name>/`, and one read-only page over it.

- **The agent** writes the aim, the stages, and each attempt's intent, verdict and notes as
  files, starts each attempt with `stillroom take`, and describes its work as steps in the
  take's `pipeline.yaml`. `stillroom run` runs them: it reads and writes the tables, wires in
  other takes' outputs, runs rows in parallel, sends API calls from a request file and caches
  their responses, keeps failed rows as error rows, re-runs only
  the steps whose code or inputs changed, and keeps every output with the run that made it.
- **The person** runs `stillroom open <name>`, or `stillroom open` for an index of every
  experiment, and reads the Board (every stage, one row
  each, opening a page that lists its takes, and the experiment's Results: the answer, the
  final list, its scores against the gold set, the method and each stage's findings), the
  Bench (a stage's takes compared as a band of cards, each drawing its measure by what kind of
  number it is, then one take: its Overview, intent, verdict, notes and runs, how its code
  works, its inputs, and its outputs as tables, through the agent's lenses and against a
  hand-labelled gold set) and the Glossary. Every number on an Overview or Results is worked
  out from the exhibits, and the agent's words there are marked once a later run overtakes
  them.

The page is read-only: every change goes through the agent. The code is the agent's and
arbitrary; the page draws only what was filed. No experiment is committed unless the person
asks for it.

An experiment outlives its worktree in an archive: hidden git refs in the clone or on a remote,
or a private bucket, named in `.experiments/stillroom.config.json`. `stillroom archive` stores a
dated record, `stillroom history` lists them, and `stillroom restore` brings one back; the index
opens a past one in any clone that can read the archive. Nothing goes to a remote or a bucket
until a person has agreed to that experiment going there.

```bash
stillroom take mite/score/take-1
stillroom run mite/score/take-1      # runs .experiments/mite/score/take-1/pipeline.yaml
stillroom check mite
stillroom open mite
stillroom open                       # every experiment, under one index
```

`stillroom init` installs the skill that teaches an agent the format and the rules, and the
kit's `pseudo` skill, the notation a range's pseudo is written in, beside it; every other
command keeps an installed copy current.

## Running it

`docs/setup.md` says what stillroom needs before it runs and the ways it runs, for an
agent setting it up.

To run it in another repository, put it on your PATH from a checkout, so one copy serves
every repo on the machine, and write the skill into the repository that wants it:

```sh
pnpm install
./scripts/install.sh /opt/homebrew/bin
cd <another repository> && stillroom init
```

That writes a `stillroom` launcher and bundles the page once. The launcher resolves Node
through mise when it isn't already on PATH, so an agent's non-interactive shell can run
it. Re-run the script if you move this repository, and `pnpm bundle` after changing the
page, which the launcher otherwise serves as it was last bundled.
