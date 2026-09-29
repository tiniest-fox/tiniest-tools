# AI-generated maps (GitDiagram, Swark, CodeBoarding)

A model draws the architecture diagram.

## What it is

GitDiagram (MIT) has an LLM write Mermaid whose nodes link to files, from "a pipeline of
information extracted from the file tree and readme". CodeBoarding (MIT core) checks the LLM
against static analysis and pitches "Review the change, not the diff". Swark is AGPL-3.0.

## Ideas for walkdown

- CodeBoarding's check against static analysis parallels `check`.
- Generated edges rule out edges the author chose.

## What people say

- GitDiagram: "erroneous and missed connections"; "doesn't look like such a dependency
  exists" — [HN 42521769](https://news.ycombinator.com/item?id=42521769)

## Sources

- [ahmedkhaleel2004/gitdiagram](https://github.com/ahmedkhaleel2004/gitdiagram)
- [CodeBoarding](https://github.com/CodeBoarding/CodeBoarding)
- [swark-io/swark](https://github.com/swark-io/swark)
