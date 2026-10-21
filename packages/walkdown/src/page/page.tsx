import type { ReactNode } from 'react'
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { termsOf } from '@tiniestfox/kit/glossary'
import type { Link, OutlineNode, Page, Row, View } from '../view/model.ts'
import { rowsHeading } from '../view/model.ts'
import { FilesPage, GlossaryPage } from './auto.tsx'
import { Body } from './body.tsx'
import { Files } from './evidence.tsx'
import { GuideFigure } from './guide.tsx'
import { HeaderBlock, HeaderStrip } from './header.tsx'
import { Icon } from '@tiniestfox/kit/ui/icons'
import { MarkdownView, RefContext } from './markdown.tsx'
import { READING_LINE } from './map.ts'
import { Label, Rich } from './rich.tsx'
import type { OpenPage } from './row.tsx'
import { Chevron, ClaimRow, Crumb, KindWord } from './row.tsx'
import type { Marking } from './terms.tsx'
import { MarkContext } from './terms.tsx'

/*
 * The page, as the orientation round settled it
 * (`.atelier/2026-09/orientation/2026-09-28-final/claim-tree.tsx`): a persistent outline
 * of the record's claim tree on the left, and the claim page being read beside it. A
 * claim opens by replacing that page. There are no drawers.
 *
 * Each page has an address: `#` and its claim's id, and none for the top page. Opening a
 * page sets it, so the browser's back is the way back, a reload stays where it was and a
 * link can be shared. A leaf has no page, so its id opens the page its row is on, with
 * the row lit; on a top page with a guide, a concept's id scrolls to it and the id of a claim
 * the guide opens in place opens its frame. `#glossary` and `#files` are the two pages the outline lists under the tree.
 * Below `xl`, as on a phone, the outline is a menu, `INDEX`, at the right of the header strip or the trail,
 * and so it is at desk width for a record with too few pages to need it standing
 * (`outlineStands`, `view/model.ts`).
 */

/** A page's address after `#`, decoded: the empty string for the top page. */
function readHash(): string {
  const raw = window.location.hash.slice(1)
  try {
    return decodeURIComponent(raw)
  } catch {
    return raw
  }
}

/**
 * What the page keeps in each history entry: how many pages were opened before it here,
 * which is whether the trail's back has anywhere to go, and where the reader had scrolled
 * when they left it, which going back restores. The browser's own restoration cannot: it
 * restores before the page it scrolled has been drawn again.
 */
interface Entry {
  readonly depth: number
  readonly scroll: number | null
}

function entryOf(state: unknown): Entry {
  const saved: unknown =
    typeof state === 'object' && state !== null ? Reflect.get(state, 'walkdown') : undefined
  if (typeof saved !== 'object' || saved === null) return { depth: 0, scroll: null }
  const depth: unknown = Reflect.get(saved, 'depth')
  const scroll: unknown = Reflect.get(saved, 'scroll')
  return {
    depth: typeof depth === 'number' ? depth : 0,
    scroll: typeof scroll === 'number' ? scroll : null,
  }
}

const keep = (entry: Entry): void => window.history.replaceState({ walkdown: entry }, '')

interface Route {
  readonly hash: string
  readonly entry: Entry
  /**
   * How many times the reader has arrived anywhere, this load: a flow re-picks its lens for
   * a lit leaf on each arrival, and two arrivals can name the same address, so the address
   * alone cannot say one happened.
   */
  readonly arrival: number
}

/**
 * The address, followed. Opening a page sets `location.hash` rather than calling
 * `pushState`, because a built page is often opened from a file, where Chrome refuses a
 * `pushState` that names a URL; `replaceState` with none is allowed anywhere, and stamps
 * the new entry once the hash has moved.
 */
function useRoute(): { route: Route; go: (hash: string) => void } {
  const [route, setRoute] = useState<Route>(() => ({
    hash: readHash(),
    entry: entryOf(window.history.state),
    arrival: 0,
  }))
  const pending = useRef<number | null>(null)
  useEffect(() => {
    window.history.scrollRestoration = 'manual'
    const on = () => {
      const depth = pending.current
      pending.current = null
      const entry = depth === null ? entryOf(window.history.state) : { depth, scroll: null }
      if (depth !== null) keep(entry)
      setRoute((r) => ({ hash: readHash(), entry, arrival: r.arrival + 1 }))
    }
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  const go = (hash: string) => {
    keep({ ...route.entry, scroll: window.scrollY })
    // The same address moves nothing and fires nothing, so it is drawn again from its top.
    if (hash === readHash()) {
      setRoute({ hash, entry: { ...route.entry, scroll: null }, arrival: route.arrival + 1 })
      return
    }
    pending.current = route.entry.depth + 1
    window.location.hash = hash
  }
  return { route, go }
}

/** The auto-pages' addresses, which no claim may take (`record/load.ts`). */
type Auto = 'glossary' | 'files'

/**
 * The page an address draws, and the row it lights: a leaf's, whose page is its parent's.
 * An auto-page a record has nothing for, a glossary with no terms, opens the top page.
 */
function placeOf(view: View, pages: ReadonlyMap<string, Page>, hash: string): Place | null {
  const top = view.pages.at(0)
  if (top === undefined) return null
  if (hash === 'glossary' && view.glossary.length > 0)
    return { auto: 'glossary', page: top, lit: null }
  if (hash === 'files' && view.files.files.length > 0)
    return { auto: 'files', page: top, lit: null }
  const target = hash === '' ? top.id : view.refs.get(hash)?.page
  const page = target === undefined ? undefined : pages.get(target)
  // An address naming nothing in this record opens the top page rather than nothing.
  if (page === undefined) return { auto: null, page: top, lit: null }
  return { auto: null, page, lit: target === hash ? null : hash }
}

interface Place {
  /** The auto-page drawn, or null for a claim page. */
  readonly auto: Auto | null
  /** The claim page drawn; the top page's claim under an auto-page, for the outline. */
  readonly page: Page
  /** The leaf a link landed on, lit on its parent's page. */
  readonly lit: string | null
}

/**
 * A page's rows, in its order, each run under the section heading that heads it. Rows
 * before the first heading are drawn with none.
 */
function groups(page: Page): { heading: string | null; rows: Row[] }[] {
  const out: { heading: string | null; rows: Row[] }[] = []
  for (const r of page.rows) {
    const section = page.sections.find((s) => s.first === r.id)
    const last = out.at(-1)
    if (section !== undefined || last === undefined) {
      out.push({ heading: section?.heading ?? null, rows: [r] })
    } else {
      last.rows.push(r)
    }
  }
  return out
}

/**
 * The rows not in the flow, under their section headings: sans semibold `text-lead`, set
 * apart by room rather than a rule. A page with no sections keeps its mono label.
 */
function Rows({ page, lit, onOpen }: { page: Page; lit: string | null; onOpen: OpenPage }) {
  if (page.rows.length === 0) return null
  return (
    <section data-rows className="mt-8 max-w-measure">
      {page.sections.length === 0 && (
        <Label>
          {rowsHeading(page)} · {page.rows.length}
        </Label>
      )}
      {groups(page).map((g, i) => (
        <div key={i} className={g.heading === null ? '' : 'mt-12 first:mt-4'}>
          {g.heading !== null && (
            <h3 data-section className="mb-3 text-lead font-semibold">
              <Rich text={g.heading} />
            </h3>
          )}
          <div className="border-b border-rule">
            {g.rows.map((r) => (
              <ClaimRow key={r.id} row={r} current={r.id === lit} onOpen={onOpen} />
            ))}
          </div>
        </div>
      ))}
    </section>
  )
}

/**
 * A claim page under its title: its line, what follows the line (the top page's header),
 * its body, the rows not in its flow, the top page's guide, then its files. `lit` is what a
 * link landed on that has no page: a leaf, or on a guide a concept or a claim it opens in place.
 */
function ClaimPage({
  page,
  lit,
  arrival,
  onOpen,
  lead,
}: {
  page: Page
  lit: string | null
  arrival: number
  onOpen: OpenPage
  lead?: ReactNode
}) {
  return (
    <>
      {page.line !== null && (
        <div className="mt-2 max-w-measure">
          <MarkdownView text={page.line} size="sentence" />
        </div>
      )}
      {lead}
      <Body body={page.body} current={lit} arrival={arrival} onOpen={onOpen} />
      <Rows page={page} lit={lit} onOpen={onOpen} />
      {page.guide !== null && (
        <GuideFigure guide={page.guide} lit={lit} arrival={arrival} onOpen={onOpen} />
      )}
      <div className="max-w-measure">
        <Files files={page.files} />
      </div>
    </>
  )
}

function NavButton({
  label,
  target,
  onOpen,
  children,
}: {
  label: string
  target: Link | null
  onOpen: OpenPage
  children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={target === null ? label : `${label}: ${target.title}`}
      disabled={target === null}
      onClick={() => target !== null && onOpen(target.page)}
      className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center text-ink hover:bg-raised disabled:cursor-default disabled:text-rule-strong disabled:hover:bg-transparent"
    >
      {children}
    </button>
  )
}

// Next sits in the right-hand column even when there is no previous.
const SIDE = { prev: 'text-left', next: 'col-start-2 items-end text-right' } as const

/** The prev and next cells at a page's foot: its neighbours under the same parent. */
function Neighbours({ page, onOpen }: { page: Page; onOpen: OpenPage }) {
  if (page.prev === null && page.next === null) return null
  const cell = (to: Link | null, dir: 'prev' | 'next') =>
    to === null ? (
      <div />
    ) : (
      <button
        type="button"
        data-neighbour={dir}
        onClick={() => onOpen(to.page)}
        className={`flex cursor-pointer flex-col gap-1 p-2 hover:bg-raised ${SIDE[dir]}`}
      >
        <span className="flex items-center gap-1 font-mono text-tag text-muted">
          {dir === 'prev' && <Icon name="prev" size={12} />}
          {to.page}
          {dir === 'next' && <Icon name="next" size={12} />}
        </span>
        <span className="text-small leading-[1.4] font-medium">
          <Rich text={to.title} />
        </span>
      </button>
    )
  return (
    <footer className="mt-12 grid max-w-measure grid-cols-2 gap-3 border-t border-rule pt-4">
      {cell(page.prev, 'prev')}
      {cell(page.next, 'next')}
    </footer>
  )
}

/**
 * The trail over a claim page's title: back through the reader's history, the claim's
 * place in the tree, each part a link up it, then prev and next through its siblings.
 * Back is the browser's, so it goes where the reader came from, not up the tree.
 */
function Trail({
  page,
  canBack,
  onOpen,
  menu,
}: {
  page: Page
  canBack: boolean
  onOpen: OpenPage
  menu: ReactNode
}) {
  return (
    <nav
      data-trail
      aria-label="Where this claim sits"
      className="mb-6 flex max-w-measure items-center gap-2 border-b border-rule pb-2 font-mono text-tag text-muted"
    >
      <button
        type="button"
        aria-label="Back"
        title="Back"
        disabled={!canBack}
        onClick={() => window.history.back()}
        className="-ml-1 flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center text-ink hover:bg-raised disabled:cursor-default disabled:text-rule-strong disabled:hover:bg-transparent"
      >
        <Icon name="prev" size={12} />
      </button>
      <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-1.5 gap-y-1">
        {page.trail.map((l) => (
          <Fragment key={l.page}>
            <button
              type="button"
              title={l.title}
              onClick={() => onOpen(l.page)}
              className="cursor-pointer hover:text-ink"
            >
              {l.page}
            </button>
            <span aria-hidden>›</span>
          </Fragment>
        ))}
        <span className="text-ink">{page.address}</span>
      </span>
      <span className="flex shrink-0 items-center">
        <NavButton label="Previous claim" target={page.prev} onOpen={onOpen}>
          <Icon name="prev" size={12} />
        </NavButton>
        <NavButton label="Next claim" target={page.next} onOpen={onOpen}>
          <Icon name="next" size={12} />
        </NavButton>
      </span>
      {menu}
    </nav>
  )
}

/**
 * One claim in the outline: its address, and on the right a chevron that folds what is
 * under it. The claim being read has an ink bar, `raised` and a semibold address; the
 * claims above it are ink, the rest muted.
 */
function OutlineRow({
  node,
  depth,
  on,
  above,
  open,
  folds,
  onOpen,
  onToggle,
}: {
  node: OutlineNode
  depth: number
  on: boolean
  above: boolean
  open: boolean
  folds: boolean
  onOpen: OpenPage
  onToggle: () => void
}) {
  return (
    <div
      data-outline={node.page}
      className={`flex items-center border-l-2 pr-0.5 ${on ? 'border-ink bg-raised' : 'border-transparent hover:bg-raised'}`}
      style={{ paddingLeft: 8 + depth * 12 }}
    >
      <button
        type="button"
        title={node.title}
        aria-current={on ? 'page' : undefined}
        onClick={() => onOpen(node.page)}
        className={`min-w-0 flex-1 cursor-pointer truncate py-1 text-left font-mono text-tag leading-[1.5] ${on || above ? 'text-ink' : 'text-muted'} ${on ? 'font-medium' : ''}`}
      >
        {node.page}
      </button>
      <button
        type="button"
        aria-label={open ? `Fold ${node.page}` : `Unfold ${node.page}`}
        onClick={onToggle}
        className={`flex size-5 shrink-0 cursor-pointer items-center justify-center text-muted hover:text-ink ${folds ? '' : 'invisible'}`}
      >
        <Chevron leaf={open ? 'open' : 'shut'} size={11} />
      </button>
    </div>
  )
}

/**
 * The record's claim tree, holding only the claims with a page of their own. The central
 * claim is the root and never folds. Only the lit claim's branch is open until the reader
 * folds or unfolds one, and moving to another page folds the tree back to its branch.
 */
function Outline({
  root,
  path,
  onOpen,
  auto,
}: {
  root: OutlineNode
  path: readonly string[]
  onOpen: OpenPage
  /** The glossary and files entries under the tree. */
  auto: ReactNode
}) {
  const [flipped, setFlipped] = useState<ReadonlySet<string>>(new Set())
  const here = path.join('\n')
  useEffect(() => setFlipped(new Set()), [here])
  // A concept is not a page to be on, so the pages under it are listed until it is folded.
  const isOpen = (n: OutlineNode): boolean =>
    n.page === root.page || (n.concept || path.includes(n.page)) !== flipped.has(n.page)
  const toggle = (id: string) => {
    const next = new Set(flipped)
    if (!next.delete(id)) next.add(id)
    setFlipped(next)
  }
  const walk = (n: OutlineNode, depth: number): ReactNode => (
    <Fragment key={n.page}>
      {n.section !== null && (
        <div
          data-outline-section
          className="mt-6 mb-1 font-mono text-[10px] leading-[1.4] font-medium tracking-[0.08em] text-balance break-words text-ink uppercase"
          style={{ paddingLeft: 10 + depth * 12, paddingRight: 8 }}
        >
          <Rich text={n.section} />
        </div>
      )}
      <OutlineRow
        node={n}
        depth={depth}
        on={path.at(-1) === n.page}
        above={path.includes(n.page)}
        open={isOpen(n)}
        folds={n.page !== root.page && n.children.length > 0}
        onOpen={onOpen}
        onToggle={() => toggle(n.page)}
      />
      {isOpen(n) && n.children.map((c) => walk(c, depth + 1))}
    </Fragment>
  )
  return (
    <div className="flex flex-col">
      {walk(root, 0)}
      {auto}
    </div>
  )
}

/** An auto-page's entry under the tree: its name and count, lit as a claim is while open. */
function AutoLink({
  auto,
  on,
  count,
  onOpen,
}: {
  auto: Auto
  on: boolean
  count: number
  onOpen: (auto: Auto) => void
}) {
  return (
    <button
      type="button"
      data-outline-auto={auto}
      aria-current={on ? 'page' : undefined}
      onClick={() => onOpen(auto)}
      className={`block w-full cursor-pointer border-l-2 py-1 pl-2.5 text-left font-mono text-tag uppercase ${on ? 'border-ink bg-raised font-medium text-ink' : 'border-transparent text-muted hover:bg-raised hover:text-ink'}`}
    >
      {auto} <span className="font-normal text-muted">{count}</span>
    </button>
  )
}

/** The glossary and files entries, after a rule; neither when the record has nothing for it. */
function AutoLinks({
  view,
  on,
  onOpen,
}: {
  view: View
  on: Auto | null
  onOpen: (auto: Auto) => void
}) {
  const glossary = view.glossary.length
  const files = view.files.files.length
  if (glossary === 0 && files === 0) return null
  return (
    <>
      <div className="my-2.5 border-t border-rule" />
      {glossary > 0 && (
        <AutoLink auto="glossary" on={on === 'glossary'} count={glossary} onOpen={onOpen} />
      )}
      {files > 0 && <AutoLink auto="files" on={on === 'files'} count={files} onOpen={onOpen} />}
    </>
  )
}

/**
 * On a phone the outline is a menu: `INDEX` at the right of the header strip or the
 * trail, and the tree dropped under it. Hidden at desk width where the outline stands.
 */
function IndexMenu({
  stands,
  children,
}: {
  stands: boolean
  children: (close: () => void) => ReactNode
}) {
  const [open, setOpen] = useState(false)
  return (
    <div data-index className={`relative shrink-0 ${stands ? 'xl:hidden' : ''}`}>
      <button
        type="button"
        aria-haspopup="true"
        onClick={() => setOpen(!open)}
        className="flex cursor-pointer items-center gap-1 pl-2 font-mono text-tag text-ink uppercase"
      >
        Index
        <Chevron leaf={open ? 'open' : 'shut'} size={12} />
      </button>
      {open && (
        <div className="absolute top-full right-0 z-30 mt-1 w-64 border border-rule-strong bg-ground py-2 shadow-menu">
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  )
}

/**
 * After the page is drawn: back where the reader was on an entry they had left, on
 * `target` (a leaf's lit row, a glossary entry a mark sent the reader to), and at the top
 * for a page opened fresh. Before it, the old page's
 * scroll would be kept on the new one. Done again once the fonts are in and a frame has
 * passed, because a figure that measures its own width (a snippet, a map) grows after
 * its first paint and moves every row below it.
 */
function useScrollOnArrival(route: Route, target: string | null): void {
  useEffect(() => {
    const scroll = () => {
      if (route.entry.scroll !== null) window.scrollTo(0, route.entry.scroll)
      else if (target !== null) {
        /*
         * Just above the reading line, as a click on a map station puts its step: centred,
         * a step in Split's column would sit below the line, and the step above it would be
         * the one read, with the lit row faded under it. Its entry, not the row, since a
         * step's stage and code sit in the same entry.
         */
        // The first of its lines that finds something: one string, so the effect's key is stable.
        const row = target
          .split('\n')
          .map((q) => document.querySelector(q))
          .find((el) => el !== null)
        const entry = row?.closest('[data-reading]') ?? row
        if (entry != null) {
          const by = entry.getBoundingClientRect().top - (window.innerHeight * READING_LINE - 8)
          window.scrollBy({ top: by })
        }
      } else window.scrollTo(0, 0)
    }
    scroll()
    let live = true
    void document.fonts.ready.then(() =>
      requestAnimationFrame(() => {
        if (live) scroll()
      }),
    )
    return () => {
      live = false
    }
  }, [route, target])
}

/** A claim page: its head (the header strip, or the trail), title, body, rows and neighbours. */
function ClaimView({
  view,
  page,
  lit,
  route,
  menu,
  onOpen,
}: {
  view: View
  page: Page
  lit: string | null
  route: Route
  menu: ReactNode
  onOpen: OpenPage
}) {
  const top = page.kind === 'top'
  return (
    <>
      {top ? (
        <>
          <div className="flex max-w-measure items-start">
            <div className="min-w-0 flex-1">
              <HeaderStrip address={view.header?.slug ?? page.address} />
            </div>
            {menu}
          </div>
          <div className="mt-5">
            <Crumb context={page.context} size="page" className="mb-2" />
            <h1 className="max-w-measure font-serif text-title-phone font-medium sm:text-title">
              <Rich text={page.title} marks />
            </h1>
          </div>
        </>
      ) : (
        <>
          <Trail page={page} canBack={route.entry.depth > 0} onOpen={onOpen} menu={menu} />
          <Crumb context={page.context} size="page" className="mb-2" />
          {page.claimKind !== null && (
            <div className="mb-2">
              <KindWord kind={page.claimKind} />
            </div>
          )}
          <h2 className="max-w-measure font-serif text-title-phone font-medium sm:text-title">
            <Rich text={page.title} marks />
          </h2>
        </>
      )}
      <ClaimPage
        page={page}
        lit={lit}
        arrival={route.arrival}
        onOpen={onOpen}
        lead={top && view.header !== null ? <HeaderBlock header={view.header} /> : undefined}
      />
      {!top && <Neighbours page={page} onOpen={onOpen} />}
    </>
  )
}

/**
 * Over an auto-page wherever there is no outline beside it: the record it belongs to and
 * the page's name, with the `INDEX` menu. Where the outline stands, it stands in for it.
 */
function AutoHead({
  root,
  auto,
  menu,
  stands,
}: {
  root: string
  auto: Auto
  menu: ReactNode
  stands: boolean
}) {
  return (
    <div
      className={`mb-6 flex max-w-measure items-center border-b border-rule pb-2 font-mono text-tag text-muted ${stands ? 'xl:hidden' : ''}`}
    >
      <span className="min-w-0 flex-1 truncate">
        {root} · {auto}
      </span>
      {menu}
    </div>
  )
}

/** What an address with no page of its own lands on: a leaf's row, or in a guide a concept or a claim. */
const litSelector = (lit: string): string =>
  // The guide's first: a concept is also a row, as a step of the flow above it.
  [`[data-at="${CSS.escape(lit)}"]`, `[data-row="${CSS.escape(lit)}"]`].join('\n')

/** The glossary entry a mark sent the reader to, for the arrival it sent them on. */
interface Focus {
  readonly entry: number
  readonly arrival: number
}

/**
 * The page for a view: the outline, and the page its address names. `footer` is what
 * `walkdown serve` keeps at the bottom of the claim column, `null` when it has nothing to
 * show; a built page passes none, and is drawn without the column that holds it.
 */
export function WalkdownPage({ view, footer }: { view: View; footer?: ReactNode }) {
  const pages = useMemo(() => new Map(view.pages.map((p) => [p.id, p])), [view])
  const terms = useMemo(() => termsOf(view.glossary), [view])
  const { route, go } = useRoute()
  const [focus, setFocus] = useState<Focus | null>(null)
  const place = placeOf(view, pages, route.hash)

  const lit = place?.lit ?? null
  // Lit only on the arrival the mark caused: back, or the outline, opens the page unlit.
  const entry = focus !== null && focus.arrival === route.arrival ? focus.entry : null
  useScrollOnArrival(
    route,
    lit !== null
      ? litSelector(lit)
      : place?.auto === 'glossary' && entry !== null
        ? `[data-entry="${entry}"]`
        : null,
  )

  if (place === null) return null
  const { page, auto } = place
  // A reference opens any claim, a leaf's being the page its row is on, lit.
  const onRef = (id: string) => go(id === view.outline.page ? '' : id)
  // A row opens its claim the same way; one with no page, a guide's concept, opens the page
  // it is drawn on and is scrolled to. An id the record has no claim for opens nothing.
  const onOpen: OpenPage = (id) => void (view.refs.has(id) && onRef(id))
  const marking: Marking = {
    terms,
    glossary: view.glossary,
    onTerm: (i) => {
      // `go` counts one arrival, whether or not the reader is on the glossary already.
      setFocus({ entry: i, arrival: route.arrival + 1 })
      go('glossary')
    },
    definition: (text) => <MarkdownView text={text} size="small" />,
  }
  const outline = (close?: () => void) => (
    <Outline
      root={view.outline}
      path={auto === null ? [...page.trail.map((l) => l.page), page.id] : []}
      onOpen={(id) => {
        close?.()
        onOpen(id)
      }}
      auto={
        <AutoLinks
          view={view}
          on={auto}
          onOpen={(a) => {
            close?.()
            go(a)
          }}
        />
      }
    />
  )
  const stands = view.outlineStands
  const menu = <IndexMenu stands={stands}>{(close) => outline(close)}</IndexMenu>

  const main = (
    <main
      className={`min-w-0 flex-1 px-4 py-6 sm:px-10 sm:py-10 ${stands ? 'xl:pr-8 xl:pl-4' : ''}`}
    >
      {/* Keyed by page, so leaves, lenses and folds start closed on every page opened. */}
      <div key={auto ?? page.id} data-page={auto ?? page.id} className="max-w-wide">
        {auto === null ? (
          <ClaimView view={view} page={page} lit={lit} route={route} menu={menu} onOpen={onOpen} />
        ) : (
          <>
            <AutoHead root={view.outline.page} auto={auto} menu={menu} stands={stands} />
            {auto === 'glossary' ? (
              <GlossaryPage terms={view.glossary} focus={entry} onOpen={onRef} />
            ) : (
              <FilesPage files={view.files} onOpen={onRef} />
            )}
          </>
        )}
      </div>
    </main>
  )

  return (
    <RefContext value={{ refs: view.refs, onOpen: onRef }}>
      <MarkContext value={view.glossary.length === 0 ? null : marking}>
        <div className="flex min-h-screen bg-ground text-ink antialiased">
          {stands && (
            <aside
              data-outline-root
              aria-label="Outline"
              className="sticky top-0 hidden h-screen w-outline shrink-0 self-start overflow-y-auto border-r border-rule px-2 pt-5 pb-6 xl:block"
            >
              {outline()}
            </aside>
          )}
          {footer === undefined ? (
            main
          ) : (
            // Its own column, so the footer sticks to the window's bottom under the claim page
            // and never covers the outline. Present even when empty, so the page under it
            // keeps its state when the footer comes and goes.
            <div className="flex min-w-0 flex-1 flex-col">
              {main}
              {footer}
            </div>
          )}
        </div>
      </MarkContext>
    </RefContext>
  )
}
