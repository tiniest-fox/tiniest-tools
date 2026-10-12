import { forCell, handoffOf, type Controls, type ResolvedFrame, type Values } from '../lib/controls'
import type { Anchor, PinRead } from '../lib/pin'
import { DesignFrame } from './DesignFrame'
import { Icon } from '@tiniestfox/kit/ui/icons'
import './specimens.css'

/**
 * One widget on the sheet: its paper, and what it is called.
 *
 * A design produces one of these or several, and nothing below this point knows
 * which — a design with no `specimens` export is a set of one. That is what
 * makes "one widget" and "four widgets" the same code path rather than two
 * branches that have to be kept agreeing.
 */
export type SheetCell = {
  designId: string
  /** Null for a design that produces one thing — itself. */
  specimen: string | null
  name: string
  claim: string | null
  why: string | null
  frame: ResolvedFrame
  /**
   * The design's manifest, and the scopes belonging to a *sibling* specimen.
   * Both exist to answer one question — what does the handoff for this one
   * widget say — which the shared `Values` object below cannot. See `forCell`.
   */
  controls: Controls
  drop: readonly string[]
}

/**
 * A design's widgets at true size, on one canvas, under one panel.
 *
 * This is what focus renders for anything that is not a page, and it is the only
 * comparison surface atelier has. **The candidates are one design's specimens**,
 * because a comparison needs them held at identical knob values to be fair — and
 * one file is one manifest and one saved state, so that is true by construction
 * rather than by a mechanism. A design that is a whole screen is not compared
 * here; it goes to the stage, and choosing between screens is what the
 * round grid is for.
 *
 * **The caption is chrome, and that is the point.** It sits on the canvas outside
 * each widget's paper, in the gallery's own faces and tokens. Drawn inside the
 * design's document it could reach none of them, which is what made an earlier
 * attempt duplicate the palette and then start duplicating the fonts.
 */
export function Specimens({
  cells,
  values,
  onCopy,
  onExpand,
  expanded = false,
  proof = false,
  pinning = false,
  pinsFor,
  onPin,
  onOrphans,
}: {
  cells: SheetCell[]
  /** One object for the whole sheet. Every frame is handed this same one. */
  values: Values
  /** Copy one widget's handoff. The panel's own Copy JSON is the whole design. */
  onCopy: (cell: SheetCell, json: string) => void
  /**
   * Expand one specimen alone. Offered for a cell that has a key, since the key is
   * its address — a design that produces only itself is expanded whole, from the
   * header.
   */
  onExpand?: (specimen: string) => void
  /** The sheet is the expanded view, so its frames relay — see `DesignFrame`. */
  expanded?: boolean
  /**
   * Pin mode, passed straight through to every paper on the sheet.
   *
   * The sheet is where pinning earns the most: a widget is at true size here, so
   * the thing you are pointing at is the size it will really be, and a specimen
   * set is exactly the case where "this one, the third" needs a coordinate rather
   * than a name.
   */
  pinning?: boolean
  pinsFor?: (
    designId: string,
    specimen: string | null,
  ) => ReadonlyArray<{ key: string; anchor: Anchor }>
  onPin?: (cell: SheetCell, pin: PinRead | null) => void
  onOrphans?: (keys: string[]) => void
  /**
   * A look at a component that already exists, rather than a design.
   *
   * Two things come off the sheet when it is. The **missing-claim placeholder**,
   * because a proof has no claim by definition — printing *no claim* there is an
   * instruction to fix something deliberately absent, on the surface you opened
   * to look at something else. And the **handoff json**, because a handoff hands
   * a chosen state to whoever builds the real thing: a proof has chosen nothing,
   * and the real thing is what it is drawing.
   *
   * Both stay for a design, where each is doing real work — an unclaimed design
   * has not said what it argues for, and the sheet is where you notice.
   */
  proof?: boolean
}) {
  /*
   * The widest paper on the sheet, outer width — and the floor under every
   * column track.
   *
   * `auto-fill` works out how many columns fit from the track's *minimum*, then
   * sizes the tracks in whatever space is left. Give it a floor below this and
   * it will fit three columns at 1150px, size them to 371, and draw a 408px
   * paper over the case beside it: grid neither clips an oversized item nor
   * pushes its neighbour, so the overlap is silent and only appears in a band of
   * window widths. Content-box, so it is the declared width plus the padding on
   * both sides rather than the declared width.
   */
  const track = Math.max(...cells.map((cell) => cell.frame.width + cell.frame.pad * 2))

  return (
    <div
      className={proof ? 'at-sheet at-sheet--bare' : 'at-sheet'}
      style={{ ['--sheet-track' as string]: `${track}px` }}
    >
      {cells.map((cell) => (
        /*
         * No width on the case. The paper sizes itself from the frame and its
         * own padding, and the case shrinks to it — set both and the padding
         * gets taken out of the design's declared width instead of added around
         * it, which is a widget overflowing its own page by `2 · pad`.
         */
        <section
          className={proof ? 'at-sheet__case at-sheet__case--bare' : 'at-sheet__case'}
          key={`${cell.designId}:${cell.specimen ?? ''}`}
          // Its own paper's outer width, so the text under the name is as wide as
          // the widget and no wider. Unbounded, the track grows toward the
          // argument's max-content and one long sentence decides how wide the
          // case is — which is how a 408px paper ended up inside a 793px case.
          style={{ maxWidth: cell.frame.width + cell.frame.pad * 2 }}
        >
          {/*
           * A proof gets no caption at all — no name, no claim, no argument.
           *
           * The name is kept for a design even when there is one of it, because
           * stepping the rail walks between sets of one and sets of four and a
           * caption that appeared and vanished would move every other line on
           * the canvas with it. That reasoning does not reach a proof: the
           * designs rail and the Prompt cell already say which one you are on,
           * and with the claim and the argument gone the band was a name on its
           * own, repeated twice above the only thing you came to look at.
           */}
          {!proof && (
            <>
              <div className="at-sheet__ident">
                <b className="at-sheet__name">{cell.name}</b>
                {/*
                 * Per widget rather than in the panel, and that is the whole
                 * mechanism. One design is one manifest and one saved file, so a
                 * knob only one candidate needs still sits in the shared manifest
                 * and still reaches the artifact — the ambiguity `pick` used to
                 * resolve by declaring the answer in advance. Here you point at it.
                 */}
                <button
                  type="button"
                  className="at-sheet__take"
                  title={`Copy the handoff JSON for ${cell.name}`}
                  onClick={() =>
                    onCopy(
                      cell,
                      JSON.stringify(
                        {
                          design: cell.designId,
                          ...(cell.specimen === null ? {} : { specimen: cell.specimen }),
                          // Output knobs only, then narrowed to this widget. Same
                          // rule as the panel's own verb — see `handoffOf`.
                          values: forCell(
                            cell.controls,
                            handoffOf(cell.controls, values),
                            cell.drop,
                          ),
                        },
                        null,
                        2,
                      ),
                    )
                  }
                >
                  json
                </button>
                {/*
                 * Ending the caption line, flush with the paper's right edge, and
                 * always there — unlike the take beside it. A control that appeared
                 * on hover was drawn and turned down: `.atelier/2026-10/expand-view/`,
                 * v2, With the Name. The rule is that the control sits with the name
                 * of the thing it expands, which is this line for a specimen and the
                 * header for a page or a whole sheet.
                 */}
                {onExpand && cell.specimen !== null && (
                  <ExpandOne name={cell.name} specimen={cell.specimen} onExpand={onExpand} />
                )}
              </div>

              {/*
               * The claim and the argument, on the screen where the choice is
               * actually made. They used to be visible only in the round grid
               * — where the design is a thumbnail — and nowhere it is at size. A
               * page gets neither, because a page fills the viewport and has no
               * canvas margin to put them in that is not taken from the design.
               */}
              {cell.claim ? (
                <p className="at-sheet__claim">{cell.claim}</p>
              ) : (
                <p className="at-sheet__claim at-sheet__missing">no claim</p>
              )}
              {/* No `title`. It carried the tail of a clamped argument; the
                  argument is whole now, and a tooltip repeating text already on
                  screen is one more thing for a screen reader to say twice.

                  Guarded, unlike the claim above it: a design may reasonably
                  have a claim and no further argument, where an unguarded
                  paragraph is an empty box still holding its own height. */}
              {cell.why && <p className="at-sheet__why">{cell.why}</p>}
            </>
          )}

          <div
            className="at-sheet__paper"
            style={{
              // Content-box, so the padding lands *outside* the declared width —
              // the design gets exactly the width it asked for and the paper is
              // bigger than it by the padding.
              width: cell.frame.width,
              padding: cell.frame.pad,
              // Declared by the design, because a ground the harness picked
              // would change what it is showing you: a control whose whole
              // argument is pale text on white is a different control on grey.
              ...(cell.frame.ground ? { background: cell.frame.ground } : {}),
            }}
          >
            <DesignFrame
              designId={cell.designId}
              specimen={cell.specimen}
              values={values}
              width={cell.frame.width}
              height={1}
              grows
              label={cell.name}
              pinning={pinning}
              expanded={expanded}
              pins={pinsFor?.(cell.designId, cell.specimen)}
              onPin={(pin) => onPin?.(cell, pin)}
              onOrphans={onOrphans}
            />
          </div>
        </section>
      ))}
    </div>
  )
}

/** The caption line's last control. Its own component so the key arrives narrowed. */
function ExpandOne({
  name,
  specimen,
  onExpand,
}: {
  name: string
  specimen: string
  onExpand: (specimen: string) => void
}) {
  return (
    <button
      type="button"
      className="at-sheet__expand"
      title={`Expand ${name}`}
      aria-label={`Expand ${name}`}
      onClick={() => onExpand(specimen)}
    >
      <Icon name="expand" size={12} />
    </button>
  )
}

/**
 * One specimen with the window to itself — the expanded view of a single cell.
 *
 * At its declared width, like everything on the sheet: expanding gives a widget
 * more room, never more pixels. No caption, no paper edge and no handoff, which
 * stay on the sheet; the window takes the ground the paper would have had, declared
 * or not, so the specimen stands on what it was drawn for.
 */
export function Alone({ cell, values }: { cell: SheetCell; values: Values }) {
  return (
    <div className="at-alone" style={cell.frame.ground ? { background: cell.frame.ground } : {}}>
      <div className="at-alone__paper" style={{ width: cell.frame.width, padding: cell.frame.pad }}>
        <DesignFrame
          designId={cell.designId}
          specimen={cell.specimen}
          values={values}
          width={cell.frame.width}
          height={1}
          grows
          expanded
          label={cell.name}
        />
      </div>
    </div>
  )
}
