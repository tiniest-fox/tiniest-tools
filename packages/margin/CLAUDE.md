# CLAUDE.md

The workspace's `CLAUDE.md` holds what is true everywhere — style, docs and notes, git,
working here. This file is what is particular to margin.

`README.md` says what margin is. The skill (`templates/skill/SKILL.md`) is the record's
format and the rules the author's agent works by; it is the format's only description for
an agent, so a change to the format changes the skill with it.

## Before you finish

**`pnpm verify` must pass with zero warnings.** It is `fmt:check → check → lint → knip →
build → test`.

## The code

Node runs `bin/margin.ts` and everything under `src/` directly, stripping the types, so
relative imports end in `.ts`. `tsconfig.build.json` emits `dist/` for the published
package only. `scripts/bundle-page.ts` (`pnpm bundle`, and part of `pnpm build`) bundles the
page's script and stylesheet into `dist/page/`, with the typefaces inlined; `review` serves
them from there, so a checkout runs `pnpm bundle` before its first `review`.

| directory | what it holds | imports |
|---|---|---|
| `src/cli/` | one file per command, and how the author's commands find the pull request, its base and the record folder (`target.ts`); the only place that prints | everything below |
| `src/record/` | the format (`format.ts`: the schemas and the range syntax), what the loader assembles and what the page is sent (`model.ts`, values only, because the page imports it), the loader, a file as the review reads it (`code.ts`), coverage, which lays a record over the code, gathers Other and finds notes or concerns that overlap (`cover.ts`), and which prose uses each glossary term (`glossary.ts`) | the kit |
| `src/ref/` | everything that talks to git or GitHub: the code read out of git with its syntax (`code.ts`), where the author's folder lives, the record's push and fetch on `refs/margin/<n>`, the staleness test, and `gh` | `record/` |
| `src/serve/` | the review `review` builds and the steps it reports while it does (`opening.ts`), the server and its one write, how drafts become one GitHub review (`submit.ts`), and the sealed, read-only page `publish` puts on R2 (`publish.ts`) | `record/`, `ref/` |
| `src/page/` | the reviewer's page: the steps while the review is built, the cover it opens on, the rail of groups with the submit at its foot, one group's tree of files, a piece's code with the agent's notes beside it, the stale report, the drafts kept in browser storage, and the ask control, which copies a question as a prompt for the reviewer's own session and keeps nothing; what it works out without a browser (`pieces.ts`, `drafts.ts`, `prompt.ts`) is plain `.ts` and tested; the same page published is read-only, drawn behind the kit's gate with margin's mark (`mark.ts`) and with no drafts, ask or submit; `config.ts` is margin's `ToolConfig` and `tokens.css` is generated from it (`pnpm tokens`); checked by `tsconfig.page.json` | `record/model.ts`, the kit's `ui/` and `file-tree` |
| `src/lib/` | the package's own paths | the kit |
| `templates/skill/` | what `margin init` writes | copied as text |

**A command imports the library, never the reverse.** Lint enforces it.

**A record names code by path and line ranges at its head, never by hunk.** The staleness
test is stated in lines and their text, and a hunk's number moves when an earlier one
splits. A removed line is `old N`, by its number at the merge base.

**The diff is the merge base's.** GitHub anchors review comments to the three-dot diff, so
every diff here runs from the merge base of the base branch and the head, through the kit's
pinned `git diff` (`@tiniestfox/kit/diff`).

**The server has one write, and it is guarded.** `POST /submit` posts a review as the
person, so it takes only a request carrying the token minted for the run and embedded in the
served page, from no other origin, addressed to the loopback host. Every other route is a
GET. A test holds each refusal.

**The page opens before the review is ready.** `review` listens and opens the browser first,
then builds the review, so the page polls `/progress.json` for the steps and reads
`/review.json` once it is built. A review that cannot be built is shown on the page as well
as in the terminal.

**`check` and the page mark the same prose.** `record/glossary.ts` decides which of the
record's text a term counts in, and `page/terms.tsx` draws the marks; a term `check` calls
unused must be one the page leaves unmarked. A change to what the page marks — a new place
prose is drawn, or a kind of markdown skipped — changes `termsInMarkdown` and `usesOf` with
it, and a test holds the case.

**The design is the PR review round's** (`.atelier/2026-10/pr-review-page/2026-10-22-final/`):
`group-rail-v2.tsx` for the page, and a file beside it for each state picked after it —
stale, loading, failed submit, own PR, posted, the opened gap's fill, the short rail, and the
changed mark against concern amber. The cover was added after that round, on the same
type and palette, and has no study of its own. The ask control is the ask round's
(`.atelier/2026-10/margin-ask/2026-10-22-final/its-own-mark-v2.tsx`), in the kit's measured blue. The tree, its frames, the diff lines and the
compact notes are the kit's (`ui/files`, `ui/diff-lines`, `ui/annotated` with
`guide="bar"`); a colour or face comes from the kit through `config.ts`, and `page.css` reads `--tf-*`. Amber means a
concern and nothing else on the page.
