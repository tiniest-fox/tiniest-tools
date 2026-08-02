import { forCell, type Controls, type ResolvedFrame, type Values } from '../lib/controls'
import { DesignFrame } from './DesignFrame'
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
  theme,
  onCopy,
}: {
  cells: SheetCell[]
  /** One object for the whole sheet. Every frame is handed this same one. */
  values: Values
  theme: 'light' | 'dark'
  /** Copy one widget's handoff. The panel's own Copy JSON is the whole design. */
  onCopy: (cell: SheetCell, json: string) => void
}) {
  return (
    <div className="at-sheet">
      {cells.map((cell) => (
        /*
         * No width on the case. The paper sizes itself from the frame and its
         * own padding, and the case shrinks to it — set both and the padding
         * gets taken out of the design's declared width instead of added around
         * it, which is a widget overflowing its own page by `2 · pad`.
         */
        <section className="at-sheet__case" key={`${cell.designId}:${cell.specimen ?? ''}`}>
          <div className="at-sheet__ident">
            {/*
             * Named even when there is one of it, which does repeat what the
             * header says. Stepping the designs rail walks between sets of one
             * and sets of four, and a caption that appeared and vanished as you
             * went would move every other line on the canvas with it — a worse
             * cost than saying a name twice on the screens where it is one.
             */}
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
                      values: forCell(cell.controls, values, cell.drop),
                    },
                    null,
                    2,
                  ),
                )
              }
            >
              json
            </button>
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
          <p className="at-sheet__why" title={cell.why ?? undefined}>
            {cell.why}
          </p>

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
              theme={theme}
              width={cell.frame.width}
              height={1}
              grows
              label={cell.name}
            />
          </div>
        </section>
      ))}
    </div>
  )
}
