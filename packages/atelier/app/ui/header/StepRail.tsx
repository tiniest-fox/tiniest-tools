// # A rail that scrolls and steps
//
// The rail over one opened thing out of many: a design of a round, or a reference of a set.
// Its tabs scroll sideways inside it, and back and forward stay put at its end.

import { useEffect, useMemo, useRef } from 'react'
import { Icon } from '@tiniestfox/kit/ui/icons'
import { Tab, type TabItem } from './Tab'

/**
 * Tabs that scroll inside the rail, with where you are and a step either way beside them.
 *
 * The open tab is held at whichever edge it reaches, so however far the others are scrolled the
 * rail still says what is open.
 */
export function StepRail({
  label,
  noun,
  items,
  activeId,
  onSelect,
  wraps = false,
}: {
  label: string
  /** What one of them is called, for the two buttons: "Next design". */
  noun: string
  items: TabItem[]
  activeId: string | null
  onSelect: (id: string) => void
  /** Whether a step past the end comes round to the start, as the arrow keys do here. */
  wraps?: boolean
}) {
  const run = useRef<HTMLDivElement>(null)
  const at = items.findIndex(({ id }) => id === activeId)
  // The names decide where a tab is, and a design's arrive after the rail does.
  const names = useMemo(
    () => items.map(({ primary, secondary }) => `${primary} ${secondary ?? ''}`).join('\n'),
    [items],
  )
  const placed = useRef('')

  // By the tab's own place rather than `scrollIntoView`, which reads a held tab as in view.
  useEffect(() => {
    const row = run.current
    if (row === null || at < 0) return
    const tabs = [...row.children].filter((one) => one instanceof HTMLElement)
    const left = tabs.slice(0, at).reduce((sum, tab) => sum + tab.offsetWidth, 0)
    const width = tabs[at]?.offsetWidth ?? 0
    // Glides on a step only: gliding to where it already was as the names arrive is noise.
    const still =
      placed.current !== names || window.matchMedia('(prefers-reduced-motion: reduce)').matches
    placed.current = names
    row.scrollTo({
      left: left - (row.clientWidth - width) / 2,
      behavior: still ? 'auto' : 'smooth',
    })
  }, [at, names])

  if (items.length === 0) return null

  const to = (by: number): TabItem | undefined =>
    wraps ? items[(at + by + items.length) % items.length] : items[at + by]
  const step = (by: number, icon: 'prev' | 'next', words: string, key: string) => {
    const next = to(by)
    return (
      <button
        type="button"
        aria-label={`${words} ${noun}`}
        title={key}
        disabled={next === undefined}
        onClick={() => next !== undefined && onSelect(next.id)}
      >
        <Icon name={icon} size={14} />
      </button>
    )
  }

  return (
    <div className="at-steprail">
      <div className="at-tabs__label">{label}</div>
      <div className="at-steprail__run" ref={run}>
        {items.map((item) => (
          <Tab key={item.id} item={item} on={item.id === activeId} onSelect={onSelect} />
        ))}
      </div>
      {items.length > 1 && at >= 0 && (
        <div className="at-steprail__steps">
          {step(-1, 'prev', 'Previous', '←')}
          <span>
            {at + 1} / {items.length}
          </span>
          {step(1, 'next', 'Next', '→')}
        </div>
      )}
    </div>
  )
}
