/**
 * The other checkouts of this repository, and whether each one has a gallery up.
 *
 * A gallery is bound to a *checkout*, not just to a directory. `createViteConfig`
 * derives the `atelier` specifier, the user aliases, the Tailwind `@source` set,
 * the bare-specifier fallback and `server.fs.allow` from one `dir` and its
 * `hostRoot`, so a design that imports the branch's components only renders
 * correctly under a server booted in that branch's worktree. That is why this
 * file enumerates checkouts to *switch between* rather than roots to merge: one
 * server per worktree keeps every one of those answers single-valued.
 *
 * `notes/2026-08/who-owns-the-server.md` measured the thing that makes this cheap
 * — a second server is 21 ms of boot — and built the thing that makes it safe:
 * `findRunning` confirms which directory a listening server actually serves
 * before anyone attaches to it.
 */
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { referenceFile } from './inspiration.ts'
import { DIR, discover, hostRoot, INSPIRATION, proofStudy } from './paths.ts'
import { findRunning } from './running.ts'

/** One checkout that could hold a gallery. */
export type Worktree = {
  /** The checkout's root — where `atelier dev` would be run. */
  root: string
  /** Its `.atelier` directory, which is what a gallery's identity is. */
  dir: string
  /** The branch checked out there, or a short sha when the head is detached. */
  branch: string
  /** True for the checkout the asking server is itself serving. */
  current: boolean
  /**
   * True for the checkout git calls the repository's main worktree — the one the
   * others were added from, and the baseline `switchable` reads them against.
   *
   * False on every row when git could not be asked, which is a list of one, so
   * there is nothing to be a baseline for.
   */
  main: boolean
  /**
   * How many files are in that checkout's `.atelier/proof/`, and the second reason
   * a row survives `switchable`.
   *
   * Counted with `proofStudy` rather than a readdir of its own, so the switcher and
   * the gallery's own Proofs entry can never disagree about what a proof is —
   * `shared.*` and `_`-prefixed files are fixtures in both.
   */
  proofs: number
}

/** A worktree plus the gallery serving it right now, if there is one. */
export type LiveWorktree = Worktree & { url: string | null }

/**
 * One porcelain record. Fields are `key value` lines, `detached` and `bare` are
 * bare flags, and a blank line ends the record — that is the whole format, and
 * parsing it here rather than shelling out per worktree keeps it one git call.
 */
type Record_ = { worktree?: string; branch?: string; head?: string; bare?: boolean }

function parse(text: string): Record_[] {
  const records: Record_[] = []
  let current: Record_ = {}

  for (const line of text.split('\n')) {
    if (line === '') {
      if (current.worktree !== undefined) records.push(current)
      current = {}
      continue
    }
    const space = line.indexOf(' ')
    const key = space === -1 ? line : line.slice(0, space)
    const value = space === -1 ? '' : line.slice(space + 1)

    if (key === 'worktree') current.worktree = value
    else if (key === 'HEAD') current.head = value
    else if (key === 'branch') current.branch = value
    else if (key === 'bare') current.bare = true
  }
  if (current.worktree !== undefined) records.push(current)

  return records
}

/** `refs/heads/feature-x` → `feature-x`; a detached head → its short sha. */
function nameOf(record: Record_): string {
  const branch = record.branch
  if (branch !== undefined) return branch.replace(/^refs\/heads\//, '')
  const head = record.head
  return head === undefined ? 'detached' : head.slice(0, 7)
}

/** Same directory through symlinks, the way `findRunning` compares them. */
function same(a: string, b: string): boolean {
  try {
    return fs.realpathSync(a) === fs.realpathSync(b)
  } catch {
    return path.resolve(a) === path.resolve(b)
  }
}

/** What is sitting in that checkout's `.atelier/proof/`. Zero for no directory at all. */
function countProofs(dir: string): number {
  return proofStudy(dir)?.latest.designs.length ?? 0
}

/**
 * Every checkout of this repository that holds an `.atelier/`, in git's own
 * order — the main worktree first, then the others as they were added.
 *
 * A checkout without one is dropped rather than listed as empty: there is
 * nothing there to open, and `requireAtelierDir` would refuse to start a gallery
 * for it. Not being in a git repository at all returns just this one, which is
 * also what the switcher wants — a list of one is a list it hides.
 */
export function listWorktrees(dir: string): Worktree[] {
  const root = hostRoot(dir)
  // Named by its directory rather than its branch, because both paths that reach
  // it are ones where git could not be asked or did not answer about this
  // checkout. A directory name is always true of a worktree; a branch guessed
  // from nothing is not.
  const here: Worktree = {
    root,
    dir,
    branch: path.basename(root),
    current: true,
    main: false,
    proofs: countProofs(dir),
  }

  let text: string
  try {
    text = execFileSync('git', ['worktree', 'list', '--porcelain'], {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    })
  } catch {
    // No git, no repository, or a git too old for --porcelain. One checkout.
    return [here]
  }

  const found = parse(text)
    .filter((record) => record.bare !== true)
    .flatMap((record, index) => {
      const wt = record.worktree
      if (wt === undefined) return []
      const atelier = path.join(wt, DIR)
      if (!fs.existsSync(atelier)) return []
      // The main worktree is the first record git prints — part of the format
      // rather than a guess, and the reason this reads an index instead of
      // asking `rev-parse --git-common-dir` in a second call. Read before the
      // checkouts without an `.atelier` are dropped, so a main that has none
      // leaves the list with no baseline rather than promoting the next row.
      const main = index === 0
      return [
        {
          root: wt,
          dir: atelier,
          branch: nameOf(record),
          current: same(wt, root),
          main,
          proofs: countProofs(atelier),
        },
      ]
    })

  // Our own checkout has an .atelier by construction — we are serving it — but a
  // path git reports may not string-match the one we were started with, and a
  // repo reached through a symlink would otherwise list itself twice.
  return found.some((wt) => wt.current) ? found : [here, ...found]
}

function safeReaddir(dir: string): string[] {
  try {
    return fs.readdirSync(dir)
  } catch {
    return []
  }
}

/**
 * Everything a checkout's rounds render from, as a path and a hash of the file.
 *
 * Every `.tsx` in a round directory, not just the ones `discover` calls designs:
 * a round's `shared.tsx` and its `_`-prefixed helpers are imported by the designs
 * beside them, so a branch that touched only those has changed what every
 * specimen in that round looks like. Filtering them out here would hide exactly
 * the checkout most worth opening.
 *
 * The unit is one file, so a branch that edited a single design of a round main
 * also has reads as loudly as one that added a whole round.
 *
 * Contents rather than mtimes, and that is not a preference: git rewrites mtimes
 * on checkout, which is why a round's date lives in its directory name and not
 * on disk (see `VERSION_RE` in `src/lib/paths.ts`). A worktree added this morning
 * has today's mtime on every design it inherited unchanged.
 *
 * What this cannot see is the branch's own code. A design imports the components
 * of the checkout it sits in — that is the whole reason a gallery is bound to one
 * — so a worktree that changed only those renders differently and is not listed.
 * Following imports out of `.atelier` to find that is a build, not a readdir, and
 * the answer it would give is "the same round, against different code", which is
 * a comparison the round would be made to hold rather than something to switch to.
 */
function roundMarks(dir: string): Set<string> {
  const marks = new Set<string>()

  // Flattened rather than nested two deep, because the study a round sits under
  // says nothing here — a round's id already carries it.
  const studies = discover(dir)
  for (const round of studies.flatMap((study) => study.rounds)) {
    for (const name of safeReaddir(round.dir)) {
      if (!name.endsWith('.tsx')) continue
      let body: Buffer
      try {
        body = fs.readFileSync(path.join(round.dir, name))
      } catch {
        // A directory named `.tsx`, or a file gone between the readdir and the
        // read. Not something this checkout is offering either way.
        continue
      }
      marks.add(`${round.id}/${name}:${createHash('sha1').update(body).digest('base64')}`)
    }
  }

  // A reference counts for the same reason: gathering them is often all a checkout has so far.
  for (const study of studies) {
    for (const { n, dir: at } of study.references) {
      const file = referenceFile(at)
      // Removed since it was listed.
      if (!fs.existsSync(file)) continue
      const said = createHash('sha1').update(fs.readFileSync(file)).digest('base64')
      marks.add(`${study.id}/${INSPIRATION}/${n}:${said}`)
    }
  }

  return marks
}

/**
 * The checkouts worth offering as somewhere to go.
 *
 * `listWorktrees` enumerates; this drops the rows that would say nothing. A
 * worktree whose designs are all main's designs, unchanged, holds nothing you
 * cannot already see from here — and with several worktrees open at once those
 * rows are most of the list. What survives is the checkout you are in, the main
 * one, and any checkout holding a file main does not have or has differently.
 *
 * Main stays whether or not it differs from itself, because it is the way back.
 *
 * **A proof keeps a checkout too, and it is the second rule rather than part of
 * the first.** `roundMarks` reads `discover`, which never returns the proof, so
 * until this existed a worktree whose only difference was its proofs was dropped
 * and there was no way to reach it from the chrome. That is the wrong answer for
 * the case that produces proofs: `roundMarks` says of itself that it cannot see
 * the branch's own code, and a proof is exactly what you make when the branch's
 * own code is the thing you want to look at — a checkout can hold every one of
 * main's rounds unchanged and still be where the work is.
 *
 * **Presence, not a comparison.** Proof files are deliberately never committed, so
 * main's proofs and a branch's proofs are two unrelated scratch pads; hashing one
 * against the other would make every checkout that has ever held a proof differ,
 * which is not a signal. A count of what is there is.
 *
 * The cost is that nothing prunes a proof, so a checkout kept by this rule stays
 * kept until someone empties it. That is why the count travels to the chrome and
 * the row is marked: a row whose only reason is a proof says so, rather than
 * appearing for no visible cause.
 *
 * **Deletion is not a difference.** A checkout that only removes designs is a
 * subset of main's and is dropped: there is nothing there to look at, which is
 * the only question this list answers.
 *
 * **No baseline means no filter.** The main checkout may hold no designs at all —
 * a repo that put `.atelier/` back in its `.gitignore`, or one where nobody has
 * started a study on main yet — and it is then not in the list. Every other
 * checkout's designs are its own by construction, so there is nothing to hide
 * and this returns what it was given.
 *
 * Cost is a readdir walk and a hash per file, per checkout, and it is paid on
 * every fetch because the answer moves when anyone saves. Tens of milliseconds
 * across a handful of checkouts holding a few dozen rounds each, alongside a
 * `findRunning` per row that answers over HTTP.
 */
export function switchable(dir: string): Worktree[] {
  const all = listWorktrees(dir)

  const main = all.find((wt) => wt.main)
  if (main === undefined) return all

  const theirs = roundMarks(main.dir)
  const differs = (wt: Worktree): boolean =>
    [...roundMarks(wt.dir)].some((mark) => !theirs.has(mark))

  return all.filter((wt) => wt.current || wt.main || wt.proofs > 0 || differs(wt))
}

/**
 * The switcher's list, each entry carrying the gallery serving it, or null.
 *
 * `switchable` rather than `listWorktrees`, so a checkout that would only repeat
 * main is never probed, never sent and never drawn.
 *
 * The current checkout is deliberately not probed. It is being served by the
 * process asking, so the answer is already known — and the caller with the best
 * claim to it is the browser, which has it as `location.origin`.
 *
 * Every other probe is a `findRunning`, which reads that checkout's own record
 * and then confirms identity over HTTP. Concurrent, so the whole list costs one
 * probe timeout rather than one per worktree.
 */
export async function liveWorktrees(dir: string): Promise<LiveWorktree[]> {
  return Promise.all(
    switchable(dir).map(async (wt) => ({
      root: wt.root,
      dir: wt.dir,
      branch: wt.branch,
      current: wt.current,
      main: wt.main,
      proofs: wt.proofs,
      url: wt.current ? null : await findRunning(wt.dir),
    })),
  )
}
