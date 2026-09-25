# 2026-09-25: markdown claim folders instead of one YAML record

Work to do, not yet started. This records the direction; nothing here is built.

## Direction

Replace the single `record.yaml` with a folder per claim, each holding one markdown file.

Why: #78 is 2,021 lines, indented up to 43 spaces, and one claim (`m.composer`) runs about 830
lines. The loader parses the whole file at once (`src/record/load.ts`). Three problems: the file
is too hard to read at all, markdown bodies stored as YAML block strings make even a light
structure heavy, and an agent should be able to read just the claim it needs. The first two have
different causes, deep nesting and prose inside YAML, and only a new file shape fixes both.

## Decisions

| decision     | settled as                                                                                                                                                                                                              |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| claim file   | markdown with a YAML header: `id`, `title`, `line`, `code`, and an ordered list of child ids. The body is plain markdown                                                                                                 |
| structure    | one folder per claim, with its supporting claims in folders inside it. A flow's steps are already its claim's children, so the folders follow the flows. Hops, including forks, joins and loops, stay in the parent's flow figure |
| child order  | listed in the parent's header, not by number prefixes or body links                                                                                                                                                     |
| figures      | plain markdown where a plain form exists (image, table). The others are fenced blocks                                                                                                                                   |
| flow syntax  | walkdown's own fenced syntax, deliberately modelled on mermaid so it reads familiarly. Walkdown does not parse real mermaid                                                                                              |
| forms        | one. The single-file YAML record goes away, so there is one loader                                                                                                                                                      |
| notes        | being deprecated, so they need no home in the folder layout                                                                                                                                                             |
| lifetime     | a snapshot of one merged change, tied to its PR, read in an editor or by an agent with or without the built page                                                                                                        |
| location     | the user's choice. Walkdown keeps assuming nothing about paths. Example conventions: `architectural-records/YYYY-MM/<record>/` or `walkdowns/`                                                                           |

What it reaches: the loader, `check` (errors reported by file and line, including inside fences),
`read`, `build`, the generated reference and `FORMAT.md`, the fixtures, and the skill. The page
does not change: it already embeds one assembled JSON payload.

## Rejected

- **One YAML file per claim.** The smallest change: the same schema, spread across files. Rejected
  because the markdown stays in YAML block strings, which is the weight problem. Still the
  cheapest option if the only goal were parallel authoring.
- **One flat YAML file, claims at the top level referring to each other by id.** Fixes the
  indentation without adding files. Rejected because it does not fix the prose weight or give
  targeted reads. Still a good option for anyone who wants to keep one file.
- **Keeping the single-file form alongside the folder.** Two loaders and two ways to locate
  errors, for a form nobody writes by hand. The assembled JSON payload already exists for anything
  that needs one whole value.
- **Ordering children with number prefixes (`01-plan/`).** Order shows in the file tree, but
  reordering means renaming folders. Lost to the header list, which also names children explicitly
  so `check` can catch missing ones.
- **Children as links in the parent's body, or as links plus the header list.** Readable and
  clickable on GitHub. Dropped once the readers were settled as an editor or an agent, both of
  which see the header as raw text. Worth revisiting if GitHub becomes a target, since GitHub
  hides the header list.
- **Real mermaid for flows.** Most markdown previews draw it, so flows would read without
  walkdown. Rejected because walkdown would need a mermaid parser and would have to refuse
  unsupported features by name. Kept as the model for walkdown's own syntax.
- **A living architectural doc updated as the code changes.** Hunk ids only mean something against
  the one commit, so a record is a snapshot.

## Still open

- **What a subagent needs to see when a coordinator hands it one claim.** Its own folder, its
  parent claim, the hunk list, the agreed questions? It depends on the size of the claim and the
  figures it carries. Writing a real record with delegated claims would settle it.
- **Exact syntax for each fenced figure** (before-after, excerpt, flow). The flow fence is modelled
  on mermaid, but how closely was not discussed.
- **Whether `read` should also read a kept folder in place of the built page.** The kept record is
  meant to read on its own, which may make `read` less important for that purpose.
