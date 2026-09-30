import type { ReactNode } from 'react'
import { Icon } from '@tiniestfox/kit/ui/icons'
import './panel.css'

export type Side = 'left' | 'right'
export type Mode = 'attached' | 'detached'

/**
 * The card beside the canvas: one shell, and whatever is in it.
 *
 * **There is one panel position in this chrome, so there is one panel.** Before
 * this, the knobs were a dockable card with two modes, two edges and a close, and
 * the notes were a fixed column with a close — two implementations of the same
 * idea, disagreeing about what a panel is and about who holds the slot. They
 * disagreed badly enough to collide: `.at-body` is a grid with a second column only
 * when something asks for one, so both asking meant the loser became a *row* and
 * landed under the canvas.
 *
 * Tabs rather than two panels that dock independently, and the reason is the same
 * bug. Two dockable things can want the same edge, so a guard has to keep them
 * apart and the guard is a thing to get wrong; one panel with two tabs cannot
 * collide by construction. It also repairs a cost the round left standing — the
 * knobs stop being *gone* while you are pinning and become one click away, which
 * matters exactly when a pin says there is already a control for what you are
 * about to describe in prose.
 *
 * The shell owns position and nothing else: where the card sits, how it is docked,
 * and how to leave. What each tab is *called* and what it says about itself belong
 * to its content, which is why there is no title here — a shell that took one would
 * be the shell knowing which tabs exist.
 */
export function Panel({
  side,
  mode,
  tabs,
  active,
  onTab,
  onDock,
  onClose,
  children,
}: {
  side: Side
  mode: Mode
  /** Shown in the strip, in order. A single tab draws no strip — see below. */
  tabs: { id: string; label: string; count?: number }[]
  active: string
  onTab: (id: string) => void
  onDock: (dock: { side: Side; mode: Mode }) => void
  onClose: () => void
  children: ReactNode
}) {
  /**
   * One button per edge. Pressing the far edge moves the card there in the mode it
   * is already in; pressing the edge it is already on leaves it there and changes
   * the mode. Two buttons, four states, and neither of them a switch you have to
   * hold in your head — each draws the state it would put you in.
   */
  function edge(at: Side) {
    const here = side === at
    const next: Mode = here ? (mode === 'detached' ? 'attached' : 'detached') : mode
    const label = `${next === 'detached' ? 'Detached' : 'Attached'}, ${at} edge`
    return (
      <button
        type="button"
        className="at-panel__edge"
        data-edge={at}
        data-here={here || undefined}
        title={label}
        aria-label={label}
        onClick={() => onDock({ side: at, mode: next })}
      >
        <Icon name={next === 'detached' ? 'float' : 'dock'} size={13} />
      </button>
    )
  }

  return (
    <aside className="at-panel" data-side={side} data-mode={mode}>
      <div className="at-panel__dock">
        {edge('left')}
        {edge('right')}
        <button
          type="button"
          className="at-panel__close"
          aria-label="Close panel"
          onClick={onClose}
        >
          <Icon name="close" size={13} />
        </button>
      </div>

      {/*
       * No strip for a single tab. A tab is a choice, and one of them is a label
       * pretending to be one — which is the state a catalogue entry is in, where
       * there are props to tweak and no round to hold notes.
       */}
      {tabs.length > 1 && (
        <div className="at-panel__tabs" role="tablist">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              className="at-panel__tab"
              aria-selected={tab.id === active}
              onClick={() => onTab(tab.id)}
            >
              {tab.label}
              {tab.count !== undefined && tab.count > 0 && (
                <span className="at-panel__count">{tab.count}</span>
              )}
            </button>
          ))}
        </div>
      )}

      <div className="at-panel__body">{children}</div>
    </aside>
  )
}
