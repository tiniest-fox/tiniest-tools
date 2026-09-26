# Tidy First: structure apart from behaviour

Kent Beck: structure changes and behaviour changes go in separate diffs.

## What it is

Separating them lets reviewers "wear one hat at a time". The phrasing comes from search
snippets; Beck's post was not opened to confirm it.

## Ideas for walkdown

- A claim that separates "moved" from "changed" inside one mixed diff, since the split cannot
  be made after the fact any other way. The page would have to draw it before the schema could
  name it (`CLAUDE.md`).
- As a practice it costs an extra PR per tidying.

## What people say

- [Henrik Warne's review](https://henrikwarne.com/2024/01/10/tidy-first/)
- [Ham Vocke's review](https://hamvocke.com/blog/tidy-first-review/)

## Sources

- [Beck, "SB Changes"](https://medium.com/@kentbeck_7670/bs-changes-e574bc396aaa)
