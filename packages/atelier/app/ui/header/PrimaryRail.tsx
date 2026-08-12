import { exported } from '../../lib/exported'
import { useMenu } from '../../lib/useMenu'
import { Mark } from '../Glyph'
import { Cell } from './Cell'
import { Dropdown } from './Dropdown'
import type { MenuOption, Screen } from './Cell'

export type { MenuOption, Screen }

/**
 * The strip of cells across the top — worktree, library, set, prompt, viewport,
 * zoom.
 *
 * Was `Header` until the header grew a second strip below it; the composition
 * moved up to `./Header.tsx` and this kept the cells.
 */
export type PrimaryRailProps = {
  screen: Screen
  /** How many catalogue entries this repo declares. Zero hides the cell entirely. */
  catalogueCount: number
  /**
   * At the catalogue's front door, rather than anywhere below it.
   *
   * A separate flag because the catalogue is one `screen` for three depths — index,
   * directory, entry — which is what keeps `?cat=` a single parameter. The cell wants the
   * narrower fact: Collection lights at its index and goes quiet inside a study, and this
   * is the same statement about the same kind of place. Lit all the way down, it stopped
   * reading as *where you are* and started reading as *which half of the tool you are in*,
   * which the trail underneath already says better.
   */
  catIndex: boolean
  onCatalogue: () => void
  /** A single catalogue entry is on the stage: focused, but belonging to no study. */
  onEntry: boolean
  /**
   * The study this screen is inside, or null for a screen that is inside none —
   * the collection, and a proof, which has no round-level screen to step back to.
   */
  studyTitle: string | null
  summary: string
  /**
   * The other checkouts of this repository, if there are any.
   *
   * Outermost of everything the rail names — a checkout holds a collection holds
   * a study — so it sits first, and picking one leaves this gallery for another
   * origin rather than changing anything on this page. A gallery is bound to one
   * checkout, which is why this is a switch and not a filter; see
   * `app/lib/worktrees.ts`.
   *
   * Holds the checkouts worth going to rather than all of them: one whose
   * designs are all main's, unchanged, is not listed, because picking it would
   * show you what you are already looking at. `src/lib/worktrees.ts` decides it.
   *
   * Empty when there is nothing to choose between — one checkout, an export, or
   * a repository whose other checkouts hold nothing of their own — and the cell
   * is then absent rather than inert. That is the locked-panel case from
   * `notes/2026-07/the-exhibit.md` rather than the viewport one: the list is
   * re-read on mount and on window focus, so it can only change while the page
   * is away from you, and never under a pointer already moving toward the cell.
   */
  worktrees: MenuOption<string>[]
  /** The current checkout: which row is ticked, and what the cell reads. */
  worktree: string
  worktreeLabel: string
  onWorktree: (root: string) => void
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
   * Which face the panel is showing — "Tweaks", "Props", "Notes".
   *
   * The rail has one pattern and this follows it: every label names a thing and
   * every value names the state of that thing. Worktree says which branch, Viewport
   * says which width, Zoom says which scale. Panel says which of its two faces, so
   * the cell reads as *what you would be looking at* rather than as an integer with
   * no noun attached.
   */
  panelTab: string
  /**
   * Copies a line naming what is on screen, for pasting at an agent. What it
   * takes follows the screen: a design when you are looking at one, the round
   * otherwise — so the cell reads as the answer to "which of these do I mean".
   */
  onPrompt: () => void
  /** "Round" or the design's name — whichever the cell would copy right now. */
  promptTarget: string
  /**
   * There is a panel, but what is on screen has nothing for it to hold — a
   * proof, which declares no knobs by definition.
   *
   * Inert rather than absent, which is the distinction the Panel cell below
   * already draws for a locked export: the panel *can* exist in this document,
   * just not for this design, so the cell comes back the moment you focus one
   * that has knobs. A cell that vanished and returned would jump the row under
   * a pointer already moving toward it.
   */
  tweakless?: boolean
}

export function PrimaryRail({
  screen,
  catalogueCount,
  catIndex,
  onCatalogue,
  onEntry,
  studyTitle,
  summary,
  worktrees,
  worktree,
  worktreeLabel,
  onWorktree,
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
  panelTab,
  tweakless = false,
}: PrimaryRailProps) {
  const menu = useMenu()
  /*
   * A catalogue entry is focused too — it has a thing on the stage and a panel beside
   * it — so everything keyed on "am I looking at one thing" has to admit it. The cells
   * that do NOT are the ones naming a study: Prompt copies a round reference, and there
   * is no round.
   */
  const inFocus = screen === 'focus' || onEntry
  // Viewport and Zoom answer the same question — how big is the window this is
  // in — and a widget does not have one, however many of them are on screen.
  const sizing = inFocus && !widget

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

      {/* Before Collection, because it contains it: this checkout's studies are
          what the rest of the rail is about. */}
      {worktrees.length > 1 && (
        <Cell
          label="Worktree"
          value={worktreeLabel}
          icon="branch"
          steady
          caret
          /* The only cell whose value someone else named, so the only one that
             can be cut to fit — see --cell-max. */
          title={worktreeLabel}
          on={menu.open === 'worktree'}
          onClick={() => menu.toggle('worktree')}
        >
          {menu.open === 'worktree' && (
            <Dropdown
              options={worktrees}
              value={worktree}
              onSelect={pick('worktree', onWorktree)}
            />
          )}
        </Cell>
      )}

      {/*
        Beside Collection rather than under it, and before it, because the two are
        peers: a checkout holds both a collection of studies and — if the repo has
        declared one — a catalogue of what it already ships. Absent when it has not,
        which is most repos and is not a lack.

        It reads like Collection, icon and all, for the same reason it sits beside it:
        the pair is one choice between two kinds of thing. It said the *number* of
        components first, which was the wrong statement twice over — the count is not
        what you are choosing between, and it made the two peers look like different
        kinds of cell when the whole point is that they are not.
      */}
      {exported === null && catalogueCount > 0 && (
        <Cell
          label="Catalogue"
          value="Components"
          icon="blocks"
          on={catIndex}
          onClick={onCatalogue}
        />
      )}

      {/* Gone in an export, which holds one round: the library is a choice
          between studies and there is nothing to choose between. */}
      {exported === null && (
        <Cell
          label="Collection"
          value="Studies"
          icon="home"
          on={screen === 'index'}
          onClick={onIndex}
        />
      )}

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
          it is being shown come after.

          Gone in an export. What it copies is a sentence telling an agent to run
          `atelier brief <round>`, and the reader of an export is the one person
          who has no checkout to run it in. */}
      {exported === null && screen !== 'catalogue' && (
        <Cell label="Prompt" value={promptTarget} icon="copy" onClick={onPrompt} />
      )}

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

          Gone entirely in a locked export, and that is a deliberate departure
          from `notes/2026-07/the-exhibit.md`'s inert-rather-than-hidden. That
          rule is about a cell that is unavailable *right now* — you leave focus
          and come back, and a cell that vanishes and returns makes the row jump
          under a pointer already moving toward it. A locked export is the other
          case: the panel cannot exist in any state of this document, so the cell
          never comes back, and holding a permanent dead space in the row is a
          lie with a dimmer on it. Nothing jumps, because nothing changes. */}
      <PanelCell
        tab={panelTab}
        inert={!inFocus || tweakless}
        on={inFocus && tweaksOpen && !tweakless}
        onClick={onTweaks}
      />
    </header>
  )
}

/**
 * The one toggle for the one panel, and the state of it.
 *
 * Its own component because the rail is at its line budget.
 *
 * The value is the face the panel is showing and nothing else — no count. A number
 * in the rail is a second place to read something the panel already says, and the
 * rail's job is *where you are*, not *how much is left*. The tab inside carries the
 * count, next to the thing it counts.
 *
 * **Absent in a locked export.** Deliberately a departure from
 * `notes/2026-07/the-exhibit.md`'s inert-rather-than-hidden: that rule is about a
 * cell unavailable *right now*, where a vanishing cell would jump the row under a
 * pointer already moving toward it. A locked export is the other case — the panel
 * cannot exist in any state of that document, so the cell never comes back, and
 * holding permanent dead space for it is a lie with a dimmer on.
 */
function PanelCell({
  tab,
  inert,
  on,
  onClick,
}: {
  tab: string
  inert: boolean
  on: boolean
  onClick: () => void
}) {
  if (exported !== null && !exported.tweakable) return null
  return (
    <Cell
      label="Panel"
      /*
         Not "Tweaks" here. What the panel holds for a catalogue entry is the
         component's own contract, read off its props type — the word for that is
         props, and calling it tweaks would suggest a designer put them there. Which
         face it is showing is what `tab` carries.
      */
      value={tab}
      icon="sliders"
      inert={inert}
      /* Never both inert and on: the stored preference survives walking onto a
         design that has no panel to apply it to. Filled says *this is showing right
         now*, dimmed says *you cannot reach it* — together they say the panel is
         open somewhere you are not allowed to look. */
      on={on}
      onClick={onClick}
    />
  )
}
