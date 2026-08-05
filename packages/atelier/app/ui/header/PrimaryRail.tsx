import { exported } from '../../lib/exported'
import { useMenu } from '../../lib/useMenu'
import { Mark } from '../Glyph'
import { Cell } from './Cell'
import { Dropdown } from './Dropdown'
import type { MenuOption, Screen } from './Cell'

export type { MenuOption, Screen }

/**
 * The strip of cells across the top — library, set, prompt, viewport, zoom.
 *
 * Was `Header` until the header grew a second strip below it; the composition
 * moved up to `./Header.tsx` and this kept the cells.
 */
export type PrimaryRailProps = {
  screen: Screen
  studyTitle: string | null
  summary: string
  viewport: number
  viewports: MenuOption<number>[]
  viewportLabel: string
  onViewport: (width: number) => void
  zoom: number
  zooms: MenuOption<number>[]
  zoomLabel: string
  onZoom: (zoom: number) => void
  /**
   * Whether what is on screen is a widget rather than a page.
   *
   * A widget has no viewport to be 390 wide and is looked at at 1:1, so both
   * cells stop meaning anything — held in place and greyed rather than removed,
   * the way they already are outside focus.
   */
  widget?: boolean
  onIndex: () => void
  onGrid: () => void
  tweaksOpen: boolean
  onTweaks: () => void
  /**
   * Copies a line naming what is on screen, for pasting at an agent. What it
   * takes follows the screen: a design when you are looking at one, the round
   * otherwise — so the cell reads as the answer to "which of these do I mean".
   */
  onPrompt: () => void
  /** "Round" or the design's name — whichever the cell would copy right now. */
  promptTarget: string
}

export function PrimaryRail({
  screen,
  studyTitle,
  summary,
  viewport,
  viewports,
  viewportLabel,
  onViewport,
  zoom,
  zooms,
  zoomLabel,
  onZoom,
  widget = false,
  onIndex,
  onGrid,
  tweaksOpen,
  onTweaks,
  onPrompt,
  promptTarget,
}: PrimaryRailProps) {
  const menu = useMenu()
  const inFocus = screen === 'focus'
  // Viewport and Zoom answer the same question — how big is the window this is
  // in — and a widget does not have one, however many of them are on screen.
  const sizing = inFocus && !widget
  // An export with no `--tweakable`: there is no panel for this cell to toggle.
  const locked = exported !== null && !exported.tweakable

  const pick =
    <T extends string | number>(id: string, onSelect: (value: T) => void) =>
    (value: T) => {
      onSelect(value)
      menu.close()
    }

  return (
    <header className="at-header" ref={menu.ref}>
      <Cell
        value={
          <span className="at-brand">
            <Mark />
            <b>atelier</b>
          </span>
        }
      />

      <Cell
        label="Collection"
        value="Studies"
        icon="home"
        on={screen === 'index'}
        onClick={onIndex}
      />

      {/* Only inside a study. The library is a list of studies and you are in none
          of them, so the cell there would name one the page has not singled out. */}
      {screen !== 'index' && studyTitle && (
        <Cell label="Study" value={<b>{studyTitle}</b>} on={screen === 'grid'} onClick={onGrid} />
      )}

      {/* Focus adds no cell of its own: the Set cell is already the way back,
          and stepping between designs belongs to the rail below. */}
      <Cell grow value={<span className="at-summary">{summary}</span>} />

      {/* Last of the cells that describe *what you are looking at* — the summary
          and the reference to it stay together, and the ones that describe how
          it is being shown come after. */}
      <Cell label="Prompt" value={promptTarget} icon="copy" onClick={onPrompt} />

      <Cell
        label="Viewport"
        value={widget ? '—' : viewportLabel}
        icon="frame"
        steady
        caret
        inert={!sizing}
        on={menu.open === 'viewport'}
        onClick={() => menu.toggle('viewport')}
      >
        {menu.open === 'viewport' && (
          <Dropdown options={viewports} value={viewport} onSelect={pick('viewport', onViewport)} />
        )}
      </Cell>

      <Cell
        label="Zoom"
        value={widget ? '100%' : zoomLabel}
        icon="zoom"
        steady
        caret
        inert={!sizing}
        on={menu.open === 'zoom'}
        onClick={() => menu.toggle('zoom')}
      >
        {menu.open === 'zoom' && (
          <Dropdown options={zooms} value={zoom} onSelect={pick('zoom', onZoom)} />
        )}
      </Cell>

      {/* Held in place outside focus, like Viewport and Zoom: there are no knobs
          to open from a list of designs, but the header should not resize on
          the way in.

          Inert for the same reason in a locked export, where there is no panel to
          toggle at all. Inert rather than gone, because this is the fixed cell row
          `notes/2026-07/the-exhibit.md` decided that for — removing a cell moves
          the layout. The panel itself goes the other way and is simply not drawn,
          which is the opposite treatment for the opposite surface: a scrolling
          list costs nothing to shorten. */}
      <Cell
        label="Panel"
        value="Tweaks"
        icon="sliders"
        inert={!inFocus || locked}
        // Not `on` when locked, or the cell keeps the accent that means *the
        // panel is open* — which made it the loudest thing in the header while
        // being the one cell that could not be pressed. Inert and engaged are
        // opposite claims and it was making both.
        on={inFocus && tweaksOpen && !locked}
        onClick={onTweaks}
      />
    </header>
  )
}
