import fs from 'node:fs'
import path from 'node:path'
import { asString, type FlagValue, parseArgs } from '../lib/args.ts'
import { encodeValues, parseValues, type Values } from '../lib/encode.ts'
import {
  discover,
  requireAtelierDir,
  resolveRef,
  type Design,
  type Round,
  type Study,
} from '../lib/paths.ts'
import { TARGETS, targetFrom } from '../publish/index.ts'
import { keyFor, repoName } from '../publish/naming.ts'
import { bundleDesign, bundleGallery } from '../vite/bundle.ts'
import { REMOTE_ASSETS } from '../vite/plugin.ts'
import { bucketFrom } from './bucket.ts'
import { captureRemote, type Capture } from './capture.ts'
import { savedValues } from './brief.ts'
import { notesWithState } from '../lib/notes.ts'
import { makePassword, seal } from './seal.ts'

/** Where exports land inside `.atelier/`, beside `.cache/` and `.log`. */
const EXPORTS = '.exports'

/**
 * A round as one HTML file that runs anywhere.
 *
 * A round is committed, so anyone with the repo can already run it. This is for
 * everyone else: a reviewer reading a pull request in a browser, someone who has
 * never installed Node, a client who is never getting a checkout. What they would
 * otherwise get is screenshots, which is the thing this exists to beat.
 *
 * It used to answer a sharper problem — `.atelier/` was gitignored, so a round
 * reached nobody at all — and the fix for that was to stop ignoring it rather
 * than to keep building a way out. What remains is the part committing could
 * never solve, which is everyone without the repo.
 *
 * **It emits the gallery, not a report about the gallery.** The obvious build is a
 * page of screenshots with the claims typed underneath, and it is worse in every
 * way that can be measured: a shot is a picture of the *defaults* (`atelier shot`
 * never reads `saved/`), its text cannot be selected or searched, it cannot
 * reflow, and it goes stale silently — `.atelier/CLAUDE.md` warns that a round
 * whose imports have rotted still has its old screenshot on disk. Building the
 * real thing costs less, too: the whole tool plus three designs is about 470 KB,
 * where three retina screenshots alone are about the same, and each further design
 * adds ~2 KB against ~150.
 *
 * What it cannot do is save, and that is the only thing removed.
 *
 * **A ref naming a design exports that design alone** — the frame document with
 * nothing around it: no library, no round, no claim, no notes, no panel. Its
 * frame decides how it sits in the window, which is the design's own claim about
 * how wide it is rather than a choice made here. That is for the reader who is
 * being shown a position rather than the argument for it, and it is the one
 * export a client can be sent without being handed the whole studio.
 *
 * `--password` seals it. The gate travels inside the file rather than sitting in
 * front of it on a host, which is what keeps the guarantee true of an export
 * that gets emailed, copied to a stick, or opened straight off a disk — and what
 * keeps it free, since every hosted equivalent is a paid tier.
 *
 * **A `RemoteComponent` travels as the HTML it showed.** A repo that names a host
 * server renders each design once before the build, at the values the file opens
 * on, and what the host answered is carried inside the file with its stylesheets,
 * fonts and images — see `captureRemote`. That is why `--tweakable` refuses such
 * a round: a panel would move knobs the file holds no HTML for.
 */
export async function exportRound(argv: string[], cwd: string): Promise<void> {
  // `password` is listed as a boolean so a bare `--password` cannot swallow the
  // ref after it — `export --password checkout` means the checkout round behind
  // a generated password, not the newest round behind the password "checkout".
  // An explicit `--password=…` is unaffected: an inline value is read before
  // this list is consulted.
  const { flags, positional } = parseArgs(argv, {
    booleans: ['tweakable', 'password', ...TARGETS.map((t) => t.flag)],
  })
  const dir = requireAtelierDir(cwd)
  const studies = discover(dir)

  const newest = studies[0]
  if (newest === undefined) throw new Error('no studies yet — run `atelier new <study>`')

  const ref = positional[0]
  const { study, round, design } = roundFrom(studies, ref)

  const tweakable = flags['tweakable'] === true
  const password = passwordFrom(flags['password'])

  // The panel is the gallery. A design export has no gallery in it, so there is
  // nowhere for a panel to be — and silently dropping the flag would hand back a
  // file that is not the one that was asked for.
  if (design !== null && tweakable) {
    throw new Error('--tweakable exports a round; a design goes out with its values fixed')
  }

  // Before the build, not after. Bundling a round takes long enough that
  // discovering the login expired at the end of it is a minute spent to be told
  // something that was knowable at the start.
  const target = targetFrom((flag) => flags[flag] === true)
  if (target !== null) {
    const why = await target.blocked()
    if (why !== null) throw new Error(`cannot publish to ${target.flag}: ${why}`)
  }

  // Before the build, for the same reason as the target above, and before the
  // refusal below can be decided at all: which designs render a `RemoteComponent`
  // is only known by rendering them.
  const captured = await captureRemote(dir, round, design, (remote) => {
    // Before the fragments are embedded, which is most of what a capture costs.
    if (!tweakable || remote.length === 0) return
    throw new Error(
      `--tweakable cannot export ${round.id}: ${remote.map((v) => v.name).join(', ')} ` +
        `render${remote.length === 1 ? 's' : ''} a RemoteComponent, whose HTML is fixed at the values it was captured at — export without --tweakable`,
    )
  })

  const out = outFile({
    dir,
    cwd,
    study,
    round,
    design,
    flag: asString(flags['out']),
    tweakable,
    locked: password !== null,
  })

  console.log(
    design === null
      ? `\n  building ${round.id} — the gallery, not a picture of it`
      : `\n  building ${design.id} — the design, with no gallery around it`,
  )

  let built: string
  if (design === null) {
    const { chrome, frame } = await bundleGallery(dir, round, captured)
    built = stitch(chrome, frame, tweakable, settled(round), recorded(round))
  } else {
    built = alone(
      await bundleDesign(dir, round, design, captured),
      design,
      savedValues(round, design.name),
    )
  }
  // The last word on the capture pass, over the file itself: a reference into the
  // dev server's forward is a request the file cannot make once it has left this
  // machine, and every one of them was meant to have been embedded by now.
  const left = new RegExp(`${REMOTE_ASSETS}/[^"'\\s)<>]*`).exec(built)
  if (left !== null) {
    throw new Error(`the built file still names the host through the dev server — ${left[0]}`)
  }
  const html = password === null ? built : await seal(built, password)

  fs.mkdirSync(path.dirname(out), { recursive: true })
  fs.writeFileSync(out, html)

  const kb = Math.round(Buffer.byteLength(html) / 1024)
  console.log(`  ${path.relative(cwd, out)}   ${kb} KB`)
  const fixed = capturedLine(captured)
  if (fixed !== null) console.log(fixed)
  console.log(
    design !== null
      ? `  the design alone, at its saved values — no library, no claim, no panel`
      : tweakable
        ? `  the panel is live; there is nowhere to save`
        : `  read-only — pass --tweakable for a panel someone can drag`,
  )

  if (password !== null) {
    console.log(`\n  password  ${password}`)
    console.log(`  it is held nowhere but here — export again to change it`)
  }

  if (target !== null) {
    const repo = repoName(cwd)
    const key = keyFor(repo, study, round, design?.name)
    const bucket = bucketFrom(asString(flags['bucket']), cwd, dir)
    console.log(`\n  publishing to ${target.flag} — ${bucket}/${key}`)
    const url = await target.send({
      file: out,
      key,
      bucket,
      type: 'text/html; charset=utf-8',
      note: (text) => {
        console.log(`  ${text}`)
      },
    })
    console.log(`  ${url}`)
    if (password === null) {
      // Worth one line. An open export on a public URL is readable by anyone
      // who finds it, and the flag that fixes it is one word.
      console.log(`  anyone with the link can read it — add --password to seal it`)
    }
  }

  console.log('')
}

/**
 * What the file holds of the host, said once: the fragments are fixed at the
 * values they were captured at, which is the one way this export differs from a
 * React-only one and the reason it cannot be made tweakable.
 */
function capturedLine(captured: Capture | null): string | null {
  if (captured === null || captured.remote.length === 0) return null
  const count = Object.keys(captured.fragments).length
  const names = captured.remote.map((v) => v.name).join(', ')
  return `  ${count} remote fragment${count === 1 ? '' : 's'} inside, fixed at these values — ${names}`
}

/**
 * The password a sealed export is built around, or `null` for an open one.
 *
 * `--password` on its own generates one, which is the way it is meant to be
 * reached: the flag exists to put a gate up, and the gate is only worth the
 * bytes if what it asks for could not have been guessed. Passing a value is
 * still allowed, because someone re-exporting a round that is already out there
 * with a password people hold needs to be able to keep it — and an empty one is
 * read as the bare flag, since `--password=` is nobody's way of saying they want
 * no password at all.
 */
function passwordFrom(flag: FlagValue | FlagValue[] | undefined): string | null {
  if (flag === undefined) return null
  const given = asString(flag)
  return given === undefined || given === '' ? makePassword() : given
}

/**
 * Where the file lands.
 *
 * `.atelier/.exports/` by default, beside `.cache/` and `.log` — the other two
 * things atelier writes for itself at that level.
 *
 * Being born somewhere predictable means never hunting for the last one through
 * whichever directory the command happened to be run from. Send it somewhere
 * deliberate with `--out` when it is going to a person rather than a pull request.
 *
 * **`.exports/` is ignored even though `.atelier/` is committed**, and it is the
 * clearest case for that split: an export is a build of a round, rebuilt whenever
 * anyone asks, at three-quarters of a megabyte a time. A *sealed* one is worth
 * naming separately, because committing it looks clever and is not — `seal.ts`
 * sizes its defence for a review window, and git history has no window.
 *
 * `init` never deletes it: that command prunes inside the skill and the shipped
 * examples and nowhere else. `atelier prune --derived` is what clears it, along
 * with the shots and the cache, and everything it removes comes back on demand.
 *
 * **The name carries the mode, because the modes are separate artifacts.** They
 * differ only inside — same round, same designs, same size to within a byte — so
 * a shared name means running the command twice leaves one file whose contents
 * nobody can tell from the other by looking at it. Not a collision anyone would
 * notice: the second write succeeds, the timestamp moves, and the artifact you
 * meant to keep is the one that is gone. `-locked` earns its place the same way:
 * a sealed export and an open one are the same round, and only one of them is
 * safe to hand over. What the suffix does not do is keep two *sealed* exports
 * apart — re-sealing replaces the last one with a file that answers to a
 * different password, and the printed password is the only record there is.
 *
 * **`atelier-` is added only when the file lands somewhere else.** In
 * `.exports/` the directory already says what these are and the prefix stutters;
 * sent anywhere by `--out` — a downloads folder, an attachment — the filename is
 * the only thing that says so, and it has to.
 *
 * The month is left out, so two rounds of the same slug in different months
 * collide. That is what `--out` is for, and naming every file `2026-08-…` to fix
 * a case nobody has hit yet costs every other file its readability.
 */
function outFile({
  dir,
  cwd,
  study,
  round,
  design,
  flag,
  tweakable,
  locked,
}: {
  /** The host repo's `.atelier`, which is where the default lands. */
  dir: string
  cwd: string
  study: Study
  round: Round
  /** The one design, when that is what was asked for. Null is the whole round. */
  design: Design | null
  /** `--out`, a file or a directory. */
  flag: string | undefined
  tweakable: boolean
  locked: boolean
}): string {
  const mode = `${tweakable ? '-tweakable' : ''}${locked ? '-locked' : ''}`
  // The design is added to the round rather than replacing it. Two designs of one
  // round are two files, and a round and one of its designs are two artifacts that
  // must not overwrite each other — but a design name is only unique inside its
  // round, so dropping the round would put two studies' worth of them in one bag.
  const named = design === null ? round.name : `${round.name}-${design.name}`
  const stem = `${study.slug}-${named}${mode}.html`
  if (flag === undefined) return path.join(dir, EXPORTS, stem)

  const target = path.resolve(cwd, flag)
  const isDir = fs.existsSync(target) && fs.statSync(target).isDirectory()
  return isDir || flag.endsWith(path.sep) ? path.join(target, `atelier-${stem}`) : target
}

/**
 * What was asked for — and **the ref is what decides which of the two things
 * this command builds.**
 *
 * A ref naming a round means the round, with the gallery around it; a ref naming
 * a design means that design alone. No flag, because the chrome already draws
 * exactly this distinction with `?p=` and `?d=`, and a second grammar for it
 * would be a second thing to remember. The cost is that `export <design>` no
 * longer exports the round holding it — which was never a useful reading of
 * naming a design, only the one that fell out of throwing the name away.
 */
function roundFrom(
  studies: Study[],
  ref: string | undefined,
): { study: Study; round: Round; design: Design | null } {
  const newest = studies[0]
  if (newest === undefined) throw new Error('no studies yet — run `atelier new <study>`')
  if (ref === undefined) return { study: newest, round: newest.latest, design: null }

  const found = resolveRef(studies, ref)
  if (found === null) throw new Error(`no study or design matching "${ref}"`)
  if (found.missing !== null) {
    throw new Error(`"${found.missing}" is not in ${found.round?.id ?? found.study.id}`)
  }
  return { study: found.study, round: found.round, design: found.design }
}

/**
 * Every design's saved values, by design id.
 *
 * The gallery keeps live knob state in `localStorage`, which is per-machine — so
 * a file opened by someone who has never run atelier would draw every design at
 * its declared defaults. That is a picture of a design nobody chose, and it is
 * the same failure as shipping a stale screenshot, arriving by a different route.
 * A design with no save is simply absent here and opens at its defaults, which is
 * then the truth about it.
 */
function settled(round: Round): Record<string, Record<string, unknown>> {
  const out: Record<string, Record<string, unknown>> = {}
  for (const design of round.designs) {
    const values = savedValues(round, design.name)
    if (values !== null) out[design.id] = values
  }
  return out
}

/**
 * The round's notes, so the record travels with the designs.
 *
 * **The gap this closes.** `notes/2026-08/field-survey.md` specified an export as
 * "the shots, the brief, each design's claim and why, the saved values *and the
 * notes*", and everything but the last shipped. So a round could be sent to
 * someone and the argument about it could not: the one thing in a round that
 * cannot be reconstructed from the files — which direction was liked and why — was
 * the one thing left behind.
 *
 * Carried with their state, so an addressed note reads as addressed in the file
 * somebody else opens. Not with their anchors: a marker needs a live frame to place
 * it against and an export has those, but placing it also needs the design to be
 * the one the pin was left on, and an export is a snapshot of a moment the notes
 * may already be older than. The words and what they pointed at, in text, are
 * honest at any distance; a marker drawn from a stale anchor is not.
 */
function recorded(round: Round): unknown[] {
  return notesWithState(round).map(({ line, index, state }) => ({
    index,
    text: line.replace(/^-\s+\d{4}-\d{2}-\d{2}\s+/, '').replace(/^-\s+/, ''),
    day: /^-\s+(\d{4}-\d{2}-\d{2})/.exec(line)?.[1] ?? null,
    addressed: state?.addressed ?? null,
  }))
}

/**
 * One design, booted with no gallery around it.
 *
 * The whole file is `frame.html`, which already renders one design into its own
 * page and needs no parent — so the only thing missing is what a URL would have
 * said, and there is no URL: this is opened off a disk, out of an email, from
 * wherever it was put. `app/frame.tsx` reads the query off the window instead,
 * and the presence of that global is also what tells it to lay itself out rather
 * than wait for a paper it is not on.
 *
 * **The saved values ride, for the same reason a round's export carries them.**
 * `localStorage` is per-machine, so a file opened by someone who has never run
 * atelier would draw the design at its declared defaults — a picture of something
 * nobody chose. A design with nothing saved simply gets no `s=`, which is then
 * the truth about it.
 *
 * What is deliberately not here: the claim, the why, the notes, the round's other
 * designs and the panel. Those are the argument, and this is for handing someone
 * the position rather than the case for it.
 */
function alone(frame: string, design: Design, saved: Record<string, unknown> | null): string {
  const values: Values = parseValues(saved)
  const seed = Object.keys(values).length === 0 ? '' : `&s=${encodeValues(values)}`
  const query = `d=${encodeURIComponent(design.id)}${seed}`

  // A classic script, not a module: modules are deferred, and this has to have
  // run before the bundled one reads the global as it evaluates.
  const boot = `<script>window.__atelierStandalone = ${JSON.stringify(query).replace(/<\//g, '<\\/')}</script>`

  const at = frame.indexOf('<script type="module">')
  if (at < 0) throw new Error('the built frame has no inline module script to precede')
  return frame.slice(0, at) + boot + '\n' + frame.slice(at)
}

/**
 * The frame document, folded into the chrome as a blob the runtime can point
 * iframes at.
 *
 * It rides as a JSON string literal, which is what `JSON.stringify` already
 * produces safely for a whole HTML document — quotes, newlines and backslashes
 * all handled. Exactly one thing is left to guard: a literal `</` inside it would
 * close the surrounding `<script>` early, because the HTML parser reaches the tag
 * before JavaScript ever sees the string. Escaping it as `<\/` is invisible to
 * `JSON.parse` and inert to the parser, and it is the same guard on both payloads.
 */
function stitch(
  chrome: string,
  frame: string,
  tweakable: boolean,
  values: Record<string, Record<string, unknown>>,
  notes: unknown[],
): string {
  const payload = JSON.stringify(frame).replace(/<\//g, '<\\/')
  const saved = JSON.stringify(values).replace(/<\//g, '<\\/')
  const record = JSON.stringify(notes).replace(/<\//g, '<\\/')

  const boot = `<script type="module">
  {
    const doc = ${payload}
    const url = URL.createObjectURL(new Blob([doc], { type: 'text/html' }))
    window.__atelierFrameDoc = url
    window.__atelierExport = { tweakable: ${String(tweakable)}, values: ${saved}, notes: ${record} }
  }
</script>`

  // Before the chrome's own script, which reads both globals as it mounts.
  const at = chrome.indexOf('<script type="module">')
  if (at < 0) throw new Error('the built chrome has no inline module script to precede')
  return chrome.slice(0, at) + boot + '\n' + chrome.slice(at)
}
