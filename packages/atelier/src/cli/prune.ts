import fs from 'node:fs'
import path from 'node:path'
import type { OpenStore } from '@tiniestfox/kit/archive/shelf'
import { parseArgs } from '@tiniestfox/kit/args'
import { onlyHere } from '../archive/kept.ts'
import {
  type Design,
  DIR,
  discover,
  EXPORTS,
  hostRoot,
  PROOF,
  requireAtelierDir,
  resolveRef,
  type Round,
  type Study,
} from '../lib/paths.ts'

/**
 * What is taking up room in here, and the one command that removes any of it.
 *
 * **It reports by default and deletes only what you name.** Nothing here runs on
 * a timer and nothing goes by age, which was a deliberate call rather than an
 * omission: a round's value does not decay on a schedule, and the rounds worth
 * keeping longest are exactly the ones some shipped comment points at — an
 * age-based sweep would cut those first, three months after the comment was
 * written, which is when nobody remembers why it mattered. What actually rots is
 * a round's *rendering*, and that is a question for `check`, not for a calendar.
 *
 * So the judgement stays with the person, and this command's job is to give them
 * the number they need to make it. The split it draws is the one that matters:
 * what regenerates and what does not. `--derived` is the call nobody has to think
 * about, because everything it removes comes back on demand.
 */

/**
 * Bytes at `target`, following nothing and counting files only.
 *
 * A file answers for itself, because the smallest thing this command removes is
 * four files rather than a directory.
 */
function bytesUnder(target: string): number {
  const stat = fs.statSync(target, { throwIfNoEntry: false })
  if (stat === undefined) return 0
  if (!stat.isDirectory()) return stat.isFile() ? stat.size : 0
  let total = 0
  for (const entry of fs.readdirSync(target, { withFileTypes: true })) {
    const full = path.join(target, entry.name)
    if (entry.isDirectory()) total += bytesUnder(full)
    else if (entry.isFile()) total += fs.statSync(full).size
  }
  return total
}

/** Every `.shots/` in the tree — they sit inside rounds, not at the root. */
function shotDirs(dir: string): string[] {
  const found: string[] = []
  const walk = (at: string): void => {
    for (const entry of fs.readdirSync(at, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue
      const full = path.join(at, entry.name)
      if (entry.name === '.shots') found.push(full)
      else walk(full)
    }
  }
  if (fs.existsSync(dir)) walk(dir)
  return found
}

function human(bytes: number): string {
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`
  if (bytes >= 1e6) return `${(bytes / 1e6).toFixed(1)} MB`
  if (bytes >= 1e3) return `${Math.round(bytes / 1e3)} KB`
  return `${bytes} B`
}

type Bucket = { label: string; dirs: string[]; bytes: number; note: string }

function bucket(label: string, dirs: string[], note: string): Bucket {
  const present = dirs.filter((d) => fs.existsSync(d))
  return { label, dirs: present, bytes: present.reduce((n, d) => n + bytesUnder(d), 0), note }
}

/**
 * The three categories `--derived` removes, and the reason it is safe.
 *
 * Every one of them is written by a command and rewritten by the next run of it.
 * `.shots/` is a render of the defaults, `.exports/` is a build of a round, and
 * `.cache/` belongs to the dev server. None of them carries an argument, which
 * is the only thing in this directory that cannot be made again.
 */
function derivedBuckets(dir: string): Bucket[] {
  return [
    bucket('.shots/', shotDirs(dir), 'rendered by `atelier shot`'),
    bucket('.exports/', [path.join(dir, EXPORTS)], 'built by `atelier export`'),
    bucket('.cache/', [path.join(dir, '.cache')], "the dev server's"),
  ]
}

/** How many files a refusal names before it only counts them. */
const NAMED = 5

/**
 * The refusal, shared, because every branch that deletes owes the same one.
 *
 * There is no undo here, so the command stops and says so rather than asking a question nobody
 * reads. It names the files and what would make deleting them safe, and `--force` is for
 * somebody who has read that. Asked of git and the archive in `../archive/kept.ts`.
 */
async function refuseOnlyCopies(
  dir: string,
  study: Study,
  targets: string[],
  label: string,
  open: OpenStore | undefined,
): Promise<void> {
  const { files, archive } = await onlyHere(dir, study, targets, open)
  if (files.length === 0) return

  const more = files.length > NAMED ? [`and ${files.length - NAMED} more`] : []
  const why =
    typeof archive === 'object'
      ? [`The archive could not be checked, so nothing counts as archived — ${archive.unread}`]
      : []
  const fix =
    archive === 'none'
      ? 'Commit it or name an archive to keep it in'
      : `Keep it with \`atelier archive ${study.id}\``
  throw new Error(
    [
      `${label} was not deleted — these are in neither git nor an archive, so this is the only copy:`,
      ...[...files.slice(0, NAMED), ...more].map((line) => `  ${line}`),
      ...why,
      `${fix}, or pass --force to lose it for good.`,
    ].join('\n  '),
  )
}

function remove(targets: string[]): number {
  let freed = 0
  for (const target of targets) {
    freed += bytesUnder(target)
    fs.rmSync(target, { recursive: true, force: true })
  }
  return freed
}

/**
 * Everything one design owns, filtered to what is actually there.
 *
 * A design is not one file, which is the whole reason this is a command rather
 * than advice to run `rm`. Deleting the `.tsx` by hand leaves the saved values,
 * their thumbnail and the review shot behind, and the JSON is the one that
 * matters: it is the only one of the four carrying an argument, and the chrome
 * will happily go on listing it under a design that no longer exists.
 */
function designPaths(round: Round, design: Design): string[] {
  return [
    design.file,
    path.join(round.savedDir, `${design.name}.json`),
    path.join(round.savedDir, `${design.name}.png`),
    path.join(round.shotsDir, `${design.name}.png`),
  ].filter((file) => fs.existsSync(file))
}

type Row = { id: string; bytes: number; rounds: number; references: number }

/**
 * Least recently worked on first.
 *
 * Not "oldest": a study's `created` is the *newest* of its rounds, so what this
 * sorts by is when someone last opened it. That is the better question anyway.
 * A study begun in July and still being revised in August is live work, and its
 * start date says nothing about whether it can go.
 *
 * Sizes exclude `.shots/`, which is counted once in the derived bucket above.
 * Charging a study for a render it did not ask for would put the biggest number
 * beside whichever one happened to be screenshotted most.
 */
function studyRows(studies: Study[]): Row[] {
  return studies
    .map((study) => ({
      id: `${study.month}/${study.slug}`,
      bytes: bytesUnder(study.dir) - shotDirs(study.dir).reduce((n, d) => n + bytesUnder(d), 0),
      created: study.created,
      rounds: study.rounds.length,
      references: study.references.length,
    }))
    .toSorted((a, b) => a.created - b.created)
}

function report(dir: string, studies: Study[]): void {
  const derived = derivedBuckets(dir)
  const derivedTotal = derived.reduce((n, b) => n + b.bytes, 0)
  const proofBytes = bytesUnder(path.join(dir, PROOF))
  const rows = studyRows(studies)
  const kept = rows.reduce((n, r) => n + r.bytes, 0)

  console.log(`\n  ${DIR} — ${human(derivedTotal + kept + proofBytes)}\n`)

  const left = Math.max(...derived.map((b) => b.label.length), PROOF.length + 1)
  const row = (label: string, bytes: number, note: string): void => {
    console.log(`    ${label.padEnd(left)}  ${human(bytes).padStart(8)}   ${note}`)
  }

  console.log('  regenerated on demand')
  for (const b of derived) row(b.label, b.bytes, b.note)
  row('', derivedTotal, 'atelier prune --derived')

  if (proofBytes > 0) {
    console.log('\n  thrown away when you have your answer')
    row(`${PROOF}/`, proofBytes, 'atelier prune proof')
  }

  if (rows.length === 0) {
    console.log()
    return
  }

  const wide = Math.max(...rows.map((r) => r.id.length))
  console.log('\n  the record — least recently worked on first, and only you remove these')
  for (const r of rows) {
    const rounds = `${r.rounds} round${r.rounds === 1 ? '' : 's'}`
    const references = r.references === 1 ? '1 reference' : `${r.references} references`
    // References are often most of a study's size, so a row says it has them.
    const holds =
      r.rounds === 0 ? references : r.references === 0 ? rounds : `${rounds}, ${references}`
    console.log(`    ${r.id.padEnd(wide)}  ${human(r.bytes).padStart(8)}   ${holds}`)
  }
  console.log(`\n    atelier prune <study>  ·  <study>/<round>  ·  <study>/<round>/<design>\n`)
}

export async function prune(argv: string[], cwd: string, open?: OpenStore): Promise<void> {
  const { flags, positional } = parseArgs(argv, { booleans: ['derived', 'force'] })
  const dir = requireAtelierDir(cwd)
  const root = hostRoot(dir)
  const studies = discover(dir)
  const force = flags['force'] === true

  if (flags['derived'] === true) {
    const dirs = derivedBuckets(dir).flatMap((b) => b.dirs)
    if (dirs.length === 0) {
      console.log(`\n  nothing derived in ${DIR} — already clean\n`)
      return
    }
    const n = dirs.length
    console.log(`\n  freed ${human(remove(dirs))} — ${n} director${n === 1 ? 'y' : 'ies'}\n`)
    return
  }

  const ref = positional[0]
  if (ref === undefined) {
    report(dir, studies)
    return
  }

  if (ref === PROOF) {
    const target = path.join(dir, PROOF)
    if (!fs.existsSync(target)) throw new Error(`no ${DIR}/${PROOF}/ here`)
    console.log(`\n  freed ${human(remove([target]))} — ${DIR}/${PROOF}/\n`)
    return
  }

  const found = resolveRef(studies, ref)
  if (found === null) throw new Error(`no study matching "${ref}"`)
  if (found.missing !== null) throw new Error(`no "${found.missing}" in ${found.study.slug}`)

  /*
   * A design ref removes that design, and it has to be read here rather than
   * fall through: the study branch below keys off the *round* segment, so
   * `checkout/ledger` once read as "no round named, therefore the study" and
   * took the whole thing — every design in it, exit 0, the design it had
   * already resolved thrown away. A ref that names one design deleting twenty
   * is the failure this ordering exists to make impossible.
   */
  if (found.design !== null) {
    const { design, round } = found

    /*
     * The last design cannot go, because `discover` skips a round with none in
     * it. What would be left is a directory holding notes and fixtures that
     * nothing lists, no ref reaches and no report counts — deleted only by
     * somebody who happens to look. Removing the round is the honest form of
     * that gesture, so this asks for it rather than doing it unasked.
     */
    if (round.designs.length === 1) {
      throw new Error(
        `${design.name} is the only design in ${round.id} — removing it would leave a round\n` +
          `  that nothing lists. atelier prune ${round.id} removes the round itself.`,
      )
    }

    const targets = designPaths(round, design)
    const label = path.relative(root, design.file)
    if (!force) await refuseOnlyCopies(dir, found.study, targets, label, open)
    console.log(`\n  freed ${human(remove(targets))} — ${label}\n`)
    return
  }

  /*
   * A bare ref means the study, not its newest round. Everywhere else in the CLI
   * it means the round — `read checkout` opens the latest — and the inversion is
   * deliberate, because the two commands are asking different questions. Opening
   * the newest of something is the obvious default; deleting the newest of
   * something and leaving the rest is a thing almost nobody means. Naming the
   * round explicitly is how you say you meant it.
   *
   * The study takes its references with it; a round leaves them, since they belong to no round.
   */
  const named = /\/(?:v\d+|final)/.test(ref)
  const target = named && found.round !== null ? found.round.dir : found.study.dir
  const label = path.relative(root, target)

  if (!force) await refuseOnlyCopies(dir, found.study, [target], label, open)
  console.log(`\n  freed ${human(remove([target]))} — ${label}\n`)
}
