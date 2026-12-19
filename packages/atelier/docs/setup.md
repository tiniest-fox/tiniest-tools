# Setting up atelier

For an agent installing atelier or preparing a machine to run it. How to design with it is
the skill's, which `atelier init` writes into the repository; what it is, at length, is the
README's.

## Why it exists

An agent comparing screen designs needs somewhere to show them that it does not have to
build each time. atelier is that place: the agent writes designs as React files under
`.atelier/`, a person views them in a gallery and tweaks them from a live panel, and the
state they choose is saved as JSON. The agent spends its effort on the designs, never on
the viewer.

## What it needs

- **Node 22.18 or newer**, which runs the TypeScript directly, and **pnpm** to install a
  checkout.
- **A Chromium-family browser** for `check`, `read` and `shot`, which render headlessly:
  Playwright's own (`npx playwright install chromium`), else an installed Chrome or Edge,
  or the one `TINIESTFOX_BROWSER` names. `dev` serves without one.
- **A logged-in `wrangler`**, only to publish an export or a shot to Cloudflare R2.

## Installing

Two ways, and a repository picks one:

- **As a dev dependency of the repository**, so the version is pinned in its lockfile:
  `pnpm add -D @tiniestfox/atelier`, then `pnpm exec atelier init`.
- **On PATH from a tiniest-tools checkout**, so one copy serves every repository on the
  machine: `pnpm install:atelier` at the checkout's root, then `atelier init` in each
  repository that wants it.

`init` sets up `.atelier/` and writes the skill into `.claude/skills/`; nothing is written
globally. The launcher resolves Node through mise when it is not on PATH, so an agent's
non-interactive shell can run it, and it names the checkout it was installed from, so
moving that checkout means installing again.

## Ways it runs

| command | where | what it trades |
|---|---|---|
| `atelier dev` | the gallery on the same machine as the browser | every edit live, and plenty of requests, each a round trip behind a proxy |
| `atelier dev --built` | a gallery reached through a slow proxy, such as a remote sandbox | each round built ahead and rebuilt once edits settle, so an edit shows a moment later rather than at once |
| `atelier export` | a reader with no checkout and no server | one HTML file, opened anywhere; with `--r2`, published to a link |

`dev` serves on loopback only, on a port derived from the checkout and moved to the next
free one when taken, so read the address it prints. Serving it remotely means a proxy
inside the sandbox forwarding to that address. It blocks, so an agent runs it in the
background, and running it again where one already serves prints that one's address.

## Deploying this page

This page is also a site of its own, meant for a subdomain such as `atelier.tiniestfox.com`.
`pnpm docs:site` in the package builds it into `docs/dist/`: the page as HTML with no script,
its stylesheet, its faces and its mark. That folder is the whole site, and any static
server can serve it as it is.

`docs/Dockerfile` builds the site and serves it with nginx on port 80. Its context is the
repository root, because the builder is the kit's:

```bash
docker build -f packages/atelier/docs/Dockerfile -t atelier-docs .
docker run --rm -p 8080:80 atelier-docs   # the page at http://localhost:8080
```

In Dokploy, an application deploys it straight from this repository: build type
**Dockerfile**, Dockerfile path `packages/atelier/docs/Dockerfile`, build context `.`, and a
domain on container port 80. The root's `.dockerignore` keeps dependencies and the
local-only folders out of the context. A link on the page to another file of the
repository goes to that file on GitHub's `main`.
