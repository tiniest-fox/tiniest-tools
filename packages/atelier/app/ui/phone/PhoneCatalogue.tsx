// # Components, at phone width
//
// The catalogue as lists of folders and components, and where Back goes from each.

import { catalogue, type CatalogueEntry } from 'virtual:atelier-manifest'
import { Icon } from '@tiniestfox/kit/ui/icons'
import { dirOf, nodeAt, titled, trailTo, tree, under, type Node } from '../Catalogue'

/** A count and its noun, plural unless there is one. */
const tally = (n: number, noun: string): string => `${n} ${noun}${n === 1 ? '' : 's'}`

/** What can be drawn, then what is waiting on a value: the order the desk's sections take. */
function ordered(entries: CatalogueEntry[]): CatalogueEntry[] {
  return [
    ...entries.filter((entry) => entry.blockedBy === null),
    ...entries.filter((entry) => entry.blockedBy !== null),
  ]
}

/** The components beside one in its folder, itself included, in the order the list has them. */
export function siblingsOf(entry: CatalogueEntry): CatalogueEntry[] {
  return ordered(nodeAt(dirOf(entry.id))?.entries ?? [entry])
}

/** The level above an address: a folder, or the front list, whose path is empty. */
export function aboveOf(path: string): { path: string; name: string } {
  const trail = trailTo(path)
  // An address naming nothing gets a trail that stops at the nearest folder there is.
  const up = trail.at(-1)?.path === path ? trail.at(-2) : trail.at(-1)
  return up === undefined || up.path === ''
    ? { path: '', name: 'Components' }
    : { path: up.path, name: up.label }
}

/** What the header says over the front list. */
export function catalogueLine(): string {
  const roots = tree()
  if (roots.length === 0) return 'None yet'
  return `${roots.flatMap(under).length} in ${tally(roots.length, 'folder')}`
}

/**
 * The catalogue at phone width: folders, then the components in one.
 *
 * A folder holding both says so with a band over each, since the two behave differently: one
 * goes deeper and one opens. The desk's third section, the components waiting on a value, is
 * a line on the row here and their place at the end of the list.
 */
export function PhoneCatalogue({ path, onOpen }: { path: string; onOpen: (to: string) => void }) {
  const node = path === '' ? null : nodeAt(path)
  if (path !== '' && node === null && catalogue.length > 0) {
    return (
      <p className="at-phone__empty">
        No folder or component at <code>{path}</code>.
      </p>
    )
  }
  // Told what to do about it wherever in an empty catalogue the address pointed.
  const dirs = node === null ? tree() : node.dirs
  const entries = node === null ? [] : ordered(node.entries)
  if (dirs.length === 0 && entries.length === 0) {
    return (
      <p className="at-phone__empty">
        This repository lists no components. Name the folders that hold them under{' '}
        <code>catalogue</code> in <code>.atelier/atelier.config.json</code>.
      </p>
    )
  }
  const both = dirs.length > 0 && entries.length > 0
  return (
    <div className="at-phone__library">
      {both && <Band name="Folders" count={dirs.length} />}
      {dirs.map((dir) => (
        <Row
          key={dir.path}
          name={titled(dir.path)}
          line={folderLine(dir)}
          to={dir.path}
          onOpen={onOpen}
        />
      ))}
      {both && <Band name="Components" count={entries.length} />}
      {entries.map((entry) => (
        <Row
          key={entry.id}
          name={entry.name}
          line={
            entry.blockedBy === null
              ? tally(entry.knobs.length, 'prop')
              : `needs a value for ${entry.blockedBy}`
          }
          to={entry.id}
          onOpen={onOpen}
        />
      ))}
    </div>
  )
}

/** How many components are under a folder, however deep, and how many cannot be drawn yet. */
function folderLine(dir: Node): string {
  const all = under(dir)
  const short = all.filter((entry) => entry.blockedBy !== null).length
  return `${tally(all.length, 'component')}${short > 0 ? ` · ${short} ${short === 1 ? 'needs' : 'need'} a value` : ''}`
}

/** The line over one kind of row, where a folder holds both. */
function Band({ name, count }: { name: string; count: number }) {
  return (
    <div className="at-phone__day">
      <span>{name}</span>
      <span>{count}</span>
    </div>
  )
}

/** A folder or a component, and one fact about it. */
function Row({
  name,
  line,
  to,
  onOpen,
}: {
  name: string
  line: string
  to: string
  onOpen: (to: string) => void
}) {
  return (
    <button type="button" className="at-phone__study" onClick={() => onOpen(to)}>
      <span className="at-phone__studyText">
        <span className="at-phone__studyName at-phone__file">{name}</span>
        <span className="at-phone__studyMeta">{line}</span>
      </span>
      <Icon name="chevron" size={16} />
    </button>
  )
}
