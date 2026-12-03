# CLAUDE.md

The workspace's `CLAUDE.md` holds what is true everywhere — style, docs and notes, git,
working here. This file is what is particular to walkdown.

`README.md` says what walkdown is and what is built. `DESIGN.md` is the style guide the page
is built against. `GLOSSARY.md` fixes the words: the schema, `read`, the view model and the
page all use them. This file says how to work here.

## Before you finish

**`pnpm verify` must pass with zero warnings.** It is `fmt:check → check → lint → knip →
bundle → test`. `bundle` writes the page's script and stylesheet into `dist/page/`, which
the `build` tests inline. Nothing is complete until it has been run.

## The code

Node runs `bin/walkdown.ts` and everything under `src/` directly, stripping the types, so
relative imports end in `.ts` and nothing uses syntax Node cannot strip (`tsconfig.json`
says which). `tsconfig.build.json` emits `dist/` for the published package only.
`scripts/bundle-page.ts` (`pnpm bundle`, and part of `pnpm build`) bundles the page's
script and stylesheet into `dist/page/`, with the typefaces inlined, and beside them
`audit.js`, the probe `walkdown audit` injects. `walkdown build` and `audit` read them from
there, so a checkout runs `pnpm bundle` before its first `build`.

| directory | what it holds | imports |
|---|---|---|
| `src/cli/` | one file per command; the only place that prints | everything below |
| `src/record/` | the schema with its field descriptions (the headers an author writes, and the tree they assemble into), the loader that reads a record folder with the source map that gives each problem a file and a line, the two checks (`structural`, `coverage`), what `check` holds a guide to (`guide.ts`), a flow's graph (`flow.ts`: the record's flow handed to the kit's flow graph, and what a payload's stages take from it), the glossary's prose (`glossary.ts`: where the record's prose uses its terms, through the kit's matcher), and the payload a built page embeds. What the page needs as a value lives in `vocabulary.ts`, not the schema, so zod stays out of the page | `git/` |
| `src/git/` | a record's code: `base..head`'s hunks and each source reference's file at `head`, read through the kit's pinned `git diff` and hunk parser (`@tiniestfox/kit/diff`, `@tiniestfox/kit/hunk`), and hunk-id resolution | the kit |
| `src/view/` | the view model (record → pages → rows, with each flow's reading order), its text rendering, and what `whitespace: shown` draws (`whitespace.ts`: glyphs, byte counts, the character diff) | `record/`, `git/` |
| `src/page/` | the page's Tailwind theme, mapped onto the kit's `--tf-*` tokens, which `config.ts` sets and `tokens.css` holds, generated (`pnpm tokens`), its React components (the claim page, its rows, figures and flows, term marks and cards (`terms.tsx`), the glossary and files pages (`auto.tsx`), the guide and the frames its rows open (`guide.tsx`, on the kit's file tree, frames and diff lines)), the map's geometry (`map.ts`: what a station holds and how big that makes it, laid out by the kit's flow base, which also draws the wires), `live.tsx`, which draws a page again as `serve` rebuilds it, with the check strip (`check.tsx`), the index `serve` draws over a folder of records (`records.tsx`), and `main.tsx`, the entry a built page runs; checked by `tsconfig.page.json` | `view/`, `record/` |
| `src/html/` | a built page: the bundled assets, the hunks a record names, its sketches and the code fences in its prose, with their syntax colour (`syntax.ts`, through the kit's shiki highlighter, run at build so the page ships no grammar), its images as data URLs, and the HTML with its JSON payload | `record/`, `git/`, `lib/` |
| `src/serve/` | `walkdown serve`: the local server over a record folder, what each settled burst of writes rebuilds and the events that carry it to the open page (`live.ts`, on the kit's watcher and channel, `@tiniestfox/kit/live`), and the index over a folder of records, each served live under its path (`index.ts`). What a rebuild is comes in as an argument, `build`'s own preparation | `html/`, `record/` |
| `src/reference/` | the component reference, generated from the schema, and `FORMAT.md` (`pnpm guide`): the same fields under two annotated example record folders (`src/reference/example/`, then `fixtures/guide/`) | `record/` |
| `src/audit/` | `walkdown audit`: Playwright loaded on demand (`launch.ts`), the walk that opens every claim page of a built page by its address and shoots each figure (`audit.ts`), and the probe that measures defects inside the page (`probe.ts`, bundled, checked by `tsconfig.page.json`; never shipped in a built page) | `html/`, `view/`, `lib/` |
| `src/lib/` | the package's own paths. Argv, errors, the command line, the skill install and the browser launch are `@tiniestfox/kit`'s | the kit |
| `templates/skill/` | what `walkdown init` writes | copied as text |
| `fixtures/` | records the tests read: #78, one invented to show a branching flow, one invented to show a gallery, a snapshot of walkdown's first commit to show an atlas, and a change to stillroom and a snapshot of it to show a guide (`guide`, which `FORMAT.md` also shows as its second example, so `pnpm guide` follows a change to it, and `guide-snapshot`). Their commits are the fixture repository's: `repo/` holds one folder per commit, each its whole tree, and `scripts/fixture-repo.ts` commits them in order with a fixed author and date, so the SHAs the records name are the same on every machine and survive any rewrite of this repository's history. The tests build it once per file, and Orkestra's walkdown process serves the fixtures against it, so only #78, whose commits are in another repository, lists as failing. Change a folder under `repo/` and `FIXTURE_COMMITS` with it | — |

**A command imports the library, never the reverse.** Lint enforces it.

**Every field of the schema has a description, and the reference is generated from them.**
A test fails when one is missing. Write a description for the agent authoring a record.

**The `git diff` flags in the kit's `src/diff.ts` are pinned on purpose.** A hunk id is
`path#n`, so anything that moves a hunk boundary changes every id after it in that file,
and margin anchors review comments to the same diff. Add a flag when git grows a default
that moves one; never remove one.

**The view model is the contract between `read` and the renderer.** The crit reads
`read`'s text to test the page, so a level `read` shows has to be a level the page has.
Change the model and both follow; change either alone and the crit tests the wrong thing.
A guide's claims and files open in place and have no page, so `read` prints each opened
under its own row: what a frame draws is something `read` shows too.

**`DESIGN.md` and `src/page/theme.css` say the same thing.** A colour or a face comes from
the kit through `config.ts`, never a value written in `theme.css`; change the config and
run `pnpm tokens`, and a test fails until you do. Change a token, where coral
may appear or a claim kind in one, and change the other. A component round that settles a
component adds it to `DESIGN.md`.

**The schema names only what the page draws.** A field the page does not draw is not in
the schema, so `check` names it "not a field here". A feature enters the format when the
renderer draws it, not before.

