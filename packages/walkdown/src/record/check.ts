import { flowGraph, stepKey } from './flow.ts'
import type { Problem } from './problems.ts'
import { error } from './problems.ts'
import type { Claim, Flow, Walkdown } from './schema.ts'
import type { Segment, Sources } from './source.ts'
import { placeOf } from './source.ts'
import { everyClaim, isLeaf, parseHunkRef } from './walk.ts'

/*
 * What the schema cannot say: ids are unique and every flow is drawable. Images are found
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
  // Reachability means something only once every step and hop end is real.
  if (out.length > 0) return out
  const { unreachable } = flowGraph(flow)
  const start = flow.steps[0]
  if (unreachable.length > 0) {
    out.push(
      error(
        at(['hops']),
        `no hop from the start, "${start === undefined ? '' : stepKey(start)}", reaches ${unreachable.map((id) => `"${id}"`).join(', ')}`,
      ),
    )
  }
  return out
}
