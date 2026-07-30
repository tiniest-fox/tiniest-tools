export type TabItem = {
  id: string
  primary: string
  /** Dimmed and truncated after the primary — a claim, or a version's note. */
  secondary?: string | null
  /** Mono, pushed to the right of the tab — counts and dates. */
  trailing?: string | null
  title?: string
}

/**
 * A strip of tabs built from the same hairline the header and gallery use.
 *
 * Two consumers: the designs in a project, and (once rounds exist) the versions
 * of a project. Building it once means the second rail is data rather than
 * another slab of markup drifting away from the first.
 */
export function TabRail({
  label,
  items,
  activeId,
  onSelect,
}: {
  label: string
  items: TabItem[]
  activeId: string | null
  onSelect: (id: string) => void
}) {
  if (items.length === 0) return null

  return (
    <div className="at-tabs">
      <div className="at-tabs__label">{label}</div>
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          className="at-tab"
          data-on={item.id === activeId || undefined}
          aria-pressed={item.id === activeId}
          title={item.title}
          onClick={() => onSelect(item.id)}
        >
          <b>{item.primary}</b>
          {item.secondary && <span className="at-tab__secondary">{item.secondary}</span>}
          {item.trailing && <span className="at-tab__trailing">{item.trailing}</span>}
        </button>
      ))}
      <div className="at-tabs__fill" />
    </div>
  )
}
