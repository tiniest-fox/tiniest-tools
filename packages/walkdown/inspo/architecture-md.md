# ARCHITECTURE.md (matklad)

A short file at the root of a repository: a codemap, its boundaries and its invariants.

## What it is

"a map of a country, not an atlas". Invariants are "often expressed as an absence of
something". Name files and types but do not link them, so the links cannot rot.

## Ideas for walkdown

- An invariant stated as an absence is a candidate claim kind. It is not one of
  `CLAIM_KINDS` in `src/record/vocabulary.ts`, and would need the page to draw it first.
- Naming rather than linking is how walkdown already treats code outside the commit.

## What people say

- "out of date in ~1 year" — [HN 26048784](https://news.ycombinator.com/item?id=26048784)
- ADRs are "the deltas of architecture.md" —
  [HN 26054324](https://news.ycombinator.com/item?id=26054324)

## Sources

- [matklad, ARCHITECTURE.md](https://matklad.github.io/2021/02/06/ARCHITECTURE.md.html)

See also [adrs.md](adrs.md).
