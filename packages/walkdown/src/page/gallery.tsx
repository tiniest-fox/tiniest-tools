import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Picture } from '../view/model.ts'
import { Icon } from '@tiniestfox/kit/ui/icons'
import { MarkdownView } from './markdown.tsx'

/*
 * A `gallery`: shots in the author's named groups, settled in the gallery round
 * (`.atelier/2026-09/gallery/2026-09-28-final/named-groups.tsx`), and the full-screen view a
 * shot opens into (`sheet-pager-zoom.tsx` beside it).
 *
 * On the page each group is a heading over a `rule-strong` hairline and its shots three
 * across from the `@xl` container width, one across below it. A shot's caption is drawn only
 * in the full-screen view, which pages through every shot of the gallery in the order
 * written, running on across groups, and stops at the first and last.
 */

type Gallery = Extract<Picture, { type: 'gallery' }>
type Group = Gallery['groups'][number]
type Shot = Group['shots'][number]

/** A shot where the full-screen view finds it: its group, and its place in that group. */
interface Placed {
  readonly shot: Shot
  readonly group: Group
  readonly n: number
}

const shots = (n: number): string => `${n} ${n === 1 ? 'shot' : 'shots'}`

export function GalleryView({ groups }: { groups: Gallery['groups'] }) {
  const order: Placed[] = groups.flatMap((group) =>
    group.shots.map((shot, n) => ({ shot, group, n })),
  )
  const [open, setOpen] = useState<number | null>(null)
  // Held from shot to shot, as the round drew it; each opening starts at fit.
  const [zoom, setZoom] = useState<Zoom>('fit')
  const buttons = useRef<(HTMLButtonElement | null)[]>([])
  const close = () => {
    // Back to the shot the reader is on, so the keyboard carries on from there.
    if (open !== null) buttons.current[open]?.focus()
    setOpen(null)
  }
  // Where each group's shots start in `order`, so a shot's button knows its place in it.
  const starts = groups.map((_, gi) =>
    groups.slice(0, gi).reduce((sum, g) => sum + g.shots.length, 0),
  )
  return (
    <figure className="@container m-0 flex flex-col gap-6">
      {groups.map((g, gi) => (
        <section key={gi} className="flex flex-col gap-3">
          <div className="border-b border-rule-strong pb-1.5">
            <div className="flex items-baseline justify-between gap-3">
              <span className="font-mono text-label text-ink uppercase">{g.name}</span>
              <span className="shrink-0 font-mono text-tag text-muted">
                {shots(g.shots.length)}
              </span>
            </div>
            {g.caption !== undefined && (
              <div className="text-muted">
                <MarkdownView text={g.caption} size="small" />
              </div>
            )}
          </div>
          <div className="grid grid-cols-1 gap-4 @xl:grid-cols-3">
            {g.shots.map((s, si) => {
              const at = (starts[gi] ?? 0) + si
              return (
                <div key={at} className="flex min-w-0 flex-col gap-1.5">
                  <span className="font-mono text-label text-muted uppercase">{s.label}</span>
                  <button
                    ref={(el) => {
                      buttons.current[at] = el
                    }}
                    type="button"
                    data-shot=""
                    onClick={() => {
                      setZoom('fit')
                      setOpen(at)
                    }}
                    aria-label={`Open ${s.label} full screen`}
                    className="group relative block cursor-zoom-in border-0 bg-transparent p-0"
                  >
                    <img src={s.src} alt={s.alt} className="block w-full border border-rule" />
                    <span className="absolute top-1.5 right-1.5 flex size-6 items-center justify-center border border-rule bg-ground text-muted group-hover:text-ink">
                      <Icon name="expand" size={14} />
                    </span>
                  </button>
                </div>
              )
            })}
          </div>
        </section>
      ))}
      {open !== null && (
        <Sheet
          order={order}
          at={open}
          zoom={zoom}
          onZoom={setZoom}
          onGo={setOpen}
          onClose={close}
        />
      )}
    </figure>
  )
}

type Zoom = 'fit' | 'actual'

/** A click inside the view that is not a click on its backdrop, which closes it. */
const inside = (e: { stopPropagation: () => void }) => e.stopPropagation()

/**
 * The full-screen view: one shot on the near-black `sheet`, in either zoom. It closes on
 * Esc, the X or a click on the backdrop; the arrows and ← → step. Drawn into the body, since
 * a claim page's own boxes would clip or stack over a fixed layer drawn inside them.
 */
function Sheet({
  order,
  at,
  zoom,
  onZoom,
  onGo,
  onClose,
}: {
  order: readonly Placed[]
  at: number
  zoom: Zoom
  onZoom: (z: Zoom) => void
  onGo: (i: number) => void
  onClose: () => void
}) {
  const here = order.at(at)
  const prev = at > 0 ? at - 1 : null
  const next = at < order.length - 1 ? at + 1 : null
  const sheet = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      else if (e.key === 'ArrowLeft' && prev !== null) onGo(prev)
      else if (e.key === 'ArrowRight' && next !== null) onGo(next)
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [onClose, onGo, prev, next])

  // The page under the view does not scroll while it is open.
  useEffect(() => {
    const root = document.documentElement
    const was = root.style.overflow
    root.style.overflow = 'hidden'
    sheet.current?.focus()
    return () => {
      root.style.overflow = was
    }
  }, [])

  if (here === undefined) return null
  const { shot, group, n } = here
  return createPortal(
    <div
      ref={sheet}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={`${group.name} · ${shot.label}`}
      data-sheet=""
      // A portal's events still reach the claim page it was opened from.
      onClick={(e) => {
        e.stopPropagation()
        onClose()
      }}
      className="fixed inset-0 z-40 flex flex-col bg-sheet font-sans text-on-sheet outline-none"
    >
      <Bar here={here} zoom={zoom} onZoom={onZoom} onClose={onClose} />
      <div className="flex min-h-0 flex-1 items-center gap-3 px-3 sm:px-4">
        <Step to={prev} name="prev" onGo={onGo} where="hidden sm:flex" />
        <Zoomed shot={shot} zoom={zoom} onZoom={onZoom} />
        <Step to={next} name="next" onGo={onGo} where="hidden sm:flex" />
      </div>
      <div className="mx-auto min-h-12 w-full max-w-measure shrink-0 px-4 pt-3 opacity-80 [&_*]:text-on-sheet [&_code]:bg-on-sheet/15">
        {shot.caption !== undefined && <MarkdownView text={shot.caption} size="small" />}
      </div>
      <div className="flex shrink-0 items-center justify-between gap-3 px-3 pt-1 pb-3">
        <Step to={prev} name="prev" onGo={onGo} where="sm:hidden" />
        <div data-strip="" className="mx-auto flex gap-2 overflow-x-auto p-1" onClick={inside}>
          {group.shots.map((s, k) => (
            <button
              key={k}
              type="button"
              aria-label={s.label}
              aria-current={k === n ? true : undefined}
              onClick={() => onGo(at - n + k)}
              className={`w-16 shrink-0 cursor-pointer border-0 bg-transparent p-0 outline-offset-2 sm:w-20 ${
                k === n ? 'outline-2 outline-on-sheet' : 'opacity-50'
              }`}
            >
              <img src={s.src} alt="" className="block w-full" />
            </button>
          ))}
        </div>
        <Step to={next} name="next" onGo={onGo} where="sm:hidden" />
      </div>
    </div>,
    document.body,
  )
}

/** The view's top bar: where the shot is, then the zoom switch and the X. */
function Bar({
  here,
  zoom,
  onZoom,
  onClose,
}: {
  here: Placed
  zoom: Zoom
  onZoom: (z: Zoom) => void
  onClose: () => void
}) {
  const segment = (z: Zoom, word: string) => (
    <button
      type="button"
      aria-pressed={zoom === z}
      onClick={() => onZoom(z)}
      className={`cursor-pointer border-0 px-2.5 py-1 font-mono text-tag ${
        zoom === z ? 'bg-on-sheet text-sheet' : 'bg-transparent text-on-sheet opacity-70'
      }`}
    >
      {word}
    </button>
  )
  return (
    <div className="flex shrink-0 items-start justify-between gap-3 px-4 py-2.5">
      {/* `n / m` counts within the shot's group, though paging runs on across groups. */}
      <div data-where="" className="flex min-w-0 flex-wrap items-baseline gap-x-3">
        <span className="font-mono text-label uppercase opacity-75">
          {here.group.name} · {here.shot.label}
        </span>
        <span className="font-mono text-tag opacity-60">
          {here.n + 1} / {here.group.shots.length}
        </span>
      </div>
      <div className="flex shrink-0 items-center gap-2" onClick={inside}>
        <div className="flex border border-on-sheet/30" role="group" aria-label="Zoom">
          {segment('fit', 'fit')}
          {segment('actual', '1:1')}
        </div>
        <button
          type="button"
          aria-label="Close"
          onClick={onClose}
          className="flex size-8 shrink-0 cursor-pointer items-center justify-center border-0 bg-transparent text-on-sheet"
        >
          <Icon name="close" size={18} />
        </button>
      </div>
    </div>
  )
}

/** One of the view's arrows, faded and inert at the first or last shot. */
function Step({
  to,
  name,
  onGo,
  where,
}: {
  to: number | null
  name: 'prev' | 'next'
  onGo: (i: number) => void
  where: string
}) {
  return (
    <button
      type="button"
      aria-label={name === 'prev' ? 'Previous shot' : 'Next shot'}
      disabled={to === null}
      onClick={(e) => {
        e.stopPropagation()
        if (to !== null) onGo(to)
      }}
      className={`flex size-10 shrink-0 cursor-pointer items-center justify-center border border-on-sheet/25 bg-transparent text-on-sheet disabled:cursor-default disabled:opacity-25 ${where}`}
    >
      <Icon name={name} size={16} />
    </button>
  )
}

/**
 * The shot, fitted or at 1:1. A click on it flips the zoom; around a fitted shot is the
 * backdrop, which closes the view, while at 1:1 the area scrolls and a click in it does not.
 */
function Zoomed({ shot, zoom, onZoom }: { shot: Shot; zoom: Zoom; onZoom: (z: Zoom) => void }) {
  // One file pixel per screen pixel: the file's width over the screen's density, so a 2×
  // capture draws at the width it was taken at on a 2× screen. The record says nothing of
  // how a shot was captured, so the screen is all there is to go on.
  const [natural, setNatural] = useState<{ src: string; width: number } | null>(null)
  const actual = zoom === 'actual'
  const width =
    natural !== null && natural.src === shot.src ? natural.width / window.devicePixelRatio : null
  return (
    <div
      className={`h-full min-w-0 flex-1 ${actual ? 'overflow-auto' : 'flex items-center justify-center'}`}
      onClick={(e) => {
        if (actual) e.stopPropagation()
      }}
    >
      <img
        key={shot.src}
        src={shot.src}
        alt={shot.alt}
        onLoad={(e) => setNatural({ src: shot.src, width: e.currentTarget.naturalWidth })}
        onClick={(e) => {
          e.stopPropagation()
          onZoom(actual ? 'fit' : 'actual')
        }}
        style={actual && width !== null ? { width, maxWidth: 'none' } : undefined}
        className={
          actual ? 'block cursor-zoom-out' : 'max-h-full max-w-full cursor-zoom-in object-contain'
        }
      />
    </div>
  )
}
