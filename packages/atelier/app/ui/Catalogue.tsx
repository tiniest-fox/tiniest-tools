import { useState } from 'react'
import { catalogue, type CatalogueEntry } from 'virtual:atelier-manifest'
import { Icon } from '@tiniestfox/kit/ui/icons'
import './index.css'
import './catalogue.css'

/**
 * The catalogue, which is the collection's shape with different nouns.
 *
 * A directory stands where a study stands and a component where a design does, so it
 * reuses `.at-card`, `.at-index__grid` and the day band verbatim rather than growing a
 * second set that drifts. Settled in `.atelier/2026-08/catalogue-browse/v2`, whose
 * `saved/echo.json` is what the numbers below come from.
 *
 * Three things that round decided, each of which the first build got wrong:
 *
 *   - **Directories nest.** The first version flattened to leaf directories, so a repo
 *     with `features/trak-detail` and `features/traks-list` showed two siblings and no
 *     `features` above them.
 *   - **A directory can hold both**, which is what a real `features/` looks like, and on
 *     one grid a directory card and a component card are indistinguishable — same card,
 *     same bold title, same path beneath, and only the strip text telling them apart.
 *     Two things that behave completely differently, one going deeper and one arriving.
 *     So they get **sections**, and position carries the distinction instead of the card.
 *   - **Names are set for a reader** — `trak-detail` becomes `Trak Detail` — and the
 *     path stays underneath, which is the only thing that makes titling safe: the
 *     readable name never costs you the string you would type at the CLI.
 */

export type Node = {
  /** `client/src/features/trak-detail`, and the address: `?cat=…`. */
  path: string
  dirs: Node[]
  entries: CatalogueEntry[]
}

/** `client/src/components/Chip` → `client/src/components`. */
function dirOf(id: string): string {
  return id.slice(0, id.lastIndexOf('/'))
}

/**
 * The whole tree, built from the entry ids.
 *
 * Then **collapsed through directories that hold nothing but one other directory**: a
 * repo whose components live at `client/src/components` should open on `components`, not
 * on `client` containing `src` containing the thing you wanted. The rule is that a level
 * worth a click is one where there is something to choose.
 */
export function tree(): Node[] {
  const byPath = new Map<string, Node>()
  const node = (path: string): Node => {
    const found = byPath.get(path)
    if (found !== undefined) return found
    const made: Node = { path, dirs: [], entries: [] }
    byPath.set(path, made)
    const parent = dirOf(path)
    if (parent !== '' && parent !== path) node(parent).dirs.push(made)
    return made
  }

  for (const entry of catalogue) node(dirOf(entry.id)).entries.push(entry)

  const roots = [...byPath.values()].filter((n) => !byPath.has(dirOf(n.path))).map(collapse)
  return promote(roots)
}

/**
 * A front door offering one choice is not a front door.
 *
 * Collapsing a chain of single-child directories gets `client/src` and stops, because
 * `src` has two children — so the index was one card called Src that everyone had to
 * click through. The same rule has to reach the root: while there is exactly one root and
 * it holds no components of its own, its children *are* the top level.
 */
function promote(roots: Node[]): Node[] {
  const only = roots[0]
  if (
    roots.length === 1 &&
    only !== undefined &&
    only.entries.length === 0 &&
    only.dirs.length > 0
  ) {
    return promote(only.dirs)
  }
  return roots
}

/**
 * A level worth a click is one where there is something to choose.
 *
 * `client` holding only `src` holding only `components` is three screens to reach one
 * list, so a directory with no components of its own and exactly one child is folded
 * into that child.
 */
function collapse(node: Node): Node {
  const only = node.dirs[0]
  if (node.entries.length === 0 && node.dirs.length === 1 && only !== undefined) {
    return collapse(only)
  }
  return { ...node, dirs: node.dirs.map(collapse) }
}

/** The node a `?cat=` path names, or null. */
export function nodeAt(path: string, nodes: Node[] = tree()): Node | null {
  for (const node of nodes) {
    if (node.path === path) return node
    const found = nodeAt(path, node.dirs)
    if (found !== null) return found
  }
  return null
}

/** Every entry under a node, however deep. What a directory card counts. */
function under(node: Node): CatalogueEntry[] {
  return [...node.entries, ...node.dirs.flatMap(under)]
}

/** `trak-detail` → `Trak Detail`. The last segment only; the path says the rest. */
export function titled(path: string): string {
  return (path.split('/').pop() ?? path)
    .split('-')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
}

function Band({ title, count, warn }: { title: string; count: string; warn?: boolean }) {
  return (
    <div className="at-index__day" data-warn={warn || undefined}>
      {warn && <Icon name="warn" size={13} />}
      <b>{title}</b>
      <span className="at-spacer" />
      <span className="at-index__count">{count}</span>
    </div>
  )
}

function DirCard({ node, onOpen }: { node: Node; onOpen: (path: string) => void }) {
  const all = under(node)
  const short = all.length - all.filter((e) => e.blockedBy === null).length
  return (
    <button type="button" className="at-card" onClick={() => onOpen(node.path)}>
      <div className="at-card__strip">
        <span className={short > 0 ? 'at-cat__needs' : 'at-cat__dim'}>
          {all.length} component{all.length === 1 ? '' : 's'}
          {short > 0 && ` · ${short} need a preview`}
        </span>
      </div>
      <div className="at-card__title">
        <b>{titled(node.path)}</b>
        <span className="at-spacer" />
        {node.dirs.length > 0 && <span className="at-chip">{node.dirs.length} dirs</span>}
      </div>
      <div className="at-card__meta">{node.path}</div>
    </button>
  )
}

function EntryCard({ entry, onOpen }: { entry: CatalogueEntry; onOpen: (id: string) => void }) {
  const blocked = entry.blockedBy !== null
  return (
    <button
      type="button"
      className="at-card"
      // Held back rather than marked: a blocked card is in its own section already, so
      // an accent on top of that would be the same fact said twice, and loudly, about
      // the one thing on the screen you cannot use yet.
      data-blocked={blocked || undefined}
      onClick={() => onOpen(entry.id)}
    >
      <div className="at-card__strip">
        <span className="at-cat__dim">
          {blocked
            ? `needs ${entry.blockedBy}`
            : `${entry.knobs.length} prop${entry.knobs.length === 1 ? '' : 's'}`}
        </span>
      </div>
      <div className="at-card__title">
        <b>{entry.name}</b>
        <span className="at-spacer" />
        {entry.preview && <span className="at-chip">preview</span>}
      </div>
      <div className="at-card__meta">{entry.id}</div>
    </button>
  )
}

/** The front door: the top-level directories, and nothing else. */
export function CatalogueIndex({ onOpen }: { onOpen: (path: string) => void }) {
  const roots = tree()
  const total = roots.flatMap(under).length
  return (
    <div className="at-cat at-index">
      <Band title="Catalogue" count={`${total} component${total === 1 ? '' : 's'}`} />
      <div className="at-index__grid">
        {roots.map((node) => (
          <DirCard key={node.path} node={node} onOpen={onOpen} />
        ))}
      </div>
    </div>
  )
}

/**
 * One directory: whatever it holds.
 *
 * Sections only when it holds both — a heading over the only kind of thing on screen is
 * furniture saying something nobody could have doubted.
 */
export function CatalogueDir({ path, onOpen }: { path: string; onOpen: (id: string) => void }) {
  const node = nodeAt(path)
  if (node === null) {
    return <div className="at-empty">No directory “{path}” in the catalogue</div>
  }

  /*
   * Three sections at most, and the third is the reason this is not one grid.
   *
   * A component whose props type cannot supply a required value is not broken and it is
   * not a component you can look at either — it is one waiting on a fixture somebody has
   * to write. Mixed into the list it read as a defect among working cards; on its own it
   * reads as what it is, a short queue of work with an obvious next step.
   */
  const ready = node.entries.filter((entry) => entry.blockedBy === null)
  const blocked = node.entries.filter((entry) => entry.blockedBy !== null)
  const both = node.dirs.length > 0 && node.entries.length > 0
  const all = under(node)
  return (
    <div className="at-cat at-index">
      <Band
        title={titled(node.path)}
        count={
          both
            ? `${node.dirs.length} directories · ${node.entries.length} components`
            : `${all.length} component${all.length === 1 ? '' : 's'}`
        }
      />

      {node.dirs.length > 0 && (
        <>
          {both && <Band title="Directories" count={String(node.dirs.length)} />}
          <div className="at-index__grid">
            {node.dirs.map((dir) => (
              <DirCard key={dir.path} node={dir} onOpen={onOpen} />
            ))}
          </div>
        </>
      )}

      {ready.length > 0 && (
        <>
          {(both || blocked.length > 0) && <Band title="Components" count={String(ready.length)} />}
          <div className="at-index__grid">
            {ready.map((entry) => (
              <EntryCard key={entry.id} entry={entry} onOpen={onOpen} />
            ))}
          </div>
        </>
      )}

      {blocked.length > 0 && (
        <>
          {/* "A value", not "a preview": what blocks these is a type nothing can invent a
              value for, and a type is shared — so the answer is usually one fixture that
              every prop it fits can reach, not a preview written once per component. */}
          <Band title="Needs a value" count={String(blocked.length)} warn />
          <div className="at-index__grid">
            {blocked.map((entry) => (
              <EntryCard key={entry.id} entry={entry} onOpen={onOpen} />
            ))}
          </div>
        </>
      )}
    </div>
  )
}

/**
 * The path to a node or an entry, as the catalogue actually shows it.
 *
 * Built by walking the *displayed* tree rather than splitting the id on slashes, because
 * those disagree: `client` and `src` are real path segments and neither is a screen —
 * `promote` and `collapse` fold them away, so a trail made of segments would offer steps
 * that go nowhere. The root is always the catalogue itself, which is the one crumb that
 * is not a directory.
 */
export function trailTo(path: string): { label: string; path: string }[] {
  const out: { label: string; path: string }[] = [{ label: 'Catalogue', path: '' }]
  if (path === '') return out

  const walk = (nodes: Node[]): boolean => {
    for (const node of nodes) {
      const isSelf = node.path === path
      const holds = path.startsWith(node.path + '/')
      if (!isSelf && !holds) continue
      out.push({ label: titled(node.path), path: node.path })
      if (isSelf) return true
      if (walk(node.dirs)) return true
      // Not a directory below it, so the tail is an entry this node holds.
      const entry = node.entries.find((candidate) => candidate.id === path)
      if (entry !== undefined) out.push({ label: entry.name, path: entry.id })
      return true
    }
    return false
  }

  walk(tree())
  return out
}

/* ------------------------------------------------------- what a blocked entry says */

/** `client/src/components/Chip.tsx` → `client/src/components/Chip.preview.tsx`. */
function previewPath(file: string): string {
  return file.replace(/\.tsx$/, '.preview.tsx')
}

/**
 * The file to write, written out.
 *
 * Typed against the component rather than left loose, which is the whole reason this
 * lives in the host's `src/` and not in `.atelier/`: `PREVIEW_PROPS` is checked by the
 * host's own `tsc`, so a fixture that stops matching the component is a build error in
 * the repo that owns both, rather than a mockup that quietly renders the wrong thing.
 */
function snippet(entry: CatalogueEntry): string {
  const named = entry.id.split('#')[1]
  const base = `./${
    entry.file
      .split('/')
      .pop()
      ?.replace(/\.tsx$/, '') ?? ''
  }`
  const symbol = entry.isDefault ? entry.name : (named ?? entry.name)
  const line = entry.isDefault
    ? `import ${symbol} from '${base}'`
    : `import { ${symbol} } from '${base}'`
  return [
    `import type { ComponentProps } from 'react'`,
    line,
    ``,
    `export const PREVIEW_PROPS: ComponentProps<typeof ${symbol}> = {`,
    `  ${entry.blockedBy ?? ''}: /* … */,`,
    `}`,
  ].join('\n')
}

/**
 * A component that cannot be drawn yet, and the one thing that would change that.
 *
 * Not an error screen, and the distinction is the point: nothing here failed. The props
 * type asks for something no type can invent — a domain object, a query result — so the
 * component is waiting on a person to say what one looks like. An error page would be
 * telling you to fix a break that is not there, and the panel to its side is empty for
 * the same honest reason.
 */
export function CatalogueBlocked({ entry }: { entry: CatalogueEntry }) {
  const [copied, setCopied] = useState(false)
  const text = snippet(entry)
  const file = previewPath(entry.file)

  return (
    <div className="at-blocked">
      <p className="at-blocked__lead">
        <b>{entry.name}</b> requires <code>{entry.blockedBy}</code>, and nothing in its props type
        says what one is — so there is no value to derive and no knob to draw.
      </p>
      <p className="at-blocked__lead">
        Write one down beside the component and the catalogue will use it, along with anything else
        it supplies. Every other prop stays derived.
      </p>
      {/*
        The other route, and usually the better one — but second, because it only pays when
        more than one component wants the same type, and the reader in front of this screen
        is looking at one. Naming the file is the point: the failure mode is a fixture
        written under a name nothing is looking for, which is an absence rather than an
        error and says nothing at all.
      */}
      <p className="at-blocked__lead">
        If other components take a <code>{entry.blockedBy}</code> too, put the value in a{' '}
        <code>*.fixtures.ts</code> beside them instead — exported values are matched to any prop
        they fit, and each one becomes an option on the knob.
      </p>

      <div className="at-blocked__file">
        <span>{file}</span>
        <button
          type="button"
          onClick={() => {
            void navigator.clipboard.writeText(text).then(
              () => setCopied(true),
              () => setCopied(false),
            )
          }}
        >
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre className="at-blocked__code">{text}</pre>
    </div>
  )
}

/**
 * The package a failure came out of, read off the stack rather than guessed at.
 *
 * Guessing ahead of time was the alternative and it cannot be done: nothing separates a
 * hook that needs a provider from one that does not until it runs. Once it has run the
 * answer is right there, which is the whole reason the frame carries a stack back.
 *
 * Vite pre-bundles a dependency to `<cache>/deps/@scope_name.js`, so the underscore has to
 * come back out as a slash to name the package a person would actually install. The cache
 * is matched on `/deps/` alone rather than on `node_modules/.vite/`, which is Vite's
 * default and **not** where this ends up — atelier points `cacheDir` at `.atelier/.cache`,
 * so anchoring on the default matched nothing and the screen named no package at all.
 *
 * A bare `node_modules/<name>` is the built form and the fallback.
 */
export function culprit(stack: string | undefined): string | null {
  if (stack === undefined) return null
  const dep = /\/deps\/([^/?]+?)\.js/.exec(stack)
  if (dep?.[1] !== undefined) return dep[1].replace(/^(@[^_]+)_/, '$1/')
  const plain = /node_modules\/((?:@[^/]+\/)?[^/]+)/.exec(stack)
  return plain?.[1] ?? null
}

/**
 * A component that threw, and the likeliest reason.
 *
 * The sibling of `CatalogueBlocked` and deliberately a different screen, because the two
 * are different states that a reader must not confuse. **Blocked** is known before
 * anything runs — a required prop no type can supply — and is fixed by writing a value.
 * **Broken** is only knowable by rendering, and is usually not the component's fault at
 * all: it wants context the catalogue did not give it.
 *
 * So this leads with the dependency the stack came out of rather than the message, which
 * for the common case says `Cannot read properties of null (reading 'isServer')` and names
 * nothing. What it recommends turns on whether a wrapper is declared: without one, that is
 * the thing to write; with one, the wrapper is the first suspect, since it wraps every
 * entry and is the one file that can break sixty at once.
 */
export function CatalogueBroken({
  entry,
  message,
  stack,
  wrapped,
}: {
  entry: CatalogueEntry
  message: string
  stack?: string
  wrapped: boolean
}) {
  const from = culprit(stack)

  return (
    <div className="at-blocked">
      {/* One expression, not three: JSX collapses the newlines between siblings to a
          space, which put one in front of the full stop. */}
      <p className="at-blocked__lead">
        {from === null ? (
          <>
            <b>{entry.name}</b> threw while rendering.
          </>
        ) : (
          <>
            <b>{entry.name}</b> threw while rendering inside <code>{from}</code>.
          </>
        )}
      </p>
      <p className="at-blocked__lead">
        {wrapped
          ? 'Its props resolved, so this is context rather than data — and the wrapper is the first place to look, since every entry renders inside it.'
          : 'Its props resolved, so this is context rather than data: the component wants a provider that nothing here supplies. Name a wrapper under "catalogue" in .atelier/atelier.config.json and every entry will render inside it.'}
      </p>

      <div className="at-blocked__file">
        <span>{entry.file}</span>
      </div>
      <pre className="at-blocked__code">{message}</pre>
    </div>
  )
}
