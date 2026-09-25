# walkdown

Walk a merged change from its headline down to the hunks it touched. An agent writes one
YAML record of the change; `walkdown` checks it, reads it back as text page by page, and
builds one self-contained page a person walks through. A record is a tree of claims: each
says something, shows it with markdown and figures, names the code behind it, and opens
onto the claims that support it. A flow follows a value through some of those claims, and
is drawn as a numbered rail, or as a map beside the steps when it forks, joins or loops.
A claim can carry a kind — a tradeoff, something left open, a risk, a breaking change or
a measurement — and a claim small enough to read at a glance shows itself in place. The artifact is called a walkdown; `GLOSSARY.md` has the rest of the words.

Code is never pasted into a record. The record names hunks by an id the tool assigns to the
commit's diff, and the tool takes the code from git.

## What is built

| command | what it does |
|---|---|
| `walkdown hunks <commit> --repo <dir>` | the commit's hunks against its first parent, each with the id a record names |
| `walkdown check <record.yaml> [--repo <dir>]` | validates the record and its flows; with a repository, resolves every hunk id and warns about hunks nothing names |
| `walkdown read <record.yaml> [--repo <dir>]` | the record as text: the top page, then each drawer that opens from it, with each flow's steps in reading order |
| `walkdown build <record.yaml> --repo <dir> --out <file.html>` | one self-contained page of the record: script, stylesheet, typefaces, images, and the record with the hunks it names, opened from disk with no network. Refuses a record `check --repo` reports errors for |
| `walkdown reference [--json]` | every field of the record format, generated from the schema. `FORMAT.md` is the same with an annotated example record, checked in to skim |
| `walkdown init <dir>` | writes the authoring skill into `<dir>` and keeps it current on re-runs |

Not built yet: `preview`, the authoring skill's stages, and publishing. `STATUS.md` lists
what is left, in order. The format names only what the page draws; anything else is
refused as "not a field here", by name.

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
`pnpm guide` rewrites `FORMAT.md` after the schema or `src/reference/example.yaml`
changes; a test fails until it has.

`fixtures/78/record.yaml` is the walkdown of orkestra-ts pull request #78, commit
`291b2ffe`. `fixtures/invented-branching/record.yaml` is invented: a flow that forks, joins
and loops, with no code, built against this repository (`--repo .`). The tests read both.
