import type { Problem } from './problems.ts'
import { error } from './problems.ts'
import type { Item, Walkdown } from './schema.ts'
import { everyItem } from './walk.ts'

/*
 * What the format names and v1 does not render. Each is refused by name rather than
 * drawn as something else: a `schema` spine drawn as sections would be a page the author
 * did not write, and the message here is what tells the authoring skill to reshape the
 * record. Increments 3 to 5 remove these one at a time.
 */
const NOT_YET = 'not supported yet'

export function unsupported(root: Walkdown): Problem[] {
  const out: Problem[] = []
  if (root.axes !== undefined) {
    out.push(error('axes', `axes are ${NOT_YET}; write one record per case, or use sections`))
  }
  for (const { item, path } of everyItem(root)) {
    if (item.kind === 'schema') {
      out.push(error(`${path}kind`, `schema is ${NOT_YET}; use sections for changed data shapes`))
    }
    if (item.when !== undefined) {
      out.push(error(`${path}when`, `axes are ${NOT_YET}, so \`when\` has nothing to key on`))
    }
    if (item.kind === 'flow') out.push(...branching(item, path))
    const figure = item.figure?.type
    if (figure === 'image' || figure === 'hunks') {
      out.push(
        error(
          `${path}figure`,
          `a figure holding \`${figure}\` is ${NOT_YET}; put it in \`detail\`, or use a \`before-after\`, an \`excerpt\` or a \`table\``,
        ),
      )
    }
  }
  return out
}

/**
 * A flow's edges, if written, have to be one straight line over all of its children.
 * Without edges the children in order are the line, and there is nothing to check.
 */
function branching(item: Item, path: string): Problem[] {
  const edges = item.edges
  if (edges === undefined) return []
  const ids = (item.items ?? []).map((c) => c.id)
  const at = `${path}edges`

  const outOf = new Map<string, string[]>()
  const into = new Map<string, string[]>()
  for (const [from, to] of edges) {
    outOf.set(from, [...(outOf.get(from) ?? []), to])
    into.set(to, [...(into.get(to) ?? []), from])
  }

  const problems: Problem[] = []
  for (const [id, targets] of outOf) {
    if (targets.length > 1) {
      problems.push(
        error(
          at,
          `the flow forks at "${id}" (edges to ${targets.map((t) => `"${t}"`).join(' and ')}); a branching flow is ${NOT_YET}`,
        ),
      )
    }
  }
  for (const [id, sources] of into) {
    if (sources.length > 1) {
      problems.push(
        error(
          at,
          `the flow joins at "${id}" (edges from ${sources.map((s) => `"${s}"`).join(' and ')}); a branching flow is ${NOT_YET}`,
        ),
      )
    }
  }
  if (problems.length > 0) return problems

  // No fork and no join, so what is left is a set of paths. A straight line is one
  // path through every child: one start, and a walk from it that reaches them all.
  const starts = ids.filter((id) => !into.has(id))
  if (starts.length !== 1) {
    return [
      error(
        at,
        `the flow has ${starts.length} starting points (${starts.map((s) => `"${s}"`).join(', ')}); a straight line has one`,
      ),
    ]
  }
  const seen: string[] = []
  let cursor: string | undefined = starts[0]
  while (cursor !== undefined && !seen.includes(cursor)) {
    seen.push(cursor)
    cursor = outOf.get(cursor)?.[0]
  }
  const missed = ids.filter((id) => !seen.includes(id))
  if (missed.length > 0) {
    return [
      error(
        at,
        `the edges do not reach ${missed.map((s) => `"${s}"`).join(', ')}; a straight line passes through every child`,
      ),
    ]
  }
  return []
}
