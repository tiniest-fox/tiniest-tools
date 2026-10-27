# CLAUDE.md

The workspace's `CLAUDE.md` holds what is true everywhere — style, docs and notes, git,
working here. This file is what is particular to longhand.

`README.md` says what longhand is.

## Before you finish

**`pnpm verify` must pass with zero warnings.** It is `fmt:check → check → lint → knip →
build → test`. `build` compiles `dist/`, vendors the kit into it, and bundles `dist/view.css`
and the browser's page into `dist/page/`; a test installs that `dist/` into a scratch host
with no kit and draws from it, so the tests need the build first.

## The code

| directory | what it holds | imports |
|---|---|---|
| `src/read/` | the reader: the document model (`model.ts`, values only, because the view imports it), the reading rule every convention language shares (`convention.ts`), TypeScript through oxc-parser, CSS through postcss, a file's dispatch by name with markdown and plain code (`file.ts`), a change between two texts (`diff.ts`) with its prose cut into chunks (`chunks.ts`), and the convention's warnings (`check.ts`) | the kit's `ui/highlight`, `ui/fence-syntax`, `json` |
| `src/view/` | the components a host draws with: a document (`document.tsx`), a change (`diff.tsx`), a code block with its margin (`code.tsx`, laid out by `layout.ts`), markdown (`markdown.tsx`); `config.ts` is longhand's `ToolConfig`, `tokens.css` is generated from it (`pnpm tokens`), and `style.css` is what `pnpm bundle` makes into `dist/view.css` | `read/model.ts` only, and the kit's `ui/` |
| `src/serve/` | the browser's server: the checkout's files, base and texts read fresh per request (`checkout.ts`), the routes and the watcher that sends each settled burst of saves (`server.ts`), and the shapes on the wire (`wire.ts`, values only, because the page imports it) | the reader, the kit's `diff`, `git`, `live` |
| `src/page/` | the browser, bundled by `pnpm bundle`: the shell the study chose (`.atelier/2026-10/longhand-shell/2026-10-23-final/`) around `DocView` and `DiffView`, with the top bar, the jump box, the drawer's tree and the Kind Index outline | the view, `read/model.ts`, `serve/wire.ts` |
| `src/cli/`, `bin/` | the commands: `serve`, `check` (warnings only, always exits zero) and `init` (the skill) | everything above |
| `templates/skill/` | the skill that teaches agents the comment convention | — |
| `fixtures/` | files the tests read, kept outside `test/` so the formatter and checker leave a file that is broken on purpose as it is | — |

**The reader runs on a server, the view in a page.** oxc-parser is a native binding and shiki
carries its grammars, so the view takes the finished model and never parses. Lint holds the
view to `read/model.ts`, and the page to that, `serve/wire.ts` and the view. The view and the
page each hold a `tsconfig.json` naming the browser's checker, because the type-aware linter
takes the nearest one to each file.

**The design is the document-view round's** (`.atelier/2026-10/doc-view/2026-10-22-final/`):
the document is `convention-code-v4.tsx`, the change `diff-v4.tsx`, each knob at its saved
value. The view measures its bleed against its own width, not the window's, so a host may put
it in a column. A colour or face comes from the kit through `config.ts`; `view.css` reads
`--tf-*` and writes none out.

**The reading rule is the person's**, settled across the round and the scope after it: only
top-level declarations are sections; a `const` or `let` holding anything but a function or
class joins a block of constants with its doc beside it; an uncommented CSS rule runs
together with the rules around it; a change to a constant is a code diff under its region; a
section whose code changed and prose did not carries no mark. `convention.ts` says the rule
once, at its top.
