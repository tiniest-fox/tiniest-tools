import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react'
import type { TipAnchor } from './tooltip.tsx'

/*
 * A row of tabs, as every tab row on stillroom's Bench was settled to draw one
 * (`.atelier/2026-10/stillroom-exhibits/2026-10-02-final/`): cells on the raised ground with
 * a rule between them, the open one on the ground with an accent line on top, not
 * underneath. A tab may carry a format badge before its name, a count after it, and a dot
 * that says something changed (`.atelier/2026-10/stillroom-how/2026-10-02-final/`).
 *
 * The row scrolls sideways when its tabs do not fit, and brings the open one into view,
 * because a file tab row beside a sidebar overflows at desk width and the open tab was
 * found off screen there. Styled by `controls.css`; height and ground are custom properties
 * a tool sets where it places the row.
 */

export interface TabItem {
  readonly id: string
  readonly label: ReactNode
  /** Set in the mono face, for a file name. */
  readonly mono?: boolean
  /** A small upper-case badge before the label: a file's format. */
  readonly badge?: string
  /** After the label, muted. */
  readonly count?: ReactNode
  /** Colours the count's box with an outcome's hue rather than the muted wash. */
  readonly tone?: 'ok' | 'bad' | 'warn'
  /** Draws a dot after the label; the text is what it means, for its title and a reader. */
  readonly dot?: string
  /** The tab's hover title. */
  readonly title?: string
  /** What `useTooltip`'s `anchor` gave the tab, for a tip richer than `title`. */
  readonly tip?: TipAnchor
}

export interface TabStripProps {
  readonly items: readonly TabItem[]
  readonly selected: string
  readonly onSelect: (id: string) => void
  /** What the row chooses between, for a reader. */
  readonly label: string
  readonly className?: string
  /** The id of the panel the tabs control, when the tool gives it one. */
  readonly controls?: string
}

/**
 * The tabs, keyboard-driven as a tablist is: only the open tab is in the tab order, and the
 * arrow keys, Home and End move the selection.
 */
export function TabStrip({ items, selected, onSelect, label, className, controls }: TabStripProps) {
  const row = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const on = row.current?.querySelector<HTMLElement>('[aria-selected="true"]')
    // `nearest`: a tab already in view does not move the row, and the page never scrolls.
    on?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [selected])

  const move = (e: KeyboardEvent<HTMLDivElement>) => {
    const at = items.findIndex((t) => t.id === selected)
    const to =
      e.key === 'ArrowRight'
        ? at + 1
        : e.key === 'ArrowLeft'
          ? at - 1
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? items.length - 1
              : null
    if (to === null || items.length === 0) return
    e.preventDefault()
    const next = items.at(to % items.length)
    if (next === undefined) return
    onSelect(next.id)
    row.current?.querySelector<HTMLElement>(`[data-tab="${CSS.escape(next.id)}"]`)?.focus()
  }

  return (
    <div
      ref={row}
      role="tablist"
      aria-label={label}
      className={className === undefined ? 'tf-tabs' : `tf-tabs ${className}`}
      onKeyDown={move}
    >
      {items.map((t) => {
        const on = t.id === selected
        return (
          <button
            key={t.id}
            type="button"
            role="tab"
            data-tab={t.id}
            aria-selected={on}
            aria-controls={controls}
            tabIndex={on ? 0 : -1}
            title={t.title}
            {...t.tip}
            className="tf-tab"
            onClick={() => onSelect(t.id)}
          >
            {t.badge === undefined ? null : <span className="tf-tab-badge">{t.badge}</span>}
            <span className={t.mono === true ? 'tf-tab-name tf-mono' : 'tf-tab-name'}>
              {t.label}
            </span>
            {t.count === undefined ? null : (
              <span className="tf-tab-count" data-tone={t.tone}>
                {t.count}
              </span>
            )}
            {t.dot === undefined ? null : (
              <span className="tf-dot" role="img" aria-label={t.dot} title={t.dot} />
            )}
          </button>
        )
      })}
    </div>
  )
}
