import type { ManifestDesign } from 'virtual:atelier-manifest'
import {
  describe,
  frameOf,
  sectionsOf,
  specimensOf,
  type Controls,
  type Meta,
  type ResolvedFrame,
  type SpecimenCell,
  type Specimens,
  type Values,
} from '../lib/controls'
import { useElementSize } from '../lib/useElementSize'
import { DesignFrame } from './DesignFrame'
import './grid.css'

/** Pages are drawn at desktop width and scaled down to whatever the cell gives. */
const RENDER_WIDTH = 1280
const RENDER_HEIGHT = 850

function Preview({
  designId,
  label,
  values,
  theme,
  frame,
}: {
  designId: string
  label: string
  values: Values
  theme: 'light' | 'dark'
  /** The design's declared widget frame, or null for a page. */
  frame: ResolvedFrame | null
}) {
  const [ref, size] = useElementSize<HTMLDivElement>()

  /*
   * A page is drawn at 1280 and shrunk to the cell — the cell is a thumbnail of
   * something viewport-sized, and there is no other honest way to show it small.
   *
   * A widget is drawn at the width it declared and shrunk only if the cell is
   * narrower than that. Most of the time it is not, so the widget sits at 1:1
   * and the cell shows the design rather than a picture of it. This is the whole
   * of what a 320px control used to lose by being rendered as a speck in the
   * corner of a scaled-down page.
   */
  const width = frame ? frame.width : RENDER_WIDTH
  const scale = size.width ? Math.min(frame ? 1 : Infinity, size.width / width) : 0

  return (
    <div
      className="at-design__preview"
      ref={ref}
      data-widget={frame ? '' : undefined}
      style={frame?.ground ? { background: frame.ground } : undefined}
    >
      {scale > 0 && (
        <DesignFrame
          designId={designId}
          values={values}
          theme={theme}
          width={width}
          height={frame ? 1 : RENDER_HEIGHT}
          scale={scale}
          grows={frame !== null}
          interactive={false}
          label={label}
        />
      )}
    </div>
  )
}

/**
 * A design that produces several widgets, previewed as several.
 *
 * A scaled-down bench: one paper per specimen with its name over it, the whole
 * block shrunk to the cell. Not the frame's own all-at-once view — that draws
 * every specimen inside one document on one surface, which is the shape having
 * specimens exists to avoid, and a cell showing it would say the opposite of
 * what the design is.
 *
 * The captions shrink with everything else, which is correct here and nowhere
 * else: a cell is a thumbnail and you click it to read anything.
 */
function SpecimenPreview({
  designId,
  values,
  theme,
  cells,
}: {
  designId: string
  values: Values
  theme: 'light' | 'dark'
  cells: SpecimenCell[]
}) {
  const [ref, size] = useElementSize<HTMLDivElement>()
  const columns = Math.min(cells.length, 2)
  const widest = Math.max(...cells.map((cell) => cell.frame.width))
  const pad = 16
  // What the block wants before it is shrunk: the widest specimen times the
  // columns, plus the gaps and the cell's own inset.
  const natural = widest * columns + pad * (columns + 1)
  const scale = size.width ? Math.min(1, size.width / natural) : 0

  return (
    <div className="at-design__preview" data-set="" ref={ref}>
      {scale > 0 && (
        <div
          className="at-design__set"
          style={{
            width: natural,
            gap: pad,
            padding: pad,
            transform: scale === 1 ? undefined : `scale(${scale})`,
            transformOrigin: '0 0',
          }}
        >
          {cells.map((cell) => (
            <figure className="at-design__spec" key={cell.key} style={{ width: widest }}>
              <figcaption>{cell.name}</figcaption>
              <div
                className="at-design__specPaper"
                style={cell.frame.ground ? { background: cell.frame.ground } : undefined}
              >
                <DesignFrame
                  designId={designId}
                  specimen={cell.key}
                  values={values}
                  theme={theme}
                  width={cell.frame.width}
                  height={1}
                  grows
                  interactive={false}
                  label={cell.name}
                />
              </div>
            </figure>
          ))}
        </div>
      )}
    </div>
  )
}

export function Grid({
  designs,
  metaMap,
  specimensMap,
  controlsMap,
  valuesMap,
  theme,
  activeId,
  roundLabel,
  columns,
  onFocus,
}: {
  designs: ManifestDesign[]
  metaMap: Record<string, Meta>
  specimensMap: Record<string, Specimens | undefined>
  controlsMap: Record<string, Controls>
  valuesMap: Record<string, Values>
  theme: 'light' | 'dark'
  activeId: string | null
  roundLabel: string
  columns: number
  onFocus: (id: string) => void
}) {
  // A gapless grid has to close its own rectangle, or the last row ends in an
  // unruled hole and the whole thing stops reading as one object.
  const ghosts = (columns - (designs.length % columns)) % columns

  return (
    <div className="at-grid" style={{ ['--columns' as string]: columns }}>
      {designs.map((design, i) => {
        const about = describe(design.name, metaMap[design.id])
        // Scopes are not knobs — a manifest of three scopes holding four each
        // is twelve things to turn, and saying "3" would undersell it.
        const knobs = sectionsOf(controlsMap[design.id] ?? {}).reduce(
          (n, section) => n + section.entries.length,
          0,
        )
        const set = specimensOf(metaMap[design.id], specimensMap[design.id])

        return (
          <article
            key={design.id}
            className="at-design"
            data-on={design.id === activeId || undefined}
            onClick={() => onFocus(design.id)}
          >
            <div className="at-design__text">
              <div className="at-design__eyebrow">
                {String(i + 1).padStart(2, '0')} · {roundLabel}
              </div>
              <h2 className="at-design__name">{about.name}</h2>

              {about.claim ? (
                <p className="at-design__claim">{about.claim}</p>
              ) : (
                <p className="at-design__claim at-design__missing">
                  no claim — add meta.claim to {design.basename}
                </p>
              )}

              {about.why ? (
                <p className="at-design__why">{about.why}</p>
              ) : (
                <p className="at-design__why at-design__missing">
                  no reasoning — add meta.why to {design.basename}
                </p>
              )}

              <div className="at-design__meta">
                <span>{design.basename}</span>
                <span className="at-spacer" />
                {/* How many things this design produces, as a fact rather than
                    a route: opening the design is what the cell already does,
                    and focus draws the whole set. Specimens rather than widgets,
                    because four states of one field are four specimens *of* one
                    widget — the widget is the scale, the specimen is the exhibit. */}
                {set && (
                  <span className="at-design__set-count">
                    {set.length} specimen{set.length === 1 ? '' : 's'}
                  </span>
                )}
                <span>{knobs} knobs</span>
              </div>
            </div>

            {set ? (
              <SpecimenPreview
                designId={design.id}
                values={valuesMap[design.id] ?? {}}
                theme={theme}
                cells={set}
              />
            ) : (
              <Preview
                designId={design.id}
                label={about.name}
                values={valuesMap[design.id] ?? {}}
                theme={theme}
                frame={frameOf(metaMap[design.id])}
              />
            )}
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
