# What the composer cannot work out for itself

- **Every plan that changes the branch ends with a `pull-request` step**, after any
  review and docs steps. Follow-up work on a branch whose pull request is already open
  ends with one too, which updates that pull request rather than opening another. A child
  trak is the exception: its branch merges into its parent's, and the parent's plan opens
  the pull request.

- **A change whose whole diff is prose is one `write-docs` step before the pull
  request, and nothing reviews it.** A review step has no behaviour to read — only the
  words, which the person at the gate is reading anyway.

- **A change to what walkdown's `read` prints or what its page renders changes
  both.** The view model is the contract between them (see
  `packages/walkdown/CLAUDE.md`), so a plan never splits one side from the other
  across steps or children.

- **A plan that substantially changes how a tool works has a `write-docs` step,
  last before the pull request, that brings its skill into line.** That holds above all
  for a change to a command or to output an agent reads. The skill in the tool's `templates/skill/`
  is where an agent learns to use the tool, so a skill left stale teaches the old
  behaviour to every session after the merge.
