import { exported } from '../../lib/exported'
import type { ExportTarget } from '../../lib/exporting'
import { useMenu } from '../../lib/useMenu'
import { Cell } from './Cell'
import { Dropdown } from './Dropdown'
import { ExportCell } from './Export'
import type { MenuOption, Screen } from './Cell'

export type { MenuOption, Screen }

/**
 * The strip of cells across the top — study, summary, prompt, viewport, zoom,
 * panel.
 *
 * Was `Header` until the header grew a second strip below it; the composition
 * moved up to `./Header.tsx` and this kept the cells.
 *
 * **One rule decides what belongs here: every cell is about the thing on screen.**
 * The wordmark, Worktree, Catalogue and Collection were the first four cells and
 * are now `app/ui/Spine.tsx`, because they are destinations — where you could go,
 * not what you are looking at. Splitting on that line is what lets the spine drop
 * its labels and this keep them: you never have to ask whether an unlabelled icon
 * is a viewport, because a viewport is never in the column.
 * `notes/2026-08/the-spine.md` is the argument.
 */
export type PrimaryRailProps = {
  screen: Screen
  /** A single catalogue entry is on the stage: focused, but belonging to no study. */
  onEntry: boolean
  /**
   * The study this screen is inside, or null for a screen that is inside none —
   * the collection, the catalogue, and a proof, which has no round-level screen to
   * step back to. (`.atelier/proof/` is *shaped* as a study so that nothing
   * downstream needs a fourth structure, but the disguise stops at the chrome:
   * naming it here would offer a Study cell leading to a grid that does not exist.)
   */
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
   * cells stop meaning anything — and this is now the *only* case that keeps them
   * held in place and greyed. Outside focus they are gone; here they stay, because
   * you reach a specimen sheet by choosing a design rather than by changing screen,
   * which is a step inside one screen and is what the old rule was about.
   */
  widget?: boolean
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
   * What Export acts on, or null where nothing can be exported — a proof, the
   * catalogue, an exported file. The same target Prompt names: the round on its
   * grid, the design alone in focus. Absent rather than inert when null, because
   * none of those screens has a step within it that would bring the cell back.
   */
  exporting: ExportTarget | null
  /**
   * There is a panel, but what is on screen has nothing for it to hold — a
   * proof in focus, which declares no knobs by definition, or a blocked catalogue
   * entry.
   *
   * **Inert rather than absent, and now one of only two cases left that are.** The
   * panel *can* exist in this document, just not for this design, so the cell comes
   * back the moment you focus one that has knobs — and that is a step between
   * designs, inside focus, under a pointer already moving toward the cell. Which is
   * exactly the case `notes/2026-07/the-exhibit.md` wrote the rule for and the
   * reason it survives here while the outside-focus states no longer do. The other
   * survivor is `widget`; see `notes/2026-08/the-spine.md`.
   */
  tweakless?: boolean
  /** Expand what is on screen to fill the window — `main.tsx` decides what that is. */
  onExpand: () => void
  /**
   * What is on screen can be expanded: a design, or a catalogue entry that renders.
   *
   * False for an entry that is blocked or broke — an explanation is on screen then,
   * not a component. Inert rather than absent, by the rule `tweakless` keeps: a
   * broken entry recovers when a knob changes, which is a step within the screen.
   */
  expandable?: boolean
  /** The reference that is open, with what the strip does to it. Null on every other screen. */
  reference?: OpenReference | null
}

/** Whether the open reference is approved and its notes are showing, and the toggle for each. */
type OpenReference = {
  approved: boolean
  onApprove: () => void
  panelOpen: boolean
  onPanel: () => void
}

export function PrimaryRail({
  screen,
  onEntry,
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
  onGrid,
  tweaksOpen,
  onTweaks,
  onPrompt,
  promptTarget,
  exporting,
  panelTab,
  tweakless = false,
  onExpand,
  expandable = true,
  reference = null,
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

  /*
   * Whether there is anything for Prompt to reference, written as the screens
   * where there is rather than as the list of screens where there is not.
   *
   * What the cell copies is a round, a design in one, or a study's references. Three screens list things
   * that are neither — the collection lists studies, the catalogue lists components
   * and the proof lists loose files — and on each of them the cell could only ever
   * raise "Nothing on screen to reference yet". Said positively, a fourth such
   * screen is right by default instead of arriving with the bug.
   *
   * Gone in an export as well. What it copies is a sentence telling an agent to run
   * `atelier brief <round>`, and the reader of an export is the one person who has
   * no checkout to run it in.
   */
  const referable = exported === null && ['grid', 'focus', 'inspiration'].includes(screen)

  const pick =
    <T extends string | number>(id: string, onSelect: (value: T) => void) =>
    (value: T) => {
      onSelect(value)
      menu.close()
    }

  /*
   * A strip with nothing in it is not drawn.
   *
   * Two screens reach this — the catalogue's index and its directories, and the
   * proof's list. Neither has a study to name, a summary, a round for Prompt to
   * reference or anything focused for Viewport, Zoom or Panel to act on. It used to
   * be full of greyed cells; hiding them left 56px of blank band with a rule under
   * it and the trail pushed below, which is the same dead space this change exists
   * to remove — one level up.
   *
   * An *empty* summary counts for nothing on purpose, which is what makes the sum
   * reach zero there: the summary is a cell when it has something to say and pure
   * slack when it does not. `Header` still draws the rails, so on the catalogue the
   * trail becomes the top row — which is where a path belongs anyway — and on the
   * proof its own band does.
   */
  const cells =
    (screen !== 'index' && studyTitle ? 1 : 0) +
    (summary ? 1 : 0) +
    (referable ? 1 : 0) +
    (referable && exporting ? 1 : 0) +
    (sizing || widget ? 2 : 0) +
    (inFocus ? 1 : 0) +
    (reference === null ? 0 : 2)
  if (cells === 0) return null

  /*
   * Which cell takes the slack — and there is exactly one, because the slack is not
   * a thing in the row, it is the last thing in the row being wider.
   *
   * A cell of its own for it was wrong twice. Bordered, it read as an empty cell
   * with something missing from it; unbordered, the cell to its right lost the rule
   * on its left and floated. The rule has to sit immediately before the sizing
   * group, and the way to get it there is to widen the cell that already owns it
   * rather than to insert a box that has to borrow one.
   *
   * So on the grid the summary grows, in focus — where there is no summary — Study
   * grows, and `blank` is the last resort for a screen with neither.
   */
  const grows = summary ? 'summary' : screen !== 'index' && studyTitle ? 'study' : 'blank'

  return (
    <header className="at-header" ref={menu.ref}>
      {/* The wordmark, Worktree, Catalogue and Collection were the first four cells
          here and are now `app/ui/Spine.tsx`, a column down the left edge. Four
          cells for 48px of width, and the reason was arithmetic rather than taste:
          measured at 1280 the strip wanted 1349px against 1222 available, and the
          one flexible cell was absorbing the whole deficit and clipping its own
          text away while `scrollWidth` reported perfect health. See
          `notes/2026-08/the-spine.md`.

          What is left is one rule: **every cell here is about the thing on
          screen.** A destination is in the spine; a property of what you are
          looking at is in the strip. That is what lets the spine drop its labels
          and this keep them. */}

      {/* Only inside a study. The library is a list of studies and you are in none
          of them, so the cell there would name one the page has not singled out. */}
      {screen !== 'index' && studyTitle && (
        <Cell
          label="Study"
          value={<b>{studyTitle}</b>}
          grow={grows === 'study'}
          on={
            screen === 'grid' ||
            screen === 'record' ||
            (screen === 'inspiration' && reference === null)
          }
          onClick={onGrid}
        />
      )}

      {/* Focus adds no cell of its own: the Set cell is already the way back,
          and stepping between designs belongs to the rail below. */}
      {grows === 'summary' && <Cell grow value={<span className="at-summary">{summary}</span>} />}

      {/* Nothing on the left to widen and nothing to say — a focused catalogue
          entry, which belongs to no study and has no summary. An empty cell is the
          right thing here precisely because it is *not* empty of purpose: it is
          what holds the sizing cells against the right edge, and its rule is the
          divider before them. */}
      {grows === 'blank' && <Cell grow value={null} />}

      {/* Last of the cells that describe *what you are looking at* — the summary
          and the reference to it stay together, and the ones that describe how
          it is being shown come after.

          `referable` above says which screens have anything for it to name. The
          collection was the case that taught the rule: the cell survived being
          useless there because it was one of nine, and with the strip down to three
          it was the only control on a screen where the one thing it could do was
          raise "Nothing on screen to reference yet". */}
      {referable && <Cell label="Prompt" value={promptTarget} icon="copy" onClick={onPrompt} />}

      {/* Right after Prompt and naming the same thing, because it acts on it:
          the round from its grid, the design alone from focus. Last of the cells
          on the grid; before the sizing cells in focus. Keyed by ref, so a choice
          part-made about one target is never carried over to another. A result
          is not: an export already started is held outside the cell, in
          `held.ts`, and leads on every screen until it is dismissed. */}
      {referable && exporting && <ExportCell key={exporting.ref} target={exporting} menu={menu} />}

      {/* An opened reference has the panel and no window size: it is a picture. */}
      {reference !== null && <ReferenceCells {...reference} />}

      {/*
        Absent rather than inert outside focus, and that reverses
        `notes/2026-07/the-exhibit.md`'s inert-rather-than-hidden. That rule's
        reason was the pointer: a cell that vanishes and comes back jumps the row
        under a hand already moving toward it. It still holds *within* a screen,
        and these do not change within one — there is no stage on the index or the
        grid and there is no route from either to a viewport. Crossing between
        screens repaints the strip, the rails and the whole canvas, so the jump it
        protects against has already happened for other reasons.

        The widget case is the one that keeps the old rule, because it is the one
        the old rule was written about: a specimen sheet has knobs and a design and
        no viewport, and you reach it by choosing a design rather than by changing
        screen. Held in place and greyed there.

        `notes/2026-08/the-spine.md` records the reversal.
      */}
      {(sizing || widget) && (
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
            <Dropdown
              options={viewports}
              value={viewport}
              onSelect={pick('viewport', onViewport)}
            />
          )}
        </Cell>
      )}

      {(sizing || widget) && (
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
      )}

      {/* Absent outside focus, like Viewport and Zoom now, and for the same reason:
          there is nothing to open from a list of designs, and you cannot arrive at
          one without a repaint.

          `tweakless` is the case that stays inert rather than joining them — a
          proof in focus, or a blocked catalogue entry. You are *in* focus there and the
          panel simply has nothing for this design, so it comes back the moment you
          step onto one that has knobs, which is a step within the screen and
          exactly what the old rule was protecting. */}
      {inFocus && (
        <PanelCell
          tab={panelTab}
          inert={tweakless}
          on={tweaksOpen && !tweakless}
          onClick={onTweaks}
        />
      )}

      {/* Last, after Panel, and labelled like its neighbours — settled as
          With the Name. A page and a whole
          sheet are named up here, so this is where the control that expands them
          sits; a single specimen is named in its caption and has its own there.

          Wherever there is one thing on screen, a catalogue entry included. Never
          on a round's grid: expanding is something you do to a design you are
          already looking at. */}
      {inFocus && (
        <Cell
          label="View"
          value="Expand"
          icon="expand"
          inert={!expandable}
          title="Fill the window with this · Esc to leave"
          onClick={onExpand}
        />
      )}
    </header>
  )
}

/** The two cells an opened reference has, where a design has its window size and panel. */
function ReferenceCells({ approved, onApprove, panelOpen, onPanel }: OpenReference) {
  return (
    <>
      <Cell
        label="Reference"
        value={approved ? 'Approved' : 'Approve'}
        {...(approved ? { icon: 'check' as const } : {})}
        steady
        on={approved}
        title={approved ? 'Press again to take it back · a' : 'a'}
        onClick={onApprove}
      />
      <PanelCell tab="Notes" inert={false} on={panelOpen} onClick={onPanel} />
    </>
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
