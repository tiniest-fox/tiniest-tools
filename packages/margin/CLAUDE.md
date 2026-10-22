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
package only.

| directory | what it holds | imports |
|---|---|---|
| `src/cli/` | one file per command, and how the author's commands find the pull request, its base and the record folder (`target.ts`); the only place that prints | everything below |
| `src/record/` | the format (`format.ts`: the schemas and the range syntax), what the loader assembles and what the page is sent (`model.ts`, values only, because the page imports it), the loader, a file as the review reads it (`code.ts`), and coverage, which lays a record over the code and gathers Other (`cover.ts`) | the kit |
| `src/ref/` | everything that talks to git or GitHub: the code read out of git with its syntax (`code.ts`), where the author's folder lives, the record's push and fetch on `refs/margin/<n>`, the staleness test, and `gh` | `record/` |
| `src/serve/` | the review `review` builds, the server and its one write, and how drafts become one GitHub review (`submit.ts`) | `record/`, `ref/` |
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

**The reviewer's page is not built yet.** `review` serves a shell carrying the token, and
`/review.json`; the page will come from `dist/page/` once it exists.
