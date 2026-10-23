import fs from 'node:fs'
import path from 'node:path'
import type { RecordFiles } from '../record/load.ts'
import { git } from './git.ts'

/*
 * A record travels as a commit on `refs/margin/<n>` in the pull request's own repository:
 * its folder as the commit's tree, and the head and merge base it was written at as `Head:`
 * and `Base:` trailers, written by `push` after its check, never typed by an agent. Each
 * push is a new commit on top of the last, so earlier records stay readable and a push that
 * races another is refused rather than overwriting it. Hidden refs are skipped by a plain
 * `git fetch`, so the reviewer's side names each one it needs.
 *
 * The head and merge base the trailers name are the record commit's parents too, after the
 * previous record. A trailer alone keeps nothing alive: once the author rebases and
 * force-pushes, the old head is on no branch, a fresh clone never receives it and the
 * remote's garbage collection may drop it — and the staleness test diffs from it. As
 * parents they travel with every fetch of the ref and live as long as it does. So the
 * first parent is the previous record only when it carries a `Head:` trailer; the first
 * record's first parent is its head, and whatever walks the stack stops there.
 */

export const recordRef = (pr: number): string => `refs/margin/${pr}`
/** Where the pull request's head is fetched to, so the reviewer needs no checkout of it. */
const headRef = (pr: number): string => `refs/margin/pull/${pr}`

/** The record's place in history: its commit, and the head and merge base it describes. */
export interface Stamp {
  readonly commit: string
  readonly head: string
  readonly base: string
}

/** What `ls-remote` says the remote holds at `ref`, or null. */
function remoteSha(repo: string, remote: string, ref: string): string | null {
  const line = git(repo, ['ls-remote', remote, ref])
  return line === '' ? null : (line.split(/\s+/)[0] ?? null)
}

export interface PushOptions {
  readonly repo: string
  /** The record folder. */
  readonly dir: string
  readonly pr: number
  readonly remote: string
  readonly head: string
  readonly base: string
}

export type Pushed =
  | { readonly pushed: true; readonly stamp: Stamp; readonly parent: string | null }
  | { readonly pushed: false; readonly stamp: Stamp }

/** Commits the folder on top of the remote's last record and pushes it, unless nothing changed. */
export function pushRecord(o: PushOptions): Pushed {
  const ref = recordRef(o.pr)
  const remote = remoteSha(o.repo, o.remote, ref)
  if (remote !== null) git(o.repo, ['fetch', '--no-tags', '-q', o.remote, `+${ref}:${ref}`])
  const tree = treeOf(o.repo, o.dir)
  if (remote !== null) {
    const last = stampOf(o.repo, remote)
    const lastTree = git(o.repo, ['rev-parse', `${remote}^{tree}`])
    if (lastTree === tree && last.head === o.head && last.base === o.base)
      return { pushed: false, stamp: last }
  }
  const message = `margin: record for #${o.pr}\n\nHead: ${o.head}\nBase: ${o.base}\n`
  const parents = [...new Set([...(remote === null ? [] : [remote]), o.head, o.base])]
  const parent = parents.flatMap((p) => ['-p', p])
  const commit = git(o.repo, ['commit-tree', tree, ...parent, '-F', '-'], message)
  git(o.repo, ['update-ref', ref, commit])
  try {
    git(o.repo, ['push', '-q', o.remote, `${ref}:${ref}`])
  } catch (err) {
    throw new Error(
      `the remote's ${ref} moved while pushing — another record was pushed. Run margin push again to build on it`,
      { cause: err },
    )
  }
  return { pushed: true, stamp: { commit, head: o.head, base: o.base }, parent: remote }
}

/** The folder's files as a tree object: a record is flat, so one `mktree` holds it. */
function treeOf(repo: string, dir: string): string {
  const entries = fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isFile() && !e.name.startsWith('.'))
    .map((e) => {
      const blob = git(
        repo,
        ['hash-object', '-w', '--stdin'],
        fs.readFileSync(path.join(dir, e.name), 'utf8'),
      )
      return `100644 blob ${blob}\t${e.name}`
    })
  return git(repo, ['mktree'], `${entries.join('\n')}\n`)
}

/** A record commit's stamp, read from its trailers. */
export function stampOf(repo: string, commit: string): Stamp {
  const body = git(repo, ['cat-file', 'commit', commit])
  const trailer = (key: string): string => {
    const m = new RegExp(`^${key}: ([0-9a-f]{40,64})$`, 'm').exec(body)
    if (m?.[1] === undefined)
      throw new Error(`${commit} carries no ${key}: trailer; it was not written by margin push`)
    return m[1]
  }
  return { commit, head: trailer('Head'), base: trailer('Base') }
}

/** A record commit's tree as a record's files. */
export function commitFiles(repo: string, commit: string): RecordFiles {
  const names = git(repo, ['ls-tree', '--name-only', commit])
    .split('\n')
    .filter((n) => n !== '')
  return {
    names: () => names,
    read: (name) =>
      names.includes(name) ? git(repo, ['cat-file', 'blob', `${commit}:${name}`]) : null,
  }
}

export interface Fetched {
  readonly stamp: Stamp
  /** The pull request's head as the remote has it now. */
  readonly head: string
  /** The base branch's tip, fetched beside it. */
  readonly baseTip: string
}

/**
 * The record, the pull request's head and the base branch, fetched from `remote`. Throws
 * when the remote holds no record for the pull request.
 */
export function fetchRecord(repo: string, remote: string, pr: number, baseBranch: string): Fetched {
  const ref = recordRef(pr)
  if (remoteSha(repo, remote, ref) === null)
    throw new Error(
      `${remote} has no record for #${pr}: its author's agent writes one and runs margin push`,
    )
  const tracking = `refs/remotes/${remote}/${baseBranch}`
  git(repo, [
    'fetch',
    '--no-tags',
    '-q',
    remote,
    `+${ref}:${ref}`,
    `+refs/pull/${pr}/head:${headRef(pr)}`,
    `+refs/heads/${baseBranch}:${tracking}`,
  ])
  const sha = (r: string): string => git(repo, ['rev-parse', '--verify', `${r}^{commit}`])
  return { stamp: stampOf(repo, sha(ref)), head: sha(headRef(pr)), baseTip: sha(tracking) }
}
