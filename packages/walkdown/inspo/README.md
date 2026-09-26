# inspo

Other tools and ideas for explaining code, changes and architecture: what each is, what
walkdown could take from it, and what people have said about it. One file per tool or idea,
each ending in its sources.

Researched on 2026-09-26 with web search and fetch. Quotes were pulled out by a fetch tool that
summarises pages, so the wording is close but not exact: open the linked thread before quoting
one anywhere. reddit.com was blocked, so reactions come from Hacker News, Lobsters and blogs.

These are notes, not decisions. What walkdown does is in `README.md`, `DESIGN.md` and
`GLOSSARY.md`; a file here that names a walkdown term uses it as `GLOSSARY.md` defines it.

## Explaining a change

| file                                                     | in one line                                             |
| -------------------------------------------------------- | ------------------------------------------------------- |
| [change-stack.md](change-stack.md)                       | a model orders a PR by dependency; the closest analogue |
| [coderabbit-walkthroughs.md](coderabbit-walkthroughs.md) | a bot's summary comment on a PR                         |
| [codesee-review-maps.md](codesee-review-maps.md)         | a PR drawn as a graph, not a file list                  |
| [stacked-diffs.md](stacked-diffs.md)                     | review commit by commit; the kernel's cover letter      |
| [commit-messages.md](commit-messages.md)                 | the history as the story                                |
| [tidy-first.md](tidy-first.md)                           | structure changes apart from behaviour changes          |
| [structural-diff.md](structural-diff.md)                 | diffs over syntax trees; conflicts with `path#n`        |
| [decision-trace-review.md](decision-trace-review.md)     | review an agent's plan, not its diff                    |
| [video-walkthroughs.md](video-walkthroughs.md)           | record a video of the PR                                |

## Decisions and design records

| file                                     | in one line                                              |
| ---------------------------------------- | -------------------------------------------------------- |
| [adrs.md](adrs.md)                       | one short file per decision                              |
| [design-docs.md](design-docs.md)         | written before the code; guide-level and reference-level |
| [architecture-md.md](architecture-md.md) | a codemap and its invariants, stated as absences         |
| [code-reading.md](code-reading.md)       | an expert points out one idea and the kluges             |
| [diataxis.md](diataxis.md)               | four kinds of documentation; a walkdown is explanation   |

## Generated wikis and questions over code

| file                                               | in one line                                         |
| -------------------------------------------------- | --------------------------------------------------- |
| [deepwiki.md](deepwiki.md)                         | a numbered wiki for any repo, pinned to a commit    |
| [google-code-wiki.md](google-code-wiki.md)         | a wiki regenerated after every change               |
| [open-generated-wikis.md](open-generated-wikis.md) | open and research versions; judged against a rubric |
| [swimm.md](swimm.md)                               | docs tied to snippets, re-synced on every commit    |
| [code-qa.md](code-qa.md)                           | ask the codebase; show which files were read        |
| [llm-context-packing.md](llm-context-packing.md)   | fitting a repo into a model's context               |

## Tours, tutorials and literate code

| file                                                 | in one line                                 |
| ---------------------------------------------------- | ------------------------------------------- |
| [codetour.md](codetour.md)                           | step-by-step tours in the editor            |
| [scrollycoding.md](scrollycoding.md)                 | prose scrolls past a code pane that changes |
| [literate-programming.md](literate-programming.md)   | the program in the reader's order           |
| [annotated-source.md](annotated-source.md)           | prose in a column beside the code           |
| [crafting-interpreters.md](crafting-interpreters.md) | the snippets shown are the tested source    |
| [tutorial-steps.md](tutorial-steps.md)               | a step is a diff; positional ids cascade    |
| [sourcegraph-notebooks.md](sourcegraph-notebooks.md) | Markdown with live queries                  |
| [vscode-walkthroughs.md](vscode-walkthroughs.md)     | a step completes when the reader acts       |
| [notebooks.md](notebooks.md)                         | the notebook is the program; not relevant   |

## Architecture diagrams

| file                                         | in one line                                            |
| -------------------------------------------- | ------------------------------------------------------ |
| [icepanel.md](icepanel.md)                   | numbered flows with OR and AND paths; closest to Split |
| [c4-model.md](c4-model.md)                   | four fixed zoom levels                                 |
| [model-plus-views.md](model-plus-views.md)   | one model, many views, with dynamic steps              |
| [ilograph.md](ilograph.md)                   | slides over one diagram, with nested sequences         |
| [text-to-diagram.md](text-to-diagram.md)     | Mermaid, D2, PlantUML; layout is the complaint         |
| [d2-steps.md](d2-steps.md)                   | boards that inherit, exported as one file              |
| [ai-generated-maps.md](ai-generated-maps.md) | a model draws the diagram; invented edges              |
| [dependency-rules.md](dependency-rules.md)   | the graph checks declared rules                        |
| [dependency-matrix.md](dependency-matrix.md) | a matrix, or rows where upward is a violation          |

## Seeing a codebase

| file                                               | in one line                                |
| -------------------------------------------------- | ------------------------------------------ |
| [graph-beside-code.md](graph-beside-code.md)       | a symbol graph and the source side by side |
| [call-hierarchy.md](call-hierarchy.md)             | callers and callees, one level at a time   |
| [code-navigation.md](code-navigation.md)           | links instead of a picture                 |
| [history-hotspots.md](history-hotspots.md)         | code both complex and often changed        |
| [spatial-canvases.md](spatial-canvases.md)         | code arranged on a zoomable surface        |
| [glamorous-toolkit.md](glamorous-toolkit.md)       | build a view for each question             |
| [software-cartography.md](software-cartography.md) | readers take position as dependency        |
| [code-cities.md](code-cities.md)                   | classes as buildings                       |
| [repo-visualizer.md](repo-visualizer.md)           | the file tree as packed circles            |
| [gource.md](gource.md)                             | history as an animated tree                |

## How people understand explanations

| file                                                     | in one line                                              |
| -------------------------------------------------------- | -------------------------------------------------------- |
| [explorable-explanations.md](explorable-explanations.md) | the ladder of abstraction; walkdown's premise            |
| [cognition.md](cognition.md)                             | chunking, beacons, and what makes explanations confusing |

## Across the sources

- **Confident errors and a missing why** are the top complaints about generated wikis, maps and
  summaries.
- **Staleness** is the top complaint about tours, diagrams and hand-kept docs. There are three
  answers: pin to a commit, regenerate, or flag for a person. walkdown pins.
- **Hairballs.** "Inside every large graph is a small graph dying to get out"
  ([HN 30891230](https://news.ycombinator.com/item?id=30891230)); graphs become "a hairball
  past ~50 files" ([HN 46933360](https://news.ycombinator.com/item?id=46933360);
  [definition](https://cambridge-intelligence.com/blog/hairball-effect-in-graph-visualization/)).
- **Occasional use.** Code-understanding tools are needed "only once or only every once in a
  while", so they are "very difficult to monetize"
  ([HN 28637193](https://news.ycombinator.com/item?id=28637193)).
- **Already settled in walkdown:** commit pinning, code taken from git, ordering by argument,
  a map beside the steps. DeepWiki, Swimm, tutorial steps, Crafting Interpreters, literate
  programming and graph-beside-code confirm those choices rather than offer new work.
- **Ideas with work behind them:** a commit stamp on the page (DeepWiki), focus inside a hunk
  (scrollycoding), an invariant or absence kind (ARCHITECTURE.md), one idea per claim and the
  kluges named (Seibel), rules for the authoring skill (cognition), drill-down inside a flow
  (IcePanel, Ilograph, LikeC4), a hotspot marker on hunks (CodeScene).

## Not yet looked at

- Reddit reaction to anything here.
- Tabnine, Sourcegraph Cody, JetBrains tour features, Exercism, and tour plugins for Neovim or
  Zed.
- Licences not checked: Graphviz, Doxygen, Emerge, CodeCity, repo-visualizer. Prices not
  checked: CodeScene, NDepend.
