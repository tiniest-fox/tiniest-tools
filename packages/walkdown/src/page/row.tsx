import { useState } from 'react'
import type { ClaimKind } from '../record/schema.ts'
import type { Row } from '../view/model.ts'
import { Icon } from './glyphs.tsx'
import { MarkdownView } from './markdown.tsx'
import { HUE, hoverOf, Rich, tintOf } from './rich.tsx'

/*
 * A claim row, as the stage round drew its claims (`.atelier/2026-09/stage-rows/`) and the
 * typed-claims round marked them (`.atelier/2026-09/typed-claims/2026-09-25-final/`): a
 * quiet address, a semibold title, its line and its evidence, and a chevron. A typed row
 * sits on its kind's tint, with the kind's icon and word before its address.
 *
 * A row that opens a drawer is a button with a right chevron. A leaf's row is a button
 * whose chevron points down, and a click shows its markdown under it; it starts closed.
 * A leaf with no markdown has nothing to show, so its row is text with no chevron.
 */

/** Opens a page by its id: a row's drawer, over the page the row is drawn on. */
export type OpenPage = (page: string) => void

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

/** The line over a title: the kind, when the claim has one, then the address. */
function Address({ row }: { row: Row }) {
  return (
    <div className="mb-0.5 flex flex-wrap items-center gap-x-2 font-mono text-tag text-muted">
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

/** A row's kind, address, title, line and evidence: what a row and a rail step share. */
export function RowText({ row }: { row: Row }) {
  return (
    <div className="min-w-0 flex-1">
      <Address row={row} />
      <div className="leading-[1.4] font-semibold">
        <Rich text={row.title} />
      </div>
      <div className="mt-1">
        <MarkdownView text={row.line} size="sentence" />
      </div>
      <Evidence row={row} />
    </div>
  )
}

/** Right for a row that opens a drawer; down for a leaf that is closed, up once it is open. */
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
 * A row is a button: the whole row opens its drawer or shows its markdown, and Enter and
 * Space come with the element. The row whose drawer is open takes the ground hover does:
 * `raised` on a plain row, the deeper tint on a typed one. No coral, no bar.
 */
export function ClaimRow({
  row,
  current,
  onOpen,
  rule = true,
}: {
  row: Row
  current: boolean
  onOpen: OpenPage
  /** A rail step sits on the rail's own line, not on a rule of its own. */
  rule?: boolean
}) {
  const leaf = useLeaf()
  const opens = row.opens
  const inert = opens === null && row.shows === null
  return (
    <div
      data-row={row.id}
      data-kind={row.kind ?? 'plain'}
      className={`min-w-0 flex-1 ${rule ? 'border-t border-rule' : ''} ${tintOf(row.kind)}`}
    >
      {inert ? (
        <div className="py-3 pr-2 pl-3">
          <RowText row={row} />
        </div>
      ) : (
        <button
          type="button"
          aria-current={current ? 'true' : undefined}
          aria-expanded={opens === null ? leaf.shown : undefined}
          onClick={() => (opens === null ? leaf.toggle() : onOpen(opens))}
          className={`flex w-full cursor-pointer items-start gap-3 py-3 pr-2 pl-3 text-left ${hoverOf(row.kind, current)}`}
        >
          <RowText row={row} />
          <span className="pt-0.75">
            <Chevron leaf={opens !== null ? null : leaf.shown ? 'open' : 'shut'} />
          </span>
        </button>
      )}
      {leaf.shown && row.shows !== null && (
        <div className="pr-8 pl-3">
          <Shown text={row.shows} />
        </div>
      )}
    </div>
  )
}
