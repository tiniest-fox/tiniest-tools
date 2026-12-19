# Setting up walkdown

For an agent installing walkdown or preparing a machine to run it. How to write a record is
the skill's, which `walkdown init` writes into the repository; what walkdown is, at length,
is the README's.

## Why it exists

A diff read file by file does not say what a change is for. walkdown has an agent write a
record of a change, or of a snapshot of some code, as a tree of claims from its headline
down to the lines it is about, checks that record against the repository, and draws it as
one page a person walks through. Code is never pasted into a record; walkdown takes it
from git.

## What it needs

- **Node 22.18 or newer** and **pnpm**, to install and run a checkout.
- **A checkout that holds the record's commits**, passed as `--repo`, for every command
  that resolves code.
- **A Chromium-family browser** for `audit` alone: Playwright's own
  (`npx playwright install chromium`), else an installed Chrome or Edge, or the one
  `TINIESTFOX_BROWSER` names.
- **A logged-in `wrangler`**, only for `publish`, which puts the page on Cloudflare R2.

## Installing

From a tiniest-tools checkout, `pnpm install:walkdown` at its root puts a `walkdown`
launcher on PATH, so one copy serves every repository on the machine; then `walkdown init`
in each repository that wants the skill. Installing also bundles the page that `build`
inlines; a checkout that changes the page runs `pnpm bundle` again, or it keeps drawing the
one last bundled. The launcher resolves Node through mise when it is not on PATH, and it
names the checkout it was installed from, so moving that checkout means installing again.

## Ways it runs

| command | for | what it needs |
|---|---|---|
| `walkdown check`, `read` | an agent writing a record | nothing beyond the checkout |
| `walkdown serve` | a person reading records while they are written, drawn again on every save | a long-running process |
| `walkdown build` | one self-contained HTML file, opened from disk with no network | nothing beyond the checkout |
| `walkdown publish` | a link anyone with access to the repository can open, sealed under the record's head | `wrangler` |

`serve` listens on loopback only and prints its address, so serving it remotely means a
proxy inside the sandbox forwarding to that address. Given no record, it serves an index of
the repository's `.walkdowns/`.
