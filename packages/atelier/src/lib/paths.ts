import fs from 'node:fs'
import path from 'node:path'
import { packageRoot } from '@tiniestfox/kit/paths'

export const PKG_ROOT = packageRoot(import.meta.url)
export const APP_ROOT = path.join(PKG_ROOT, 'app')
export const TEMPLATES = path.join(PKG_ROOT, 'templates')
/** The chrome's base stylesheet, which the Vite plugin serves with the theme appended. */
export const CHROME_CSS = path.join(APP_ROOT, 'chrome.css')

/**
 * Where `app/` finds `@tiniestfox/kit`, which Vite resolves through an alias because `app/`
 * is compiled inside the host repository, where the kit is not installed. A checkout has it
 * linked into `node_modules`, and its source is what to serve, so an edit to the kit shows
 * on reload. A published package does not have it, and serves what `kit-vendor` compiled
 * into `dist/kit/`.
 */
function kitRoot(): string {
  const linked = path.join(PKG_ROOT, 'node_modules', '@tiniestfox', 'kit', 'src')
  return fs.existsSync(linked) ? fs.realpathSync(linked) : path.join(PKG_ROOT, 'dist', 'kit')
}

export const KIT_ROOT = kitRoot()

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

/**
 * The folder of a study's references, beside its rounds.
 *
 * Its own level rather than a round, because one set serves every round. What is inside a
 * reference is `src/lib/inspiration.ts`'s to read and write; this file knows only where they are,
 * since a study can be nothing but its references and `discover` has to see it.
 */
export const INSPIRATION = 'inspiration'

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

/** Where one reference is. What it says is read by `src/lib/inspiration.ts`. */
export type ReferenceDir = {
  /** Fixed when it was added, and never given to another. */
  n: number
  dir: string
  /** Local midnight of the day it was added. */
  created: number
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
  /** The round a bare ref means, or null for a study that so far holds only its set of references. */
  latest: Round | null
  /** By number, which is the order they were added in. */
  references: ReferenceDir[]
  /**
   * Whether it has a set of references, which one emptied by removing them all still is: its notes
   * stand, and its numbers are never given out again. Ask this, not how many there are.
   */
  gathered: boolean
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
 * Where a round's notes live, and a reference's.
 *
 * Here rather than beside its readers, because it now has three of them — `atelier
 * note` writing one line, `atelier brief` reading them all back, and the chrome's
 * `/__atelier/note` landing a review pass. The plugin is forbidden from importing a
 * command (`no-restricted-imports`, and the message is right: a plugin is
 * configuration, not a command), so a path shared by both halves belongs with the
 * other paths.
 */
export function notesFile(home: { dir: string }): string {
  return path.join(home.dir, 'notes.md')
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

/** `2026-12-29-3`: a reference, and the day it was added, for the reason a round carries one. */
const REFERENCE_RE = /^(\d{4}-\d{2}-\d{2})-(\d+)$/

/** Every reference under one study directory, by number. */
function readReferences(studyDir: string): ReferenceDir[] {
  const home = path.join(studyDir, INSPIRATION)
  return safeReaddir(home)
    .flatMap((entry) => {
      const match = entry.isDirectory() ? REFERENCE_RE.exec(entry.name) : null
      return match === null
        ? []
        : [
            {
              n: Number(match[2]),
              dir: path.join(home, entry.name),
              created: createdFrom(match[1]),
            },
          ]
    })
    .toSorted((a, b) => a.n - b.n)
}

/**
 * The day a set with no references left was last added to, or null when there is no set.
 *
 * It is one for as long as it holds notes or numbers it has given out. A number's file says the
 * day; one that says none counts from the start of the study's month.
 */
function emptiedSet(studyDir: string, month: string): number | null {
  const home = path.join(studyDir, INSPIRATION)
  const numbers = path.join(home, 'numbers')
  const given = safeReaddir(numbers).filter(({ name }) => /^\d+$/.test(name))
  if (given.length === 0 && !fs.existsSync(notesFile({ dir: home }))) return null
  return given
    .map(({ name }) => createdFrom(fs.readFileSync(path.join(numbers, name), 'utf8').trim()))
    .reduce((day, one) => Math.max(day, one), createdFrom(`${month}-01`))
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
 * A study may hold references and no round yet: gathering them comes before the first design. It
 * stays a study when those are all removed, since what was said about them still stands.
 * It is listed all the same, with a null `latest`, so a command that needs a round can say what
 * is missing instead of quietly answering about some other study.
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
      const latest = rounds.findLast((round) => !round.final) ?? rounds.at(-1) ?? null
      const references = readReferences(studyDir)
      const emptied = references.length === 0 ? emptiedSet(studyDir, month) : null
      const gathered = references.length > 0 || emptied !== null
      if (latest === null && !gathered) continue

      studies.push({
        id: studyId,
        month,
        slug,
        title: slug.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase()),
        dir: studyDir,
        // A study is filed by its newest round, not its first: opening
        // another round is the gesture that says you are working on this again,
        // so it belongs with today's work rather than with the day it began. Adding a
        // reference says the same thing.
        created: [...rounds, ...references].reduce(
          (day, one) => Math.max(day, one.created),
          emptied ?? 0,
        ),
        rounds,
        latest,
        references,
        gathered,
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
export function proofStudy(dir: string): (Study & { latest: Round }) | null {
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
    references: [],
    gathered: false,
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
  /** The study is there and has no round yet, so the ref got as far as it can. */
  | { study: Study; round: null; design: null; missing: null }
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
  if (round === null) return { study, round, design: null, missing: parts[0] ?? null }

  const designName = parts[0]
  if (designName === undefined) return { study, round, design: null, missing: null }

  const design = round.designs.find((v) => v.name === designName)
  if (design === undefined) return { study, round, design: null, missing: designName }

  return { study, round, design, missing: null }
}

/** The study a ref names on its own, `checkout` or `2026-07/checkout`, or null. */
export function studyNamed(studies: Study[], ref: string): Study | null {
  return studies.find(({ id, slug }) => ref === slug || ref === id) ?? null
}

/** A study's latest round, or the reason a command that needs one stops. */
export function roundOf(study: Study): Round {
  if (study.latest !== null) return study.latest
  throw new Error(
    `${study.id} has no round yet, and this needs one — \`atelier new ${study.slug}\` opens v1`,
  )
}

/**
 * What an optional ref names, for a command that needs a round: the one named, or the newest
 * study's latest. Anything short of that throws.
 *
 * **For an export, the ref decides which of two things is built.** One naming a round means the
 * round, with the gallery around it; one naming a design means that design alone. The chrome
 * draws the same distinction with `?p=` and `?d=`, so a flag would be a second grammar for it.
 * The command and the dev server's publish check both ask here, so they agree on the file.
 */
export function locate(
  studies: Study[],
  ref: string | undefined,
): { study: Study; round: Round; design: Design | null } {
  const newest = studies[0]
  if (newest === undefined) throw new Error('no studies yet — run `atelier new <study>`')
  if (ref === undefined) return { study: newest, round: roundOf(newest), design: null }

  const found = resolveRef(studies, ref)
  if (found === null) throw new Error(`no study or design matching "${ref}"`)
  // Asked first: with no round at all, "v1 is not in checkout" would hide the reason.
  roundOf(found.study)
  if (found.missing !== null || found.round === null) {
    throw new Error(`"${found.missing ?? ref}" is not in ${found.round?.id ?? found.study.id}`)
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
  const name = `v${(study?.latest?.n ?? 0) + 1}`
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
    if (found !== null && found.missing === null && found.round !== null) return found.round.dir

    const onDisk = emptyRoundDir(dir, slugify(ref.split('/')[0] ?? ref))
    if (onDisk !== null) return onDisk
    if (found !== null) roundOf(found.study)
    throw new Error(`no study or round matching "${ref}"`)
  }

  const newest = studies[0]
  if (newest === undefined) throw new Error('no studies yet — run `atelier new <study>` first')
  if (newest.latest !== null) return newest.latest.dir
  return emptyRoundDir(dir, newest.slug) ?? roundOf(newest).dir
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
