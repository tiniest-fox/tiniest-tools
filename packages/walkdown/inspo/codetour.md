# CodeTour

Guided tours of a codebase, played inside VS Code.

## What it is

Tours are `.tours/*.tour` JSON. A step anchors to a file and line, a regex pattern, a
directory, or nothing. A tour can be primary (`isPrimary`), chain to another (`nextTour`), link
to its own steps (`[#2]`), and pin to a git ref, so that it "will never get out of sync".
Copilot's code-tour skill writes tours of 5 to 18 steps — orientation, map, core path, close —
and checks every line by reading the file.

## Ideas for walkdown

- One primary tour, tours chained next and previous, steps linking to each other, steps at the
  level of a directory, pinning to a ref.
- Cheap for walkdown: a flow already numbers its steps. CodeTour cannot branch, so it matches
  Rail and not Split.
- Someone asked for "a dumb HTML version of the tour", which is what `walkdown build` makes.

## What people say

- "onboard much faster"; "As soon as one line changes, meaningless"; the author called code
  churn "the big rock" — [HN 26488610](https://news.ycombinator.com/item?id=26488610)
- "a dumb HTML version of the tour" —
  [HN 23124587](https://news.ycombinator.com/item?id=23124587)

## Sources

- [microsoft/codetour](https://github.com/microsoft/codetour)
- [Copilot code-tour skill](https://github.com/github/awesome-copilot/blob/main/skills/code-tour/SKILL.md)
