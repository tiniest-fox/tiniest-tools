import { useRef } from 'react'
import type { ManifestDesign, Picture } from 'virtual:atelier-manifest'
import {
  describe,
  widgetFrameOf,
  sectionsOf,
  specimensOf,
  type Controls,
  type Meta,
  type ResolvedFrame,
  type SpecimenCell,
  type SpecimenDeclarations,
  type Values,
} from '../lib/controls'
import { unbuilt, useDesignBuild } from '../lib/built'
import { usePicture } from '../lib/pictures'
import { useElementSize } from '../lib/useElementSize'
import { Placeholder, StandIn } from './Built'
import { DesignFrame } from './DesignFrame'
import './grid.css'

/** Pages are drawn at desktop width and scaled down to whatever the cell gives. */
const RENDER_WIDTH = 1280
const RENDER_HEIGHT = 850

function Preview({
  designId,
  label,
  values,
  frame,
  standIn,
}: {
  designId: string
  label: string
  values: Values
  /** The picture the cell has been showing, to stay until the frame has drawn. */
  standIn: Picture | null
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
          width={width}
          height={frame ? 1 : RENDER_HEIGHT}
          scale={scale}
          grows={frame !== null}
          interactive={false}
          gate="keep"
          label={label}
          standIn={standIn}
        />
      )}
    </div>
  )
}

/** `--rule`, which the paper draws on all four sides. */
const HAIRLINE = 1

/**
 * How wide the paper under one specimen is: the width the design declared, plus
 * what the paper puts around it.
 *
 * Half the declared pad, which is the half the frame's own all-at-once view
 * takes and for the same reason — these papers sit beside each other on one
 * surface rather than alone on a canvas. Read from the design rather than
 * written in CSS because a design declaring `pad: 0` owns its whole ground and
 * should get no inset here either, and because the block's width has to be known
 * before any of it is laid out: it is what the scale is worked out from.
 *
 * The paper is border-box, so this is the outer number and the design gets
 * exactly the width it asked for. Sized wrong, it was the *frame* that
 * overflowed — 26px past the paper's right edge, which put the design flush
 * against the gap between the papers and read as a grey box in the corner.
 */
function paperWidth(cell: SpecimenCell) {
  return cell.frame.width + cell.frame.pad + HAIRLINE * 2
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
  cells,
}: {
  designId: string
  values: Values
  cells: SpecimenCell[]
}) {
  const [ref, size] = useElementSize<HTMLDivElement>()
  const [blockRef, block] = useElementSize<HTMLDivElement>()
  const columns = Math.min(cells.length, 2)
  const gap = 16
  const widest = Math.max(...cells.map(paperWidth))
  // What the block wants before it is shrunk: the widest paper times the
  // columns, plus the gaps between them. The inset around it belongs to the cell
  // and stays put, the same way the single-widget case's does.
  const natural = widest * columns + gap * (columns - 1)
  const scale = size.width ? Math.min(1, size.width / natural) : 0

  /*
   * `transform` scales what is drawn and not what the layout thinks is there, so
   * a block shrunk to fit still asks the row for its full height — which is a
   * cell standing half empty under its own specimens. This wrapper is the box the
   * scale actually fills, measured rather than assumed because the height is the
   * frames' to report. DesignFrame does the same thing one level down.
   */
  return (
    <div className="at-design__preview" data-set="" ref={ref}>
      {scale > 0 && (
        <div style={{ width: natural * scale, height: block.height * scale }}>
          <div
            className="at-design__set"
            ref={blockRef}
            style={{
              width: natural,
              gap,
              transform: scale === 1 ? undefined : `scale(${scale})`,
              transformOrigin: '0 0',
            }}
          >
            {cells.map((cell) => (
              <figure className="at-design__spec" key={cell.key} style={{ width: widest }}>
                <figcaption>{cell.name}</figcaption>
                <div
                  className="at-design__specPaper"
                  style={{
                    width: paperWidth(cell),
                    padding: cell.frame.pad / 2,
                    ...(cell.frame.ground ? { background: cell.frame.ground } : {}),
                  }}
                >
                  <DesignFrame
                    designId={designId}
                    specimen={cell.key}
                    values={values}
                    width={cell.frame.width}
                    height={1}
                    grows
                    interactive={false}
                    gate="keep"
                    label={cell.name}
                  />
                </div>
              </figure>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

/**
 * A cell's drawing: the design once it has said what it is, and what stands in until then.
 *
 * How many frames a cell holds is read off the specimen set, so drawing before the
 * declaration lands means guessing one — and the guess is a single frame, which is wrong for
 * every design that produces four. It would mount, be replaced a beat later, and a
 * specimens-only design would render its own "no default export" in the meantime. The text
 * beside this needs none of it, so the cell is never blank while it waits.
 *
 * In a built gallery that wait is a build, so the design's picture is shown through it, or its
 * name.
 */
function CellPreview({
  design,
  label,
  values,
  meta,
  set,
}: {
  design: ManifestDesign
  label: string
  values: Values
  meta: Meta | undefined
  set: SpecimenCell[] | null
}) {
  const build = useDesignBuild(design.id)
  const picture = usePicture(design.id)
  const stood = useRef<Picture | null>(null)
  const waiting = build !== null && unbuilt(build.state)
  if (waiting) stood.current = picture

  if (meta !== undefined) {
    if (set) return <SpecimenPreview designId={design.id} values={values} cells={set} />
    return (
      <Preview
        designId={design.id}
        label={label}
        values={values}
        frame={widgetFrameOf(meta)}
        standIn={stood.current}
      />
    )
  }
  const standing = stood.current === null ? null : { designId: design.id, of: stood.current }
  const style = { aspectRatio: `${RENDER_WIDTH} / ${RENDER_HEIGHT}` }
  if (waiting) {
    return (
      <div className="at-design__preview">
        <Placeholder build={build} name={label} where="grid" picture={standing} style={style} />
      </div>
    )
  }
  // Built, and being read: what stood in stays until there is a frame to take its place.
  if (standing === null) return null
  return (
    <div className="at-design__preview">
      <div className="at-built-standing" style={style}>
        <StandIn {...standing} where="grid" />
      </div>
    </div>
  )
}

/** What a design has not said of itself, once it has been read: before that, nobody knows. */
function Missing({ read, className, says }: { read: boolean; className: string; says: string }) {
  return read ? <p className={`${className} at-design__missing`}>{says}</p> : null
}

export function Grid({
  designs,
  metaMap,
  specimensMap,
  controlsMap,
  valuesMap,
  activeId,
  roundLabel,
  columns,
  onFocus,
}: {
  designs: ManifestDesign[]
  metaMap: Record<string, Meta>
  specimensMap: Record<string, SpecimenDeclarations | undefined>
  controlsMap: Record<string, Controls>
  valuesMap: Record<string, Values>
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
        const meta = metaMap[design.id]
        const about = describe(design.name, meta)
        // Scopes are not knobs — a manifest of three scopes holding four each
        // is twelve things to turn, and saying "3" would undersell it.
        const knobs = sectionsOf(controlsMap[design.id] ?? {}).reduce(
          (n, section) => n + section.entries.length,
          0,
        )
        const set = specimensOf(meta, specimensMap[design.id])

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
                <Missing
                  read={meta !== undefined}
                  className="at-design__claim"
                  says={`no claim — add meta.claim to ${design.basename}`}
                />
              )}

              {about.why ? (
                <p className="at-design__why">{about.why}</p>
              ) : (
                <Missing
                  read={meta !== undefined}
                  className="at-design__why"
                  says={`no reasoning — add meta.why to ${design.basename}`}
                />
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
                {meta !== undefined && <span>{knobs} knobs</span>}
              </div>
            </div>

            <CellPreview
              design={design}
              label={about.name}
              values={valuesMap[design.id] ?? {}}
              meta={meta}
              set={set}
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
