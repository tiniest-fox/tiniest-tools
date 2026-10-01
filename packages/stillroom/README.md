# stillroom

A local place where an agent's data experiment lives and where a person reads it.

An agent running a long data experiment leaves its results in many places: CSVs versioned
by filename, a notebook, stdout pasted into chat. The person keeps asking what the goal of
this step was, which output is current, and out of how many. stillroom puts all of it in one
folder the agent keeps, `.experiments/<name>/`, and one read-only page over it.

- **The agent** writes the aim, the phases and a note for each attempt as files, starts
  each attempt with `stillroom take`, and runs its own code with `stillroom run`, which
  keeps every output with the command, commit, timing, exit and output that made it.
- **The person** runs `stillroom open <name>` and reads the Board (every phase and take),
  the Bench (one take: its note and runs, how its code works, its inputs, and its outputs
  as tables, through the agent's lenses and against a hand-labelled gold set) and the
  Glossary.

The page is read-only: every change goes through the agent. The code is the agent's and
arbitrary; the page draws only what was filed. Nothing under `.experiments/` is committed.

```bash
stillroom take mite/score/take-1
stillroom run mite/score/take-1 -- python .experiments/mite/score/take-1/score.py
stillroom check mite
stillroom open mite
```

`stillroom init` installs the skill that teaches an agent the format and the rules; every
other command keeps an installed copy current. From a checkout, `./scripts/install.sh`
puts a `stillroom` launcher on your PATH.
