# LLM context packing (aider repo-map, files-to-prompt, gitingest, repomix)

Tools that fit a repository into a model's context.

## What it is

- **aider** ranks tree-sitter symbols by PageRank to fit a map of the repository in about 1k
  tokens.
- **files-to-prompt** joins a repository into one prompt; **symbex** feeds only signatures.
- gitingest and repomix do the same job; they were not researched further.

## Ideas for walkdown

- An automatic codemap ranked by references, under a token budget, would help the authoring
  agent find what matters. It adds nothing to the page.

## What people say

- A "complete copy" against aider's "concise summary" —
  [HN 41482793](https://news.ycombinator.com/item?id=41482793)

## Sources

- [aider: repo map](https://aider.chat/2023/10/22/repomap.html)
- [files-to-prompt](https://github.com/simonw/files-to-prompt)
- [symbex fragments](https://simonwillison.net/2025/Apr/23/llm-fragment-symbex/)
