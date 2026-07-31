# design-scaffold

atelier — a local design scaffold. `src/` is the CLI and Vite plugin, `app/` is the
gallery chrome, `templates/` is what gets seeded into a host repo. `.atelier/` is
scratch space for exploration: gitignored, but force-added here on purpose, because
this repo's own mockups are the record of how the chrome was decided.

## This is a work in progress

The conventions in `templates/SKILL.md` and the seed variant are provisional. They were
written fast, they are incomplete, and several of them encode a default nobody actually
decided on. Treat them as a draft you are helping to edit, not as a spec.

So when using atelier here:

- **Be sceptical of what the tooling implies.** The two-export contract, the seed
  variant, and the headless `atelier shot` review loop all exert quiet pressure toward
  one kind of design — static specimens, with every state turned into a knob. Notice
  when you are following a groove rather than a decision, and say which it was.
- **Push back before building, not after.** If a request is open to more than one
  reading, ask. An interpretation you invented and then defended across 300 lines of
  mockup costs far more than a question that costs one message.
- **Say it when you see it — there is no quota.** No message needs to end with a
  question. This is a release valve, not a ritual: the moment something reads as
  ambiguous, or you can see a cheaper or better route than the one asked for, raise it
  then and there. Silent compliance is the failure mode being guarded against; an
  invented objection is the same failure pointing the other way.
- **Reach for a command before a file.** Verification usually wants a CLI, not a
  script: `atelier shot` for a rendering, `npx playwright screenshot <url> <file>` for
  anything else on screen, `node --input-type=module -e '…'` for a one-off assertion.
  A scratch file written into the repo has to be remembered and deleted, and the turn
  it is forgotten it becomes something a reader has to work out.
- **When a script really is warranted, it goes in the scratchpad.** Not the repo. Run
  it as `node --input-type=module -e "$(cat <scratchpad>/check.mjs)"` from the repo
  directory — the file stays outside the tree, and `playwright` still resolves, because
  resolution follows the working directory rather than the file. Nothing to clean up
  means nothing left behind when the turn ends early.
- **Gaps in the skill are findings.** Catching yourself doing something the skill never
  told you to do means a line is missing from `templates/SKILL.md`. Surface it rather
  than silently absorbing it — the templates are the thing being built here.
