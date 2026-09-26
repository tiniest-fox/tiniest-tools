import type { FlowGraph } from './flow.ts'
import { flowGraph, stepKey } from './flow.ts'
import type { Problem } from './problems.ts'
import { error } from './problems.ts'
import { markdownOf, refsIn } from './refs.ts'
import type { Claim, Flow, Walkdown } from './schema.ts'
import type { Segment, Sources } from './source.ts'
import { placeOf } from './source.ts'
import { everyClaim, isLeaf, parseHunkRef } from './walk.ts'

/*
 * What the schema cannot say: ids are unique, every reference names a claim, and every flow
 * is drawable. Images are found
 * by the loader, which knows the file each one is relative to. Anything about the
 * commit — whether a hunk id resolves, what is uncovered — needs the repository and lives
 * in `coverage.ts`.
 */
export function structural(root: Walkdown, sources: Sources): Problem[] {
  const located = everyClaim(root)
  const problems: Problem[] = []

  const ids = new Map<string, string>()
  for (const { claim, path: at } of located) {
    const seen = ids.get(claim.id)
    if (seen !== undefined) {
      const other = sources.get(seen)?.file ?? claim.id
      problems.push(error(placeOf(sources, at, []), `"${claim.id}" is also the id of ${other}`))
    } else {
      ids.set(claim.id, at)
    }
  }

  for (const { claim, path: at } of located) {
    const place = (fields: readonly Segment[]) => placeOf(sources, at, fields)
    problems.push(...flows(claim, place))
    problems.push(...references(claim, ids, place))
    for (const [i, raw] of (claim.code ?? []).entries()) {
      const ref = parseHunkRef(raw)
      if (ref.slice !== null && ref.slice.from > ref.slice.to) {
        problems.push(error(place(['code', i]), `"${raw}" slices backwards`))
      }
    }
  }

  return problems
}

type PlaceIn = (fields: readonly Segment[]) => ReturnType<typeof placeOf>

/**
 * A reference opens the claim it names, so one naming no claim would open nothing. Prose
 * is placed at the reference's own line; a field in YAML at the field, since a folded
 * scalar's lines are not the file's.
 */
function references(claim: Claim, ids: ReadonlyMap<string, string>, place: PlaceIn): Problem[] {
  const out: Problem[] = []
  for (const { fields, text } of markdownOf(claim)) {
    const prose = fields.length === 2 && fields[0] === 'body'
    for (const ref of refsIn(text)) {
      if (ids.has(ref.id)) continue
      const at = place(fields)
      out.push(
        error(
          at !== null && prose ? { ...at, line: at.line + ref.line } : at,
          `"[${ref.words}](#${ref.id})" names no claim in this record: "${ref.id}" is not a claim's id`,
        ),
      )
    }
  }
  return out
}

/** At most one flow per claim, and each one a graph the page can draw. */
function flows(claim: Claim, place: PlaceIn): Problem[] {
  const out: Problem[] = []
  let first: number | null = null
  for (const [i, block] of (claim.body ?? []).entries()) {
    if (typeof block === 'string' || block.type !== 'flow') continue
    if (first !== null) {
      const line = place(['body', first])?.line
      out.push(
        error(
          place(['body', i]),
          `a claim has at most one flow, and the one at line ${line} is this one's`,
        ),
      )
      continue
    }
    first = i
    out.push(...flowProblems(claim, block, (fields) => place(['body', i, ...fields])))
  }
  return out
}

function flowProblems(claim: Claim, flow: Flow, at: PlaceIn): Problem[] {
  const own = new Map((claim.claims ?? []).map((c) => [c.id, c]))
  const out: Problem[] = []
  const steps = new Set<string>()
  // A label's claim is in the flow too, so no claim is named twice between them.
  const named = new Set(flow.steps.filter((s) => typeof s === 'string'))
  for (const [i, step] of flow.steps.entries()) {
    const key = stepKey(step)
    if (typeof step === 'string' && !own.has(step)) {
      out.push(error(at(['steps', i]), `"${step}" is not one of this claim's supporting claims`))
    } else if (steps.has(key)) {
      out.push(error(at(['steps', i]), `"${key}" is already a step`))
    }
    steps.add(key)
    if (typeof step === 'string' || step.claim === undefined) continue
    const opens = own.get(step.claim)
    const where = at(['steps', i, 'claim'])
    if (opens === undefined) {
      out.push(error(where, `"${step.claim}" is not one of this claim's supporting claims`))
    } else if (named.has(step.claim)) {
      out.push(error(where, `"${step.claim}" is already in this flow`))
    } else if (isLeaf(opens)) {
      out.push(error(where, `"${step.claim}" is a leaf, so it has no page to open`))
    }
    named.add(step.claim)
  }
  const written = new Set<string>()
  for (const [i, hop] of (flow.hops ?? []).entries()) {
    for (const end of ['from', 'to'] as const) {
      if (!steps.has(hop[end])) {
        out.push(error(at(['hops', i, end]), `"${hop[end]}" is not a step of this flow`))
      }
    }
    if (hop.from === hop.to) {
      out.push(error(at(['hops', i]), `a hop from "${hop.from}" to itself`))
    }
    const key = `${hop.from}\n${hop.to}`
    if (written.has(key)) {
      out.push(error(at(['hops', i]), `the hop from "${hop.from}" to "${hop.to}" is written twice`))
    }
    written.add(key)
  }
  const names = new Set<string>()
  for (const [i, span] of (flow.spans ?? []).entries()) {
    if (names.has(span.name)) {
      out.push(error(at(['spans', i, 'name']), `"${span.name}" is already a span of this flow`))
    }
    names.add(span.name)
    const held = new Set<string>()
    for (const [j, id] of span.steps.entries()) {
      if (!steps.has(id)) {
        out.push(error(at(['spans', i, 'steps', j]), `"${id}" is not a step of this flow`))
      } else if (held.has(id)) {
        out.push(error(at(['spans', i, 'steps', j]), `"${id}" is already in this span`))
      }
      held.add(id)
    }
  }
  // Reachability means something only once every step and hop end is real.
  if (out.length > 0) return out
  const graph = flowGraph(flow)
  const { unreachable } = graph
  const start = flow.steps[0]
  if (unreachable.length > 0) {
    out.push(
      error(
        at(['hops']),
        `no hop from the start, "${start === undefined ? '' : stepKey(start)}", reaches ${unreachable.map((id) => `"${id}"`).join(', ')}`,
      ),
    )
  }
  return [...out, ...spanProblems(flow, graph, at)]
}

/**
 * Spans the page can draw as boxes: each a run of whole ranks in reading order, and any
 * two either nested or apart. A box on the map is a rectangle, so a span holding one
 * side of a fork would enclose the other side too.
 */
function spanProblems(flow: Flow, graph: FlowGraph, at: PlaceIn): Problem[] {
  const out: Problem[] = []
  const spans = flow.spans ?? []
  const index = new Map(graph.order.map((id, i) => [id, i]))
  const rankOf = (id: string) => graph.rank.get(id) ?? 0
  for (const [i, span] of spans.entries()) {
    const run = graph.order.filter((id) => span.steps.includes(id))
    const from = index.get(run[0] ?? '') ?? 0
    const between = graph.order.slice(from, from + run.length)
    const gap = between.find((id) => !span.steps.includes(id))
    const lo = Math.min(...run.map(rankOf))
    const hi = Math.max(...run.map(rankOf))
    const beside = graph.order.find(
      (id) => !span.steps.includes(id) && rankOf(id) >= lo && rankOf(id) <= hi,
    )
    if (gap !== undefined) {
      out.push(
        error(
          at(['spans', i, 'steps']),
          `"${gap}" comes between the steps of the span "${span.name}" in reading order, so the span has to hold it too`,
        ),
      )
    } else if (beside !== undefined) {
      out.push(
        error(
          at(['spans', i, 'steps']),
          `"${beside}" is drawn beside the steps of the span "${span.name}" on the map, so the span has to hold it too`,
        ),
      )
    }
  }
  for (const [j, b] of spans.entries()) {
    for (const a of spans.slice(0, j)) {
      const shared = b.steps.filter((id) => a.steps.includes(id)).length
      if (shared === 0 || shared === a.steps.length || shared === b.steps.length) continue
      out.push(
        error(
          at(['spans', j]),
          `the span "${b.name}" partly overlaps "${a.name}": one has to hold the other whole, or they share no step`,
        ),
      )
    }
  }
  return out
}
