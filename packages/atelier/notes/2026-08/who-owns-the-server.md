# The server was never the cost, and the second gallery is silent

*August 2026 — measured, nothing built.* Supersedes nothing. It answers a question that had
been asked in a narrower form than it deserved, and it corrects two sentences in
`templates/skill/SKILL.md` that are wrong about what actually happens.

The question, as it arrived: `atelier dev` gets run by the user and kept around, the agent
tends to start one too, `shot` and `brief` each spawn their own, and all that spawning and
killing feels wasteful — so should there be a single server everything piggybacks on, which
would also stop two repos fighting over a port?

It is the right instinct pointed at the wrong cost. The measurements below say the spawning
is nearly free; what is actually broken is that starting a second `dev` succeeds without
telling you clearly enough, and you end up with two live galleries and no way to tell which
one a URL means.

## What was measured

In this repo, on 2026-08-04, with `.atelier/.cache/vite` already populated and a `dev`
server up on 4321. Node 26.5, one design (`2026-01/example-marketing/v1/broadsheet`) unless
stated.

| | |
|---|---|
| `startServer({dir, port: 0})` | 21 ms |
| `chromium.launch()` | 68 ms |
| `import('playwright')` | 135 ms |
| `import('vite')` + `discover` | 148 ms |
| First render against a freshly booted server | 379 ms |
| Second render, same server | 76 ms |
| First render against the hour-old `dev` on 4321 | 87 ms |
| Second render, same server | 76 ms |
| `atelier shot example-marketing` end to end, 3 designs | 2.2 s |

Read the last four rows together, because they are the whole argument. A cold server pays
~300 ms extra on its *first* render and is indistinguishable from a warm one thereafter.
That is the entire prize for attaching to a running server: **~300 ms of first-transform
plus ~21 ms of boot, once per process.** Roughly 14% of a three-design `shot`, and none of
it recoverable on the parts that dominate — Chromium launch and the renders themselves.

The dep pre-bundle is on disk under `.atelier/.cache/vite` and survives across processes,
which is why boot is 21 ms rather than seconds. Vite's per-server *transform* cache is
in-memory and does not, which is the 300 ms. Both numbers would look very different in a
repo whose cache had just been cleared, and the honest version of this note says so: these
are steady-state numbers for a machine that has been running atelier all week.

`TODO.md` as of writing carries an entry measuring `pnpm check:examples` at over ten
minutes and attributing it to `shot` booting per invocation. The attribution is wrong. That
entry's own second paragraph has the real cause — `shot` takes one ref, `--all` ignores the
positional, so both studies get swept twice across every knob combination. Sweeps, not
boots. A shared server moves that number by under a second.

## What is actually broken

Start `dev` while another `dev` is already on 4321:

```
Port 4321 is in use, trying another one...

  atelier  http://localhost:4322
  watching .atelier
  22 studies, 111 designs
```

`server.strictPort` is `false` in `src/vite/config.ts`, so the second one does not fail and
does not fight. It becomes a second complete gallery, over the same `.atelier` directory,
with the same designs, and prints a banner as confident as the first one's. Nothing in
either process knows the other exists.

That is fine for a human who reads the notice. It is not fine as a handover contract:
`SKILL.md` step 4 tells the agent that `dev` "prints `http://localhost:4321`", and four
paragraphs later that starting `dev` a second time "only fights the first one for the
port". The first is false whenever the port drifts; the second is false about the
mechanism, and it is the more damaging of the two, because it describes a failure loud
enough to notice and the real behaviour is a success you have to be looking for. An agent
that believes those two sentences will paste a 4321 URL for a gallery living on 4322.

The multi-repo half of the original question is already handled and was not the problem:
`shot` and `brief` both call `startServer` with `port: 0`, so they take an ephemeral port
and can never collide with anything, in this repo or any other. Only `dev` asks for a fixed
port, and only `dev` can drift.

## The shape worth building

Not a shared server. **An idempotent `dev`.**

`dev` records `{port, pid}` under `.atelier/.cache/` — already gitignored, already
per-repo, already where the Vite cache and generated CSS live — and clears it on shutdown.
On startup it reads that record, probes it, and if a live atelier for *this* `.atelier`
directory answers, it prints that URL and exits successfully rather than starting a second
gallery.

The tension then dissolves at the call site rather than being managed. The user runs
`atelier dev`. The agent runs `atelier dev`. Whichever is second is simply told where the
first one is. There is no ownership question to resolve, no lifecycle to coordinate, and
nothing new in `shot` or `brief`.

Two things will go wrong if they are not designed in from the start.

**The record is a hint, never truth.** A crash strands it, and the OS reuses ports freely.
Liveness is not enough: the probe has to confirm *identity*, which means the server needs to
be able to say which `.atelier` directory it is serving — a `/__atelier/whoami` beside the
`preview` and `save` routes that already exist in the plugin. Attaching to another repo's
gallery and reading the wrong designs out of it is a far worse outcome than any boot cost,
and it is precisely the kind of failure `notes/2026-07/silent-failure.md` is about:
everything works, the pictures come back, and they are of the wrong thing.

**Do not probe `127.0.0.1`.** The running `dev` on this machine is bound to the IPv6
loopback only. `http://[::1]:4321` returns 200 and `http://127.0.0.1:4321` is refused,
because `server.host` is never configured, Vite defaults to `localhost`, and Node resolves
that name however the host wants to — here, `::1` alone. Browsers and `localhost` URLs cope
with this invisibly, which is why nothing has ever noticed. A probe written against the
IPv4 literal would conclude "nothing is running" every single time, and the whole feature
would silently do nothing while appearing to work.

## Why `shot` should keep spawning its own

Beyond the 300 ms not being worth much: attaching the examples check to a server that has
been up for an hour couples the one guard on the shipped examples to an hour of accumulated
HMR state, and to a dep optimizer that can decide to re-bundle mid-session and fail
requests in flight. A freshly booted server cannot serve a stale module; a long-lived one
can. Trading that for 14% on a 2.2 s command is a bad trade, and it is a bad trade in the
exact direction this repo has already been burned in once.

So `port: 0` in `src/cli/shot.ts` is correct — but it was arrived at silently, inside the
TypeScript migration commit, with no comment at the line and no argument anywhere. It reads
as an accident, which means it is one refactor away from being tidied up into a bug. The
line deserves a sentence saying it is deliberate.

## The decision this leaves open

`notes/2026-08/reading-a-render.md` designs `atelier read` as a cheap, frequent, roughly
30-token routine check, and never says whether it boots its own server or attaches to one.
Its line about everything being deterministic and costing nothing "once the page is open"
is doing unexamined work: getting the page open is ~700 ms of fixed process overhead —
Vite import, Playwright import, server boot, Chromium launch, first transform.

For `shot`, which is deliberate and occasional, that overhead is noise. For an instrument
meant to be reached for constantly, it is the difference between a habit and a chore, and
the argument above about stale module graphs is weaker too — `read` asks what the DOM
currently says, which is a question about the running page rather than a record to be
trusted later. Attaching is the interesting option there in a way it is not for `shot`.

That is the live question. It was not settled here, and it should be settled while `read`
is being designed rather than after.
