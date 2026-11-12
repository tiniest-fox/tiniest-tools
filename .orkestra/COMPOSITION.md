# What the composer cannot work out for itself

- **A change whose whole diff is prose is one `write-docs` step, and nothing
  reviews it.** A review step has no behaviour to read — only the words, which the
  person at the gate is reading anyway.

- **A change to what walkdown's `read` prints or what its page renders changes
  both.** The view model is the contract between them (see
  `packages/walkdown/CLAUDE.md`), so a plan never splits one side from the other
  across steps or children.

- **A plan that substantially changes how a tool works ends with a `write-docs`
  step that brings its skill into line.** That holds above all for a change to a
  command or to output an agent reads. The skill in the tool's `templates/skill/`
  is where an agent learns to use the tool, so a skill left stale teaches the old
  behaviour to every session after the merge.
