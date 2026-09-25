import type { Flow, FlowStep } from './schema.ts'

/*
 * A flow as a graph: which hops are loops, each step's rank, the reading order and the
 * shape, over steps named by their keys. `check` reads it for reachability, and the view
 * model for everything `read` and the page both show, so the two cannot number a step
 * differently. Geometry — lanes and where a station sits — is the page's
 * (`src/page/map.ts`); it starts from the ranks here.
 *
 * Types only from the schema: the page imports this, and zod must stay out of the page.
 */

/** What hops name a step by: a claim's id, or a label step's words. */
export const stepKey = (step: FlowStep): string => (typeof step === 'string' ? step : step.label)

export interface FlowHop {
  readonly from: string
  readonly to: string
  readonly label: string | null
  /** A loop: the hop reaches a step on the way from the start to `from`. */
  readonly back: boolean
}

/**
 * `rail`: no fork, no join and no loop. `fan`: the start has a hop to every other step, no
 * other step has one out, and no hop is labelled, since a fan has nowhere to write a label.
 * `split`: anything else.
 */
export type FlowShape = 'rail' | 'split' | 'fan'

export interface FlowGraph {
  /** Steps by rank, ties broken by the order `steps` lists them. */
  readonly order: readonly string[]
  readonly rank: ReadonlyMap<string, number>
  /** In the order written, or the steps joined in order when none are. */
  readonly hops: readonly FlowHop[]
  /** How it is drawn, from its shape alone. */
  readonly shape: FlowShape
  /** Steps no walk from the start reaches. `check` refuses a flow with any. */
  readonly unreachable: readonly string[]
}

/**
 * The flow's graph. Hops that name something other than a step are left out rather than
 * thrown on: `check` names them, and the view is also built from records nothing checked.
 */
export function flowGraph(flow: Flow): FlowGraph {
  const steps = flow.steps.map(stepKey)
  const index = new Map(steps.map((id, i) => [id, i]))
  const written =
    flow.hops?.map((h) => ({ from: h.from, to: h.to, label: h.label ?? null })) ??
    steps.slice(1).map((to, i) => ({ from: steps[i] ?? '', to, label: null }))
  const edges = written.filter((h) => index.has(h.from) && index.has(h.to))

  const out = new Map<string, string[]>(steps.map((id) => [id, []]))
  for (const h of edges) out.get(h.from)?.push(h.to)
  for (const targets of out.values())
    targets.sort((a, b) => (index.get(a) ?? 0) - (index.get(b) ?? 0))

  /*
   * Loops first, depth first from the start in `steps` order: a hop is a loop when its
   * target is on the walk that reached its source. Ranking over hops that still include
   * a loop would never end.
   */
  const back = new Set<string>()
  const seen = new Set<string>()
  const onPath = new Set<string>()
  const visit = (id: string): void => {
    seen.add(id)
    onPath.add(id)
    for (const to of out.get(id) ?? []) {
      if (onPath.has(to)) back.add(`${id}\n${to}`)
      else if (!seen.has(to)) visit(to)
    }
    onPath.delete(id)
  }
  const start = steps[0]
  if (start !== undefined) visit(start)
  const unreachable = steps.filter((id) => !seen.has(id))
  // Unreachable steps still get a rank and a place, for a record nothing checked.
  for (const id of unreachable) if (!seen.has(id)) visit(id)

  const hops = edges.map(
    (h): FlowHop => ({
      from: h.from,
      to: h.to,
      label: h.label,
      back: back.has(`${h.from}\n${h.to}`),
    }),
  )
  const forward = hops.filter((h) => !h.back)

  // The longest path from the start over forward hops, which are acyclic once loops are out.
  const rank = new Map<string, number>()
  const rankOf = (id: string): number => {
    const known = rank.get(id)
    if (known !== undefined) return known
    const ins = forward.filter((h) => h.to === id)
    const r = ins.length === 0 ? 0 : Math.max(...ins.map((h) => rankOf(h.from) + 1))
    rank.set(id, r)
    return r
  }
  for (const id of steps) rankOf(id)

  const order = steps.toSorted(
    (a, b) => (rank.get(a) ?? 0) - (rank.get(b) ?? 0) || (index.get(a) ?? 0) - (index.get(b) ?? 0),
  )
  const outs = (id: string) => hops.filter((h) => h.from === id).length
  const ins = (id: string) => forward.filter((h) => h.to === id).length
  const straight = hops.every((h) => !h.back) && steps.every((id) => outs(id) <= 1 && ins(id) <= 1)
  // Hops are distinct and none is to itself, so `steps.length - 1` of them from the start
  // with nothing unreached is one to each other step.
  const fan =
    steps.length >= 3 &&
    unreachable.length === 0 &&
    hops.length === steps.length - 1 &&
    hops.every((h) => h.from === start && h.label === null)
  const shape = straight ? 'rail' : fan ? 'fan' : 'split'

  return { order, rank, hops, shape, unreachable }
}
