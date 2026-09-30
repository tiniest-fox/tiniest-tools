import type { FlowGraph } from './flow.ts'
import { flowGraph, hopKey, stageBases, stageHops, stepKey } from './flow.ts'
import { GLOSSARY_FILE, proseOf, termsOf, usesOf, wordsOf } from './glossary.ts'
import type { Problem } from './problems.ts'
import { error, warning } from './problems.ts'
import { markdownOf, markdownOfHeader, markdownOfPayload, markdownOfTable, refsIn } from './refs.ts'
import type { Claim, Flow, FlowStep, Payload, Walkdown, WalkTable, Walkthrough } from './schema.ts'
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
  walkthroughOf,
} from './walk.ts'
import { cellsAt, exampleKey, walkGraph } from './walkthrough.ts'

/** A loaded record: the tree, where each part was written, and the payload files its flows name. */
export interface Loaded {
  readonly record: Walkdown
  readonly sources: Sources
  readonly payloads: ReadonlyMap<string, Payload>
  readonly payloadSources: PayloadSources
  readonly tables: ReadonlyMap<string, WalkTable>
  readonly tableSources: PayloadSources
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
    const place = (fields: readonly Segment[]) => placeIn(file, src, fields)
    problems.push(...deadRefs(markdownOfPayload(payload), ids, place))
    problems.push(...stageTables(payload, place))
  }

  for (const [file, table] of loaded.tables) {
    const src = loaded.tableSources.get(file)
    if (src === undefined) continue
    const place = (fields: readonly Segment[]) => placeIn(file, src, fields)
    problems.push(...deadRefs(markdownOfTable(table), ids, place), ...tableProblems(table, place))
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

/**
 * The claims a claim's flow or walkthrough draws: its claim steps, and the claims its labels
 * open.
 */
function flowClaims(claim: Claim): Set<string> {
  const steps = [...(flowOf(claim)?.flow.steps ?? []), ...(walkthroughOf(claim)?.walk.steps ?? [])]
  return new Set(steps.flatMap((s) => (typeof s === 'string' ? [s] : (s.claim ?? []))))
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
    if (code.lines === undefined) {
      if (code.key === undefined) {
        out.push(error(at(['code', step]), 'step code names its `lines`, its `key` lines or both'))
      }
      // Key lines alone are the step's whole code, so there is no slice for them to be inside.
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

/**
 * At most one flow or walkthrough per claim, and each one a graph the page can draw. Both
 * take the claim's supporting claims as steps, and the claim's reading order comes from one.
 */
function flows(claim: Claim, place: PlaceIn, loaded: Loaded): Problem[] {
  const out: Problem[] = []
  let first: { at: number; type: string } | null = null
  for (const [i, block] of (claim.body ?? []).entries()) {
    if (typeof block === 'string' || (block.type !== 'flow' && block.type !== 'walkthrough'))
      continue
    if (first !== null) {
      const line = place(['body', first.at])?.line
      out.push(
        error(
          place(['body', i]),
          `a claim has at most one flow or walkthrough, and the ${first.type} at line ${line} is this one's`,
        ),
      )
      continue
    }
    first = { at: i, type: block.type }
    const at = (fields: readonly Segment[]) => place(['body', i, ...fields])
    if (block.type === 'walkthrough') {
      out.push(...walkthroughProblems(claim, block, at, loaded))
      continue
    }
    const problems = flowProblems(claim, block, at, loaded)
    out.push(...problems)
    const crowded = crowding(block)
    if (crowded !== null) out.push(warning(place(['body', i]), crowded))
    const decision = problems.length === 0 ? decisionShape(block, loaded) : null
    if (decision !== null) out.push(warning(place(['body', i]), decision))
  }
  return out
}

/** A comparison in a hop's label: what makes a fork read as a question with a threshold. */
const COMPARISON = /[≥≤<>=]/

/**
 * Whether a flow reads as a decision: two forks on comparisons, one leading to the other,
 * with no step between them that transforms anything — no step code, and no payload stage
 * whose data differs from the payload it received. A flow like that is a walkthrough drawn
 * as a map. A fork on a size with work between is a pipeline, and is not warned about.
 */
function decisionShape(flow: Flow, loaded: Loaded): string | null {
  const graph = flowGraph(flow)
  const forward = graph.hops.filter((h) => !h.back)
  const outs = (id: string) => forward.filter((h) => h.from === id)
  const forks = graph.order.filter(
    (id) => outs(id).length >= 2 && outs(id).some((h) => COMPARISON.test(h.label ?? '')),
  )
  const reach = (from: string): Set<string> => {
    const seen = new Set<string>()
    const go = (id: string): void => {
      for (const h of outs(id)) {
        if (seen.has(h.to)) continue
        seen.add(h.to)
        go(h.to)
      }
    }
    go(from)
    return seen
  }
  const works = transforming(flow, graph, loaded)
  for (const a of forks) {
    const after = reach(a)
    for (const b of forks) {
      if (a === b || !after.has(b)) continue
      // The steps on a way from `a` to `b`: reached from `a`, and reaching `b`.
      const between = [...after].filter((id) => id !== b && reach(id).has(b))
      if (between.some((id) => works.has(id))) continue
      return `this flow reads as a decision: "${a}" and "${b}" fork on comparisons with nothing transformed between them. A decision reads best as a walkthrough (\`\`\`\` \`\`\`yaml walkthrough \`\`\`\`), which the reader answers one question at a time`
    }
  }
  return null
}

/** Whether a stage wrote `now`, and it is not what the step received. */
const differs = (now: unknown, was: unknown): boolean =>
  now !== undefined && JSON.stringify(now) !== JSON.stringify(was)

/** The steps that transform something: those with code, or a payload stage that changes it. */
function transforming(flow: Flow, graph: FlowGraph, loaded: Loaded): Set<string> {
  const out = new Set(Object.keys(flow.code ?? {}))
  const start = graph.order[0]
  const files = [flow.payload, ...(flow.lenses ?? []).map((l) => l.payload)]
  for (const file of files) {
    const payload = file === undefined ? undefined : loaded.payloads.get(file)
    if (payload === undefined) continue
    const ids = payload.stages.map((st) => st.step)
    const bases = stageBases(ids, graph, start)
    /*
     * `data` and tables are two chains, as the view model keeps them: a stage's `data` is
     * against the last `data` on its way, and its table against the last table. Comparing
     * `data` with a table before it would call every such step a change.
     */
    const data: unknown[] = []
    const tables: unknown[] = []
    for (const [k, stage] of payload.stages.entries()) {
      const base = bases[k] ?? 'in'
      const before = base === 'in' ? payload.input?.data : data[base]
      const table = base === 'in' ? undefined : tables[base]
      data.push(stage.data === undefined ? before : stage.data)
      tables.push(stage.table ?? table)
      if (differs(stage.data, before) || differs(stage.table, table)) out.add(stage.step)
    }
  }
  return out
}

/** How many complications a flow may carry before `check` says it is crowded: two, as the warning says. */
const MOST_COMPLICATIONS = 2

/**
 * What a flow carries beyond steps and hops, each named once however often it appears.
 * A fork is a step with two or more forward hops out, a fan's start included: a loop hop
 * is not a way forward, so counting every hop out would call each loop a fork too.
 *
 * Lenses that each carry a payload are one complication with it, a worked example per
 * case: the reader picks a case and reads its data, one thing to learn. Counting them as
 * two would warn on a decision with one example per outcome, the shape a decision is
 * meant to take. A lens with no payload is there for its own sake, and both count.
 */
function complications(flow: Flow): string[] {
  const graph = flowGraph(flow)
  const forward = graph.hops.filter((h) => !h.back)
  const fork = graph.order.some((id) => forward.filter((h) => h.from === id).length >= 2)
  const lenses = flow.lenses ?? []
  const payload = flow.payload !== undefined || lenses.some((l) => l.payload !== undefined)
  const examples = lenses.length > 0 && lenses.every((l) => l.payload !== undefined)
  const found: [boolean, string][] = [
    [fork, 'forks'],
    [graph.hops.some((h) => h.back), 'a loop'],
    [(flow.spans ?? []).length > 0, 'spans'],
    [examples, 'a payload per lens'],
    [lenses.length > 0 && !examples, 'lenses'],
    [payload && !examples, 'a payload'],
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

/**
 * A flow's or a walkthrough's steps: each a supporting claim of this one, or a label, once;
 * and a label's claim one that has a page, named nowhere else in the figure.
 */
function stepProblems(
  claim: Claim,
  written: readonly FlowStep[],
  at: PlaceIn,
): { problems: Problem[]; steps: Set<string> } {
  const own = new Map((claim.claims ?? []).map((c) => [c.id, c]))
  const out: Problem[] = []
  const steps = new Set<string>()
  // A label's claim is in the figure too, so no claim is named twice between them.
  const named = new Set(written.filter((s) => typeof s === 'string'))
  for (const [i, step] of written.entries()) {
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
  return { problems: out, steps }
}

/** Hops between the figure's own steps, none to itself and none written twice. */
function hopProblems(
  hops: readonly { from: string; to: string }[],
  steps: ReadonlySet<string>,
  at: PlaceIn,
): Problem[] {
  const out: Problem[] = []
  const written = new Set<string>()
  for (const [i, hop] of hops.entries()) {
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
  return out
}

function flowProblems(claim: Claim, flow: Flow, at: PlaceIn, loaded: Loaded): Problem[] {
  const { problems: out, steps } = stepProblems(claim, flow.steps, at)
  out.push(...hopProblems(flow.hops ?? [], steps, at))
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
 * Stage tables the page can draw: a stage is `data` or a table, not both, since the column
 * draws one payload per stage; and each table a grid, a cell per column, whose rows and
 * columns a changed cell can be found by in the table the step received.
 */
function stageTables(payload: Payload, place: PlaceIn): Problem[] {
  const out: Problem[] = []
  for (const [k, stage] of payload.stages.entries()) {
    const table = stage.table
    if (table === undefined) continue
    if (stage.data !== undefined) {
      out.push(error(place(['stages', k, 'table']), 'a stage has `data` or a `table`, not both'))
    }
    const heads = new Set<string>()
    for (const [j, c] of table.columns.entries()) {
      if (heads.has(c)) {
        out.push(
          error(place(['stages', k, 'table', 'columns', j]), `column "${c}" is written twice`),
        )
      }
      heads.add(c)
    }
    const names = new Set<string>()
    for (const [i, row] of table.rows.entries()) {
      const at = place(['stages', k, 'table', 'rows', i])
      if (row.length !== table.columns.length) {
        out.push(
          error(
            at,
            `this row has ${row.length} cells, and the table has ${table.columns.length} columns`,
          ),
        )
      }
      const name = String(row[0] ?? '')
      if (names.has(name)) out.push(error(at, `row "${name}" is written twice`))
      names.add(name)
    }
  }
  return out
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

/** The most options a walkthrough step draws: the cards the round drew sit three across. */
const MOST_OPTIONS = 3

/**
 * A walkthrough the page can walk: its steps and options as a flow's are checked, every step
 * reached from the start, no option leading back, at most three options a step and a label on
 * each option of a step with several, key lines on its own steps, and every address its
 * options narrow a cell or a field of its table. There is no complication count: a
 * walkthrough's parts are fixed.
 */
function walkthroughProblems(
  claim: Claim,
  walk: Walkthrough,
  at: PlaceIn,
  loaded: Loaded,
): Problem[] {
  const { problems: out, steps } = stepProblems(claim, walk.steps, at)
  out.push(...hopProblems(walk.hops, steps, at))
  const outs = (id: string) => walk.hops.filter((h) => h.from === id)
  for (const [i, hop] of walk.hops.entries()) {
    const siblings = outs(hop.from)
    if (siblings.length > 1 && hop.label === undefined) {
      out.push(
        error(
          at(['hops', i]),
          `"${hop.from}" has ${siblings.length} options, so this one needs a \`label\` to name its card`,
        ),
      )
    }
    if (siblings.length > MOST_OPTIONS && siblings[MOST_OPTIONS] === hop) {
      out.push(
        error(
          at(['hops', i]),
          `"${hop.from}" has ${siblings.length} options, and a walkthrough step draws ${MOST_OPTIONS} at most: split the question in two`,
        ),
      )
    }
  }
  for (const step of Object.keys(walk.code ?? {})) {
    // Each key line's slice is checked with every other hunk id (`hunkRefsOf`).
    if (!steps.has(step))
      out.push(error(at(['code', step]), `"${step}" is not a step of this walkthrough`))
  }
  const file = walk.table
  const table = file === undefined ? undefined : loaded.tables.get(file)
  const src = file === undefined ? undefined : loaded.tableSources.get(file)
  for (const [i, hop] of walk.hops.entries()) {
    for (const address of Object.keys(hop.narrows ?? {})) {
      const where = at(['hops', i, 'narrows', address])
      if (file === undefined) {
        out.push(error(where, 'a walkthrough with no `table` has no cell to narrow'))
        continue
      }
      const found = table === undefined ? null : cellsAt(table, address)
      if (found !== null && !found.ok) out.push(error(where, found.why))
    }
  }
  if (out.length > 0) return out
  const graph = walkGraph(walk)
  const start = walk.steps[0]
  if (graph.unreachable.length > 0) {
    out.push(
      error(
        at(['hops']),
        `no option from the start, "${start === undefined ? '' : stepKey(start)}", reaches ${graph.unreachable.map((id) => `"${id}"`).join(', ')}`,
      ),
    )
  }
  for (const [i, hop] of walk.hops.entries()) {
    if (graph.hops.some((h) => h.back && h.from === hop.from && h.to === hop.to)) {
      out.push(
        error(
          at(['hops', i]),
          `"${hop.from}" → "${hop.to}" goes back to a step on the way to "${hop.from}": a walkthrough never goes back, so draw a loop as a flow`,
        ),
      )
    }
  }
  if (table === undefined || file === undefined || src === undefined) return out
  // The table's own steps and outcomes, placed in its file.
  const inTable = (fields: readonly Segment[]) => placeIn(file, src, fields)
  const ends = new Set([...steps].filter((id) => outs(id).length === 0))
  for (const [step, marks] of Object.entries(table.steps ?? {})) {
    if (!steps.has(step)) {
      out.push(
        error(
          inTable(['steps', step]),
          `"${step}" is not a step of the walkthrough that names this table`,
        ),
      )
      continue
    }
    const marked = (['reads', 'writes'] as const).flatMap((side) =>
      (marks[side] ?? []).map((address, k) => ({ side, k, found: cellsAt(table, address) })),
    )
    for (const { side, k, found } of marked) {
      if (!found.ok) out.push(error(inTable(['steps', step, side, k]), found.why))
    }
  }
  for (const key of Object.keys(table.examples ?? {})) {
    const { from, outcome } = exampleKey(key)
    const why = !ends.has(outcome)
      ? `"${outcome}" is not an outcome of the walkthrough that names this table: an example belongs to a step with no option out`
      : from !== null && !outs(from).some((h) => h.to === outcome)
        ? `"${from}" has no option to "${outcome}"`
        : null
    if (why !== null) out.push(error(inTable(['examples', key]), why))
  }
  return out
}

/**
 * A table whose names each mean one thing: an address may be a bare name, so no two rows,
 * columns or fields share one, and a column's name holds no `.`, which joins a row to it.
 */
function tableProblems(table: WalkTable, place: PlaceIn): Problem[] {
  const out: Problem[] = []
  const seen = new Map<string, string>()
  const name = (what: string, n: string, fields: readonly Segment[]) => {
    const other = seen.get(n)
    if (other !== undefined)
      out.push(error(place(fields), `"${n}" is already the name of a ${other}`))
    else seen.set(n, what)
  }
  for (const [i, c] of table.columns.entries()) {
    if (c.name.includes('.')) {
      out.push(
        error(
          place(['columns', i, 'name']),
          `"${c.name}" has a \`.\`, which joins a row to a column in an address`,
        ),
      )
    }
    name('column', c.name, ['columns', i, 'name'])
  }
  for (const [i, r] of table.rows.entries()) {
    name('row', r.name, ['rows', i, 'name'])
    for (const [j, c] of (r.cells ?? []).entries()) {
      if (!table.columns.some((col) => col.name === c)) {
        out.push(error(place(['rows', i, 'cells', j]), `"${c}" is not a column of this table`))
      }
    }
  }
  for (const key of ['input', 'fields'] as const) {
    for (const [i, f] of (table[key] ?? []).entries()) name('field', f.name, [key, i, 'name'])
  }
  return out
}
