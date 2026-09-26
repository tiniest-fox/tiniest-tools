# Structural diff (difftastic, CodeRabbit Semantic Diff)

A diff computed over syntax trees rather than lines.

## What it is

difftastic diffs by tree-sitter syntax, so reformatting does not show as a change. CodeRabbit
ships a Semantic Diff.

## Ideas for walkdown

- Conflicts with walkdown's hunk ids. A hunk id is `path#n`, and anything that moves a hunk
  boundary renumbers every id after it; that is why the `git diff` flags in `src/git/hunks.ts`
  are pinned. A syntax-aware diff would need a parser per language as well.

## What people say

- [HN 39778412](https://news.ycombinator.com/item?id=39778412)

## Sources

- [difftastic](https://github.com/Wilfred/difftastic)
- [CodeRabbit: Semantic Diff](https://www.coderabbit.ai/blog/introducing-semantic-diff)
