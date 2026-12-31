// # Proofs, at phone width
//
// The list of throwaway looks at components the source tree already has.

import type { ManifestDesign } from 'virtual:atelier-manifest'
import { Thumb } from '../Thumb'

/** The proof directory at phone width: a row to a file, as the library has one to a study. */
export function PhoneProofs({
  designs,
  onOpen,
}: {
  designs: ManifestDesign[]
  onOpen: (designId: string) => void
}) {
  return (
    <div className="at-phone__library">
      {designs.map((design) => (
        <button
          type="button"
          key={design.id}
          className="at-phone__study"
          onClick={() => onOpen(design.id)}
        >
          <span className="at-phone__studyText">
            <span className="at-phone__studyName at-phone__file">{design.name}</span>
          </span>
          <span className="at-phone__thumbs">
            <Thumb design={design} frame={null} gate="unload" />
          </span>
        </button>
      ))}
    </div>
  )
}
