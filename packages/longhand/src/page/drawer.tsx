// # The file drawer
//
// The file tree, in a drawer over the page's left side. It opens to the open file; in diff mode
// it is still the whole tree, each changed file with its dot. A file a save adds or deletes
// appears or goes on the next event, as the tree is read again.

import { useMemo, useState, type ReactNode } from 'react'
import { Icon } from '@tiniestfox/kit/ui/icons'
import { ancestors, compact, treeOf, type Node, type Status } from './files.ts'

/**
 * The checkout's files as a tree, its folders opened to the open file.
 *
 * A chain of folders with one folder in each is one row.
 */
export function Drawer({
  path,
  files,
  diff,
  refName,
  statuses,
  onOpen,
}: {
  path: string | null
  files: readonly string[]
  diff: boolean
  refName: string
  statuses: ReadonlyMap<string, Status>
  onOpen: (path: string) => void
}) {
  const tree = useMemo(() => treeOf(files), [files])
  const [opened, setOpened] = useState<ReadonlySet<string>>(
    () => new Set(path === null ? [] : ancestors(path)),
  )
  const toggle = (p: string): void =>
    setOpened((o) => {
      const n = new Set(o)
      if (n.has(p)) n.delete(p)
      else n.add(p)
      return n
    })
  const rows = (n: Node, depth: number): ReactNode[] =>
    n.children.flatMap((c) => {
      if (c.dir) {
        const { label, node: end } = compact(c)
        const open = opened.has(end.path)
        return [
          <button
            type="button"
            key={end.path}
            className="jf-row jf-dir"
            style={{ paddingLeft: 12 + depth * 14 }}
            aria-expanded={open}
            onClick={() => toggle(end.path)}
          >
            <span className="jf-caret" data-open={open ? '' : undefined}>
              <Icon name="chevron" size={12} />
            </span>
            <span className="jf-name">{label}</span>
          </button>,
          ...(open ? rows(end, depth + 1) : []),
        ]
      }
      const st = diff ? (statuses.get(c.path) ?? null) : null
      return [
        <button
          type="button"
          key={c.path}
          className="jf-row"
          style={{ paddingLeft: 30 + depth * 14 }}
          data-on={c.path === path ? '' : undefined}
          onClick={() => onOpen(c.path)}
        >
          <span className="jf-name">{c.name}</span>
          {st === null ? null : <span className="jf-dot" data-st={st} />}
        </button>,
      ]
    })
  return (
    <nav className="jf-drawer" aria-label="Files">
      <div className="jf-drawer-head">
        Files
        {diff ? (
          <span className="jf-drawer-note">
            {statuses.size} changed against {refName}
          </span>
        ) : null}
      </div>
      <div className="jf-rows">{rows(tree, 0)}</div>
    </nav>
  )
}
