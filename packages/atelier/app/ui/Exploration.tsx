import type { ManifestVariant } from 'virtual:atelier-manifest'
import { describe, sectionsOf, type Controls, type Meta, type Values } from '../lib/controls'
import { useElementSize } from '../lib/useElementSize'
import { VariantFrame } from './VariantFrame'
import './exploration.css'

/** Designs are drawn at desktop width and scaled down to whatever the cell gives. */
const RENDER_WIDTH = 1280
const RENDER_HEIGHT = 850

function Preview({
  variantId,
  label,
  values,
  theme,
}: {
  variantId: string
  label: string
  values: Values
  theme: 'light' | 'dark'
}) {
  const [ref, size] = useElementSize<HTMLDivElement>()
  const scale = size.width ? size.width / RENDER_WIDTH : 0

  return (
    <div className="at-design__preview" ref={ref}>
      {scale > 0 && (
        <VariantFrame
          variantId={variantId}
          values={values}
          theme={theme}
          width={RENDER_WIDTH}
          height={RENDER_HEIGHT}
          scale={scale}
          interactive={false}
          label={label}
        />
      )}
    </div>
  )
}

export function Exploration({
  variants,
  metaMap,
  controlsMap,
  valuesMap,
  theme,
  activeId,
  versionLabel,
  columns,
  onFocus,
}: {
  variants: ManifestVariant[]
  metaMap: Record<string, Meta>
  controlsMap: Record<string, Controls>
  valuesMap: Record<string, Values>
  theme: 'light' | 'dark'
  activeId: string | null
  versionLabel: string
  columns: number
  onFocus: (id: string) => void
}) {
  // A gapless grid has to close its own rectangle, or the last row ends in an
  // unruled hole and the whole thing stops reading as one object.
  const ghosts = (columns - (variants.length % columns)) % columns

  return (
    <div className="at-grid" style={{ ['--columns' as string]: columns }}>
      {variants.map((variant, i) => {
        const about = describe(variant.name, metaMap[variant.id])
        // Scopes are not knobs — a manifest of three scopes holding four each
        // is twelve things to turn, and saying "3" would undersell it.
        const knobs = sectionsOf(controlsMap[variant.id] ?? {}).reduce(
          (n, section) => n + section.entries.length,
          0,
        )

        return (
          <article
            key={variant.id}
            className="at-design"
            data-on={variant.id === activeId || undefined}
            onClick={() => onFocus(variant.id)}
          >
            <div className="at-design__text">
              <div className="at-design__eyebrow">
                {String(i + 1).padStart(2, '0')} · {versionLabel}
              </div>
              <h2 className="at-design__name">{about.name}</h2>

              {about.claim ? (
                <p className="at-design__claim">{about.claim}</p>
              ) : (
                <p className="at-design__claim at-design__missing">
                  no claim — add meta.claim to {variant.basename}
                </p>
              )}

              {about.why ? (
                <p className="at-design__why">{about.why}</p>
              ) : (
                <p className="at-design__why at-design__missing">
                  no reasoning — add meta.why to {variant.basename}
                </p>
              )}

              <div className="at-design__meta">
                <span>{variant.basename}</span>
                <span className="at-spacer" />
                <span>{knobs} knobs</span>
              </div>
            </div>

            <Preview
              variantId={variant.id}
              label={about.name}
              values={valuesMap[variant.id] ?? {}}
              theme={theme}
            />
          </article>
        )
      })}

      {/* The index is the identity here: a ghost is an empty cell keeping the
          grid rectangular, and one is not distinguishable from another. */}
      {Array.from({ length: ghosts }).map((_, i) => (
        // oxlint-disable-next-line react/no-array-index-key
        <div key={`ghost-${i}`} className="at-design at-design--ghost" />
      ))}
    </div>
  )
}
