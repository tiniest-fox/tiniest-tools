# DeepWiki (Devin Wiki, DeepWiki MCP)

A generated wiki for any public repository.

## What it is

Change `github.com` to `deepwiki.com` in a repository URL to get its wiki. Pages are numbered
(2.1 and so on), and each opens with "Relevant source files" pinned to a commit, with line
ranges. The page plan comes from clustering, and `.devin/wiki.json` overrides it. The MCP
server offers `read_wiki_structure`, `read_wiki_contents` and `ask_question`.

## Ideas for walkdown

- Numbered pages in a tree: walkdown's claims already nest.
- A "last indexed" commit stamp on the page: a small change, since the record already names its
  `commit`.
- The author can override the generated plan.

## What people say

- "you can never exclude hallucinations entirely" —
  [launch HN 43796308](https://news.ycombinator.com/item?id=43796308)
- On LLVM it left out InstCombine and GlobalISel —
  [HN 45002092](https://news.ycombinator.com/item?id=45002092)
- "a fractal of misinformation" — [blopker.com](https://blopker.com/writing/12-deepwiki/)

The launch date is unsettled: the blog byline says 5 May 2025, the HN thread is from late April 2025.

## Sources

- [deepwiki.com/facebook/react](https://deepwiki.com/facebook/react)
- [Devin docs: DeepWiki](https://docs.devin.ai/work-with-devin/deepwiki)
