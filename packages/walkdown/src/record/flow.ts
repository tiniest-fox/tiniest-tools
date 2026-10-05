import type { FlowGraph } from '@tiniestfox/kit/flow/graph'
import { flowGraph as graphOf } from '@tiniestfox/kit/flow/graph'
import type { Flow, FlowStep } from './schema.ts'

/*
 * A flow as a graph: which hops are loops, each step's rank, the reading order and the
 * shape, worked out by the kit's flow base over steps named by their keys. `check` reads it
 * for reachability, and the view model for everything `read` and the page both show, so
 * the two cannot number a step differently. Geometry — lanes and where a station sits — is
 * the page's (`src/page/map.ts`); it starts from the ranks here. What a payload's stages
 * take from the graph is walkdown's own, below.
 *
 * Types only from the schema: the page imports this, and zod must stay out of the page.
 */

/** What hops name a step by: a claim's id, or a label step's words. */
export const stepKey = (step: FlowStep): string => (typeof step === 'string' ? step : step.label)

/**
 * The flow's graph, from the kit's flow base. Hops that name something other than a step
 * are left out rather than thrown on: `check` names them, and the view is also built from
 * records nothing checked.
 */
export const flowGraph = (flow: Flow): FlowGraph =>
  graphOf({ steps: flow.steps.map(stepKey), hops: flow.hops, spans: flow.spans })

/**
 * Where each stage of a payload takes its payload from: the latest earlier stage whose
 * step has a hop into its step, or `in`, the input, for the first stage and, on a fan,
 * for a reader the start hands the value to. Null for a stage no hop reaches, which
 * `check` refuses. On a chain this is the stage before; round a loop, the pass before.
 */
export function stageBases(
  steps: readonly string[],
  graph: Pick<FlowGraph, 'hops' | 'shape' | 'order'>,
  start: string | undefined,
): (number | 'in' | null)[] {
  const hop = (from: string | undefined, to: string) =>
    graph.hops.some((h) => h.from === from && h.to === to)
  return steps.map((id, k) => {
    for (let j = k - 1; j >= 0; j--) if (hop(steps[j], id)) return j
    if (k === 0) return 'in'
    return graph.shape === 'fan' && hop(start, id) ? 'in' : null
  })
}

/**
 * The hop each stage of a payload arrives by, in stage order: from the step of the stage it
 * takes its payload from. Only a fan's start hands the input on, so a fan's reader arrives
 * by the hop from the start; on Rail and Split the input enters at the first stage's step,
 * which arrives by no hop. Null for a stage that takes no hop, or one no hop reaches.
 */
export function stageHops(
  steps: readonly string[],
  graph: Pick<FlowGraph, 'hops' | 'shape' | 'order'>,
  start: string | undefined,
): ({ from: string; to: string } | null)[] {
  const bases = stageBases(steps, graph, start)
  return steps.map((to, k) => {
    const base = bases[k]
    const from =
      typeof base === 'number'
        ? steps[base]
        : base === 'in' && graph.shape === 'fan'
          ? start
          : undefined
    const taken = graph.hops.some((h) => h.from === from && h.to === to)
    return from === undefined || !taken ? null : { from, to }
  })
}
