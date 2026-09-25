import fs from 'node:fs'
import path from 'node:path'
import { flowGraph } from './flow.ts'
import type { Problem } from './problems.ts'
import { error } from './problems.ts'
import type { Claim, Flow, Walkdown } from './schema.ts'
import { everyClaim, parseHunkRef } from './walk.ts'

/*
 * What the schema cannot say: ids are unique, every anchor lands, every flow is drawable,
 * every image exists. Anything about the commit — whether a hunk id resolves, what is
 * uncovered — needs the repository and lives in `coverage.ts`.
 */
export function structural(root: Walkdown, recordFile: string): Problem[] {
  const located = everyClaim(root)
  const problems: Problem[] = []

  const ids = new Map<string, string>()
  for (const { claim, path: at } of located) {
    const seen = ids.get(claim.id)
    if (seen !== undefined) {
      problems.push(
        error(
          `${at}id`,
          `"${claim.id}" is also the id of ${seen === '' ? 'the central claim' : seen.replace(/\.$/, '')}`,
        ),
      )
    } else {
      ids.set(claim.id, at)
    }
  }

  for (const { claim, path: at } of located) {
    problems.push(...flows(claim, at))
    problems.push(...images(claim, at, path.dirname(recordFile)))
    for (const raw of claim.code ?? []) {
      const ref = parseHunkRef(raw)
      if (ref.slice !== null && ref.slice.from > ref.slice.to) {
        problems.push(error(`${at}code`, `"${raw}" slices backwards`))
      }
    }
  }

  const noteIds = new Set<string>()
  for (const [i, note] of (root.notes ?? []).entries()) {
    if (noteIds.has(note.id)) problems.push(error(`notes[${i}].id`, `"${note.id}" is used twice`))
    noteIds.add(note.id)
    for (const on of note.on) {
      if (!ids.has(on)) problems.push(error(`notes[${i}].on`, `no claim has the id "${on}"`))
    }
  }

  return problems
}

/** At most one flow per claim, and each one a graph the page can draw. */
function flows(claim: Claim, at: string): Problem[] {
  const out: Problem[] = []
  let first: number | null = null
  for (const [i, block] of (claim.body ?? []).entries()) {
    if (typeof block === 'string' || block.type !== 'flow') continue
    if (first !== null) {
      out.push(
        error(`${at}body[${i}]`, `a claim has at most one flow, and body[${first}] is this one's`),
      )
      continue
    }
    first = i
    out.push(...flowProblems(claim, block, `${at}body[${i}].`))
  }
  return out
}

function flowProblems(claim: Claim, flow: Flow, at: string): Problem[] {
  const own = new Set((claim.claims ?? []).map((c) => c.id))
  const out: Problem[] = []
  const steps = new Set<string>()
  for (const [i, id] of flow.steps.entries()) {
    if (!own.has(id)) {
      out.push(error(`${at}steps[${i}]`, `"${id}" is not one of this claim's supporting claims`))
    } else if (steps.has(id)) {
      out.push(error(`${at}steps[${i}]`, `"${id}" is already a step`))
    }
    steps.add(id)
  }
  const written = new Set<string>()
  for (const [i, hop] of (flow.hops ?? []).entries()) {
    for (const end of ['from', 'to'] as const) {
      if (!steps.has(hop[end])) {
        out.push(error(`${at}hops[${i}].${end}`, `"${hop[end]}" is not a step of this flow`))
      }
    }
    if (hop.from === hop.to) {
      out.push(error(`${at}hops[${i}]`, `a hop from "${hop.from}" to itself`))
    }
    const key = `${hop.from}\n${hop.to}`
    if (written.has(key)) {
      out.push(
        error(`${at}hops[${i}]`, `the hop from "${hop.from}" to "${hop.to}" is written twice`),
      )
    }
    written.add(key)
  }
  // Reachability means something only once every step and hop end is real.
  if (out.length > 0) return out
  const { unreachable } = flowGraph(flow)
  if (unreachable.length > 0) {
    out.push(
      error(
        `${at}hops`,
        `no hop from the start, "${flow.steps[0] ?? ''}", reaches ${unreachable.map((id) => `"${id}"`).join(', ')}`,
      ),
    )
  }
  return out
}

function images(claim: Claim, at: string, dir: string): Problem[] {
  const out: Problem[] = []
  for (const [i, block] of (claim.body ?? []).entries()) {
    if (typeof block === 'string' || block.type !== 'image') continue
    if (!fs.existsSync(path.resolve(dir, block.src))) {
      out.push(error(`${at}body[${i}].src`, `no file at ${block.src} (relative to the record)`))
    }
  }
  return out
}
