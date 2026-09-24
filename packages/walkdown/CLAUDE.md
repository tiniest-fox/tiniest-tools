# CLAUDE.md

`README.md` says what walkdown is and what is built. `DESIGN.md` is the style guide the page
is built against. This file says how to work here.

## Before you finish

**`pnpm verify` must pass with zero warnings.** It is `fmt:check → check → lint → knip →
test`. Nothing is complete until it has been run.

## The code

Node runs `bin/walkdown.ts` and everything under `src/` directly, stripping the types, so
relative imports end in `.ts` and nothing uses syntax Node cannot strip (`tsconfig.json`
says which). `tsconfig.build.json` emits `dist/` for the published package only.

| directory | what it holds | imports |
|---|---|---|
| `src/cli/` | one file per command; the only place that prints | everything below |
| `src/record/` | the schema with its field descriptions, the loader, and the three checks: `unsupported`, `structural`, `coverage` | `git/` |
| `src/git/` | the one pinned `git diff` call, the hunk parser and hunk-id resolution | nothing |
| `src/view/` | the view model (record → screens → rows) and its text rendering | `record/`, `git/` |
| `src/page/` | the page's Tailwind theme, and its React components (the stage and its claims), checked by `tsconfig.page.json` | `view/`, `record/` |
| `src/reference/` | the component reference, generated from the schema | `record/` |
| `src/lib/` | argv, errors, package paths | nothing |
| `templates/skill/` | what `walkdown init` writes | copied as text |
| `fixtures/` | real records the tests read | — |

**A command imports the library, never the reverse.** Lint enforces it.

**Every field of the schema has a description, and the reference is generated from them.**
A test fails when one is missing. Write a description for the agent authoring a record.

**The `git diff` flags in `src/git/hunks.ts` are pinned on purpose.** A hunk id is
`path#n`, so anything that moves a hunk boundary changes every id after it in that file.
Add a flag when git grows a default that moves one; never remove one.

**The view model is the contract between `read` and the renderer.** The crit reads
`read`'s text to test the page, so a level `read` shows has to be a level the page has.
Change the model and both follow; change either alone and the crit tests the wrong thing.

**`DESIGN.md` and `src/page/theme.css` say the same thing.** Change a token, where coral
may appear or a note kind in one, and change the other. A component round that settles a
component adds it to `DESIGN.md`.

**`check` refuses what v1 does not render, by name.** `src/record/unsupported.ts` is the
list. A feature leaves it when the renderer draws it, not before.

## Style

No `as` (narrow instead), no default exports, no `console` outside `src/cli/`. `null` means
"looked, found nothing"; `undefined` means "not asked for". Comments say why, especially
why an obvious simplification is wrong.
