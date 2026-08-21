# One process holds every gallery, because a child that escapes is forever

*August 2026 — built.* Supersedes the process boundary in `switching-checkouts.md`.
Everything else that note decided still holds: a gallery is still bound to one checkout,
the config is still single-valued per server, and the chrome still switches rather than
merges. Only the way a sibling gallery comes into existence changes.

## What went wrong, found by looking rather than reasoning

The complaint: Ctrl-C the `atelier dev` in the host repo, watch it say it stopped, click a
worktree row — and never see the "starting a gallery" line. The row just opens.

`ps` explained it in one look. Two galleries were alive with `ppid 1`, one of them
fifty-three minutes old, both answering `/__atelier/whoami` with a worktree's `.atelier`
and both holding a valid record. The switcher was attaching to them, correctly, because
they were genuinely up. A plain SIGTERM killed both in under two seconds, which is the
part that settles the diagnosis: they were never hung, nobody had ever signalled them.

Three rules from `switching-checkouts.md` composed into something none of them intended.
*Attach before spawn* means a live gallery is always reused. *Only children are killed*
means `closeAll` walks a `Map` built by this process. Nothing adopts. So the first time a
child outlives its parent — started from a directory no `dev` spawned it from, or left
over from an earlier `dev` — it becomes permanently unkillable by atelier. Every later
`dev` starts with an empty map and cannot see it. The user's mental model, *restart the
parent and everything comes back fresh*, was not available at any price.

## The measurement that picked the answer

`switching-checkouts.md` rejected one Vite server for many checkouts, and it was right:
`resolve.alias`, the `@source` set, `hostModulesPlugin`'s roots and `fs.allow` are all
single-valued, and Tailwind's entry stylesheet cannot be threaded. But that argument is
about *servers*, and it says nothing about processes. Vite's `root` is the package's own
`app/` and every other path comes from `dir`, so a server reads nothing from the cwd it
was booted in.

Five real worktrees of a host repo, nine studies and sixty-six designs each, one browser
tab per gallery on the same round, roughly two hundred and sixty modules in each server's
graph:

| | five processes | one process |
|---|---|---|
| RSS, all five loaded | 677 MB | 240 MB |
| per gallery | ~135 MB | ~25 MB over a 124 MB baseline |
| boot | full Node+Vite init each | +36 MB for the first, then +3 to +11 |
| esbuild services | five | one |

Two caveats the table hides. Per-gallery cost varies by a factor of several — the heaviest
of those checkouts came to about 307 MB on its own — so the average is not a rate to
multiply. And left idle under a watcher hot loop both arms grew, five processes to 673 MB
and one process to 594 MB, which is the only genuine argument for the process boundary:
isolation *contained* the noisy checkout, whose own process bloated while its four
neighbours stayed lean. In one heap there is no boundary and no attribution.

That hot loop turned out to be ours. The `.atelier` source glob is filtered by extension,
which keeps `saved/*.json` and `.shots/*.png` out and does nothing about
`.cache/vite/deps/`, which is pre-bundled JavaScript — so Tailwind was scanning Vite's own
output and regenerating the entry stylesheet every time the optimizer rewrote a dep.
Eleven `hmr update` pushes in seventy-five seconds on a completely idle gallery, against
two after the fix, both at first page load. Fixed separately, before this. It was costing
memory in the model already shipping, which is why the containment argument is worth less
now than it was that morning.

## What was built

`galleries` holds servers instead of spawning children: `startServer` per checkout on that
checkout's pinned port, its record written and cleared here, and `closeAll` awaited from
`dev`'s existing shutdown. It moved from `src/lib` to `src/cli` on the way, because
`src/lib` is the bottom of the package and may not import `src/vite` — the lint rule
caught it, and the rule is right: booting a server is something a command does.

The record is the part with teeth. `atelier read`, `shot` and `brief` all run *inside* a
worktree and find their gallery through its record, so a process serving five checkouts
must write five records and clear five on the way out. Without that they would each boot a
second server over a directory already being served, which is the duplication
`running.ts` exists to prevent.

Two properties were tested end to end rather than reasoned about. Opening a sibling
through `/__atelier/open` leaves the parent with no child processes at all and writes a
record carrying the *parent's* pid, and SIGTERM then takes the sibling down, clears both
records and leaves nothing listening. And a gallery started by hand in a worktree is
attached to rather than booted over, keeps its own pid in its own record, and is still
serving after the parent exits.

## What was deliberately left out

**The restart control.** With one owner, Ctrl-C means what it says, so restarting a
sibling is Ctrl-C and reopen — seconds, and honest. A per-row restart button is a menu
change rather than a server one: a `Dropdown` row is a single `<button>` and a second
control inside it is invalid, so it wants an action slot on `MenuOption` and the keyboard
handling that comes with it. Worth doing when something needs restarting that a whole
restart would be too coarse for.

**One port for every gallery**, behind a path or a host prefix. It would put the checkout
into the address, where today a port names nothing, and delete the port apparatus
entirely. It is this change plus a router, so it stays available and costs nothing to
defer.

**Idle self-termination**, now much cheaper to write than it was against child processes.

## What has not been measured

Scale past five, on a machine whose repo has fourteen checkouts holding an `.atelier`.
Event-loop contention, which is the failure this trades for memory: N galleries share one
thread and a heavy transform in one delays every other. And restarting a server in place,
which nothing here does yet.
