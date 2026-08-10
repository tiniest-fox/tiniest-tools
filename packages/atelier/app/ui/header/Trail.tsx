import { Fragment } from 'react'
import './trail.css'

/**
 * Where you are in the catalogue, and every step back out of it.
 *
 * It sits where the rounds rail sits, because it is the same kind of statement — but it
 * is not the same shape, and the difference is the point. A tab rail offers **siblings
 * you can switch between**; a trail names **ancestors you can go back to**. Those look
 * alike and are not, so this does not borrow the tab.
 *
 * The chrome could not simply grow cells for it. The collection's hierarchy is exactly
 * four levels and every one is hard-coded — a Collection cell, a Study cell, then two
 * rails — which is what lets each carry a label over a value. A catalogue is however deep
 * the repo's folders are, so a trail here is generated, of unknown length, and has to
 * survive being longer than the space it is given.
 *
 * Settled in `.atelier/2026-08/catalogue-trail/v2`; `saved/rail.json` holds the values.
 * Three things that round decided and one it corrected:
 *
 *   - **The divider is the shape.** v1 set a chevron *character* in the hairline ink, so
 *     the mark carrying the direction was the faintest thing on the row. Here the rule
 *     between segments is itself a chevron, running the full height rather than outlining
 *     anything, so there is no glyph left to be too quiet.
 *   - **Nothing is filled.** A run of segments in two shades reads as one of them being
 *     selected, which is a tab strip's statement. One shade — none — reads as a path, and
 *     the segment you are on needs no highlight: it is the one that is not dimmed.
 *   - **The rule before the first segment is upright.** A chevron points at what follows
 *     it, and the rail's label is not a step in the path.
 *   - And the correction: a hover fill reaches a notch past its segment on both sides so
 *     it meets the rules either side — except on the first, which has no chevron behind
 *     it to bite into and so is squared off. Reaching left there put two tails out into
 *     the label.
 */

export type Crumb = { label: string; path: string }

export function Trail({ crumbs, onOpen }: { crumbs: Crumb[]; onOpen: (path: string) => void }) {
  if (crumbs.length === 0) return null

  return (
    <div className="at-trail">
      {/* Its right border is the upright rule before the trail starts. */}
      <span className="at-trail__label">Path</span>
      {crumbs.map((crumb, index) => {
        const here = index === crumbs.length - 1
        return (
          <Fragment key={crumb.path}>
            {here ? (
              <span className="at-trail__crumb" data-on>
                <span>{crumb.label}</span>
              </span>
            ) : (
              <button
                type="button"
                className="at-trail__crumb"
                data-link
                data-first={index === 0 || undefined}
                onClick={() => onOpen(crumb.path)}
              >
                <span>{crumb.label}</span>
              </button>
            )}
            <span className="at-trail__div" />
          </Fragment>
        )
      })}
    </div>
  )
}
