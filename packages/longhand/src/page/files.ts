// # The checkout's files
//
// The checkout's files as the page finds them: a tree for the drawer, and the jump box's
// search. Pure, so the tests run them without a page.

import type { Changed, Tree } from '../serve/wire.ts'

/** A path's last part, its file name. */
export const baseName = (p: string): string => p.split('/').at(-1) ?? p
/** The folders before a path's file name, or empty at the root. */
export const dirName = (p: string): string => p.split('/').slice(0, -1).join('/')

/** A file or folder in the tree, its children folders first. */
export interface Node {
  readonly name: string
  readonly path: string
  readonly dir: boolean
  readonly children: readonly Node[]
}

/** A `Node` while `treeOf` is still adding to its children. */
interface Building {
  readonly name: string
  readonly path: string
  readonly dir: boolean
  readonly children: Building[]
}

/** Paths as a tree: folders first, then files, each by name. */
export function treeOf(paths: readonly string[]): Node {
  const root: Building = { name: '', path: '', dir: true, children: [] }
  const folders = new Map<string, Building>([['', root]])
  for (const p of paths) {
    const parts = p.split('/')
    let at = root
    parts.forEach((name, i) => {
      const full = parts.slice(0, i + 1).join('/')
      const dir = i < parts.length - 1
      const found = dir ? folders.get(full) : undefined
      if (found !== undefined) {
        at = found
        return
      }
      const node: Building = { name, path: full, dir, children: [] }
      at.children.push(node)
      if (dir) folders.set(full, node)
      at = node
    })
  }
  sortTree(root)
  return root
}

/** Sorts a tree in place: folders first, then files, each by name. */
function sortTree(n: Building): void {
  n.children.sort((a, b) => (a.dir === b.dir ? a.name.localeCompare(b.name) : a.dir ? -1 : 1))
  n.children.forEach(sortTree)
}

/** Every folder on the way to a path, so the drawer opens to the open file. */
export const ancestors = (p: string): string[] =>
  p
    .split('/')
    .slice(0, -1)
    .map((_, i, a) => a.slice(0, i + 1).join('/'))

/** A chain of folders with one folder in each is one row: `packages/kit/src`. */
export function compact(n: Node): { label: string; node: Node } {
  let label = n.name
  let at = n
  for (let only = at.children[0]; at.children.length === 1 && only?.dir === true;) {
    at = only
    label += `/${at.name}`
    only = at.children[0]
  }
  return { label, node: at }
}

/** A query as `search` compares it: lower case, without spaces. */
const squash = (q: string): string => q.toLowerCase().replace(/\s+/g, '')

/**
 * Paths whose characters hold the query's in order, best first: a file name holding the query
 * whole, then one starting with its first character, then the fewest characters skipped.
 */
export function search(q: string, paths: readonly string[], limit = 12): string[] {
  const query = squash(q)
  if (query === '') return []
  const scored: [number, string][] = []
  for (const p of paths) {
    const lp = p.toLowerCase()
    let i = 0
    let gaps = 0
    let last = -1
    for (let j = 0; j < lp.length && i < query.length; j++) {
      if (lp[j] !== query[i]) continue
      if (last >= 0) gaps += j - last - 1
      last = j
      i++
    }
    if (i < query.length) continue
    const name = baseName(lp)
    const bonus = name.includes(query) ? -1000 : name.startsWith(query[0] ?? '') ? -200 : 0
    scored.push([gaps + bonus + p.length / 10, p])
  }
  return scored
    .toSorted((a, b) => a[0] - b[0])
    .slice(0, limit)
    .map((s) => s[1])
}

/**
 * A path cut into runs, each matched by the query or not, in order, for drawing the matched
 * ones bold. By UTF-16 unit, as `search` compares them.
 */
export function matched(path: string, q: string): { text: string; hit: boolean }[] {
  const query = squash(q)
  const runs: { text: string; hit: boolean }[] = []
  let i = 0
  for (let j = 0; j < path.length; j++) {
    const c = path.charAt(j)
    const hit = i < query.length && c.toLowerCase() === query[i]
    if (hit) i++
    const last = runs.at(-1)
    if (last?.hit === hit) last.text += c
    else runs.push({ text: c, hit })
  }
  return runs
}

/** How a changed file is marked: green for new, orange for changed, red for removed. */
export type Status = 'new' | 'changed' | 'removed'

/** Each changed file's mark, by its path. */
export function statusesOf(changed: readonly Changed[]): ReadonlyMap<string, Status> {
  return new Map(
    changed.map((c) => [
      c.path,
      c.status === 'added' ? 'new' : c.status === 'deleted' ? 'removed' : 'changed',
    ]),
  )
}

/**
 * The recent files, newest first: the one just left goes to the top, and the one opened comes
 * out, since the jump box never offers the open file.
 */
export function recentAfter(recent: readonly string[], left: string | null, opened: string) {
  const kept = recent.filter((p) => p !== left && p !== opened)
  return (left === null || left === opened ? kept : [left, ...kept]).slice(0, RECENT)
}

/** How many recent files the jump box keeps. */
export const RECENT = 6

/** The file a page opens with nothing in its address: the readme, else the first change. */
export function firstFile(tree: Tree): string | null {
  if (tree.files.includes('README.md')) return 'README.md'
  return tree.changed.find((c) => c.status !== 'deleted')?.path ?? tree.files.at(0) ?? null
}

/** The files the jump box and the drawer list: in diff mode, the deleted ones too. */
export function listed(tree: Tree, diff: boolean): readonly string[] {
  if (!diff) return tree.files
  const gone = tree.changed.filter((c) => c.status === 'deleted').map((c) => c.path)
  return gone.length === 0 ? tree.files : tree.files.concat(gone).toSorted()
}
