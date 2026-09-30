import type { Flow, FlowSpan, FlowStep } from './schema.ts'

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

/** A hop's key, `from\nto`, which is unique in a flow. */
export const hopKey = (from: string, to: string): string => `${from}\n${to}`

export interface FlowHop {
  readonly from: string
  readonly to: string
  readonly label: string | null
  /** A loop: the hop reaches a step on the way from the start to `from`. */
  readonly back: boolean
}

/** A span over the steps it holds, as the view model and the page draw it. */
export interface SpanRun {
  readonly name: string
  readonly line: string | null
  /** In reading order. */
  readonly steps: readonly string[]
  /** How many other spans hold it: 0 for an outermost one. */
  readonly depth: number
}

/**
 * `rail`: no fork, no join and no loop. `fan`: the start has a hop to every other step, no
 * other step has one out, no hop is labelled, since a fan has nowhere to write a label, and
 * there are no spans, since a fan has nowhere to draw one. `split`: anything else.
 */
export type FlowShape = 'rail' | 'split' | 'fan'

export interface FlowGraph {
  /** Steps by rank, then the branch that ends soonest, then the order `steps` lists them. */
  readonly order: readonly string[]
  readonly rank: ReadonlyMap<string, number>
  /** In the order written, or the steps joined in order when none are. */
  readonly hops: readonly FlowHop[]
  /** How it is drawn, from its shape alone. */
  readonly shape: FlowShape
  /** Steps no walk from the start reaches. `check` refuses a flow with any. */
  readonly unreachable: readonly string[]
  /** Outermost first, then by where they open in reading order. */
  readonly spans: readonly SpanRun[]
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

  /*
   * How soon each step's branch can end: the fewest forward hops to a step with no hop out.
   * Within a rank the branch that ends soonest is read first, so an outcome a fork reaches
   * at once is not read between the questions of the branch that goes on. A branch that
   * only loops back never ends, so it is read after those that do. Ties keep the order
   * written. Ranks still come first: a span holds whole ranks, and reading one branch to
   * its end before the next would split a span's run.
   */
  const soon = new Map<string, number>()
  const soonOf = (id: string): number => {
    const known = soon.get(id)
    if (known !== undefined) return known
    const outs = forward.filter((h) => h.from === id)
    const loops = hops.some((h) => h.back && h.from === id)
    const d =
      outs.length === 0
        ? loops
          ? Number.POSITIVE_INFINITY
          : 0
        : 1 + Math.min(...outs.map((h) => soonOf(h.to)))
    soon.set(id, d)
    return d
  }
  const order = steps.toSorted(
    (a, b) =>
      (rank.get(a) ?? 0) - (rank.get(b) ?? 0) ||
      soonOf(a) - soonOf(b) ||
      (index.get(a) ?? 0) - (index.get(b) ?? 0),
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
    hops.every((h) => h.from === start && h.label === null) &&
    (flow.spans ?? []).length === 0
  const shape = straight ? 'rail' : fan ? 'fan' : 'split'

  return { order, rank, hops, shape, unreachable, spans: spanRuns(flow.spans ?? [], order) }
}

interface Held {
  readonly sp: FlowSpan
  readonly steps: readonly string[]
}

const holds = (o: Held, s: Held): boolean => s.steps.every((id) => o.steps.includes(id))

/**
 * Each span's steps in reading order, and how deep it sits. Of two spans over the same
 * steps, the one written first is the outer. Steps that are not steps of the flow are
 * left out, and a span left with none is dropped, for a record nothing checked.
 */
function spanRuns(spans: readonly FlowSpan[], order: readonly string[]): SpanRun[] {
  const at = new Map(order.map((id, i) => [id, i]))
  const held = spans.map(
    (sp): Held => ({
      sp,
      steps: order.filter((id) => sp.steps.includes(id)),
    }),
  )
  const runs = held
    .filter((s) => s.steps.length > 0)
    .map((s, _, all) => ({
      name: s.sp.name,
      line: s.sp.line ?? null,
      steps: s.steps,
      depth: all.filter(
        (o) =>
          o !== s &&
          holds(o, s) &&
          (o.steps.length > s.steps.length || held.indexOf(o) < held.indexOf(s)),
      ).length,
    }))
  const first = (r: SpanRun) => at.get(r.steps[0] ?? '') ?? 0
  return runs.toSorted((a, b) => a.depth - b.depth || first(a) - first(b))
}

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
