# Setting up stillroom

For an agent installing stillroom or preparing a machine to run it. How to keep an
experiment in it is the skill's, which `stillroom init` writes into the repository; what
stillroom is, at length, is the README's.

## Why it exists

An agent's data experiment scatters its results: CSVs versioned by filename, a notebook,
output pasted into chat. stillroom keeps an experiment in one folder,
`.experiments/<name>/`, runs its code with a record of what produced each output, and serves
a read-only page over it for the person following the work.

## What it needs

- **Node 22.18 or newer** and **pnpm**, to install and run a checkout.
- **Whatever the experiment's own steps run.** A step is a shell command run from the
  repository root, so the interpreter and packages it calls are the repository's to
  provide, not stillroom's.
- **What an archive needs**, only where the repository names one: a git remote called `origin`
  unless the archive is `local`. One on a remote needs git 2.29 or newer and a git login that
  works without being asked for. One in a Cloudflare bucket needs a logged-in `wrangler`, whose
  login can read and write the bucket, or create it the first time.
- **The secrets a `call` step's request file names**, in the environment of `stillroom run`.

## Installing

From a tiniest-tools checkout, `pnpm install:stillroom` at its root puts a `stillroom`
launcher on PATH, so one copy serves every repository on the machine; then `stillroom init`
in each repository that wants the skill. Installing also bundles the page `open` serves; a
checkout that changes the page runs `pnpm bundle` again, or it keeps serving the one last
bundled. The launcher resolves Node through mise when it is not on PATH, and it names the
checkout it was installed from, so moving that checkout means installing again.

`init` names no archive, so an experiment lasts only as long as its checkout. Where experiments
should be kept, and so who can read them, is the person's choice: put the places the README
describes to them, write their answer in `.experiments/stillroom.config.json` as the skill's
Archiving section shows, and commit it. Each experiment then waits for a person to agree before it
goes to a remote or a bucket.

## Ways it runs

| command | for | how |
|---|---|---|
| `stillroom run`, `take`, `note`, `check`, `archive`, `history`, `restore` | the agent keeping the experiment | one-shot commands |
| `stillroom open <experiment>` | a person reading one experiment | a foreground server, on a port that experiment keeps from one open to the next |
| `stillroom open` | a person reading every experiment | one foreground server, with an index of them |

`open` listens on loopback only and prints its address, so serving it remotely means a
proxy inside the sandbox forwarding to that address. The skill has the agent ask the person
to run it rather than leave it running in the background.
