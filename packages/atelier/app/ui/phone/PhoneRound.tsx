import { useEffect, useState } from 'react'
import type { ManifestDesign } from 'virtual:atelier-manifest'
import { describe, widgetFrameOf, type Meta } from '../../lib/controls'
import { exported } from '../../lib/exported'
import { askUnsaved } from '../../lib/exporting'
import type { Note } from '../../lib/notes'
import { loadValues } from '../../lib/state'
import { Thumb } from '../Thumb'

/**
 * Which of these designs this browser holds at values other than their saved ones.
 *
 * Asked of the same route Export asks before it builds, so "unsaved" here and the
 * export's warning cannot disagree. Only designs this browser has moved are sent: one
 * nobody touched opens on its saved file and has nothing unsaved to say. An export has
 * no server to ask, and nothing in it can be saved, so it asks nothing.
 */
function useUnsaved(designs: ManifestDesign[], saves: number): string[] {
  const [differ, setDiffer] = useState<string[]>([])
  useEffect(() => {
    if (exported !== null) return undefined
    let live = true
    const held = designs.map((design) => ({
      id: design.id,
      name: design.name,
      slug: design.name,
      values: loadValues(design.id),
    }))
    askUnsaved(held).then(
      (found) => {
        if (live) setDiffer(found)
      },
      () => {
        if (live) setDiffer([])
      },
    )
    return () => {
      live = false
    }
    // oxlint-disable-next-line react/exhaustive-deps -- a save changes the answer, not the question
  }, [designs, saves])
  return differ
}

/**
 * A round at phone width: two columns of thumbnails, each with its number, name,
 * claim, how many notes are still open on it, and whether it holds unsaved moves.
 * An odd last tile takes the whole row rather than leaving a hole beside it.
 *
 * The desk cell's reasoning paragraph and knob count are left out: the reasoning is a
 * tap away in the drawer's About tab, and a count of knobs is not what anyone chooses
 * a design to open by.
 */
export function PhoneRound({
  designs,
  metaMap,
  notes,
  saves,
  onOpen,
}: {
  designs: ManifestDesign[]
  metaMap: Record<string, Meta>
  /** The round's notes; a tile counts the outstanding ones pinned on its design. */
  notes: Note[]
  /** Counts the saves made from this screen, so a tile stops saying unsaved after one. */
  saves: number
  onOpen: (designId: string) => void
}) {
  const unsaved = useUnsaved(designs, saves)
  return (
    <div className="at-phone__grid">
      {designs.map((design, i) => {
        const about = describe(design.name, metaMap[design.id])
        const open = notes.filter(
          (note) => note.addressed === null && note.pinnedOn === design.id,
        ).length
        return (
          <button
            type="button"
            key={design.id}
            className="at-phone__tile"
            onClick={() => onOpen(design.id)}
          >
            <Thumb design={design} frame={widgetFrameOf(metaMap[design.id])} gate="keep" opened />
            <span className="at-phone__eyebrow">{String(i + 1).padStart(2, '0')}</span>
            <b>{about.name}</b>
            {about.claim && <span className="at-phone__claim">{about.claim}</span>}
            <span className="at-phone__tileMeta">
              {open === 1 ? '1 note' : `${open} notes`}
              {unsaved.includes(design.id) && ' · unsaved'}
            </span>
          </button>
        )
      })}
    </div>
  )
}
