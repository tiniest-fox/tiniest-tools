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
- **The secrets a `call` step's request file names**, in the environment of `stillroom run`.

## Installing

From a tiniest-tools checkout, `pnpm install:stillroom` at its root puts a `stillroom`
launcher on PATH, so one copy serves every repository on the machine; then `stillroom init`
in each repository that wants the skill. Installing also bundles the page `open` serves; a
checkout that changes the page runs `pnpm bundle` again, or it keeps serving the one last
bundled. The launcher resolves Node through mise when it is not on PATH, and it names the
checkout it was installed from, so moving that checkout means installing again.

## Ways it runs

| command | for | how |
|---|---|---|
| `stillroom run`, `take`, `note`, `check` | the agent keeping the experiment | one-shot commands |
| `stillroom open <experiment>` | a person reading one experiment | a foreground server, on a port that experiment keeps from one open to the next |
| `stillroom open` | a person reading every experiment | one foreground server, with an index of them |

`open` listens on loopback only and prints its address, so serving it remotely means a
proxy inside the sandbox forwarding to that address. The skill has the agent ask the person
to run it rather than leave it running in the background.

## Deploying this page

This page is also a site of its own, meant for a subdomain such as `stillroom.tiniestfox.com`.
`pnpm docs:site` in the package builds it into `docs/dist/`: the page as HTML with no script,
its stylesheet, its faces and its mark. That folder is the whole site, and any static
server can serve it as it is.

`docs/Dockerfile` builds the site and serves it with nginx on port 80. Its context is the
repository root, because the builder is the kit's:

```bash
docker build -f packages/stillroom/docs/Dockerfile -t stillroom-docs .
docker run --rm -p 8080:80 stillroom-docs   # the page at http://localhost:8080
```

In Dokploy, an application deploys it straight from this repository: build type
**Dockerfile**, Dockerfile path `packages/stillroom/docs/Dockerfile`, build context `.`, and a
domain on container port 80. The root's `.dockerignore` keeps dependencies and the
local-only folders out of the context. A link on the page to another file of the
repository goes to that file on GitHub's `main`.
