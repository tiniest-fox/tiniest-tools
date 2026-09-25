import type { ReactNode } from 'react'
import { useEffect, useMemo, useState } from 'react'
import type { Claim, Link, Screen, View } from '../view/model.ts'
import { TOP } from '../view/model.ts'
import { Carried } from './evidence.tsx'
import { FigureView } from './figure.tsx'
import { Icon } from './glyphs.tsx'
import { HUE, Rich } from './rich.tsx'
import { chain, layout } from './stack.ts'
import type { OpenScreen } from './stage.tsx'
import { StageView } from './stage.tsx'

/*
 * The page: the top page, and the drawers opened over it, as the drawer round settled
 * them (`.atelier/2026-09/drawer-stack/2026-09-24-final/spines-v2.tsx`). A claim opens a
 * drawer from the right, and drawers stack. Every level beneath the top drawer is a
 * spine, and a click on one closes everything above it. Clicks only: no keys, no focus
 * handling, no scroll lock, no URL.
 *
 * Headlines, exposes and pages — own pages and notes pages — are not drawn yet, on the top
 * page or anywhere else, so nothing opens an `own:` or `notes:` screen.
 *
 * The whole stack is one screen id — the top drawer's. What is beneath it is that
 * screen's chain of parents, so there is no second list to fall out of step with it.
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

/** A surface under its title: line, figure, its own detail, notes and files, its stages. */
function SurfaceBody({
  screen,
  current,
  onOpen,
}: {
  screen: Screen
  current: string | null
  onOpen: OpenScreen
}) {
  return (
    <>
      {screen.line !== null && (
        <p className="mt-2 text-sentence">
          <Rich text={screen.line} />
        </p>
      )}
      {screen.figure !== null && (
        <div className="mt-5">
          <FigureView figure={screen.figure} />
        </div>
      )}
      <Carried
        id={screen.address}
        blocks={screen.blocks}
        notes={screen.notes}
        files={screen.files}
      />
      {screen.stages.length > 0 && (
        <div className="mt-10 flex flex-col gap-12">
          {screen.stages.map((s) => (
            <StageView key={s.id} stage={s} current={current} onOpen={onOpen} />
          ))}
        </div>
      )}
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
  onOpen: OpenScreen
  children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={target === null ? label : `${label}: ${target.title}`}
      disabled={target === null}
      onClick={() => target !== null && onOpen(target.screen)}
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
  screen,
  address,
  onOpen,
}: {
  screen: Screen
  address: (id: string) => string
  onOpen: OpenScreen
}) {
  if (screen.prev === null && screen.next === null) return null
  const cell = (to: Link | null, dir: 'prev' | 'next') =>
    to === null ? (
      <div />
    ) : (
      <button
        type="button"
        data-neighbour={dir}
        onClick={() => onOpen(to.screen)}
        className={`flex cursor-pointer flex-col gap-1 p-2 hover:bg-raised ${SIDE[dir]}`}
      >
        <span className="flex items-center gap-1 font-mono text-tag text-muted">
          {dir === 'prev' && <Icon name="prev" size={12} />}
          {address(to.screen)}
          {dir === 'next' && <Icon name="next" size={12} />}
        </span>
        <span className="text-small leading-[1.4] font-medium">
          <Rich text={to.title} />
        </span>
      </button>
    )
  return (
    <footer className="mt-12 grid grid-cols-2 gap-3 border-t border-rule pt-4">
      {cell(screen.prev, 'prev')}
      {cell(screen.next, 'next')}
    </footer>
  )
}

/** A claim's evidence, stood on end at a spine's foot. */
function SpineEvidence({ claim }: { claim: Claim | undefined }) {
  if (claim === undefined || (claim.notes.length === 0 && claim.files === 0)) return null
  return (
    <span className="flex shrink-0 flex-col items-center gap-2 font-mono text-meta text-muted">
      {claim.notes.map((n) => (
        <span key={n.kind} className="flex flex-col items-center gap-0.5">
          <span className={HUE[n.kind]}>
            <Icon name={n.kind} size={13} />
          </span>
          {n.count > 1 && <span>{n.count}</span>}
        </span>
      ))}
      {claim.files > 0 && (
        <span className="flex flex-col items-center gap-0.5">
          <Icon name="page" size={12} />
          <span>{claim.files}</span>
        </span>
      )}
    </span>
  )
}

/**
 * One level beneath the top drawer: its number (a house for the top page), its address
 * and title set vertically, and the evidence of the claim that opened it. Older spines are
 * a faint shade darker, so the pile reads as depth. The newest has no hairline: the
 * drawer's own edge divides them, and a second line would double it.
 */
function Spine({
  screen,
  claim,
  age,
  back,
  onClose,
}: {
  screen: Screen
  claim: Claim | undefined
  age: number
  back: boolean
  onClose: () => void
}) {
  const shade = `${Math.min(age * 0.8, 20)}%`
  return (
    <button
      type="button"
      data-spine={screen.level}
      aria-label={`Back to ${screen.title}`}
      title={screen.address === '' ? screen.title : `${screen.address} — ${screen.title}`}
      onClick={onClose}
      style={{ '--spine-age': shade }}
      className={`flex h-full w-spine shrink-0 cursor-pointer flex-col items-center gap-3 bg-[color-mix(in_srgb,var(--color-spine),black_var(--spine-age))] py-4 hover:bg-spine-hover ${back ? '' : 'border-r border-rule'}`}
    >
      <span className={`font-mono text-tag ${back ? 'text-ink' : 'text-muted'}`}>
        {screen.level === 0 ? <Icon name="home" /> : screen.level}
      </span>
      <span className="flex min-h-0 flex-1 items-start gap-2 overflow-hidden [writing-mode:vertical-rl]">
        {screen.address !== '' && (
          <span className="shrink-0 font-mono text-tag text-muted">{screen.address}</span>
        )}
        <span className="truncate text-small font-medium text-ink">
          <Rich text={screen.title} />
        </span>
      </span>
      <SpineEvidence claim={claim} />
    </button>
  )
}

/** The top drawer: a header with its address, prev/next and close, then its surface. */
function Drawer({
  screen,
  width,
  phone,
  current,
  address,
  onOpen,
  onClose,
}: {
  screen: Screen
  width: number
  phone: boolean
  current: string | null
  address: (id: string) => string
  onOpen: OpenScreen
  onClose: () => void
}) {
  return (
    <aside
      data-drawer={screen.id}
      style={{ width }}
      className="fixed inset-y-0 right-0 flex flex-col border-l border-rule-strong bg-ground shadow-drawer"
    >
      <header className="flex h-12 shrink-0 items-center gap-2 border-b border-rule px-4 sm:px-8">
        <span className="font-mono text-tag text-muted">{screen.address}</span>
        <div className="ml-auto flex items-center">
          {/* On a phone the foot's cells are prev and next; the header keeps close only. */}
          {!phone && (
            <>
              <NavButton label="Previous claim" target={screen.prev} onOpen={onOpen}>
                <Icon name="prev" />
              </NavButton>
              <NavButton label="Next claim" target={screen.next} onOpen={onOpen}>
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
      {/* Keyed by screen, so prev and next start the new drawer at its top. */}
      <div key={screen.id} className="flex-1 overflow-y-auto">
        <div className="px-4 pt-6 pb-10 sm:px-8">
          <div className="max-w-measure">
            <h2 className="font-serif text-title-phone font-medium">
              <Rich text={screen.title} />
            </h2>
            <SurfaceBody screen={screen} current={current} onOpen={onOpen} />
            <Neighbours screen={screen} address={address} onOpen={onOpen} />
          </div>
        </div>
      </div>
    </aside>
  )
}

/** `start` is the screen open when the page loads: the top page unless it says otherwise. */
export function WalkdownPage({ view, start = TOP }: { view: View; start?: string }) {
  const screens = useMemo(() => new Map(view.screens.map((s) => [s.id, s])), [view])
  // Every claim by the drawer it opens, for the evidence on that drawer's spine.
  const opener = useMemo(
    () =>
      new Map(
        view.screens.flatMap((s) => s.stages.flatMap((st) => st.claims.map((c) => [c.opens, c]))),
      ),
    [view],
  )
  const [open, setOpen] = useState(start)
  const vw = useViewport()

  const stack = chain(screens, open)
  const top = stack.at(0)
  const depth = stack.length - 1
  const last = stack.at(-1)
  if (top === undefined || last === undefined) return null
  const { shown, drawer } = layout(vw, depth)
  const address = (id: string): string => screens.get(id)?.address ?? ''
  // Opening from anywhere is opening that screen: its parents come with it.
  const onOpen: OpenScreen = (id) => setOpen(chain(screens, id).length > 0 ? id : TOP)
  const closeTo = (level: number) => setOpen(stack.at(level)?.id ?? TOP)

  return (
    <div className="relative min-h-screen bg-ground text-ink antialiased">
      <main className="px-4 py-6 sm:px-10 sm:py-10">
        <div className="max-w-measure">
          <h1 className="font-serif text-title-phone font-medium sm:text-title">
            <Rich text={top.title} />
          </h1>
          <SurfaceBody screen={top} current={stack.at(1)?.id ?? null} onOpen={onOpen} />
        </div>
      </main>
      {depth > 0 && (
        <>
          <nav aria-label="Open drawers" className="fixed inset-y-0 left-0 flex bg-ground">
            {stack.slice(depth - shown, depth).map((s) => (
              <Spine
                key={s.id}
                screen={s}
                claim={opener.get(s.id)}
                age={depth - 1 - s.level}
                back={s.level === depth - 1}
                onClose={() => closeTo(s.level)}
              />
            ))}
          </nav>
          {/* The top drawer has nothing open over it, so no claim in it is current. */}
          <Drawer
            screen={last}
            width={drawer}
            phone={vw < 640}
            current={null}
            address={address}
            onOpen={onOpen}
            onClose={() => closeTo(depth - 1)}
          />
        </>
      )}
    </div>
  )
}
