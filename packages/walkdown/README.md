# walkdown

Walk a merged change from its headline down to the hunks it touched. An agent writes a
record of the change, a folder of markdown files with one claim in each; `walkdown` checks it, reads it back as text page by page, and
builds one self-contained page a person walks through. A record is a tree of claims: each
says something, shows it with markdown and figures, names the code behind it, and opens
onto the claims that support it. A flow follows a value through some of those claims, and
is drawn as a numbered rail, as a map beside the steps when it forks, joins or loops, or
as a fan when one value reaches many readers.
A claim can carry a kind — a tradeoff, something left open, a risk, a breaking change or
a measurement — and a claim small enough to read at a glance shows itself in place. The artifact is called a walkdown; `GLOSSARY.md` has the rest of the words.

Code is never pasted into a record. The record names hunks by an id the tool assigns to the
commit's diff, and the tool takes the code from git.

## What is built

| command | what it does |
|---|---|
| `walkdown hunks <commit> --repo <dir>` | the commit's hunks against its first parent, each with the id a record names |
| `walkdown check <record> [--repo <dir>]` | validates the record and its flows; with a repository, resolves every hunk id and warns about hunks nothing names |
| `walkdown read <record> [--repo <dir>]` | the record as text: the outline, the top page, then each page under it, with each flow's steps in reading order, then the glossary and the changed files |
| `walkdown build <record> --repo <dir> --out <file.html>` | one self-contained page of the record: script, stylesheet, typefaces, images, and the record with the hunks it names, opened from disk with no network. Refuses a record `check --repo` reports errors for |
| `walkdown publish <record> --repo <dir> [--unsealed] [--bucket <name>] [--out <file.html>]` | builds the page and puts it on Cloudflare R2 through your own `wrangler login`, at `<repo>/<pr number>.html` in `walkdown-exports--<owner>`, and prints the link. Sealed by default: the record is encrypted, and the page asks for the merged commit's full SHA before it shows anything, so whoever can read the repository can open it and nobody has to be sent a password. `--unsealed` publishes the page `build` writes; `--out` keeps a copy of what was uploaded. Publishing again replaces the page at the same address |
| `walkdown audit <record> --repo <dir> --out <dir>` | builds the page into `<dir>`, opens every claim page by its address in headless Chromium at desk width, and reports layout defects the page draws: a hop label or edge under a step box, a hop drawn through a fainter hop's label, stacked arrowheads, markdown shown as punctuation, an empty table header, a code line that wraps, text cut off with nothing to scroll to. One PNG per figure, and per flow one more under each other lens. Reports and exits 0 on a defect; needs `npx playwright install chromium` once |
| `walkdown reference [--json]` | every field of the record format, generated from the schema. `FORMAT.md` is the same with an annotated example record folder, checked in to skim |
| `walkdown init [<dir>]` | writes the authoring skill into `<dir>` (`.claude/skills/walkdown` by default). Every other command keeps a copy at the default place, in the working directory or a parent, current; none creates one |

Not built yet: `preview`. `STATUS.md` lists
what is left, in order. The format names only what the page draws; anything else is
refused as "not a field here", by name.

A record is a folder named for its central claim, whose `index.md` is that claim. A claim
with no supporting claims is `<id>.md`; one with them is a folder `<id>/` with its own
`index.md`. Each file is a YAML header and a markdown body, and a fence opened with
```` ```yaml <type> ```` is a figure. Every problem `check` finds is named by file and line.

The tool assumes nothing about where anything lives in the repository it describes. Every
path is the caller's to give.

## Running it

```bash
pnpm install
node bin/walkdown.ts reference
node bin/walkdown.ts check fixtures/orkestra-ts-78 --repo <a checkout of orkestra-ts>
node bin/walkdown.ts read fixtures/orkestra-ts-78 --repo <a checkout of orkestra-ts>
pnpm bundle
node bin/walkdown.ts build fixtures/orkestra-ts-78 --repo <a checkout of orkestra-ts> --out 78.html
```

To run it in another repository, put it on your PATH from a checkout, so one copy serves
every repo on the machine, and write the skill into the repository that wants it:

```sh
pnpm install
./scripts/install.sh /opt/homebrew/bin
cd <another repository> && walkdown init
```

That writes a `walkdown` launcher and bundles the page once. The launcher resolves Node
through mise when it isn't already on PATH, so an agent's non-interactive shell can run
it. Re-run the script if you move this repository, and `pnpm bundle` after changing the
page, which the launcher otherwise builds as it was last bundled.

Node runs the TypeScript directly. The one build step in a checkout is `pnpm bundle`,
which bundles the page `walkdown build` inlines into `dist/page/`. `pnpm verify`
runs formatting, types, lint, dead code and the tests, and must pass with zero warnings.
`pnpm guide` rewrites `FORMAT.md` after the schema or `src/reference/example/`
changes; a test fails until it has.

`fixtures/orkestra-ts-78/` is the walkdown of orkestra-ts pull request #78, commit
`291b2ffe`. `fixtures/orkestra-ts-91/` is invented: a flow that forks, joins
and loops, a fan, label steps and nested spans, with no code, built against this repository (`--repo .`). The tests read both.
