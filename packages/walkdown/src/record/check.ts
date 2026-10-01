import type { FlowGraph } from './flow.ts'
import { flowGraph, hopKey, stageBases, stageHops, stepKey } from './flow.ts'
import { termsOf, wordsOf } from '@tiniestfox/kit/glossary'
import { GLOSSARY_FILE, proseOf, usesOf } from './glossary.ts'
import type { Problem } from './problems.ts'
import { error, warning } from './problems.ts'
import { markdownOf, markdownOfHeader, markdownOfPayload, refsIn } from './refs.ts'
import type { Claim, Flow, Payload, Walkdown } from './schema.ts'
import type { PayloadSources, Segment, Sources, YamlSource } from './source.ts'
import { placeIn, placeOf } from './source.ts'
import type { HunkRef } from './walk.ts'
import {
  everyClaim,
  flowOf,
  hunkRefsOf,
  isLeaf,
  parseHunkRef,
  parseRange,
  sliceProblem,
} from './walk.ts'

/** A loaded record: the tree, where each part was written, and the payload files its flows name. */
export interface Loaded {
  readonly record: Walkdown
  readonly sources: Sources
  readonly payloads: ReadonlyMap<string, Payload>
  readonly payloadSources: PayloadSources
  /** `glossary.yaml` as parsed; null for a record without one. */
  readonly glossarySource: YamlSource | null
}

/*
 * What the schema cannot say: ids are unique, every reference names a claim, and every flow
 * is drawable, with its lenses and payloads on its own steps. Images and payload files are
 * found by the loader, which knows the file each one is relative to. Anything about the
 * commit — whether a hunk id resolves, what is uncovered — needs the repository and lives
 * in `coverage.ts`.
 */
export function structural(loaded: Loaded): Problem[] {
  const { record: root, sources } = loaded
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
    problems.push(...flows(claim, place, loaded))
    problems.push(...references(claim, ids, place))
    for (const { fields, raw } of hunkRefsOf(claim)) {
      const problem = sliceProblem(parseHunkRef(raw))
      if (problem !== null) problems.push(error(place(fields), problem))
    }
    problems.push(...snippets(claim, place))
    problems.push(...sections(claim, place))
  }

  problems.push(...deadRefs(markdownOfHeader(root), ids, (fields) => placeOf(sources, '', fields)))

  // Each payload file once, however many lenses name it: its problems are its own.
  for (const [file, payload] of loaded.payloads) {
    const src = loaded.payloadSources.get(file)
    if (src === undefined) continue
    problems.push(
      ...deadRefs(markdownOfPayload(payload), ids, (fields) => placeIn(file, src, fields)),
    )
  }

  problems.push(...glossary(loaded, ids))

  return problems
}

/**
 * A word may belong to one term, or a mark would not know which card to show, and a term
 * nothing uses is either misspelt or not needed. Both are placed in `glossary.yaml`.
 */
function glossary(loaded: Loaded, ids: ReadonlyMap<string, string>): Problem[] {
  const entries = loaded.record.glossary ?? []
  const src = loaded.glossarySource
  if (src === null || entries.length === 0) return []
  const place = (fields: readonly Segment[]) => placeIn(GLOSSARY_FILE, src, fields)
  const problems: Problem[] = []
  const owner = new Map<string, number>()
  for (const [i, entry] of entries.entries()) {
    for (const [k, word] of wordsOf(entry).entries()) {
      const key = word.toLowerCase().replace(/\s+/g, ' ').trim()
      const other = owner.get(key)
      const at = k === 0 ? [i, 'term'] : [i, 'aliases', k - 1]
      if (other === undefined) owner.set(key, i)
      else if (other !== i) {
        const first = entries[other]?.term ?? ''
        problems.push(error(place(at), `"${word}" is already claimed by the term "${first}"`))
      }
    }
  }
  const terms = termsOf(entries)
  const uses = usesOf(terms, proseOf(loaded.record, Object.fromEntries(loaded.payloads)))
  for (const [i, entry] of entries.entries()) {
    if ((uses[i] ?? []).length > 0) continue
    problems.push(
      warning(
        place([i, 'term']),
        `"${entry.term}" is never used in the record's prose: correct its words or aliases, or take it out`,
      ),
    )
  }
  problems.push(
    ...deadRefs(
      entries.map((e, i) => ({ fields: [i, 'definition'], text: e.definition })),
      ids,
      place,
    ),
  )
  return problems
}

const deadRef = (words: string, id: string): string =>
  `"[${words}](#${id})" names no claim in this record: "${id}" is not a claim's id`

/** References in YAML fields that name no claim, each placed at its field. */
function deadRefs(
  texts: readonly { fields: Segment[]; text: string }[],
  ids: ReadonlyMap<string, string>,
  place: PlaceIn,
): Problem[] {
  return texts.flatMap(({ fields, text }) =>
    refsIn(text)
      .filter((ref) => !ids.has(ref.id))
      .map((ref) => error(place(fields), deadRef(ref.words, ref.id))),
  )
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
          deadRef(ref.words, ref.id),
        ),
      )
    }
  }
  return out
}

/** Whether every line from `from` to `to` is one a reference keeps. */
function keeps(ref: HunkRef, from: number, to: number): boolean {
  if (ref.ranges === null) return true
  for (let n = from; n <= to; n++) {
    if (!ref.ranges.some((r) => n >= r.from && n <= r.to)) return false
  }
  return true
}

/** The claims a claim's flow draws: its claim steps, and the claims its labels open. */
function flowClaims(claim: Claim): Set<string> {
  const flow = flowOf(claim)?.flow
  return new Set(
    (flow?.steps ?? []).flatMap((s) => (typeof s === 'string' ? [s] : (s.claim ?? []))),
  )
}

/**
 * A snippet's annotations: on one hunk id, each over lines its slice keeps, and each naming one
 * of this claim's own supporting claims that nothing else on the page draws. An annotation's claim
 * is drawn beside the code in place of its row, as a flow's steps are.
 */
function snippets(claim: Claim, place: PlaceIn): Problem[] {
  const out: Problem[] = []
  const own = new Set((claim.claims ?? []).map((c) => c.id))
  const inFlow = flowClaims(claim)
  const annotated = new Set<string>()
  for (const [b, block] of (claim.body ?? []).entries()) {
    if (typeof block === 'string' || block.type !== 'snippet' || block.annotations === undefined)
      continue
    const at = (...fields: Segment[]) => place(['body', b, ...fields])
    const only = block.code.length === 1 ? block.code[0] : undefined
    if (only === undefined) {
      out.push(
        error(
          at('code'),
          'a snippet with `annotations` shows one hunk id, so each annotation’s lines are in it',
        ),
      )
    }
    for (const [i, annotation] of block.annotations.entries()) {
      const range = parseRange(String(annotation.lines))
      if (range === null || range.from > range.to) {
        out.push(error(at('annotations', i, 'lines'), `${annotation.lines} runs backwards`))
      } else if (only !== undefined && !keeps(parseHunkRef(only), range.from, range.to)) {
        out.push(
          error(
            at('annotations', i, 'lines'),
            `${annotation.lines} is not all inside the slice "${only}"`,
          ),
        )
      }
      const where = at('annotations', i, 'claim')
      if (!own.has(annotation.claim)) {
        out.push(error(where, `"${annotation.claim}" is not one of this claim's supporting claims`))
      } else if (inFlow.has(annotation.claim)) {
        out.push(error(where, `"${annotation.claim}" is already in this claim's flow`))
      } else if (annotated.has(annotation.claim)) {
        out.push(error(where, `"${annotation.claim}" is already an annotation`))
      }
      annotated.add(annotation.claim)
    }
  }
  return out
}

/**
 * A section heads the rows listed after it, up to the next section, so one with no row
 * among them would be a heading over nothing: a flow's steps and a snippet's annotations
 * are drawn in the body, not as rows. Placed at the marker in the header, whose place
 * counts the markers before it as well as the claims.
 */
function sections(claim: Claim, place: PlaceIn): Problem[] {
  const drawn = new Set([...flowClaims(claim), ...annotatedClaims(claim)])
  const claims = claim.claims ?? []
  const marks = claim.sections ?? []
  return marks.flatMap((mark, k) => {
    const under = claims.slice(mark.at, marks[k + 1]?.at ?? claims.length)
    if (under.some((c) => !drawn.has(c.id))) return []
    const why =
      under.length === 0
        ? 'no claim is listed under it'
        : 'the claims under it are drawn in the body, as flow steps or annotations, not as rows'
    return [error(place(['claims', mark.at + k]), `section "${mark.heading}" heads no row: ${why}`)]
  })
}

/** The claims a claim's snippets annotate, drawn beside the code rather than as rows. */
function annotatedClaims(claim: Claim): string[] {
  return (claim.body ?? []).flatMap((block) =>
    typeof block === 'string' || block.type !== 'snippet'
      ? []
      : (block.annotations ?? []).map((n) => n.claim),
  )
}

/**
 * Code for the flow's own steps, with key lines the station can draw from it: each in a
 * hunk the step's lines name, and inside their slice.
 */
function codeProblems(flow: Flow, steps: ReadonlySet<string>, at: PlaceIn): Problem[] {
  const out: Problem[] = []
  for (const [step, code] of Object.entries(flow.code ?? {})) {
    if (!steps.has(step)) {
      out.push(error(at(['code', step]), `"${step}" is not a step of this flow`))
      continue
    }
    const lines = code.lines.map(parseHunkRef)
    for (const [i, raw] of (code.key ?? []).entries()) {
      const key = parseHunkRef(raw)
      const same = lines.filter((l) => l.id === key.id)
      const kept = (key.ranges ?? [{ from: 1, to: Number.MAX_SAFE_INTEGER }]).every((r) =>
        same.some((l) => (key.ranges === null ? l.ranges === null : keeps(l, r.from, r.to))),
      )
      if (same.length === 0) {
        out.push(
          error(at(['code', step, 'key', i]), `${key.id} is not a hunk this step's \`lines\` name`),
        )
      } else if (!kept) {
        out.push(
          error(at(['code', step, 'key', i]), `"${raw}" is not all inside this step's \`lines\``),
        )
      }
    }
  }
  return out
}

/** At most one flow per claim, and each one a graph the page can draw. */
function flows(claim: Claim, place: PlaceIn, loaded: Loaded): Problem[] {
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
    out.push(...flowProblems(claim, block, (fields) => place(['body', i, ...fields]), loaded))
    const crowded = crowding(block)
    if (crowded !== null) out.push(warning(place(['body', i]), crowded))
  }
  return out
}

/** How many complications a flow may carry before `check` says it is crowded: two, as the warning says. */
const MOST_COMPLICATIONS = 2

/**
 * What a flow carries beyond steps and hops, each named once however often it appears.
 * A fork is a step with two or more forward hops out, a fan's start included: a loop hop
 * is not a way forward, so counting every hop out would call each loop a fork too.
 */
function complications(flow: Flow): string[] {
  const graph = flowGraph(flow)
  const forward = graph.hops.filter((h) => !h.back)
  const fork = graph.order.some((id) => forward.filter((h) => h.from === id).length >= 2)
  const payload =
    flow.payload !== undefined || (flow.lenses ?? []).some((l) => l.payload !== undefined)
  const found: [boolean, string][] = [
    [fork, 'forks'],
    [graph.hops.some((h) => h.back), 'a loop'],
    [(flow.spans ?? []).length > 0, 'spans'],
    [(flow.lenses ?? []).length > 0, 'lenses'],
    [payload, 'a payload'],
    [Object.keys(flow.code ?? {}).length > 0, 'step code'],
  ]
  return found.filter(([has]) => has).map(([, name]) => name)
}

/*
 * A flow carrying many complications at once is hard to read, however right each one is.
 * A warning rather than an error: a flow that genuinely needs a third still builds.
 */
function crowding(flow: Flow): string | null {
  const found = complications(flow)
  if (found.length <= MOST_COMPLICATIONS) return null
  const list = `${found.slice(0, -1).join(', ')} and ${found.at(-1) ?? ''}`
  return `this flow carries ${list}, and a flow reads best with two of those at most: move the rest to a supporting claim's flow, a step's own page or an annotated snippet`
}

function flowProblems(claim: Claim, flow: Flow, at: PlaceIn, loaded: Loaded): Problem[] {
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
  out.push(...lensProblems(flow, steps, at))
  out.push(...codeProblems(flow, steps, at))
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
  return [...out, ...spanProblems(flow, graph, at), ...payloadProblems(flow, graph, loaded)]
}

/**
 * Lenses over the flow's own steps, each named once. A flow with lenses has no payload of
 * its own: the whole flow is a lens only when none is written, and a payload follows the
 * lens it belongs to.
 */
function lensProblems(flow: Flow, steps: ReadonlySet<string>, at: PlaceIn): Problem[] {
  const out: Problem[] = []
  const graph = flowGraph(flow)
  const flowHops = graph.hops
  const start = flow.steps[0]
  if (flow.lenses !== undefined && flow.payload !== undefined) {
    out.push(
      error(
        at(['payload']),
        'a flow with `lenses` has no payload of its own: give it to a lens, as that lens’s `payload`',
      ),
    )
  }
  const names = new Set<string>()
  for (const [i, lens] of (flow.lenses ?? []).entries()) {
    // A fan's start is lit under every lens: it is where the value comes from.
    const lit = (id: string) =>
      lens.steps.includes(id) ||
      (graph.shape === 'fan' && start !== undefined && id === stepKey(start))
    if (names.has(lens.name)) {
      out.push(error(at(['lenses', i, 'name']), `"${lens.name}" is already a lens of this flow`))
    }
    names.add(lens.name)
    const held = new Set<string>()
    for (const [j, id] of lens.steps.entries()) {
      if (!steps.has(id)) {
        out.push(error(at(['lenses', i, 'steps', j]), `"${id}" is not a step of this flow`))
      } else if (held.has(id)) {
        out.push(error(at(['lenses', i, 'steps', j]), `"${id}" is already in this lens`))
      }
      held.add(id)
    }
    out.push(
      ...lensHopProblems(lens.hops ?? [], flowHops, lit, (j) => at(['lenses', i, 'hops', j])),
    )
  }
  return out
}

/**
 * The hops a lens lists: each one of the flow's, once, between two of its steps. A lit hop
 * into a faded step would lead the eye out of the lens.
 */
function lensHopProblems(
  hops: readonly { from: string; to: string }[],
  flowHops: readonly { from: string; to: string }[],
  lit: (id: string) => boolean,
  at: (j: number) => ReturnType<PlaceIn>,
): Problem[] {
  const listed = new Set<string>()
  return hops.flatMap((hop, j) => {
    const name = `"${hop.from}" → "${hop.to}"`
    const key = hopKey(hop.from, hop.to)
    const twice = listed.has(key)
    listed.add(key)
    const off = [hop.from, hop.to].find((id) => !lit(id))
    const why = !flowHops.some((h) => h.from === hop.from && h.to === hop.to)
      ? `${name} is not a hop of this flow`
      : twice
        ? `${name} is already in this lens`
        : off === undefined
          ? null
          : `"${off}" is not one of this lens's steps`
    return why === null ? [] : [error(at(j), why)]
  })
}

/**
 * Each payload's stages on its lens, in an order the flow can carry it: every stage's step
 * is lit, and a hop from an earlier stage's step reaches it. Problems are placed in the
 * payload file, at the stage.
 */
function payloadProblems(flow: Flow, graph: FlowGraph, loaded: Loaded): Problem[] {
  const out: Problem[] = []
  const all = flow.steps.map(stepKey)
  const start = all[0]
  const lenses =
    flow.lenses ??
    (flow.payload === undefined
      ? []
      : [{ name: null, steps: all, hops: undefined, payload: flow.payload }])
  for (const lens of lenses) {
    const file = lens.payload
    const payload = file === undefined ? undefined : loaded.payloads.get(file)
    const src = file === undefined ? undefined : loaded.payloadSources.get(file)
    if (file === undefined || payload === undefined || src === undefined) continue
    // A fan's start is lit under every lens: it is where the value comes from.
    const lit = new Set([
      ...lens.steps,
      ...(graph.shape === 'fan' && start !== undefined ? [start] : []),
    ])
    const ids = payload.stages.map((st) => st.step)
    const bases = stageBases(ids, graph, start)
    const arrivals = stageHops(ids, graph, start)
    const carries = `the lens "${lens.name ?? ''}", which carries this payload`
    const why = (id: string, k: number): string | null => {
      if (!all.includes(id)) return `"${id}" is not a step of the flow that names this payload`
      if (!lit.has(id)) return `"${id}" is not in ${carries}`
      if (bases[k] === null) {
        return `no hop from an earlier stage’s step reaches "${id}": a payload goes only where the flow’s hops take it`
      }
      // The stage is read as reached by the hop it came by, which a lens naming its hops
      // has to light: a stage the map shows no way into reads as a jump.
      const hop = arrivals[k]
      if (hop == null || lens.hops === undefined) return null
      const listed = lens.hops.some((h) => h.from === hop.from && h.to === hop.to)
      return listed ? null : `"${hop.from}" → "${id}" is not a hop of ${carries}`
    }
    for (const [k, id] of ids.entries()) {
      const problem = why(id, k)
      if (problem !== null) out.push(error(placeIn(file, src, ['stages', k, 'step']), problem))
    }
  }
  return out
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
