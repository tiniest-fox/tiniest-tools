# atelier

A design harness you install once and use from any repo. An agent writes screen
designs; you view them in a gallery, tweak them in a live side panel, and save the
state you like as JSON.

The point is that nobody rebuilds the viewer. The agent spends its tokens on the
design; the harness handles display, controls, saving, and screenshots.

```
atelier new checkout-flow --names "Quiet Ledger,Split Rail"   # named design files
atelier dev                            # gallery + control panel; port pinned to this checkout
atelier shot checkout-flow             # headless PNGs, for the agent to review
```

## Install

`docs/setup.md` is the short version, for an agent setting atelier up, with the ways it
runs side by side.

As a dependency of the repo you want to design against — which is how a team gets it,
since the version is pinned in the lockfile and nobody sets anything up by hand:

```sh
pnpm add -D @tiniestfox/atelier
pnpm exec atelier init
```

Or onto your PATH from a checkout, so one copy serves every repo on the machine:

```sh
pnpm install
./scripts/install.sh /opt/homebrew/bin
```

That writes an `atelier` launcher and nothing else. There is no global copy of the
skill — `atelier init` writes it into each repo that asks for it, and the kit's
`scripts/launcher.sh`, which every tool's install script shares, says why. The launcher
resolves Node through mise when it isn't already on PATH, so it works from
non-interactive shells — which is how an agent invokes it. Re-run it if you move this
repo.

Needs **Node 22.18 or newer**. Developing atelier needs no build step: the source is
TypeScript, Node strips the types and executes what is left, and `node bin/atelier.ts`
runs straight from a checkout. The *published* package is compiled, because Node
refuses to strip types under `node_modules`: `pnpm build` runs `tsconfig.build.json`,
then `kit-vendor`, which compiles the shared kit into `dist/kit/` so the package carries
it. The workspace root's `mise.toml` pins the Node and pnpm this is developed against.

## What it puts in a host repo

```
orkestra/
  .gitignore                          + .atelier/, all but its config file
  .claude/skills/atelier/             the agent's instructions
    SKILL.md                          the entry point — what every round needs
    references/*.md                   read under a condition, not front to back
  .atelier/                           ignored — all exploration lives here
    atelier.config.json               yours, optional, and the one file here to commit
    atelier.ts                        the control manifest's types (generated)
    CLAUDE.md                         what this directory is (generated)
    proof/                            looks at components that already exist
      user-card.tsx                   throwaway — deleted when done
    2026-07/
      checkout-flow/
        inspiration/                  the study's references, shared by its rounds
        2026-07-31-v1/                a round: everything a pass produced
          quiet-ledger.tsx  ...       the designs
          shared.tsx                  fixtures the round has in common
          saved/    quiet-ledger.json  .png    what you chose
          .shots/                     agent's review screenshots — ignored
        2026-08-02-v2/                the next pass; v1 stays as it was
```

Studies stay out of git: exploration is heavy, and most of it is directions that lost.
They are still the argument for why a screen ended up the way it did, so one worth keeping
goes to [the archive](#archiving). **Without an archive a study exists only on the disk it
was made on**, and removing that checkout or worktree removes it.

That is the default for a repository `init` sets up from new. One that was already set up
keeps the rule it has, and `init` never edits it. To commit studies, take the `.atelier/*`
line out of `.gitignore`: the lines under it still keep out what is not the argument — the
screenshots, the exports, the dev server's cache, the proofs, and the examples this package
seeds — and `.gitattributes` then gains a line that collapses the studies in GitHub's diffs.

`atelier prune` reports what any of it is costing and is the only thing that deletes it;
nothing sweeps on a schedule. It refuses a study, round or design whose contents are in
neither git nor the archive, and an archive it cannot reach counts as not having them.
`--force` deletes it anyway.

Nothing else. No node_modules, no config files, no build step — Vite, React, Tailwind
and the viewer all stay in this package.

## The design format

Three exports — `meta` says what the design *is*, `controls` says what can be tweaked,
and the component renders it:

```tsx
import { defineControls, defineMeta, type Props } from 'atelier'

export const meta = defineMeta({
  name: 'Quiet Ledger',
  claim: 'One column, receipt-like',
  why: 'Totals are the only thing anyone checks twice. Costs you side-by-side comparison.',
})

export const controls = defineControls({
  // The subject's own knobs.
  pad: { type: 'enum', options: { sm: 'p-3', md: 'p-5', lg: 'p-8' }, default: 'md' },
  measure: { type: 'range', min: 480, max: 1200, step: 20, unit: 'px', default: 880 },

  // A scope: a part of the design that needs its own answers.
  heading: {
    size: { type: 'range', min: 24, max: 64, step: 1, unit: 'px', default: 38 },
    color: { type: 'color', default: '#18181b' },
  },
})

export default function Design({ pad, measure, heading }: Props<typeof controls>) {
  return (
    <div className={pad} style={{ maxWidth: `${measure}px` }}>
      <h1 style={{ fontSize: `${heading.size}px`, color: heading.color }} data-atelier="heading">…</h1>
    </div>
  )
}
```

Values reach the component **as props and nothing else** — no CSS variables, no second
channel. The manifest is one level deep: its root is the thing being designed, and a
nested object is a *scope*, a named part of it that must also appear in the markup as
`data-atelier="<name>"`. That attribute is what ties a panel section to the thing on
screen it controls, and it is checked in both directions.

Control types: `range`, `color`, `enum`, `toggle` and `text`. All accept `label` and
`hint`; panel order follows declaration order.

Options are maps — `{ sm: 'text-sm', lg: 'text-lg' }`. The name is what the panel shows
and what the saved JSON records; the value is what the component receives. Whether a
knob has options is the whole difference between designing in an open space and picking
from a system that has already decided. `unit` is display-only: the panel's suffix, not
something appended to the value.

## Page or widget

A design says which it is, and the harness stops guessing:

```tsx
export const meta = defineMeta({
  name: 'Gauge',
  frame: { width: 260, ground: '#ffffff' },   // absent means a page
})
```

A **page** takes its width from the chrome: viewport presets, zoom and fit, and no caption,
because it fills its frame. A **widget** takes its width from the design, so it is drawn at
1:1 everywhere instead of as a speck in a scaled-down page, `atelier shot` photographs the
widget rather than the page around it, and it gets paper, a ground and a caption. A whole
screen is a page; a part is a widget, at whatever width you want to look at it — declaring
one is a choice about the exhibit, not a measurement, since plenty of real UI is fluid and
nothing here measures. Declare the ground only if the design has an opinion; a control
whose argument is pale text on white is a different control on grey, and that is not the
harness's call.

A design can produce **several specimens** rather than one, each independently framed:

```tsx
export const specimens = defineSpecimens(controls, {
  rest:  { claim: 'Nothing happening', render: (v) => <Field v={v} /> },
  off:   { claim: 'Unavailable', frame: { ground: '#e9e9e6' }, scopes: ['off'],
           render: (v) => <Field v={v} off /> },
})
```

Each gets its own frame, its own ground and its own page of paper, laid out by the chrome —
so the hierarchy is study → round → design → **specimen**, and a specimen is the unit the
chrome frames. A design with no `specimens` produces exactly one: itself.

This is also how a **comparison** is written. Knob values are stored per design, so two
designs cannot be held at the same settings, and a comparison under different settings is
not a comparison; one design is one manifest and one saved file, so its specimens are fair
by construction. `scopes` names the knobs belonging to one candidate, and the `json` action
on that specimen's caption copies its handoff alone — the globals, plus what nobody claims,
plus its own.

## Viewing

- **Gallery** — every design in a round side by side, each under its name and the claim it
  makes. Click to focus.
- **Inspiration** — the websites and pictures a study draws on, which can come before any
  design. An agent captures them with `atelier inspiration add`; you approve the ones to design
  from, pin notes on them and add pictures of your own. They are archived with the study and
  never exported.
- **Focus**, which is two screens wearing one name. A **page** goes to the stage at a
  chosen viewport and zoom. A **widget** goes to the specimen sheet: its specimens at true
  size on one canvas under one panel, each with its name, claim and argument beside it, so
  candidates are compared at identical settings rather than at whatever each was last left
  at. `←` / `→` step designs, `Esc` returns to the gallery.
- **Expanded** gives the design in focus, or a catalogue entry, the whole browser window:
  no chrome, no panel, nothing magnified. **View · Expand** in the header expands a page or
  a whole sheet; the icon ending a specimen's caption line expands that specimen alone,
  where `←` / `→` step its siblings. `Esc` returns to where you expanded from.
- **Places** are a column down the left edge, not cells in the top strip: the collection,
  which lists [archived studies](#archiving) by date among the ones on this machine,
  the catalogue of what the source tree declares, and `.atelier/proof/` when it holds
  anything. Each is a screen with an address of its own.
- Viewport presets (390 / 768 / 1280 / full) and zoom. Both go inert for a widget, which
  has no viewport to be 390 wide.
- Each design renders in its own iframe, so width media queries behave like a real
  browser. There is no theme control: dark mode is a knob a design declares, if it is
  part of what that design is testing.

Tweaks persist to `localStorage` as you go. **Save** writes
`saved/<design>.json` plus a PNG. **Copy link** encodes the whole state in a URL.
**Export** writes the round, or a design alone, as one HTML file that runs anywhere —
read-only or tweakable, optionally sealed behind a password or published to a link. It is
`atelier export` from the header, and it offers to save anything moved on screen first.

**A large library starts like a small one.** Only the studies most recently edited or opened,
and the proofs, are prepared as the gallery starts; an older one is prepared when somebody
opens it. The library shows a picture of a design where it has a current one. Pictures are
taken in the background once the likely studies are ready, kept between runs in
`.atelier/.cache/`, and taken again when the files of their round change. `--no-shot` leaves
them out.

**`atelier dev --built`** is for a gallery served from a remote sandbox through a proxy,
where each request costs a round trip. Rounds are served as builds rather than live: the
likely studies' built ahead, an older one's when it is opened, and each rebuilt in the background once edits settle; only a design whose build changed
reloads. A build that fails leaves the round's last good build on screen under a note
naming the failing file, until the next good build clears it. Locally, plain `atelier dev`
is the faster loop.

## Settling

`atelier pick <design>` writes the design again into a round called `final`, with every
output knob replaced by the value chosen for it — no manifest and no panel. A knob marked
`state` is where the design was left standing rather than a decision, so it is kept live in
the file's own state and a control in the design still moves it. It renders like any other
design, so what was settled can be looked at rather than described, and it reads as one
file rather than a mockup plus a JSON file naming values you have to go and find. The round's own notes come with it, because the values are only
half of what was decided.

A settled round sits outside the numbering, so a bare `?p=<slug>` still opens the round
holding the argument. It is derived from the design and its saved values, and it is
kept with the study: it records what was chosen when the choosing happened. It is still a design —
the data is invented and the structure argues rather than being built to be maintained —
so what carries into production is the layout, the values and the reasoning, never the
file.

## Archiving

A repository can keep its studies in an archive, where they outlive the checkout they were
made in. It has none until it names one in `.atelier/atelier.config.json`, which is committed:

| `"archive"` | where records go | who can read them | what they outlive |
|---|---|---|---|
| `{ "in": "local" }` | hidden git refs in this clone, shared by its worktrees | whoever has this clone's folder; a new clone does not get them | the worktree, not the clone |
| `{ "in": "refs" }` | the same kind of refs, pushed to `origin`, or to another repository named by its URL as `"remote"` | whoever can read that repository | every clone, not the repository they are on |
| `{ "bucket": "acme-designs" }` | a private Cloudflare R2 bucket | members of the Cloudflare account | every clone and the git host, not the bucket |

Pick `local` when one person on one machine needs them, pushed refs when everyone who can read
the repository may see every study, and a bucket when fewer people should. A public project can
also push to a private repository, by naming it as `"remote"`.

From then on `atelier pick` also stores the whole study as a dated record, and `atelier
archive <study>` stores one that settled nothing. A record is never changed; archiving again
adds another. `atelier history` lists and reads records and `atelier restore` brings a study
back, from any checkout with the config file that can read the archive. The gallery's library
shows the same records, and opens and restores them. On a remote or in a bucket, records are filed under the owner and
name of the `origin` remote, so a repository sees only its own, and one without that remote
cannot archive there. Once `origin` has another owner or name, records under the old one are no
longer found, by `--copy-from` either.

### On git refs

A record is a commit of its own on a ref under `refs/atelier/`: never on a branch, in a pull
request or in an ordinary clone. Archiving does not touch your branch, index or files.

**Nothing is pushed to a remote until somebody runs `atelier archive --confirm`.** It says who
will be able to read the studies and writes the repository's name into the config file. Commit
that and it is asked once for everyone, and again if the remote changes. Reading needs no
confirmation.
The repository confirmed is the one git would really push to, after any `insteadOf` or
`pushInsteadOf` rule in your git config; if those send a push to a different repository from
the one records are read from, nothing is sent. One setting is not seen: a `pushurl` under a
`[remote]` section whose name is the full URL.
Git uses the login it already has and never stops to ask for one. A URL holding a password or
token is refused.

What hidden refs do not do:

- **Hidden is not private.** Anyone who can read the repository can fetch them, so on a public
  one the studies are public.
- Deleting the clone deletes its local records.
- `git push --mirror` makes the remote match the clone. It pushes local records and any fetched
  from another remote, and deletes the records archived on that remote.
- `git log --all` shows these commits.
- A record deleted from GitHub by hand may still be served to anyone who has its commit ID.

### In an R2 bucket

Everyone uses their own `wrangler login`, so there is no key to share and atelier stores no
credential; each person needs to be a member of the Cloudflare account. A login with several
accounts needs the right one's ID beside the bucket, as `"account"`. The bucket is created
private if it does not exist. Archiving refuses a bucket anyone can read, and `--r2`
publishing refuses the archive's.

### Changing place

Only the place named now is read, by `prune` too, and old records stay where they were. Change
the config, confirm it if the new place is a remote, then copy them across:

```sh
atelier archive --copy-from local
atelier archive --copy-from refs --remote git@github.com:acme/designs.git
atelier archive --copy-from r2 --bucket acme-designs
```

`--remote` is for refs that were not on `origin`. Records already across are skipped, and one
that is missing its manifest or its source is completed, so a copy that stopped is finished by
running it again. A page or picture deleted from a bucket later is not noticed.

## Escape hatch

Designs are sandboxed from the host repo by default. To design with real production
components, add `.atelier/atelier.config.json`:

```json
{ "alias": { "@": "src" }, "css": ["src/index.css"] }
```

Paths are relative to the repo root.

## Layout of this package

```
bin/atelier.ts        entry point
src/cli/              one file per command, plus the dispatcher
src/lib/              paths and ids, argv, the values wire format — no I/O policy
src/vite/             config, the dev server, and the plugin that bridges to .atelier
src/archive/          what an archived study's record is, and making, naming and restoring one; the kit stores and copies it
src/built/            `dev --built`: the shared build, each round's build, which are built ahead
app/                  the viewer (chrome is plain CSS; designs get Tailwind)
templates/            atelier.ts, the seeded design, skill/ (SKILL.md + references)
docs/terms.md         the settled vocabulary
docs/setup.md         what installing and running it needs, for an agent setting it up
notes/                TODO, IDEAS, and dated notes on why things are shaped as they are
```

Two halves that never import each other: `src/` is Node, `app/` is a browser
bundle, and everything the viewer knows about a host repo arrives through the
virtual manifest in `src/vite/plugin.ts`. Each has its own `tsconfig.json` and
its own oxlint config, and both configs say why they differ where they do.

## Working on atelier

```sh
pnpm verify     # format, types across both halves, lint, dead code. Must be silent.
pnpm fmt        # oxfmt, in place
pnpm lint:fix   # oxlint --fix
```

There is no test suite, and that is a decision rather than an omission — see
`CLAUDE.md`. `verify` is what stands in for one, so it is held to zero warnings.
