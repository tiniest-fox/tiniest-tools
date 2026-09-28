import type { ReactNode } from 'react'
import { useEffect, useMemo, useState } from 'react'
import type { Link, Page, Row, View } from '../view/model.ts'
import { TOP } from '../view/model.ts'
import { Body } from './body.tsx'
import { Files } from './evidence.tsx'
import { HeaderRows, HeaderStrip } from './header.tsx'
import { Icon } from './glyphs.tsx'
import { MarkdownView, RefContext } from './markdown.tsx'
import { HUE, Label, Rich } from './rich.tsx'
import type { OpenPage } from './row.tsx'
import { ClaimRow, KindWord } from './row.tsx'
import { backTo, chain, layout, push, swap } from './stack.ts'

/*
 * The page: the top page, and the drawers opened over it, as the drawer round settled
 * them (`.atelier/2026-09/drawer-stack/2026-09-24-final/spines-v2.tsx`). Each is a claim
 * page: heading, body, rows, files. A row opens a drawer from the right, and
 * drawers stack. Every level beneath the top drawer is a
 * spine, and a click on one closes everything above it. Clicks only: no keys, no focus
 * handling, no scroll lock, no URL.
 *
 * The stack is the reader's route (`stack.ts`): the pages in the order they were opened,
 * not the top drawer's parents. A spine is a place in that route, so its number is how
 * far along the route it is, not how deep its claim sits in the tree.
 */

// The one custom property a component sets: how far a spine is shaded toward black.
declare module 'react' {
  interface CSSProperties {
    '--spine-age'?: string
  }
}

function useViewport(): number {
  const [width, setWidth] = useState(() => window.innerWidth)
  useEffect(() => {
    const on = () => setWidth(window.innerWidth)
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])
  return width
}

/**
 * A claim page under its title: its line, what follows the line (the top page's header),
 * its body, the rows not in its flow, then its files. `current` is the page open over this one.
 */
function ClaimPage({
  page,
  current,
  onOpen,
  lead,
}: {
  page: Page
  current: string | null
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
      <Body body={page.body} current={current} onOpen={onOpen} />
      {page.rows.length > 0 && (
        <section data-rows className="mt-8 max-w-measure">
          <Label>
            {page.flowed ? 'Not in the flow' : 'Claims'} · {page.rows.length}
          </Label>
          <div className="border-b border-rule">
            {page.rows.map((r) => (
              <ClaimRow
                key={r.id}
                row={r}
                current={r.opens !== null && r.opens === current}
                onOpen={onOpen}
              />
            ))}
          </div>
        </section>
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
      className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center text-ink hover:bg-raised disabled:cursor-default disabled:text-rule-strong disabled:hover:bg-transparent"
    >
      {children}
    </button>
  )
}

// Next sits in the right-hand column even when there is no previous.
const SIDE = { prev: 'text-left', next: 'col-start-2 items-end text-right' } as const

/** The prev and next cells at a drawer's foot: the neighbouring claims, by address and title. */
function Neighbours({
  page,
  address,
  onOpen,
}: {
  page: Page
  address: (id: string) => string
  onOpen: OpenPage
}) {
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
          {address(to.page)}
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

/** The evidence of the row that opened a page, stood on end at its spine's foot. */
function SpineEvidence({ row }: { row: Row | null }) {
  if (row === null || (row.claims.length === 0 && row.files === 0)) return null
  return (
    <span className="flex shrink-0 flex-col items-center gap-2 font-mono text-meta text-muted">
      {row.claims.map((n) => (
        <span key={n.kind} className="flex flex-col items-center gap-0.5">
          <span className={n.kind === 'plain' ? '' : HUE[n.kind]}>
            <Icon name={n.kind} size={13} />
          </span>
          {n.count > 1 && <span>{n.count}</span>}
        </span>
      ))}
      {row.files > 0 && (
        <span className="flex flex-col items-center gap-0.5">
          <Icon name="page" size={12} />
          <span>{row.files}</span>
        </span>
      )}
    </span>
  )
}

/**
 * One level beneath the top drawer: its number (a house for the top page), its kind's
 * icon, its address and title set vertically, and the evidence of the row that opened it. Older spines are
 * a faint shade darker, so the pile reads as depth. The newest has no hairline: the
 * drawer's own edge divides them, and a second line would double it.
 */
function Spine({
  page,
  level,
  age,
  back,
  onClose,
}: {
  page: Page
  level: number
  age: number
  back: boolean
  onClose: () => void
}) {
  const shade = `${Math.min(age * 0.8, 20)}%`
  return (
    <button
      type="button"
      data-spine={level}
      aria-label={`Back to ${page.title}`}
      title={`${page.address} — ${page.title}`}
      onClick={onClose}
      style={{ '--spine-age': shade }}
      className={`flex h-full w-spine shrink-0 cursor-pointer flex-col items-center gap-3 bg-[color-mix(in_srgb,var(--color-spine),black_var(--spine-age))] py-4 hover:bg-spine-hover ${back ? '' : 'border-r border-rule'}`}
    >
      <span className={`font-mono text-tag ${back ? 'text-ink' : 'text-muted'}`}>
        {level === 0 ? <Icon name="home" /> : level}
      </span>
      {page.claimKind !== null && (
        <span className={HUE[page.claimKind]}>
          <Icon name={page.claimKind} size={13} />
        </span>
      )}
      <span className="flex min-h-0 flex-1 items-start gap-2 overflow-hidden [writing-mode:vertical-rl]">
        <span className="shrink-0 font-mono text-tag text-muted">{page.address}</span>
        <span className="truncate text-small font-medium text-ink">
          <Rich text={page.title} />
        </span>
      </span>
      <SpineEvidence row={page.row} />
    </button>
  )
}

/** The top drawer: a header with its address, prev/next and close, then its claim page. */
function Drawer({
  page,
  width,
  phone,
  level,
  address,
  onOpen,
  onStep,
  onClose,
}: {
  page: Page
  width: number
  phone: boolean
  level: number
  address: (id: string) => string
  onOpen: OpenPage
  onStep: OpenPage
  onClose: () => void
}) {
  return (
    <aside
      data-drawer={page.id}
      style={{ width }}
      className="fixed inset-y-0 right-0 flex flex-col border-l border-rule-strong bg-ground shadow-drawer"
    >
      <header className="flex h-12 shrink-0 items-center gap-2 border-b border-rule px-4 sm:px-8">
        <span className="font-mono text-tag text-muted">{page.address}</span>
        <div className="ml-auto flex items-center">
          {/* On a phone the foot's cells are prev and next; the header keeps close only. */}
          {!phone && (
            <>
              <NavButton label="Previous claim" target={page.prev} onOpen={onStep}>
                <Icon name="prev" />
              </NavButton>
              <NavButton label="Next claim" target={page.next} onOpen={onStep}>
                <Icon name="next" />
              </NavButton>
              <span className="mx-1 h-5 w-px bg-rule" />
            </>
          )}
          <button
            type="button"
            aria-label="Close this drawer"
            title="Close this drawer"
            onClick={onClose}
            className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center text-ink hover:bg-raised"
          >
            <Icon name="close" />
          </button>
        </div>
      </header>
      {/*
       * Keyed by page and place, so prev and next start the new drawer at its top, and so
       * does a claim pushed straight over itself.
       */}
      <div key={`${level}:${page.id}`} data-scroll-root className="flex-1 overflow-y-auto">
        <div className="px-4 pt-6 pb-10 sm:px-8">
          <div className="max-w-wide">
            {page.claimKind !== null && (
              <div className="mb-2">
                <KindWord kind={page.claimKind} />
              </div>
            )}
            <h2 className="max-w-measure font-serif text-title-phone font-medium">
              <Rich text={page.title} />
            </h2>
            {/* The top drawer has nothing open over it, so no row in it is current. */}
            <ClaimPage page={page} current={null} onOpen={onOpen} />
            <Neighbours page={page} address={address} onOpen={onStep} />
          </div>
        </div>
      </div>
    </aside>
  )
}

/** `start` is the page open when the page loads: the top page unless it says otherwise. */
export function WalkdownPage({ view, start = TOP }: { view: View; start?: string }) {
  const pages = useMemo(() => new Map(view.pages.map((p) => [p.id, p])), [view])
  const [route, setRoute] = useState(() => {
    const loaded = chain(pages, start).map((p) => p.id)
    return loaded.length > 0 ? loaded : [TOP]
  })
  const vw = useViewport()

  const stack = route.flatMap((id) => pages.get(id) ?? [])
  const top = stack.at(0)
  const depth = stack.length - 1
  const last = stack.at(-1)
  if (top === undefined || last === undefined) return null
  const { shown, drawer } = layout(vw, depth)
  const address = (id: string): string => pages.get(id)?.address ?? ''
  // An id the view has no page for opens nothing, rather than a spine that draws nothing.
  const onOpen: OpenPage = (id) => {
    if (pages.has(id)) setRoute((r) => push(r, id))
  }
  const onStep: OpenPage = (id) => {
    if (pages.has(id)) setRoute((r) => swap(r, id))
  }
  const closeTo = (level: number) => setRoute((r) => backTo(r, level))
  const opener = { refs: view.refs, onOpen }

  return (
    <RefContext value={opener}>
      <div className="relative min-h-screen bg-ground text-ink antialiased">
        <main className="px-4 py-6 sm:px-10 sm:py-10">
          <div className="max-w-wide">
            <HeaderStrip address={top.address} header={view.header} />
            <h1 className="mt-5 max-w-measure font-serif text-title-phone font-medium sm:text-title">
              <Rich text={top.title} />
            </h1>
            <ClaimPage
              page={top}
              current={stack.at(1)?.id ?? null}
              onOpen={onOpen}
              lead={view.header === null ? undefined : <HeaderRows header={view.header} />}
            />
          </div>
        </main>
        {depth > 0 && (
          <>
            <nav aria-label="Open drawers" className="fixed inset-y-0 left-0 flex bg-ground">
              {stack.slice(depth - shown, depth).map((p, i) => {
                const level = depth - shown + i
                return (
                  <Spine
                    // A page can be in the route twice; its place in it is unique.
                    key={level}
                    page={p}
                    level={level}
                    age={depth - 1 - level}
                    back={level === depth - 1}
                    onClose={() => closeTo(level)}
                  />
                )
              })}
            </nav>
            <Drawer
              page={last}
              width={drawer}
              phone={vw < 640}
              level={depth}
              address={address}
              onOpen={onOpen}
              onStep={onStep}
              onClose={() => closeTo(depth - 1)}
            />
          </>
        )}
      </div>
    </RefContext>
  )
}
