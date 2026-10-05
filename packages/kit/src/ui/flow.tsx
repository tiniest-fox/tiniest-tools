import type { ReactNode } from 'react'
import { useId } from 'react'
import type { MapLayout, Station, Wire } from '../flow/layout.ts'

/*
 * A flow's map as drawn: the hops as an SVG of wires with their labels, and a box at each
 * station's place holding whatever the tool puts there. Moved here from walkdown's Split
 * map (`packages/walkdown/src/page/flow.tsx`), so a second tool draws the same wires. The
 * tool decides which wires are lit — a lens, a named path, the step being read — and what a
 * station says; this draws them. Placed with inline positions and coloured with the shared
 * `--tf-*` properties rather than a tool's classes, because one tool styles with Tailwind
 * and another with plain CSS, and a class written here would be missing from one of them.
 * A label's face, size and padding are the tool's, through `labelClassName`: the layout
 * measures labels by the tool's `labelWidth`, so the two are chosen together.
 */

/** How a wire is drawn: grey, ink, or the accent at twice the width, for the hop just taken. */
export type WireTone = 'off' | 'on' | 'hot'

export interface WireLook {
  readonly tone: WireTone
  /** Drawn at the tool's `fade`, wire and label words both. */
  readonly faded: boolean
  /** Its label in ink rather than muted. */
  readonly labelInk: boolean
}

const STROKE = {
  off: { colour: 'var(--tf-color-rule-strong)', width: 1 },
  on: { colour: 'var(--tf-color-ink)', width: 1.5 },
  hot: { colour: 'var(--tf-color-accent)', width: 3 },
} as const

/** A label is centred on its point, or ends at it. */
const ANCHOR = { middle: '-50% -50%', end: '-100% -50%' } as const

/**
 * The hops, as an SVG under the stations, then their labels. `data-hop` and
 * `data-hop-label` carry each hop's ends, which a tool's audit finds them by, and
 * `data-tone` how it is drawn.
 */
export function FlowWires({
  map,
  look,
  fade,
  labelClassName,
}: {
  map: MapLayout
  look: (wire: Wire) => WireLook
  /** The opacity a faded wire and label words draw at. */
  fade: number
  labelClassName?: string
}) {
  const id = useId()
  const all = map.wires.map((w, i) => ({ w, i, ...look(w) }))
  // Each hop is drawn once, lit ones last, so a line into a join is not drawn over in grey.
  // Drawn again under its accent copy, its grey arrowhead would show round the ink one,
  // scaled by the wider stroke.
  const wires = [
    ...all.filter((x) => x.tone === 'off'),
    ...all.filter((x) => x.tone === 'on'),
    ...all.filter((x) => x.tone === 'hot'),
  ]
  // A join draws one arrowhead for all its hops, ink when any of them is lit.
  const litEnds = new Set(wires.filter((x) => x.tone !== 'off').map((x) => x.w.end))
  return (
    <>
      <svg
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          overflow: 'visible',
          pointerEvents: 'none',
        }}
        width={1}
        height={1}
        aria-hidden="true"
      >
        <defs>
          {/* A marker scales with its wire's stroke, so the accent wire's, twice as wide as
              an ink one, is drawn at half the size to come out the same. */}
          {(['off', 'on', 'hot'] as const).map((k) => (
            <marker
              key={k}
              id={`${id}-${k}`}
              viewBox="0 0 8 8"
              refX="7"
              refY="4"
              markerWidth={k === 'hot' ? 3.5 : 7}
              markerHeight={k === 'hot' ? 3.5 : 7}
              orient="auto-start-reverse"
            >
              <path
                d="M0,0 L8,4 L0,8 z"
                style={{ fill: k === 'off' ? STROKE.off.colour : STROKE.on.colour }}
              />
            </marker>
          ))}
        </defs>
        {wires.map(({ w, i, tone, faded }) => (
          <path
            key={i}
            data-hop
            data-from={w.from}
            data-to={w.to}
            data-tone={tone}
            d={w.d}
            fill="none"
            style={{ stroke: STROKE[tone].colour }}
            strokeWidth={STROKE[tone].width}
            opacity={faded ? fade : 1}
            strokeDasharray={w.back ? '4 3' : undefined}
            markerEnd={
              w.head
                ? `url(#${id}-${tone === 'hot' ? 'hot' : litEnds.has(w.end) ? 'on' : 'off'})`
                : undefined
            }
          />
        ))}
      </svg>
      <Labels all={all} fade={fade} labelClassName={labelClassName} />
    </>
  )
}

/** The hops' labels, over the wires and under the stations. */
function Labels({
  all,
  fade,
  labelClassName,
}: {
  all: readonly (WireLook & { readonly w: Wire; readonly i: number })[]
  fade: number
  labelClassName: string | undefined
}) {
  return all.map(
    ({ w, i, faded, labelInk }) =>
      w.label !== null && (
        <span
          key={i}
          data-hop-label
          data-from={w.from}
          data-to={w.to}
          style={{
            position: 'absolute',
            left: w.lx,
            top: w.ly,
            translate: ANCHOR[w.anchor],
            pointerEvents: 'none',
            whiteSpace: 'nowrap',
            background: 'var(--tf-color-ground)',
            color: labelInk ? 'var(--tf-color-ink)' : 'var(--tf-color-muted)',
          }}
          className={labelClassName}
        >
          {/* Only the words fade. A label sits on the bar a fork's hops share, and its
              ground has to cover a lit wire there as it does unlit; faded whole, it
              would let the wire through and read as naming it. */}
          <span style={{ opacity: faded ? fade : 1 }}>{w.label}</span>
        </span>
      ),
  )
}

/**
 * A box at each station's place and size, holding what the tool draws for it. The box
 * only places: the tool's content fills it and says what the station is.
 */
export function FlowStations<S extends Station>({
  map,
  children,
}: {
  map: MapLayout<S>
  children: (station: S) => ReactNode
}) {
  return map.stations.map((s) => (
    <div key={s.id} style={{ position: 'absolute', left: s.x, top: s.y, width: s.w, height: s.h }}>
      {children(s)}
    </div>
  ))
}
