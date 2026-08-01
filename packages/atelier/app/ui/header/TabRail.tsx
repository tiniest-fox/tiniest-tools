import { Tab, type TabItem } from './Tab'

export type { TabItem }

/**
 * A strip of tabs built from the same hairline the header and gallery use.
 *
 * Two consumers: the designs in a project, and the versions of a project.
 * Building it once means the second rail is data rather than another slab of
 * markup drifting away from the first.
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
        <Tab key={item.id} item={item} on={item.id === activeId} onSelect={onSelect} />
      ))}
      <div className="at-tabs__fill" />
    </div>
  )
}
