import { useMemo, useState } from 'react'
import type { ManifestDesign } from 'virtual:atelier-manifest'
import type { ResolvedFrame } from '../lib/controls'
import type { Gate } from '../lib/gate'
import { loadValues } from '../lib/state'
import { useElementSize } from '../lib/useElementSize'
import { unbuilt, useDesignBuild } from '../lib/built'
import { Placeholder, Stamp } from './Built'
import { DesignFrame } from './DesignFrame'

/** Matches the thumb's 16/10 box, so nothing is cropped by the scale itself. */
const RENDER_WIDTH = 1280
const RENDER_HEIGHT = 800

/**
 * One card thumbnail: the saved PNG if there is a current one, a live frame if not.
 *
 * The manifest already says which, so the common case costs no request and prints
 * no 404. The error handler stays as the second line of defence, for a shot deleted
 * after the manifest was built.
 *
 * `loading="lazy"` then defers the fetch until the card is near the viewport. A live
 * frame gets the same from the gate, which also takes frames a few at a time.
 */
export function Thumb({
  design,
  frame,
  gate,
}: {
  design: ManifestDesign
  /** The design's declared widget frame, or null for a page. */
  frame: ResolvedFrame | null
  /**
   * What a live thumbnail does once it scrolls away: the library's unload, a
   * round's stay. Either way it loads only near the screen — see `app/lib/gate.ts`.
   */
  gate: Gate
}) {
  const [failed, setFailed] = useState(false)
  const [ref, size] = useElementSize<HTMLDivElement>()

  const live = failed || !design.preview
  // Same rule as a grid cell: a page is a thumbnail of a viewport, a
  // widget is itself, shrunk only if the strip is narrower than it is.
  const width = frame ? frame.width : RENDER_WIDTH
  const scale = size.width ? Math.min(frame ? 1 : Infinity, size.width / width) : 0

  // Stable identity: a fresh object every render would re-post values to the
  // frame on every render of the index.
  const values = useMemo(() => loadValues(design.id), [design.id])
  // A saved picture is a picture of some build: in a built gallery it is marked as one.
  const build = useDesignBuild(design.id)

  return (
    <div
      className="at-card__thumb"
      ref={ref}
      data-widget={frame ? '' : undefined}
      style={frame?.ground ? { background: frame.ground } : undefined}
    >
      {live ? (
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
      ) : build !== null && unbuilt(build.state) ? (
        <Placeholder build={build} name={design.name} where="card" />
      ) : (
        <>
          {build !== null && <Stamp build={build} where="card" />}
          <img
            src={`/__atelier/preview?d=${encodeURIComponent(design.id)}`}
            alt=""
            loading="lazy"
            decoding="async"
            onError={() => setFailed(true)}
            style={build === null ? undefined : { opacity: 0.5 }}
          />
        </>
      )}
    </div>
  )
}
