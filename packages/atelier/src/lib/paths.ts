import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * The package root — found rather than counted.
 *
 * This was `resolve(import.meta.url, '../../..')`, which is exact from
 * `src/lib/paths.ts` and off by one from `dist/src/lib/paths.js`. The published
 * package ships compiled JS one directory deeper (Node will not strip types under
 * `node_modules`, see tsconfig.build.json), so a counted depth is right in a
 * checkout and wrong for every consumer — and it fails as a missing `templates/`
 * file rather than as anything that names the cause.
 *
 * Walking up to the nearest `package.json` is correct from both, because `dist/`
 * does not contain one.
 */
function packageRoot(): string {
  let dir = path.dirname(fileURLToPath(import.meta.url))
  for (;;) {
    if (fs.existsSync(path.join(dir, 'package.json'))) return dir
    const parent = path.dirname(dir)
    if (parent === dir) throw new Error('atelier: could not locate the package root')
    dir = parent
  }
}

export const PKG_ROOT = packageRoot()
export const APP_ROOT = path.join(PKG_ROOT, 'app')
export const TEMPLATES = path.join(PKG_ROOT, 'templates')

/**
 * Runtime the harness owns and a design imports, resolved by src/vite/plugin.ts
 * rather than imported by anything: `JSX_SHIM` stands in for `react/jsx-runtime`
 * in host-repo files, and the other three are what a design's `atelier` import
 * re-exports. Built here because that is where every path in this package is.
 *
 * `INJECT_RUNTIME` and `TWEAK_RUNTIME` have to resolve to the module the chrome
 * itself loaded — the registry `inject()` writes to and the context `useTweak`
 * reads are shared state, and a second copy of either is silently inert.
 *
 * `COLOUR_RUNTIME` is here for a weaker reason and it is worth not confusing the
 * two: it holds pure functions, so a second copy would work. What it must not
 * have is a second *implementation* — `atelier read` measures contrast over
 * computed colours, and an arithmetic that disagrees with a design's by a
 * rounding is a discrepancy nobody would ever find.
 */
export const JSX_SHIM = path.join(APP_ROOT, 'lib', 'jsx-inject.ts')
export const INJECT_RUNTIME = path.join(APP_ROOT, 'lib', 'inject.ts')
export const TWEAK_RUNTIME = path.join(APP_ROOT, 'lib', 'tweak.ts')
export const COLOUR_RUNTIME = path.join(APP_ROOT, 'lib', 'colour.ts')
/**
 * `WIRE_RUNTIME` is aliased for a third reason again, and the weakest of the
 * three: it is components rather than state or arithmetic, so a second copy
 * would render identically. What it carries that a copy would not is the
 * *stylesheet* — `wire.tsx` imports `wire.css`, which imports the vendored SVG
 * borders and the font beside it, and those resolve relative to this file. A
 * design reaching the components any other way gets the markup without the skin,
 * which is the exact failure the kit's own gate exists to refuse.
 */
export const WIRE_RUNTIME = path.join(APP_ROOT, 'lib', 'wire.tsx')
/**
 * `REMOTE_RUNTIME` is aliased for the first reason, the strong one: it counts the
 * requests still in flight, and the frame holds `data-atelier-ready` until that
 * count is zero. A second copy would have its own count, always zero, and every
 * command would photograph, read and lint the design before its HTML arrived.
 */
export const REMOTE_RUNTIME = path.join(APP_ROOT, 'lib', 'remote.tsx')

export const DIR = '.atelier'

/**
 * Where exports land inside `.atelier/`, beside `.cache/` and `.log`. Named here
 * because three things agree on it: `atelier export` writes there, `prune` clears
 * it, and the dev server serves a download out of it and nowhere else.
 */
export const EXPORTS = '.exports'

/**
 * The flat directory of proofs, and the one name under `.atelier/` that is not
 * a month.
 *
 * A proof is a look at a component the source tree already has: one file that
 * imports it live and hands it a fixture, kept only until you have your answer.
 * Nothing is being chosen, so there is no study above it and nothing is dated.
 *
 * It is deliberately not `.proof` — a leading dot marks the tool's own output,
 * and this is the one directory in here a person opens on purpose.
 */
export const PROOF = 'proof'

/** One design file. `id` is built here and nowhere else — see `findDesign`. */
export type Design = {
  id: string
  name: string
  /** The filename, `quiet-ledger.tsx`. */
  basename: string
  file: string
}

/** One round of a study. Self-contained: its own designs, saves and shots. */
export type Round = {
  id: string
  /** "v1", "v2" — the round's name, which is not its directory name. */
  name: string
  n: number
  /** Written by `atelier pick`: what the study settled on, outside the numbering. */
  final: boolean
  dir: string
  savedDir: string
  shotsDir: string
  /** Local midnight of the day the directory records, or 0 when it records none. */
  created: number
  designs: Design[]
}

export type Study = {
  id: string
  /** The `YYYY-MM` directory it lives in. Storage, not ordering. */
  month: string
  slug: string
  title: string
  dir: string
  created: number
  /** Oldest round first, so `latest` is the last entry. */
  rounds: Round[]
  latest: Round
}

/** Absolute path to the host repo's .atelier directory. */
export function atelierDir(cwd: string = process.cwd()): string {
  return path.join(cwd, DIR)
}

/**
 * Walk up from cwd looking for an existing .atelier directory, so the CLI works
 * from a subdirectory of the host repo the same way git does.
 */
export function findAtelierDir(from: string = process.cwd()): string | null {
  let dir = path.resolve(from)
  for (;;) {
    const candidate = path.join(dir, DIR)
    if (fs.existsSync(candidate)) return candidate
    const parent = path.dirname(dir)
    if (parent === dir) return null
    dir = parent
  }
}

export function requireAtelierDir(from: string = process.cwd()): string {
  const dir = findAtelierDir(from)
  if (dir === null) {
    throw new Error(`no ${DIR}/ found here or in any parent. Run \`atelier init\` first.`)
  }
  return dir
}

/** The repo root that owns a given .atelier directory. */
export function hostRoot(dir: string): string {
  return path.dirname(dir)
}

const MONTH_RE = /^\d{4}-\d{2}$/
/**
 * `2026-07-30-v2` — a round, and the day it was made.
 *
 * The directory name is the record. Nothing has to be kept in step with it,
 * nothing can be force-added out of step with it, and git cannot rewrite it the
 * way it rewrites the mtimes this replaced.
 *
 * The date is optional so that rounds from before it was recorded still load.
 * They file under "Undated" rather than vanishing from the tool.
 */
/**
 * A round directory: `2026-08-24-v3`, or `2026-08-24-final`.
 *
 * `final` is not a numbered round and is deliberately outside the sequence. A
 * study's rounds are its attempts, and the one `atelier pick` writes is not an
 * attempt — it is what the attempts settled on, generated from a design and its
 * saved values. Keeping it out of the numbering is what stops it becoming
 * `latest`: a bare `?p=<slug>` still opens the last round somebody worked in,
 * and the settled one is reached by naming it.
 *
 * The cost, the same one `vN` already carries: a design may not be called
 * `final`, because a segment matching this is read as a round.
 */
const VERSION_RE = /^(?:(\d{4}-\d{2}-\d{2})-)?(?:v(\d+)|(final))$/
const IGNORED_VARIANT = /^(_|shared\.|\.)/

export function currentMonth(now: Date = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
}

export function currentDay(now: Date = new Date()): string {
  return `${currentMonth(now)}-${String(now.getDate()).padStart(2, '0')}`
}

/**
 * Where a round's notes live.
 *
 * Here rather than beside its readers, because it now has three of them — `atelier
 * note` writing one line, `atelier brief` reading them all back, and the chrome's
 * `/__atelier/note` landing a review pass. The plugin is forbidden from importing a
 * command (`no-restricted-imports`, and the message is right: a plugin is
 * configuration, not a command), so a path shared by both halves belongs with the
 * other paths.
 */
export function notesFile(round: Round): string {
  return path.join(round.dir, 'notes.md')
}

export function slugify(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

function safeReaddir(dir: string): fs.Dirent[] {
  try {
    return fs.readdirSync(dir, { withFileTypes: true })
  } catch {
    return []
  }
}

/**
 * Local midnight of a `YYYY-MM-DD` directory stamp, in ms, or 0 for a round
 * whose directory carries no date.
 *
 * Midnight, not a time of day: the directory only claims a day, so every round
 * made on one day compares equal and the index falls through to sorting them by
 * name. There is deliberately no mtime fallback — guessing from mtime is the
 * behaviour this replaced.
 */
function createdFrom(stamp: string | undefined): number {
  if (stamp === undefined) return 0
  const [year, month, day] = stamp.split('-').map(Number)
  if (year === undefined || month === undefined || day === undefined) return 0
  const at = new Date(year, month - 1, day).getTime()
  return Number.isFinite(at) ? at : 0
}

/**
 * The designs in one directory, with their ids.
 *
 * Extracted so that `readRounds` and `proofStudy` share it rather than each
 * building `${roundId}/${name}` its own way. `Design.id` says ids are built in
 * one place and `findDesign` says they are resolved in one place; a second
 * construction site is how a save lands in the wrong file and still reports
 * success. That is also why `IGNORED_VARIANT` lives here and not at either
 * caller — `_fixtures.tsx` and `shared.tsx` are fixtures on the proof for the
 * same reason they are fixtures in a round.
 */
function designsIn(roundDir: string, roundId: string): Design[] {
  return safeReaddir(roundDir)
    .filter((f) => f.isFile() && f.name.endsWith('.tsx') && !IGNORED_VARIANT.test(f.name))
    .map((f) => {
      const name = f.name.replace(/\.tsx$/, '')
      return {
        name,
        basename: f.name,
        id: `${roundId}/${name}`,
        file: path.join(roundDir, f.name),
      }
    })
    .toSorted((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }))
}

/** Every round under one study directory, oldest first. Empty rounds are skipped. */
function readRounds(studyDir: string, studyId: string): Round[] {
  const rounds: Round[] = []

  for (const verEnt of safeReaddir(studyDir)) {
    if (!verEnt.isDirectory()) continue
    const match = VERSION_RE.exec(verEnt.name)
    if (match === null) continue
    const [, stamp, digits, settled] = match
    const final = settled !== undefined
    if (digits === undefined && !final) continue
    const n = Number(digits ?? 0)
    const name = final ? 'final' : `v${n}`

    const roundDir = path.join(studyDir, verEnt.name)
    // The id names the round, not the directory holding it. A dated id would put
    // the date in every URL and every saved JSON, and re-dating a round by
    // renaming its directory would strand both.
    const roundId = `${studyId}/${name}`

    const designs = designsIn(roundDir, roundId)
    if (designs.length === 0) continue

    rounds.push({
      id: roundId,
      name,
      n,
      final,
      // A round is self-contained: its own designs, its own saved state, its own
      // shots. Nothing at the study level to keep in step.
      dir: roundDir,
      savedDir: path.join(roundDir, 'saved'),
      shotsDir: path.join(roundDir, '.shots'),
      created: createdFrom(stamp),
      designs,
    })
  }

  // Numbered rounds in order, then the settled one — which is last on the shelf
  // without being `latest`, because `discover` reads that off the numbers below.
  return rounds.toSorted((a, b) => Number(a.final) - Number(b.final) || a.n - b.n)
}

/**
 * Discover every study, round and design under .atelier.
 *
 * Shape: .atelier/<YYYY-MM>/<study>/<vN>/<design>.tsx
 *
 * The round level is always present, never inferred. A study that could
 * hold loose designs *and* round directories has two answers to "what is in
 * it", and every reader would have to agree on which one wins.
 *
 * Returns studies newest-month-first then alphabetical, rounds oldest-first.
 */
export function discover(dir: string): Study[] {
  const studies: Study[] = []

  for (const monthEnt of safeReaddir(dir)) {
    if (!monthEnt.isDirectory() || !MONTH_RE.test(monthEnt.name)) continue
    const month = monthEnt.name

    for (const projEnt of safeReaddir(path.join(dir, month))) {
      if (!projEnt.isDirectory() || projEnt.name.startsWith('.')) continue
      const slug = projEnt.name
      const studyDir = path.join(dir, month, slug)
      const studyId = `${month}/${slug}`

      const rounds = readRounds(studyDir, studyId)
      // The last round somebody *worked in*. A settled round is generated from
      // one of the others, so making it `latest` would point every bare ref at a
      // derivative and hide the round that holds the argument.
      const latest = rounds.findLast((round) => !round.final) ?? rounds.at(-1)
      if (latest === undefined) continue

      studies.push({
        id: studyId,
        month,
        slug,
        title: slug.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase()),
        dir: studyDir,
        // A study is filed by its newest round, not its first: opening
        // another round is the gesture that says you are working on this again,
        // so it belongs with today's work rather than with the day it began.
        created: rounds.reduce((newest, v) => Math.max(newest, v.created), 0),
        rounds,
        latest,
      })
    }
  }

  // Newest first, because the thing you just made is the thing you came back
  // for. Slug only breaks ties — two rounds scaffolded in the same millisecond.
  return studies.toSorted((a, b) => b.created - a.created || a.slug.localeCompare(b.slug))
}

/** Where proofs live. Not created here — `atelier proof` makes it on demand. */
export function proofDir(dir: string): string {
  return path.join(dir, PROOF)
}

/**
 * The proof directory, shaped as a study so that nothing downstream has to
 * learn a fourth structure.
 *
 * The alternative was a shape of its own, and it costs more than it looks:
 * `findDesign`, `resolveRef`, the manifest's loader map, the save route and
 * `?d=` all key off one four-segment id, and a second shape means a second
 * answer at every one of them. A study with one round is a disguise, but it is
 * a disguise only the reader has to see through, and `discover` never returns
 * it — see `withProof`.
 *
 * `null` rather than an empty study when there is nothing there, so an absent
 * or emptied proof directory costs nothing anywhere and disappears from the
 * chrome the moment its last file is deleted.
 *
 * Three of the fabricated fields are load-bearing:
 *
 *   - `month: ''` because there is no `YYYY-MM` directory. `MONTH_RE` can never
 *     produce an empty string, so `resolveRef`'s month test can never match it
 *     and `2026-08/proof` names nothing.
 *   - `created: 0` already means "the directory records no day", which is
 *     exactly true of a flat one. There is deliberately no mtime fallback here
 *     for the same reason `createdFrom` refuses one. It also keeps the proof
 *     from ever winning the newest-first sort a bare ref reads.
 *   - `name: 'v1'` because both ref grammars — here and in `app/lib/refs.ts` —
 *     recognise a round segment by /^v\d+$/. Any other name would be read as a
 *     design name, and the grammar would fork. The resulting id is also the
 *     gallery's address for the proof screen, `?p=proof/v1`, which it reached by
 *     costing nothing: a round id is what that parameter already carried.
 *
 * `shotsDir` sits *inside* the proof directory rather than beside it, so that
 * `rm -rf .atelier/proof` takes the whole thing. A proof that leaves artefacts
 * behind after it is deleted is the one way this could quietly accumulate.
 *
 * `savedDir` is named and never written: the chrome draws no panel for a proof
 * and the save route resolves through `discover` alone, so there is no path to
 * it. It is here because `Round` requires it and because `currentShot` looks
 * there first for a thumbnail — a miss, always, which costs one `existsSync`.
 */
export function proofStudy(dir: string): Study | null {
  const roundDir = proofDir(dir)
  const designs = designsIn(roundDir, `${PROOF}/v1`)
  if (designs.length === 0) return null

  const round: Round = {
    id: `${PROOF}/v1`,
    name: 'v1',
    n: 1,
    // A proof settles nothing — it is not part of a study at all, let alone the
    // conclusion of one.
    final: false,
    dir: roundDir,
    savedDir: path.join(roundDir, 'saved'),
    shotsDir: path.join(roundDir, '.shots'),
    created: 0,
    designs,
  }

  return {
    id: PROOF,
    month: '',
    slug: PROOF,
    title: 'Proof',
    dir: roundDir,
    created: 0,
    rounds: [round],
    latest: round,
  }
}

/**
 * `discover` plus the proof, for the readers that should see it.
 *
 * The split is the safety property, not tidiness. Every command that *writes* —
 * `adopt`, `inject`, `new`, `note`, `export` — reaches its target through
 * `discover`, and `roundDirFrom` with no ref returns the first study's latest
 * round. A proof inside `discover` would therefore make a bare `atelier adopt`
 * copy a frozen component into a directory defined as deletable, and say it
 * worked. Keeping it out means those commands cannot reach it at all, and a
 * command written next year is right without knowing the proof exists.
 *
 * **Appended, never prepended.** Five call sites read `studies[0]` as "the
 * newest real study", which is what a bare ref means; putting the proof first
 * would silently redirect every one of them.
 */
export function withProof(dir: string, studies: Study[]): Study[] {
  const proof = proofStudy(dir)
  return proof === null ? studies : [...studies, proof]
}

export type Located = { study: Study; round: Round; design: Design }

/**
 * Look up a design by its exact id.
 *
 * Ids are constructed in exactly one place — `discover` — so they should be
 * resolved in exactly one place too. Rebuilding a path by splitting the string
 * is how a save ends up in the wrong directory and still reports success.
 */
export function findDesign(studies: Study[], id: string): Located | null {
  for (const study of studies) {
    for (const round of study.rounds) {
      const design = round.designs.find((v) => v.id === id)
      if (design !== undefined) return { study, round, design }
    }
  }
  return null
}

/**
 * What a loose ref resolved to. `missing` is the discriminant: a string names
 * the segment that did not exist, and the caller is expected to say so rather
 * than fall back to something near it — a bare ref already means "the latest
 * round", so a silent near-miss is indistinguishable from a hit.
 */
export type Resolved =
  | { study: Study; round: Round; design: Design | null; missing: null }
  | { study: Study; round: Round | null; design: null; missing: string }

/**
 * Resolve a loose user reference. Each segment is optional except the slug:
 *
 *   checkout              latest round, no design
 *   checkout/b            latest round, design b
 *   checkout/v1           that round
 *   checkout/v1/b         that round, design b
 *   2026-07/checkout/b    disambiguated by month
 *
 * A segment matching /^v\d+$/ or `final` is read as a round, so a design may not
 * be named `v2` or `final` — a cost worth paying for refs that never need
 * punctuation.
 */
export function resolveRef(studies: Study[], ref: string): Resolved | null {
  let parts = ref
    .replace(/\.tsx$/, '')
    .split('/')
    .filter(Boolean)

  const first = parts[0]
  const month = first !== undefined && MONTH_RE.test(first) ? first : null
  if (month !== null) parts = parts.slice(1)

  const slug = parts[0]
  if (slug === undefined) return null
  parts = parts.slice(1)

  // discover() sorts newest first, so the most recent reuse of a slug wins.
  const study = studies.find((p) => p.slug === slug && (month === null || p.month === month))
  if (study === undefined) return null

  const named = parts[0]
  let round = study.latest
  if (named !== undefined && VERSION_RE.test(named)) {
    parts = parts.slice(1)
    const found = study.rounds.find((v) => v.name === named)
    if (found === undefined) return { study, round: null, design: null, missing: named }
    round = found
  }

  const designName = parts[0]
  if (designName === undefined) return { study, round, design: null, missing: null }

  const design = round.designs.find((v) => v.name === designName)
  if (design === undefined) return { study, round, design: null, missing: designName }

  return { study, round, design, missing: null }
}

/**
 * What an export ref names — and **the ref is what decides which of the two
 * things an export builds.**
 *
 * A ref naming a round means the round, with the gallery around it; a ref naming
 * a design means that design alone. No flag, because the chrome already draws
 * exactly this distinction with `?p=` and `?d=`, and a second grammar for it
 * would be a second thing to remember. The cost is that `export <design>` no
 * longer exports the round holding it — which was never a useful reading of
 * naming a design, only the one that fell out of throwing the name away.
 *
 * Shared by the command and the dev server's publish check, so the two cannot
 * disagree about which file a ref stands for.
 */
export function exportTarget(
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
 * The next round of a study: `name` is what it is called, `dir` is where it
 * goes. They differ because the directory carries the day it was made, and only
 * the directory should — see VERSION_RE.
 */
export function nextRound(
  study: Study | undefined,
  now: Date = new Date(),
): { name: string; dir: string } {
  const name = `v${study === undefined ? 1 : study.latest.n + 1}`
  return { name, dir: `${currentDay(now)}-${name}` }
}

/**
 * The round a command should write into, as a directory.
 *
 * A directory rather than a `Round` because `discover` only reports rounds
 * that already hold a design, and setting a round up *first* is a
 * reasonable way to start a closed-space one: bring the subject in, or wire the
 * injection, and then write the designs around it.
 * So a ref that discovery cannot see is looked for on disk before giving up.
 */
export function roundDirFrom(dir: string, studies: Study[], ref: string | undefined): string {
  if (ref !== undefined) {
    const found = resolveRef(studies, ref)
    if (found !== null && found.missing === null) return found.round.dir

    const onDisk = emptyRoundDir(dir, slugify(ref.split('/')[0] ?? ref))
    if (onDisk !== null) return onDisk
    throw new Error(`no study or round matching "${ref}"`)
  }

  const newest = studies[0]
  if (newest === undefined) throw new Error('no studies yet — run `atelier new <study>` first')
  return newest.latest.dir
}

/** The newest round of a study that `discover` skipped because it holds no designs yet. */
function emptyRoundDir(dir: string, slug: string): string | null {
  const months = fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && /^\d{4}-\d{2}$/.test(entry.name))
    .map((entry) => entry.name)
    .toSorted()
    .toReversed()

  for (const month of months) {
    const study = path.join(dir, month, slug)
    if (!fs.existsSync(study)) continue
    const rounds = fs
      .readdirSync(study, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && /v\d+$/.test(entry.name))
      .map((entry) => entry.name)
      .toSorted()
    const latest = rounds.at(-1)
    if (latest !== undefined) return path.join(study, latest)
  }
  return null
}
