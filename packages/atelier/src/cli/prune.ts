import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { parseArgs } from '../lib/args.ts'
import {
  DIR,
  discover,
  hostRoot,
  PROOF,
  requireAtelierDir,
  resolveRef,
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

/** Bytes under `dir`, following nothing and counting files only. */
function bytesUnder(dir: string): number {
  if (!fs.existsSync(dir)) return 0
  let total = 0
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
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
    bucket('.exports/', [path.join(dir, '.exports')], 'built by `atelier export`'),
    bucket('.cache/', [path.join(dir, '.cache')], "the dev server's"),
  ]
}

/** git, or `null` when it fails — which includes "this is not a repo". */
function git(cwd: string, args: string[]): string | null {
  try {
    return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
  } catch {
    return null
  }
}

/**
 * Is everything under `target` already safe in git?
 *
 * This is the whole safety net, and it is the reason committing `.atelier/` and
 * having a `prune` are the same change rather than two: once a study is in
 * history, deleting the directory is recoverable and needs no ceremony. Where it
 * is *not* — a repo without git, a study never committed, edits not yet saved —
 * there is no undo, so the command stops and says so rather than asking a
 * question nobody reads.
 *
 * Ignored files are not reported by `git status`, so a derived directory always
 * looks clean here. That is correct: it regenerates, so git holding a copy of it
 * would prove nothing either way.
 */
function unsaved(root: string, target: string): boolean {
  const out = git(root, ['status', '--porcelain', '--', target])
  return out === null || out.trim() !== ''
}

function remove(dirs: string[]): number {
  let freed = 0
  for (const dir of dirs) {
    freed += bytesUnder(dir)
    fs.rmSync(dir, { recursive: true, force: true })
  }
  return freed
}

type Row = { id: string; bytes: number; rounds: number }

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
    console.log(`    ${r.id.padEnd(wide)}  ${human(r.bytes).padStart(8)}   ${rounds}`)
  }
  console.log(`\n    atelier prune <study>  ·  atelier prune <study>/<round>\n`)
}

export function prune(argv: string[], cwd: string): void {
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
   * A bare ref means the study, not its newest round. Everywhere else in the CLI
   * it means the round — `read checkout` opens the latest — and the inversion is
   * deliberate, because the two commands are asking different questions. Opening
   * the newest of something is the obvious default; deleting the newest of
   * something and leaving the rest is a thing almost nobody means. Naming the
   * round explicitly is how you say you meant it.
   */
  const named = /\/(?:v\d+|final)/.test(ref)
  const target = named ? found.round.dir : found.study.dir
  const label = path.relative(root, target)

  if (!force && unsaved(root, target)) {
    throw new Error(
      `${label} has changes git does not have — deleting it would be the only copy gone.\n` +
        `  Commit it first, or pass --force if that is what you want.`,
    )
  }

  console.log(`\n  freed ${human(remove([target]))} — ${label}\n`)
}
