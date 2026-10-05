/*
 * A flow as a graph: which hops are loops, each step's rank, the reading order and the
 * shape, over steps named by their keys. Moved here from walkdown so a second tool draws its
 * flows from the same graph. No DOM and no schema: each tool reads its own format and hands
 * this the steps' keys, the hops and the spans, so a tool's checks and its page both read
 * one graph and cannot number a step differently. Where a station sits is `layout.ts`'s; it
 * starts from the ranks here.
 */

/** A hop as a tool hands it in: an unlabelled one may leave `label` out. */
export interface HopInput {
  readonly from: string
  readonly to: string
  readonly label?: string | null | undefined
}

/** A span as a tool hands it in: a name over some of the steps, and an optional line. */
export interface SpanInput {
  readonly name: string
  readonly line?: string | null | undefined
  readonly steps: readonly string[]
}

export interface GraphInput {
  /** The steps' keys, in the order written. The first is the start. */
  readonly steps: readonly string[]
  /** With none, the steps are joined in the order written. */
  readonly hops?: readonly HopInput[] | undefined
  readonly spans?: readonly SpanInput[] | undefined
}

/** A hop's key, `from\nto`, which is unique in a flow. */
export const hopKey = (from: string, to: string): string => `${from}\n${to}`

export interface FlowHop {
  readonly from: string
  readonly to: string
  readonly label: string | null
  /** A loop: the hop reaches a step on the way from the start to `from`. */
  readonly back: boolean
}

/** A span over the steps it holds, as a tool's text and its page draw it. */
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
  /** Steps no walk from the start reaches. A tool's check refuses a flow with any. */
  readonly unreachable: readonly string[]
  /** Outermost first, then by where they open in reading order. */
  readonly spans: readonly SpanRun[]
}

/**
 * The flow's graph. Hops that name something other than a step are left out rather than
 * thrown on: a tool's check names them, and a page is also drawn from input nothing checked.
 */
export function flowGraph(flow: GraphInput): FlowGraph {
  const steps = flow.steps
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
  // Unreachable steps still get a rank and a place, for input nothing checked.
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
  readonly sp: SpanInput
  readonly steps: readonly string[]
}

const holds = (o: Held, s: Held): boolean => s.steps.every((id) => o.steps.includes(id))

/**
 * Each span's steps in reading order, and how deep it sits. Of two spans over the same
 * steps, the one written first is the outer. Steps that are not steps of the flow are
 * left out, and a span left with none is dropped, for input nothing checked.
 */
function spanRuns(spans: readonly SpanInput[], order: readonly string[]): SpanRun[] {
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

/** What a named route lights: its steps, the hops it takes, and the steps it ends at. */
export interface LitRoute {
  /** In reading order. */
  readonly steps: readonly string[]
  /** By `hopKey`. */
  readonly hops: ReadonlySet<string>
  /** Its steps it takes no hop out of, in reading order. */
  readonly ends: readonly string[]
}

/**
 * The steps and hops a named route lights: the steps it names, and the hops listed in
 * `taken`, or with none listed every hop whose two ends it names. Both ends named is not
 * enough where a fork rejoins — it lights the side the route never took — so a tool that
 * knows which hops a route took passes them. Steps that are not in `order` are dropped.
 */
export function lightRoute(
  graph: Pick<FlowGraph, 'hops'>,
  order: readonly string[],
  steps: Iterable<string>,
  taken?: readonly { readonly from: string; readonly to: string }[],
): LitRoute {
  const named = new Set(steps)
  const lit = order.filter((id) => named.has(id))
  const hops = new Set(
    graph.hops
      .filter((h) =>
        taken === undefined
          ? named.has(h.from) && named.has(h.to)
          : taken.some((t) => t.from === h.from && t.to === h.to),
      )
      .map((h) => hopKey(h.from, h.to)),
  )
  const out = (id: string) =>
    graph.hops.some((h) => h.from === id && hops.has(hopKey(h.from, h.to)))
  return { steps: lit, hops, ends: lit.filter((id) => !out(id)) }
}
