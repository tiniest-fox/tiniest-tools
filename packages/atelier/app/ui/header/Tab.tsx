import type { ReactNode } from 'react'

export type TabItem = {
  id: string
  primary: string
  /** Dimmed and truncated after the primary — a claim, or a round's note. */
  secondary?: string | null
  /** Mono, pushed to the right of the tab — counts and dates. */
  trailing?: string | null
  /**
   * The label is a word rather than a name — `final` rather than `v3`.
   *
   * It takes the chrome's keyword setting, which is the same one `.at-btn--word`
   * uses: mono, uppercase, tracked. Presentational and generic on purpose — the
   * tab has no business knowing what a round is, only that this label is a term
   * and not something somebody typed.
   */
  keyword?: boolean
  title?: string
  /** A mark after the label, for a state the tab's round is in — a built round's build. */
  mark?: ReactNode
}

/**
 * One tab.
 *
 * Its own component rather than markup inside `TabRail`'s map, and the reason is
 * the design loop rather than reuse — `TabRail` is still its only caller.
 * A component is what `atelier adopt` can bring in on its own and what
 * `inject()` can match on; markup inlined in a parent is neither. Extracting
 * this turned "restyle the tab" from adopting the whole rail into adopting
 * eleven lines, and made the rail itself something a round can import live.
 *
 * See `templates/skill/references/existing-code.md`, "Leave seams where you will
 * want to design".
 */
export function Tab({
  item,
  on,
  onSelect,
}: {
  item: TabItem
  on: boolean
  onSelect: (id: string) => void
}) {
  return (
    <button
      type="button"
      className="at-tab"
      data-on={on || undefined}
      data-keyword={item.keyword || undefined}
      aria-pressed={on}
      title={item.title}
      onClick={() => onSelect(item.id)}
    >
      <b>{item.primary}</b>
      {item.mark}
      {item.secondary && <span className="at-tab__secondary">{item.secondary}</span>}
      {item.trailing && <span className="at-tab__trailing">{item.trailing}</span>}
    </button>
  )
}
