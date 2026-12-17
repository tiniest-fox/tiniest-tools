import type { ManifestDesign } from 'virtual:atelier-manifest'
import { Thumb } from './Thumb'
import './index.css'

/**
 * The proof directory, as a screen of its own.
 *
 * It was a section at the top of the collection, above the studies and not in date
 * order with them. That was wrong in the way a thing is wrong when it is put
 * somewhere for want of anywhere else: **the collection is the record, and a proof
 * is explicitly not part of it** — no claim, no date, no round, nothing kept — so
 * scratch had top billing on the one screen whose whole subject is what was chosen.
 * The spine is where a place goes, and this is a place.
 *
 * Reuses `.at-index`, `.at-card` and the day band verbatim, exactly as
 * `Catalogue.tsx` does and for the same reason: a second set of card rules drifts
 * from the first, and nothing here is different enough to be worth the drift.
 *
 * **One card per file, and each opens focus rather than a grid.** A grid is the
 * surface for choosing between designs in a round — name, claim, argument, side by
 * side — and a proof has no claim and no siblings it competes with. That was
 * settled when the proof was built and nothing about moving the screen changes it;
 * `notes/2026-08/the-proof.md` is the argument, and what this screen *is* is the
 * list that used to be a band on the collection, given the address the old one
 * could not have.
 */
export function ProofIndex({
  designs,
  onOpen,
}: {
  designs: ManifestDesign[]
  onOpen: (designId: string) => void
}) {
  return (
    <div className="at-index">
      <div className="at-index__day">
        <b>Proof</b>
        <span className="at-spacer" />
        <span className="at-index__count">
          {designs.length} file{designs.length === 1 ? '' : 's'}
        </span>
      </div>

      <div className="at-index__grid">
        {designs.map((design) => (
          <button
            key={design.id}
            type="button"
            className="at-card"
            onClick={() => onOpen(design.id)}
          >
            {/* The same three-column strip a study card uses, holding one thumb
                rather than three. Widening it to fill the card was tried and is
                wrong: a widget's shot is wide and short, so `cover` in a taller box
                crops the design out of its own thumbnail. It was also, while this
                was a band on the collection, what made the scratch directory the
                largest thing on the record — an argument this screen no longer
                needs, and the geometry one still holds. */}
            <div className="at-card__strip">
              <Thumb design={design} frame={null} gate="unload" />
            </div>

            <div className="at-card__title">
              <b>{design.name}</b>
            </div>

            {/* The ref rather than a count: there is one of it, and the thing you
                are most likely to want next is to type `atelier read proof/<name>`
                at a terminal. */}
            <div className="at-card__meta">
              <span>proof/{design.name}</span>
            </div>
          </button>
        ))}

        {designs.length % 2 === 1 && <div className="at-card at-card--ghost" />}
      </div>
    </div>
  )
}
