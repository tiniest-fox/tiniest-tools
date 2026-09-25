# walkdown

Walk a merged change from its headline down to the hunks it touched. An agent writes one
YAML record of the change; `walkdown` checks it, reads it back as text screen by screen,
and builds one self-contained page a person walks through: the stages the change moves
through, and under each one the worked example, the notes and
the code. Decisions, drift from the plan, open items and warnings are notes anchored to the
parts they concern. The artifact is called a walkdown.

Code is never pasted into a record. The record names hunks by an id the tool assigns to the
commit's diff, and the tool takes the code from git.

## What is built

| command | what it does |
|---|---|
| `walkdown hunks <commit> --repo <dir>` | the commit's hunks against its first parent, each with the id a record names |
| `walkdown check <record.yaml> [--repo <dir>]` | validates the record; with a repository, resolves every hunk id and warns about hunks nothing names |
| `walkdown read <record.yaml> [--repo <dir>]` | the record as text: the top page, then each drawer that opens from it |
| `walkdown build <record.yaml> --repo <dir> --out <file.html>` | one self-contained page of the record: script, stylesheet, typefaces and the record with the hunks it names, opened from disk with no network. Refuses a record `check --repo` reports errors for |
| `walkdown reference [--json]` | every field of the record format, generated from the schema |
| `walkdown init <dir>` | writes the authoring skill into `<dir>` and keeps it current on re-runs |

Not built yet: `preview`, the authoring skill's stages, and publishing. `STATUS.md` lists what is left, in order. `check` refuses the parts of the format the renderer does not draw yet — a
`schema` spine, `axes`, `when`, and a flow that forks or joins — and names the field.

The tool assumes nothing about where anything lives in the repository it describes. Every
path is the caller's to give.

## Running it

```bash
pnpm install
node bin/walkdown.ts reference
node bin/walkdown.ts check fixtures/78/record.yaml --repo <a checkout of orkestra-ts>
node bin/walkdown.ts read fixtures/78/record.yaml --repo <a checkout of orkestra-ts>
pnpm bundle
node bin/walkdown.ts build fixtures/78/record.yaml --repo <a checkout of orkestra-ts> --out 78.html
```

Node runs the TypeScript directly. The one build step in a checkout is `pnpm bundle`,
which bundles the page `walkdown build` inlines into `dist/page/`. `pnpm verify`
runs formatting, types, lint, dead code and the tests, and must pass with zero warnings.

`fixtures/78/record.yaml` is the walkdown of orkestra-ts pull request #78, commit
`291b2ffe`. It is the one record that exists, and the tests read it.
