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
- **A logged-in `wrangler`**, only to publish an export or a shot to Cloudflare R2, or to keep
  an archive in a private bucket there, whose Cloudflare account each person must be in.
- **What an archive needs**, only where the repository names one: the system's `tar`, and a git
  remote called `origin` unless the archive is `local`. One on git refs needs git 2.29 or newer,
  and one on a remote needs a git login that works without being asked for.

## Installing

Two ways, and a repository picks one:

- **As a dev dependency of the repository**, so the version is pinned in its lockfile:
  `pnpm add -D @tiniestfox/atelier`, then `pnpm exec atelier init`.
- **On PATH from a tiniest-tools checkout**, so one copy serves every repository on the
  machine: `pnpm install:atelier` at the checkout's root, then `atelier init` in each
  repository that wants it.

`init` sets up `.atelier/` and writes the skill into `.claude/skills/`; nothing is written
globally. In a new repository it keeps everything in `.atelier/` out of git but
`atelier.config.json`; one already set up keeps the rule it has.

`init` names no archive, so studies git ignores last only as long as their checkout. Where they
should be kept, and so who can read them, is the person's choice: put the three places in the
README's Archiving section to them, and write their answer in `atelier.config.json`. Pushing to
a git remote also needs `atelier archive --confirm`, run only when they have said to, and the
config committed after it.

The launcher resolves Node through mise when it is not on PATH, so an agent's
non-interactive shell can run it, and it names the checkout it was installed from, so
moving that checkout means installing again.

## Ways it runs

| command | where | what it trades |
|---|---|---|
| `atelier dev` | the gallery on the same machine as the browser | every edit live, and plenty of requests, each a round trip behind a proxy |
| `atelier dev --built` | a gallery reached through a slow proxy, such as a remote sandbox | recent studies built ahead, older ones when opened, and each rebuilt once edits settle, so an edit shows a moment later rather than at once |
| `atelier export` | a reader with no checkout and no server | one HTML file, opened anywhere; with `--r2`, published to a link |

`dev` serves on loopback only, on a port derived from the checkout and moved to the next
free one when taken, so read the address it prints. Serving it remotely means a proxy
inside the sandbox forwarding to that address. It blocks, so an agent runs it in the
background, and running it again where one already serves prints that one's address.
