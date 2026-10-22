/*
 * Files as a tree by directory, the shape a tool's file tree is drawn from (`ui/files.tsx`)
 * and printed from. Moved here from walkdown's view model, where its files page and each
 * guide concept's files are built with it, so another tool's tree folds and orders the same
 * way. No Node and no DOM, so a page and a command build the same tree.
 */

/** A directory of the tree, a lone directory folded into its parent. */
export interface FileDir<F> {
  /** `src/`'s `src`, or `app/controllers` for a folded run; `.` for the root. */
  readonly name: string
  readonly dirs: readonly FileDir<F>[]
  readonly files: readonly { readonly name: string; readonly file: F }[]
}

/**
 * Files as a tree by directory, directories before files, each by name. A directory that
 * holds one directory and nothing else is folded into it, `app/controllers/`, as `tree`
 * folds it, so a deep path does not cost a line per level.
 */
export function fileTree<F extends { readonly path: string }>(files: readonly F[]): FileDir<F> {
  const root: OpenDir<F> = { name: '.', dirs: [], files: [] }
  for (const file of files) {
    const parts = file.path.split('/')
    let dir = root
    for (const part of parts.slice(0, -1)) {
      let next = dir.dirs.find((d) => d.name === part)
      if (next === undefined) {
        next = { name: part, dirs: [], files: [] }
        dir.dirs.push(next)
      }
      dir = next
    }
    dir.files.push({ name: parts.at(-1) ?? file.path, file })
  }
  return foldDir(root, true)
}

interface OpenDir<F> {
  name: string
  dirs: OpenDir<F>[]
  files: { name: string; file: F }[]
}

const byName = (a: { name: string }, b: { name: string }): number => (a.name < b.name ? -1 : 1)

function foldDir<F>(d: OpenDir<F>, top: boolean): FileDir<F> {
  const dirs = d.dirs.toSorted(byName).map((x) => foldDir(x, false))
  const only = dirs[0]
  if (!top && only !== undefined && dirs.length === 1 && d.files.length === 0) {
    return { ...only, name: `${d.name}/${only.name}` }
  }
  return { name: d.name, dirs, files: d.files.toSorted(byName) }
}
