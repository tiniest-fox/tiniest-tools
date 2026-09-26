# Text to diagram (Mermaid, D2, PlantUML)

Diagrams written as text and laid out automatically.

## What it is

Mermaid (MIT), D2 (MPL-2.0) and PlantUML (GPL and others). GitHub has rendered Mermaid in
Markdown since 2022.

## Ideas for walkdown

- Already settled: walkdown's flow fence is modelled on Mermaid so it reads familiarly, but
  walkdown does not parse real Mermaid (`notes/2026-09-25-markdown-claim-folders.md`).
- Automatic layout rules out hand-placed maps.

## What people say

- The main complaint is layout: it "doesn't do 'these elements are kinda the same thing so
  place them side by side'" — [HN 30334338](https://news.ycombinator.com/item?id=30334338)
- "Everyone pretty much gave up after Graphviz" —
  [HN 49604150](https://news.ycombinator.com/item?id=49604150)
- The PlantUML "20-30% of their time" remark came from a search summary only —
  [HN 37735683](https://news.ycombinator.com/item?id=37735683)

## Sources

- [GitHub: include diagrams in Markdown with Mermaid](https://github.blog/developer-skills/github/include-diagrams-markdown-files-mermaid/)

See also [d2-steps.md](d2-steps.md).
