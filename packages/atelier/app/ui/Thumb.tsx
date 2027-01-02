import { useMemo, useState } from 'react'
import type { ManifestDesign } from 'virtual:atelier-manifest'
import type { ResolvedFrame } from '../lib/controls'
import type { Gate } from '../lib/gate'
import { loadValues } from '../lib/state'
import { useElementSize } from '../lib/useElementSize'
import { unbuilt, useDesignBuild } from '../lib/built'
import { pictureUrl, usePicture } from '../lib/pictures'
import { Placeholder, Stamp } from './Built'
import { DesignFrame } from './DesignFrame'

/** Matches the thumb's 16/10 box, so nothing is cropped by the scale itself. */
const RENDER_WIDTH = 1280
const RENDER_HEIGHT = 800

/**
 * One card thumbnail: the design's picture if there is a current one, a live frame if not.
 *
 * The manifest says which as the page loads and the server from then on, so the common case
 * costs no request and prints no 404. The error handler stays as the second line of defence,
 * for a picture deleted since.
 *
 * `loading="lazy"` then defers the fetch until the card is near the viewport. A live
 * frame gets the same from the gate, which also takes frames a few at a time.
 */
export function Thumb({
  design,
  frame,
  gate,
  opened = false,
}: {
  design: ManifestDesign
  /** The design's declared widget frame, or null for a page. */
  frame: ResolvedFrame | null
  /**
   * What a live thumbnail does once it scrolls away: the library's unload, a
   * round's stay. Either way it loads only near the screen — see `app/lib/gate.ts`.
   */
  gate: Gate
  /**
   * On its round's own screen rather than a card. The gallery's pictures are for cards: here
   * the design is drawn live, and a picture only stands in while its round builds.
   */
  opened?: boolean
}) {
  /** The picture that would not load, so that one taken since is tried afresh. */
  const [failed, setFailed] = useState<string | null>(null)
  const [ref, size] = useElementSize<HTMLDivElement>()

  // Same rule as a grid cell: a page is a thumbnail of a viewport, a
  // widget is itself, shrunk only if the strip is narrower than it is.
  const width = frame ? frame.width : RENDER_WIDTH
  const scale = size.width ? Math.min(frame ? 1 : Infinity, size.width / width) : 0

  // Stable identity: a fresh object every render would re-post values to the
  // frame on every render of the index.
  const values = useMemo(() => loadValues(design.id), [design.id])
  // A saved picture is a picture of some build: in a built gallery it is marked as one.
  const build = useDesignBuild(design.id)
  const waiting = build !== null && unbuilt(build.state)
  const current = usePicture(design.id)
  const picture = current?.version === failed ? null : current
  const still = opened && (waiting || picture?.page === true) ? null : picture

  return (
    <div
      className="at-card__thumb"
      ref={ref}
      data-widget={frame ? '' : undefined}
      style={frame?.ground ? { background: frame.ground } : undefined}
    >
      {still === null ? (
        scale > 0 && (
          <DesignFrame
            designId={design.id}
            values={values}
            width={width}
            height={frame ? 1 : RENDER_HEIGHT}
            scale={scale}
            grows={frame !== null}
            interactive={false}
            gate={gate}
            label={design.name}
          />
        )
      ) : build?.state === 'firstFailed' ? (
        <Placeholder build={build} name={design.name} where="card" />
      ) : (
        <>
          {build !== null && !waiting && <Stamp build={build} where="card" />}
          <img
            src={pictureUrl(design.id, still)}
            alt=""
            loading="lazy"
            decoding="async"
            onError={() => setFailed(still.version)}
            style={build === null || waiting ? undefined : { opacity: 0.5 }}
          />
        </>
      )}
    </div>
  )
}
