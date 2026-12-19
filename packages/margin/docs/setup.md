# Setting up margin

For an agent installing margin or preparing a machine to run it. How to write a record is
the skill's, which `margin init` writes into the repository; what margin is, at length, is
the README's.

## Why it exists

GitHub shows a pull request file by file, in path order. margin has the author's agent
explain the change by concept, with a reason for each file and notes beside the lines, and
gives the reviewer that explanation to review from, submitting the review back to GitHub.

## What it needs

- **Node 22.18 or newer** and **pnpm**, to install and run a checkout.
- **A clone of a GitHub repository**, with the pull request's branch in that repository
  rather than a fork: the record is pushed beside the pull request in that repository.
- **`gh`, logged in** as the person, which finds the pull request and submits the review.
- **A logged-in `wrangler`**, only for `publish`, which puts a sealed page on Cloudflare R2.

## Installing

From a tiniest-tools checkout, `pnpm install:margin` at its root puts a `margin` launcher
on PATH, so one copy serves every repository on the machine; then `margin init` in each
repository that wants the skill. Installing also bundles the review page; a checkout that
changes the page runs `pnpm bundle` again, or it keeps serving the one last bundled. The
launcher resolves Node through mise when it is not on PATH, and it names the checkout it
was installed from, so moving that checkout means installing again.

## Ways it runs

| command | who | how |
|---|---|---|
| `margin diff`, `check`, `push` | the author's agent, on the pull request's branch | one-shot commands |
| `margin review <pr>` | the reviewer, in a clone | a foreground server that opens a browser; `--no-open` serves without one, and `--json` prints the review and serves nothing |
| `margin publish <pr>` | the author's agent, on purpose, never from CI | one sealed, read-only page on R2, readable without margin |

`review` listens on loopback only, on the same port from one run to the next so drafts kept
in the browser survive, and prints its address. Serving it remotely means a proxy inside the
sandbox forwarding to that address, and `--no-open`, since there is no browser there to
open.
