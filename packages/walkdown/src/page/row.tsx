import { useState } from 'react'
import type { ClaimKind } from '../record/schema.ts'
import type { Row } from '../view/model.ts'
import { previewTiles } from '../view/model.ts'
import { Icon } from '@tiniestfox/kit/ui/icons'
import { MarkdownView } from './markdown.tsx'
import { HUE, hoverOf, Rich, tintOf } from './rich.tsx'
import { Marked } from './terms.tsx'
import { Thumb } from './thumb.tsx'

/*
 * The claim row: one component wherever a claim is drawn, on a page, as a Rail step, as a
 * fan's reader and in Split's reading column, as the claim-row round settled it
 * (`.atelier/2026-09/claim-row/2026-09-26-final/lead-and-strip.tsx`). Each place keeps its
 * own frame; the row inside it is the same. Where the claim runs, over the full width, then
 * a quiet address, a semibold title, its line and its evidence, then the page's figures
 * drawn small, then a chevron. A typed row sits on its kind's tint, with the kind's icon
 * and word before its address.
 *
 * A row that opens a page is a button with a right chevron. A leaf's row is a button
 * whose chevron points down, and a click shows its markdown under it; it starts closed.
 * A leaf with no markdown has nothing to show, so its row is text with no chevron. A claim
 * with no line draws its title alone, so a title-only claim is a row of one title. A guide's
 * concept, drawn as a step of the top page's flow, is a button with a down arrow: it has no
 * page, and a click scrolls down the page to it.
 */

/** Opens a page by its id, in place of the page the click was on. */
export type OpenPage = (page: string) => void

/**
 * Where a claim runs, as the orientation round drew it: mono in muted, `›` between the
 * parts, the last in ink. `text-tag` over a row's address, `text-meta` over a page's title.
 * Nothing when the record gives none.
 */
export function Crumb({
  context,
  size,
  className = '',
}: {
  context: readonly string[]
  size: 'row' | 'page'
  className?: string
}) {
  if (context.length === 0) return null
  const type = size === 'row' ? 'text-tag' : 'text-meta'
  return (
    <div
      data-context
      className={`flex max-w-measure flex-wrap items-baseline gap-x-1.5 font-mono text-muted ${type} ${className}`}
    >
      {context.map((part, i) => (
        <span key={i} className="inline-flex items-baseline gap-1.5">
          {i > 0 && <span aria-hidden>›</span>}
          <span className={i === context.length - 1 ? 'text-ink' : ''}>
            <Marked>{part}</Marked>
          </span>
        </span>
      ))}
    </div>
  )
}

const plural = (n: number, noun: string): string => `${n} ${noun}${n === 1 ? '' : 's'}`

/**
 * The claims beneath a row, one icon per kind with a number only when a kind repeats,
 * then the files. The strip's name, evidence, is in its tooltip and nowhere else.
 */
export function Evidence({ row, className = 'mt-2' }: { row: Row; className?: string }) {
  if (row.claims.length === 0 && row.files === 0) return null
  const said = [
    ...row.claims.map((c) => plural(c.count, c.kind === 'plain' ? 'plain claim' : c.kind)),
    ...(row.files > 0 ? [plural(row.files, 'file')] : []),
  ].join(', ')
  return (
    <div
      title={`evidence: ${said}`}
      className={`flex flex-wrap items-center gap-3 font-mono text-meta text-muted ${className}`}
    >
      {row.claims.map((c) => (
        <span key={c.kind} className="inline-flex items-center gap-0.75">
          <span className={c.kind === 'plain' ? '' : HUE[c.kind]}>
            <Icon name={c.kind} />
          </span>
          {c.count > 1 && <span className="text-ink">{c.count}</span>}
        </span>
      ))}
      {row.files > 0 && (
        <span className={`inline-flex items-center gap-1 ${row.claims.length > 0 ? 'ml-1' : ''}`}>
          <Icon name="page" size={13} />
          <span>{row.files}</span>
        </span>
      )}
    </div>
  )
}

/** A kind's icon in its hue and its mono word in ink: `TRADEOFF`. */
export function KindWord({ kind }: { kind: ClaimKind }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={HUE[kind]}>
        <Icon name={kind} />
      </span>
      <span className="font-mono text-label text-ink uppercase">{kind}</span>
    </span>
  )
}

/**
 * Where a row stands in Split's reading column: `Step n of N`. The hop it is reached by is
 * the map's to label, not the row's.
 */
export interface StepAt {
  readonly n: number | null
  readonly of: number
}

/**
 * The line over a title: Split's `Step n of N`, the kind when the claim has one, and the
 * address.
 */
function Address({ row, step }: { row: Row; step: StepAt | null }) {
  return (
    <div className="mb-0.5 flex flex-wrap items-center gap-x-2 font-mono text-tag text-muted">
      {step !== null && step.n !== null && (
        <>
          <span className="text-ink">
            Step {step.n} of {step.of}
          </span>
          <span>·</span>
        </>
      )}
      {row.kind !== null && (
        <>
          <KindWord kind={row.kind} />
          <span>·</span>
        </>
      )}
      <span>{row.id}</span>
    </div>
  )
}

/** The lead's size, a tile's under it and the gap between them, as the round settled them. */
const LEAD = { w: 144, h: 92 } as const
const GAP = 4
const TILE = { w: (LEAD.w - GAP) / 2, h: 46 } as const
const PHONE_TILE = { w: 44, h: 30 } as const

/**
 * The page's figures at desk width: the lead, then up to two tiles under it, the second
 * a hairline `+n` from four figures up. Hidden where the row is too narrow for it.
 */
function Preview({ row }: { row: Row }) {
  const { lead, tiles, more } = previewTiles(row.preview)
  if (lead === null) return null
  return (
    <div
      data-preview
      className="hidden shrink-0 flex-col @md:flex"
      style={{ width: LEAD.w, gap: GAP }}
    >
      <Thumb preview={lead} w={LEAD.w} h={LEAD.h} />
      {tiles.length + more > 0 && (
        <div className="flex" style={{ gap: GAP }}>
          {tiles.map((p, i) => (
            <Thumb key={i} preview={p} w={TILE.w} h={TILE.h} />
          ))}
          {more > 0 && (
            <span
              data-more={more}
              className="flex shrink-0 items-center justify-center border border-rule font-mono text-tag text-muted"
              style={{ width: TILE.w, height: TILE.h }}
            >
              +{more}
            </span>
          )}
        </div>
      )}
    </div>
  )
}

/** Where the lead has no room, as on a phone: every figure a small tile under the line. */
function PhoneStrip({ row }: { row: Row }) {
  if (row.preview.length === 0) return null
  return (
    <div data-preview-strip className="mt-2.5 flex flex-wrap gap-1 @md:hidden">
      {row.preview.map((p, i) => (
        <Thumb key={i} preview={p} w={PHONE_TILE.w} h={PHONE_TILE.h} />
      ))}
    </div>
  )
}

/** A row's address, title, line, phone tiles and evidence: the text beside the preview. */
function RowText({ row, step }: { row: Row; step: StepAt | null }) {
  return (
    <div className="min-w-0 flex-1">
      <Address row={row} step={step} />
      <div data-title className="leading-[1.4] font-semibold">
        <Rich text={row.title} marks />
      </div>
      {row.line !== null && (
        <div className="mt-1">
          <MarkdownView text={row.line} size="sentence" />
        </div>
      )}
      <PhoneStrip row={row} />
      <Evidence row={row} />
    </div>
  )
}

/** Right for a row that opens a page; down for a leaf that is closed, up once it is open. */
export function Chevron({ leaf, size }: { leaf: 'shut' | 'open' | null; size?: number }) {
  const turn = leaf === 'shut' ? 'rotate-90' : leaf === 'open' ? '-rotate-90' : ''
  return (
    <span className={`block ${turn}`}>
      <Icon name="chevron" {...(size === undefined ? {} : { size })} />
    </span>
  )
}

/** A leaf's markdown, shown in place under its row. */
export function Shown({ text }: { text: string }) {
  return (
    <div data-shown className="pb-3">
      <MarkdownView text={text} size="small" />
    </div>
  )
}

/**
 * Whether a leaf is showing its markdown, and the click that opens or closes it. Every
 * leaf starts closed, whatever its kind: the round weighed open for the loud kinds and
 * picked short pages.
 */
export function useLeaf(): { shown: boolean; toggle: () => void } {
  const [shown, setShown] = useState(false)
  return { shown, toggle: () => setShown(!shown) }
}

/**
 * A row is a button: the whole row opens its page or shows its markdown, and Enter and
 * Space come with the element. The row a link landed on (`current`: a leaf, whose id opens
 * the page its row is on) takes the ground hover does, `raised` on a plain row and the
 * deeper tint on a typed one, and an ink bar at its left edge. No coral.
 *
 * The row is its own container, so the lead gives way to phone tiles wherever the row is
 * narrow, a fan's reader in a narrow column as much as a page on a phone: under `@md`
 * (448px) the lead would leave the title too little of the row.
 */
export function ClaimRow({
  row,
  current,
  onOpen,
  rule = true,
  step = null,
}: {
  row: Row
  current: boolean
  onOpen: OpenPage
  /** A rail step sits on the rail's own line, not on a rule of its own. */
  rule?: boolean
  /** Split's reading column: its step's number, and no inset of its own. */
  step?: StepAt | null
}) {
  const leaf = useLeaf()
  const opens = row.opens
  // A guide's concept has no page: as a flow step, its row scrolls to it on the page it is on.
  const scrolls = row.concept !== null
  const inert = opens === null && row.shows === null && !scrolls
  const pad = step === null ? 'py-3 pr-2 pl-3' : 'py-1 pr-2'
  // On the element that owns the ground, or the ground would paint over it.
  const bar = current ? 'shadow-[inset_2px_0_0_var(--color-ink)]' : ''
  return (
    <div
      data-row={row.id}
      data-kind={row.kind ?? 'plain'}
      className={`@container min-w-0 flex-1 ${rule ? 'border-t border-rule' : ''} ${tintOf(row.kind)}`}
    >
      {inert ? (
        <div className={`${pad} ${bar} ${current ? 'bg-raised' : ''}`}>
          <Crumb context={row.context} size="row" className="mb-1" />
          <RowText row={row} step={step} />
        </div>
      ) : (
        <button
          type="button"
          aria-current={current ? 'true' : undefined}
          aria-expanded={opens === null && !scrolls ? leaf.shown : undefined}
          onClick={() =>
            opens !== null ? onOpen(opens) : scrolls ? onOpen(row.id) : leaf.toggle()
          }
          className={`block w-full cursor-pointer text-left ${pad} ${bar} ${hoverOf(row.kind, current)}`}
        >
          {/* Over the text and the preview both: it is often long. */}
          <Crumb context={row.context} size="row" className="mb-1" />
          <span className="flex items-start gap-3">
            <RowText row={row} step={step} />
            <Preview row={row} />
            <span className="pt-0.75">
              {scrolls ? (
                <Icon name="hop" />
              ) : (
                <Chevron leaf={opens !== null ? null : leaf.shown ? 'open' : 'shut'} />
              )}
            </span>
          </span>
        </button>
      )}
      {leaf.shown && row.shows !== null && (
        <div className={step === null ? 'pr-8 pl-3' : 'pr-8'}>
          <Shown text={row.shows} />
        </div>
      )}
    </div>
  )
}
