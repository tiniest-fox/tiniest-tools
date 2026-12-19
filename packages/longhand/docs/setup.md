# Setting up longhand

For an agent installing longhand or preparing a machine to run it. The comment convention is
the skill's, which `longhand init` writes into the repository; what longhand is, at length,
is the README's.

## Why it exists

Comments written as markdown can be read as the document they already are. longhand shows a
checkout that way — a file's title, its regions, a section for each declaration and margin
notes beside the code — and a change the same way, so code that explains itself can be read
rather than scrolled. It only reads: it edits no file.

## What it needs

- **Node 22.18 or newer** and **pnpm**, to install and run a checkout.
- **A git checkout** to read. A change is read against the merge base with `main`, or the
  ref `--base` names.

## Installing

From a tiniest-tools checkout, `pnpm install:longhand` at its root puts a `longhand`
launcher on PATH, so one copy serves every repository on the machine; then `longhand init`
in each repository that wants the skill. Installing also bundles the browser's page; a
checkout that changes the page runs `pnpm bundle` again, or it keeps serving the one last
bundled. The launcher resolves Node through mise when it is not on PATH, and it names the
checkout it was installed from, so moving that checkout means installing again.

## Ways it runs

| command | for | how |
|---|---|---|
| `longhand check` | an agent that has written comments | one-shot; warnings only, never a failure |
| `longhand serve` | a person reading a checkout | a foreground server, redrawing the open file as it is saved |
| `longhand/read`, `longhand/view` | another tool's server and page | imported as a library |

`serve` listens on loopback only and prints its address, so serving it remotely means a
proxy inside the sandbox forwarding to that address.
