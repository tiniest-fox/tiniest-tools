// # The jump box
//
// The jump box, opened over the page: before you type, recent files and files changed against
// the base, changed first in diff mode; typing searches every file, the matched characters in
// bold; after `#` it searches the open file's sections.

import { useState, type ReactNode } from 'react'
import { baseName, dirName, matched, search, type Status } from './files.ts'
import { plain, type Group } from './outline.ts'

/** How many changed files are listed before you type; the rest are a search away. */
const CHANGED_SHOWN = 6

/** One line the jump box lists, and what choosing it does. */
interface Row {
  readonly key: string
  readonly go: () => void
  readonly main: ReactNode
  readonly sub: ReactNode
  readonly st: Status | null
}

/** A path with the query's matched characters bold. */
function Hit({ path, q }: { path: string; q: string }) {
  return <>{matched(path, q).map((r, i) => (r.hit ? <b key={i}>{r.text}</b> : r.text))}</>
}

/** What the jump box lists, and what choosing a file or a section asks the page to do. */
export interface JumpProps {
  readonly path: string | null
  readonly diff: boolean
  readonly refName: string
  readonly files: readonly string[]
  readonly recent: readonly string[]
  /** The changed files in path order. */
  readonly changed: readonly string[]
  readonly statuses: ReadonlyMap<string, Status>
  readonly outline: readonly Group[]
  readonly onOpen: (path: string) => void
  readonly onSection: (id: string) => void
}

/** A titled group of rows: recent, changed, matched files, or sections. */
interface Listing {
  readonly title: string
  readonly rows: readonly Row[]
}

/** The open file's regions and sections whose names hold `term`. */
function sectionsOf(props: JumpProps, term: string): Listing {
  const named: { id: string; text: string; sub: string; st: Status | null }[] = []
  for (const g of props.outline) {
    if (g.id !== null) named.push({ id: g.id, text: g.title, sub: 'region', st: null })
    for (const e of g.entries)
      if (e.id !== null)
        named.push({ id: e.id, text: e.name, sub: e.gloss ?? e.kind, st: e.status })
  }
  const { path, onSection } = props
  return {
    title: path === null ? 'Sections' : `Sections in ${baseName(path)}`,
    rows: named
      .filter((s) => plain(s.text).toLowerCase().includes(term))
      .map((s) => ({
        key: s.id,
        go: () => onSection(s.id),
        main: plain(s.text),
        sub: s.sub,
        st: s.st,
      })),
  }
}

/** What the jump box lists for a query. */
function listingsOf(props: JumpProps, q: string): Listing[] {
  const { path, diff, refName, files, recent, changed, statuses, onOpen } = props
  const fileRow = (p: string, query = ''): Row => ({
    key: p,
    go: () => onOpen(p),
    main: baseName(p),
    sub: query === '' ? dirName(p) || 'the checkout’s root' : <Hit path={p} q={query} />,
    st: statuses.get(p) ?? null,
  })
  if (q.startsWith('#')) return [sectionsOf(props, q.slice(1).trim().toLowerCase())]
  if (q !== '') return [{ title: 'Files', rows: search(q, files).map((p) => fileRow(p, q)) }]
  const rec = { title: 'Recent', rows: recent.map((p) => fileRow(p)) }
  const noun = changed.length === 1 ? 'file' : 'files'
  const more = changed.length > CHANGED_SHOWN ? ', type to search them all' : ''
  const ch = {
    title: `Changed against ${refName} · ${changed.length} ${noun}${more}`,
    rows: changed
      .filter((p) => p !== path)
      .slice(0, CHANGED_SHOWN)
      .map((p) => fileRow(p)),
  }
  return diff ? [ch, rec] : [rec, ch]
}

/** The keys the foot of the box teaches. */
const FOOT: readonly (readonly [string, string])[] = [
  ['↑↓', 'move'],
  ['↵', 'open'],
  ['#', 'sections'],
  ['esc', 'close'],
]

/**
 * The jump box. The arrow keys move through every row of every group, and Enter chooses one.
 */
export function Jump(props: JumpProps) {
  const [q, setQ] = useState('')
  const [at, setAt] = useState(0)
  const groups = listingsOf(props, q)
  const flat = groups.flatMap((g) => g.rows)

  return (
    <div className="jf-pal" role="dialog" aria-label="Jump to a file">
      <input
        autoFocus
        value={q}
        placeholder="Find a file — or # for a section of this one"
        onChange={(e) => {
          setQ(e.target.value)
          setAt(0)
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault()
            setAt((a) => Math.min(a + 1, flat.length - 1))
          }
          if (e.key === 'ArrowUp') {
            e.preventDefault()
            setAt((a) => Math.max(a - 1, 0))
          }
          if (e.key === 'Enter') flat[at]?.go()
        }}
      />
      <div className="jf-pal-list">
        {flat.length === 0 ? (
          <div className="jf-pal-empty">
            {q.startsWith('#')
              ? 'No section by that name.'
              : q === ''
                ? 'Type to find a file.'
                : 'No file matches.'}
          </div>
        ) : null}
        {groups.map((g) =>
          g.rows.length === 0 ? null : (
            <div key={g.title}>
              <div className="jf-pal-head">{g.title}</div>
              {g.rows.map((r) => (
                <button
                  type="button"
                  key={r.key}
                  className="jf-pal-row"
                  data-on={flat[at] === r ? '' : undefined}
                  onMouseDown={r.go}
                >
                  <span className="jf-pal-main">{r.main}</span>
                  <span className="jf-pal-sub">{r.sub}</span>
                  {r.st === null ? <span /> : <span className="jf-dot" data-st={r.st} />}
                </button>
              ))}
            </div>
          ),
        )}
      </div>
      <div className="jf-pal-foot">
        {FOOT.map(([key, does]) => (
          <span key={key}>
            <kbd>{key}</kbd> {does}
          </span>
        ))}
      </div>
    </div>
  )
}
