import { useMemo, useState } from 'react'
import type { ManifestVariant } from 'virtual:atelier-manifest'
import { loadValues } from '../lib/state'
import { useElementSize } from '../lib/useElementSize'
import { VariantFrame } from './VariantFrame'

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
  variant,
  theme,
}: {
  variant: ManifestVariant
  theme: 'light' | 'dark'
}) {
  const [failed, setFailed] = useState(false)
  const [ref, size] = useElementSize<HTMLDivElement>()

  // Shots are captured in light mode only, so on a dark index the PNG is the
  // wrong picture rather than merely an old one. Derived, not stored, so
  // switching the theme switches the thumb back.
  const live = failed || !variant.preview || theme === 'dark'
  const scale = size.width ? size.width / RENDER_WIDTH : 0

  // Stable identity: a fresh object every render would re-post values to the
  // frame on every render of the index.
  const values = useMemo(() => loadValues(variant.id), [variant.id])

  return (
    <div className="at-card__thumb" ref={ref}>
      {live ? (
        scale > 0 && (
          <VariantFrame
            variantId={variant.id}
            values={values}
            theme={theme}
            width={RENDER_WIDTH}
            height={RENDER_HEIGHT}
            scale={scale}
            interactive={false}
            label={variant.name}
          />
        )
      ) : (
        <img
          src={`/__atelier/preview?v=${encodeURIComponent(variant.id)}`}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
        />
      )}
    </div>
  )
}
