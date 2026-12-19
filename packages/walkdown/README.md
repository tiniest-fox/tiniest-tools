# walkdown

Walk a change from its headline down to the hunks it touched, or a snapshot of some code
down to the lines it is about. An agent writes a record of the change, a folder of markdown files with one claim in each; `walkdown` checks it, reads it back as text page by page, and
builds one self-contained page a person walks through. A record is a tree of claims: each
says something, shows it with markdown and figures, names the code behind it, and opens
onto the claims that support it. A flow follows a value through some of those claims, and
is drawn as a numbered rail, as a map beside the steps when it forks, joins or loops, or
as a fan when one value reaches many readers. A guide lays the whole change out on the top
page as numbered concepts, each with its claims and its files, and shows no code until a
reader opens one.
A claim can carry a kind — a tradeoff, something left open, a risk, a breaking change or
a measurement — and a claim small enough to read at a glance shows itself in place. The artifact is called a walkdown; `GLOSSARY.md` has the rest of the words.

A record walks one diff, `base..head`: one commit, a pull request, several in a row, or a
branch before its pull request exists. A snapshot names one commit and no `base`, and
describes the code there. Pull requests are optional links in the header.

Code is never pasted into a record. The record names hunks by an id the tool assigns to the
diff, or code outside it by a source reference, `path:from-to` or a whole file at `head`,
and the tool takes the code from git.

## What is built

| command | what it does |
|---|---|
| `walkdown hunks <base>..<head> --repo <dir>` | the diff's hunks, each with the id a record names; one commit alone is diffed against its first parent |
| `walkdown check <record> [--repo <dir>]` | validates the record and its flows; with a repository, resolves every hunk id and source reference and warns about hunks nothing names and changed files a guide leaves out |
| `walkdown read <record> [--repo <dir>]` | the record as text: the outline, the top page, then each page under it, with each flow's steps in reading order and a guide's claims and files opened, then the glossary and the changed files |
| `walkdown build <record> --repo <dir> --out <file.html>` | one self-contained page of the record: script, stylesheet, typefaces, images, and the record with the hunks it names, opened from disk with no network. Refuses a record `check --repo` reports errors for |
| `walkdown serve [<record> \| <folder>] [--repo <dir>] [--port <n>]` | serves the page `build` would write on 127.0.0.1 and draws it again on every save to the record. While the record fails `check`, the last good page stays drawn with `check`'s diagnostics in a strip under it. Given a folder that is not a record, it serves an index of every record beneath it, grouped by date folder, each live under its path and listed as failing while it fails `check`; a record added while it runs is listed on the next reload. Given nothing, it serves the repository's `.walkdowns/`. `--repo` defaults to the repository it is run in, and one repository serves every record in an index. Runs until stopped, prints its address and opens nothing; it writes no file. A new commit shows once the record's `head` names it |
| `walkdown publish <record> --repo <dir> [--unsealed] [--bucket <name>] [--out <file.html>]` | builds the page and puts it on Cloudflare R2 through your own `wrangler login`, at `<repo>/<slug>.html` in `walkdown-exports--<owner>`, and prints the link. Sealed by default: the record is encrypted, and the page asks for the full SHA of the record's `head` before it shows anything, so whoever can read the repository can open it and nobody has to be sent a password. `--unsealed` publishes the page `build` writes; `--out` keeps a copy of what was uploaded. Publishing again replaces the page at the same address |
| `walkdown audit <record> --repo <dir> --out <dir>` | builds the page into `<dir>`, opens every claim page by its address in headless Chromium at desk width, and each claim and file a guide opens in place, and reports layout defects the page draws: a hop label or edge under a step box, a hop drawn through a fainter hop's label, stacked arrowheads, markdown shown as punctuation, an empty table header, a code line that wraps, text cut off with nothing to scroll to. One PNG per figure, and per flow one more under each other lens. Reports and exits 0 on a defect; needs a Chromium-family browser: Playwright's own (`npx playwright install chromium`), else an installed Chrome or Edge, or the one `TINIESTFOX_BROWSER` names |
| `walkdown reference [--json]` | every field of the record format, generated from the schema. `FORMAT.md` is the same with an annotated example record folder, checked in to skim |
| `walkdown init [<dir>]` | writes the authoring skill into `<dir>` (`.claude/skills/walkdown` by default), and the kit's `pseudo` skill, the notation a sketch is written in, beside it. Every other command keeps a copy at the default place, in the working directory or a parent, current; none creates one |

`STATUS.md` lists
what is left, in order. The format names only what the page draws; anything else is
refused as "not a field here", by name.

A record is a folder named for its central claim, whose `index.md` is that claim. A claim
with no supporting claims is `<id>.md`; one with them is a folder `<id>/` with its own
`index.md`. Each file is a YAML header and a markdown body, and a fence opened with
```` ```yaml <type> ```` is a figure. Every problem `check` finds is named by file and line.

The tool assumes nothing about where anything lives in the repository it describes. Every
path is the caller's to give.

## Running it

`docs/setup.md` says what walkdown needs before it runs and the ways it runs, for an
agent setting it up.

```bash
pnpm install
node bin/walkdown.ts reference
node bin/walkdown.ts check <a record> --repo <a checkout that has its commits>
node bin/walkdown.ts read <a record> --repo <a checkout that has its commits>
pnpm bundle
node bin/walkdown.ts build <a record> --repo <a checkout that has its commits> --out page.html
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
`pnpm guide` rewrites `FORMAT.md` after the schema, `src/reference/example/` or
`fixtures/guide/` changes; a test fails until it has.

`fixtures/orkestra-ts-78/` is the walkdown of a real Orkestra pull request, #78 at commit
`291b2ffe`. It comes from [Orkestra](https://github.com/tiniest-fox/orkestra)'s private
history before it was published, so its commits are not in the public repository, and
`check` and `build` need a checkout that has them. `fixtures/orkestra-ts-91/` is invented: a flow that forks, joins
and loops, a fan, label steps and nested spans, with no code, built against this repository (`--repo .`). The tests read both.
