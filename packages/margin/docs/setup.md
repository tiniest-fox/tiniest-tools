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

## Deploying this page

This page is also a site of its own, meant for a subdomain such as `margin.tiniestfox.com`.
`pnpm docs:site` in the package builds it into `docs/dist/`: the page as HTML with no script,
its stylesheet, its faces and its mark. That folder is the whole site, and any static
server can serve it as it is.

`docs/Dockerfile` builds the site and serves it with nginx on port 80. Its context is the
repository root, because the builder is the kit's:

```bash
docker build -f packages/margin/docs/Dockerfile -t margin-docs .
docker run --rm -p 8080:80 margin-docs   # the page at http://localhost:8080
```

In Dokploy, an application deploys it straight from this repository: build type
**Dockerfile**, Dockerfile path `packages/margin/docs/Dockerfile`, build context `.`, and a
domain on container port 80. The root's `.dockerignore` keeps dependencies and the
local-only folders out of the context. A link on the page to another file of the
repository goes to that file on GitHub's `main`.
