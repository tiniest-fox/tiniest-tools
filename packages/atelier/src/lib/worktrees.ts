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
import fs from 'node:fs'
import path from 'node:path'
import { DIR, hostRoot } from './paths.ts'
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
  const here: Worktree = { root, dir, branch: path.basename(root), current: true }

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
    .flatMap((record) => {
      const wt = record.worktree
      if (wt === undefined) return []
      const atelier = path.join(wt, DIR)
      if (!fs.existsSync(atelier)) return []
      return [{ root: wt, dir: atelier, branch: nameOf(record), current: same(wt, root) }]
    })

  // Our own checkout has an .atelier by construction — we are serving it — but a
  // path git reports may not string-match the one we were started with, and a
  // repo reached through a symlink would otherwise list itself twice.
  return found.some((wt) => wt.current) ? found : [here, ...found]
}

/**
 * The same list, each entry carrying the gallery serving it, or null.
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
    listWorktrees(dir).map(async (wt) => ({
      root: wt.root,
      dir: wt.dir,
      branch: wt.branch,
      current: wt.current,
      url: wt.current ? null : await findRunning(wt.dir),
    })),
  )
}
