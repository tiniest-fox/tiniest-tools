import type { ReactNode } from 'react'
import { Icon, type IconName } from './icons.tsx'

/*
 * A strip of chips that picks one view of what sits under it: `All rows 283` and a chip per
 * lens over an exhibit, `As filed` and a `Since take-N` per other take over a file, a chip per
 * run over a log. Settled across stillroom's Exhibits, Method and Log rounds (`stillroom-exhibits`,
 * `stillroom-how` and `stillroom-log` under `.atelier/2026-10/`): a muted word that names what
 * is chosen, then the chips, the chosen one in the accent. A count sits after a chip's label
 * in mono; a change since another version is a `Delta`.
 *
 * Styled by `controls.css`. Each chip is a toggle button rather than a tab: the strip changes
 * how one thing is shown, and there is no panel per chip.
 */

export interface ChipItem {
  readonly id: string
  readonly label: ReactNode
  /** After the label, in mono: a count, or a `Delta`. */
  readonly count?: ReactNode
  /** Before the label. */
  readonly icon?: IconName
  /** Before the label, a dot in one of the supporting hues: how a run ended. */
  readonly dot?: 'open' | 'breaking' | 'risk' | 'measured' | 'tradeoff'
  readonly title?: string
}

export interface ChipStripProps {
  readonly items: readonly ChipItem[]
  /** The chosen chip's id. */
  readonly selected: string | null
  readonly onSelect: (id: string) => void
  /** The word before the chips: `View`, `Run`. */
  readonly label: string
  /** Drawn at the strip's far end. */
  readonly end?: ReactNode
  readonly className?: string
}

export function ChipStrip({ items, selected, onSelect, label, end, className }: ChipStripProps) {
  return (
    <div
      role="group"
      aria-label={label}
      className={className === undefined ? 'tf-chips' : `tf-chips ${className}`}
    >
      <span className="tf-chips-label" aria-hidden="true">
        {label}
      </span>
      {items.map((c) => (
        <button
          key={c.id}
          type="button"
          className="tf-chip"
          aria-pressed={c.id === selected}
          title={c.title}
          onClick={() => onSelect(c.id)}
        >
          {c.dot === undefined ? null : <span className="tf-dot" data-hue={c.dot} />}
          {c.icon === undefined ? null : <Icon name={c.icon} size={12} />}
          <span>{c.label}</span>
          {c.count === undefined ? null : <span className="tf-chip-count">{c.count}</span>}
        </button>
      ))}
      {end === undefined ? null : <span className="tf-chips-end">{end}</span>}
    </div>
  )
}

/** Lines added and removed, `+43 −9`; `=` when nothing changed. */
export function Delta({ add, del }: { add: number; del: number }) {
  if (add === 0 && del === 0) {
    return (
      <span className="tf-delta" title="no change">
        <span className="tf-delta-same">=</span>
      </span>
    )
  }
  return (
    <span className="tf-delta">
      <span className="tf-delta-add">+{add}</span> <span className="tf-delta-del">−{del}</span>
    </span>
  )
}
