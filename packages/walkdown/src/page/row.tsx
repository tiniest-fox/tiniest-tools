import type { Row } from '../view/model.ts'
import { Icon } from './glyphs.tsx'
import { HUE, Rich } from './rich.tsx'

/*
 * A claim row, as the stage round drew its claims (`.atelier/2026-09/stage-rows/`): a
 * quiet address, a semibold title, its line and its evidence, and a chevron. The whole
 * row is a button that opens the claim's page as a drawer. Rows are drawn after a page's
 * body, and inside a flow as its steps.
 */

/** Opens a page by its id: a row's drawer, over the page the row is drawn on. */
export type OpenPage = (page: string) => void

/** One icon per note kind, a number only when a kind repeats, then the files. */
export function Evidence({ row, className = 'mt-2' }: { row: Row; className?: string }) {
  if (row.notes.length === 0 && row.files === 0) return null
  return (
    <div
      className={`flex flex-wrap items-center gap-3 font-mono text-meta text-muted ${className}`}
    >
      {row.notes.map((n) => (
        <span
          key={n.kind}
          title={`${n.count} ${n.kind}${n.count === 1 ? '' : 's'}`}
          className="inline-flex items-center gap-0.75"
        >
          <span className={HUE[n.kind]}>
            <Icon name={n.kind} />
          </span>
          {n.count > 1 && <span className="text-ink">{n.count}</span>}
        </span>
      ))}
      {row.files > 0 && (
        <span
          title={`${row.files} ${row.files === 1 ? 'file' : 'files'} changed`}
          className={`inline-flex items-center gap-1 ${row.notes.length > 0 ? 'ml-1' : ''}`}
        >
          <Icon name="page" size={13} />
          <span>{row.files}</span>
        </span>
      )}
    </div>
  )
}

/** A row's address, title, line and evidence: what a row, a rail step and a Split step share. */
export function RowText({ row, address = true }: { row: Row; address?: boolean }) {
  return (
    <div className="min-w-0 flex-1">
      {address && <div className="mb-0.5 font-mono text-tag text-muted">{row.id}</div>}
      <div className="leading-[1.4] font-semibold">
        <Rich text={row.title} />
      </div>
      {row.line !== null && (
        <p className="mt-1 text-sentence">
          <Rich text={row.line} />
        </p>
      )}
      <Evidence row={row} />
    </div>
  )
}

/**
 * A row is a button: the whole row opens it, and Enter and Space come with the element.
 * The row whose drawer is open sits on `raised`, as hover does: no coral, no bar.
 */
export function ClaimRow({
  row,
  current,
  onOpen,
}: {
  row: Row
  current: boolean
  onOpen: OpenPage
}) {
  return (
    <button
      type="button"
      data-row={row.id}
      aria-current={current ? 'true' : undefined}
      onClick={() => onOpen(row.opens)}
      className={`flex w-full cursor-pointer items-start gap-3 border-t border-rule py-3 pr-2 pl-3 text-left hover:bg-raised ${current ? 'bg-raised' : ''}`}
    >
      <RowText row={row} />
      <span className="pt-0.75">
        <Icon name="chevron" />
      </span>
    </button>
  )
}
