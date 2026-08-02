import { useMemo, useState } from 'react'
import type { ManifestDesign } from 'virtual:atelier-manifest'
import type { ResolvedFrame } from '../lib/controls'
import { loadValues } from '../lib/state'
import { useElementSize } from '../lib/useElementSize'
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
 * `loading="lazy"` then defers the fetch until the card is near the viewport. That
 * is the whole of the deferral logic; no observer is needed.
 */
export function Thumb({
  design,
  theme,
  frame,
}: {
  design: ManifestDesign
  theme: 'light' | 'dark'
  /** The design's declared widget frame, or null for a page. */
  frame: ResolvedFrame | null
}) {
  const [failed, setFailed] = useState(false)
  const [ref, size] = useElementSize<HTMLDivElement>()

  // Shots are captured in light mode only, so on a dark index the PNG is the
  // wrong picture rather than merely an old one. Derived, not stored, so
  // switching the theme switches the thumb back.
  const live = failed || !design.preview || theme === 'dark'
  // Same rule as a grid cell: a page is a thumbnail of a viewport, a
  // widget is itself, shrunk only if the strip is narrower than it is.
  const width = frame ? frame.width : RENDER_WIDTH
  const scale = size.width ? Math.min(frame ? 1 : Infinity, size.width / width) : 0

  // Stable identity: a fresh object every render would re-post values to the
  // frame on every render of the index.
  const values = useMemo(() => loadValues(design.id), [design.id])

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
            theme={theme}
            width={width}
            height={frame ? 1 : RENDER_HEIGHT}
            scale={scale}
            grows={frame !== null}
            interactive={false}
            label={design.name}
          />
        )
      ) : (
        <img
          src={`/__atelier/preview?d=${encodeURIComponent(design.id)}`}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
        />
      )}
    </div>
  )
}
