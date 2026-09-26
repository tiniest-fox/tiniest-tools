# Scrollycoding (Code Hike)

Prose steps scroll past a code panel that changes for each step.

## What it is

Code Hike, by Rodrigo Pombo, has scrollycoding, spotlight and slideshow layouts, with `!mark`,
`!focus`, `!callout` and `!diff` annotations. One prose step is one state of the code, and the
code pane stays in place.

## Ideas for walkdown

- Focus or mark inside the whole file. walkdown's `:from-to` slice on a hunk id is close to it.
- A diff between steps.
- A sticky code pane would be a new page layout, strictly linear, and gives up reading the whole
  page at once.
- Distill cites Zhi et al.: comprehension was better with slideshow layouts than with vertical
  scroll. The study covered data articles; nothing was found on code walkthroughs.

## What people say

- "difficult to intertwine explanations and readable code"; against: "extremely frustrating not
  to look at the entire document", "fluff and animation because you can", "What about mobile
  users?" — [HN 26466474](https://news.ycombinator.com/item?id=26466474)
- "Took me a really long time to understand the product" —
  [Show HN 29440489](https://news.ycombinator.com/item?id=29440489)

## Sources

- [Code Hike docs](https://codehike.org/docs)
- [Code Hike 1.0](https://codehike.org/blog/v1-migration)
- [bram.us, 2021](https://www.bram.us/2021/03/14/scrollycoding-a-new-way-to-write-code-walkthroughs/)
- [devtools.fm #137](https://www.devtools.fm/episode/137)
- [Distill, Communicating with interactive articles](https://distill.pub/2020/communicating-with-interactive-articles/)
