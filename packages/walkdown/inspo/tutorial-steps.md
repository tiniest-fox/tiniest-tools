# Tutorial steps as diffs (TutorialKit, Tortilla)

A tutorial where each step is the difference between two states of the code.

## What it is

- **TutorialKit**: parts, chapters and lessons, each lesson with a start state and a solution
  state.
- **Tortilla**: "every commit represents a step". Maintenance was "hell": removing one step
  meant rewording more than 98 commits.

## Ideas for walkdown

- A step as a diff: a hunk already is one.
- Tortilla's pain is the hazard behind `path#n`: positional ids cascade on every edit, which is
  why `CLAUDE.md` pins the diff flags.

## What people say

- Tortilla's maintenance — [dev.to](https://dev.to/the-guild/git-rebase-not-interactive-416p)

## Sources

- [stackblitz/tutorialkit](https://github.com/stackblitz/tutorialkit)
- [Urigo/tortilla](https://github.com/Urigo/tortilla)
