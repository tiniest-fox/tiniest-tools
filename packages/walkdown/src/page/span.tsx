import type { CSSProperties, ReactNode } from 'react'
import type { SpanRun } from '@tiniestfox/kit/flow/graph'
import type { Step } from '../view/model.ts'

/*
 * A flow's spans, as the spans round picked them (`.atelier/2026-09/flow-spans/
 * 2026-09-26-final/frame.tsx`): a 1px ink box around the steps a span holds, named on a
 * tab that breaks its top edge. On Rail and in Split's reading column the boxes nest in
 * the DOM, each 8px inside the one around it, and every step keeps one left edge however
 * many boxes hold it, so the steps read as one list. The map draws its own (`map.ts`).
 */

/** How far each box sits inside the one around it, on Rail and in the column. */
const INSET = 8

/**
 * The room each step keeps either side, so that every step lines up whatever holds it: a
 * box's border and padding take `INSET` each, and the step makes up the rest. Nothing
 * without spans.
 */
export function stepInset(spans: readonly SpanRun[], held: number): number {
  if (spans.length === 0) return 0
  return (Math.max(...spans.map((s) => s.depth)) + 1 - held) * INSET
}

export function stepPad(spans: readonly SpanRun[], held: number): CSSProperties | undefined {
  if (spans.length === 0) return undefined
  const x = stepInset(spans, held)
  return { paddingLeft: x, paddingRight: x }
}

/**
 * The steps in reading order, with each span's run handed to `box` whole. `step` is told
 * how many boxes hold the step. A span whose steps are not a run here, which `check`
 * refuses, draws no box rather than breaking the list.
 */
export function nest(
  steps: readonly Step[],
  spans: readonly SpanRun[],
  box: (span: SpanRun, inner: ReactNode[]) => ReactNode,
  step: (s: Step, held: number) => ReactNode,
): ReactNode[] {
  const draw = (run: readonly Step[], depth: number): ReactNode[] => {
    const out: ReactNode[] = []
    // Where the box last drawn ends: the steps before it are inside it, already drawn.
    let next = 0
    run.forEach((at, from) => {
      if (from < next) return
      const sp = spans.find(
        (x) => x.depth === depth && x.steps.every((id, k) => run[from + k]?.id === id),
      )
      if (sp === undefined) {
        out.push(step(at, depth))
      } else {
        next = from + sp.steps.length
        out.push(box(sp, draw(run.slice(from, next), depth + 1)))
      }
    })
    return out
  }
  return draw(steps, 0)
}

/**
 * The span's name in ink mono, then its line in muted after a `·`. The line gives way
 * first when the tab runs short, then the name, each with an ellipsis.
 */
export function SpanTab({ name, line }: { name: string; line: string | null }) {
  return (
    <span className="flex max-w-full min-w-0 items-baseline gap-1.5 overflow-hidden bg-ground px-1 font-mono text-tag whitespace-nowrap">
      <span className="min-w-0 truncate text-ink">{name}</span>
      {line !== null && <span className="min-w-0 shrink-[99] truncate text-muted">· {line}</span>}
    </span>
  )
}

/**
 * A box around a run of Rail's rows or the column's steps. It keeps 12px over it and
 * 12px inside its top edge for the tab, which straddles the edge, and 8px inside its
 * bottom, so a box closing inside another sits 8px above it. Flex, so the margin never
 * collapses through the box around it.
 */
export function SpanBox({
  span,
  gap = '',
  children,
}: {
  span: SpanRun
  /** The list's own gap between steps, kept inside the box. */
  gap?: string
  children: ReactNode
}) {
  return (
    <div
      data-span={span.name}
      className={`relative mt-3 flex flex-col border border-ink px-[7px] pt-[11px] pb-[7px] ${gap}`}
    >
      <div className="pointer-events-none absolute -top-2 right-2 left-2 flex">
        <SpanTab name={span.name} line={span.line} />
      </div>
      {children}
    </div>
  )
}
