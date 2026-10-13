import type { Place, Problem } from './problems.ts'
import { error } from './problems.ts'
import type { Claim, Guide, Walkdown } from './schema.ts'
import type { Segment } from './source.ts'
import {
  annotationSets,
  atlasClaims,
  flowOf,
  guideOf,
  parseHunkRef,
  walkthroughOf,
} from './walk.ts'

/*
 * What `check` holds a guide to without the repository. A guide is the top page's last
 * figure and there is one of it; its concepts are the central claim's own supporting claims,
 * each a heading rather than a claim with a page; and a file is listed once, with its lines
 * in its own order. What needs the diff, whether a file is one the change touches and which
 * changed files no concept lists, is in `coverage.ts`.
 */

/** Places a problem in the claim at `path` (`everyClaim`'s), `''` being the central claim. */
type PlaceAt = (path: string, fields: readonly Segment[]) => Place | null

/**
 * A guide anywhere but on the central claim, a second one, or one with anything after it:
 * the guide is drawn at the foot of the top page whatever the body holds, so a body that
 * reads on past it would be drawn out of the order written.
 */
export function guideProblems(
  claim: Claim,
  path: string,
  root: Walkdown,
  place: PlaceAt,
): Problem[] {
  const body = claim.body ?? []
  const at = body.flatMap((b, i) => (typeof b !== 'string' && b.type === 'guide' ? [i] : []))
  const first = at[0]
  if (first === undefined) return []
  if (claim !== root) {
    return at.map((i) =>
      error(
        place(path, ['body', i]),
        'only the central claim has a guide: it is drawn on the top page, under its flow',
      ),
    )
  }
  const out: Problem[] = at
    .slice(1)
    .map((i) =>
      error(
        place('', ['body', i]),
        `a record has one guide, and the one at line ${place('', ['body', first])?.line} is it`,
      ),
    )
  if (at.length === 1 && first !== body.length - 1) {
    out.push(
      error(
        place('', ['body', first]),
        'the guide is drawn last, under everything else in the body: move its fence to the end',
      ),
    )
  }
  // A section heads rows, and a guide draws the claims outside its concepts as one block.
  for (const [k, mark] of (root.sections ?? []).entries()) {
    out.push(
      error(
        place('', ['claims', mark.at + k]),
        `section "${mark.heading}" heads no row: with a guide, the concepts are the top page's sections`,
      ),
    )
  }
  const guide = guideOf(root)?.guide
  if (guide === undefined) return out
  const on = (...fields: Segment[]): Place | null => place('', ['body', first, ...fields])
  return [...out, ...conceptProblems(root, guide, on, place), ...fileProblems(root, guide, on)]
}

/**
 * Each concept one of the central claim's supporting claims, once, that no other figure
 * draws as a row of its own; and a heading only: no body, code or kind, since it has no page
 * to draw them on and no row among the ideas.
 */
function conceptProblems(
  root: Walkdown,
  guide: Guide,
  on: (...fields: Segment[]) => Place | null,
  place: PlaceAt,
): Problem[] {
  const out: Problem[] = []
  const own = new Map(root.claims.map((c, i) => [c.id, { claim: c, path: `claims[${i}].` }]))
  const annotated = new Set(annotationSets(root).flatMap((s) => s.annotations.map((n) => n.claim)))
  const entries = new Set(atlasClaims(root))
  const steps = [...(flowOf(root)?.flow.steps ?? []), ...(walkthroughOf(root)?.walk.steps ?? [])]
  const labelled = new Set(steps.flatMap((s) => (typeof s === 'string' ? [] : (s.claim ?? []))))
  const seen = new Set<string>()
  for (const [c, concept] of guide.concepts.entries()) {
    const id = concept.claim
    const where = on('concepts', c, 'claim')
    const found = own.get(id)
    if (found === undefined) {
      out.push(error(where, `"${id}" is not one of this claim's supporting claims`))
    } else if (seen.has(id)) {
      out.push(error(where, `"${id}" is already a concept`))
    } else if (annotated.has(id)) {
      out.push(error(where, `"${id}" is already an annotation`))
    } else if (entries.has(id)) {
      out.push(error(where, `"${id}" is already an entry of an atlas`))
    } else if (labelled.has(id)) {
      out.push(
        error(where, `"${id}" is the claim a label step opens, and a concept has no page to open`),
      )
    } else {
      out.push(...headingOnly(found.claim, found.path, place))
    }
    seen.add(id)
  }
  return out
}

function headingOnly(concept: Claim, path: string, place: PlaceAt): Problem[] {
  const out: Problem[] = []
  if ((concept.body ?? []).length > 0) {
    out.push(
      error(
        place(path, ['body', 0]),
        `"${concept.id}" is a concept of the guide, which has no page to draw a body on: say it in its \`line\`, or in a claim under it`,
      ),
    )
  }
  if ((concept.code ?? []).length > 0) {
    out.push(
      error(
        place(path, ['code']),
        `"${concept.id}" is a concept of the guide, whose files the guide lists: leave \`code\` out`,
      ),
    )
  }
  if (concept.kind !== undefined) {
    out.push(
      error(
        place(path, ['kind']),
        `"${concept.id}" is a concept of the guide, a heading and not a ${concept.kind}: give the kind to a claim under it`,
      ),
    )
  }
  return out
}

/**
 * A file in one concept only, once, and its lines its own: hunk ids of it in a record with a
 * `base`, source references to it in a snapshot, in the file's order with a line left out
 * between each two, since `⋯` between them has to stand for something.
 */
function fileProblems(
  root: Walkdown,
  guide: Guide,
  on: (...fields: Segment[]) => Place | null,
): Problem[] {
  const out: Problem[] = []
  const diff = root.base !== undefined
  const listed = new Map<string, string>()
  for (const [c, concept] of guide.concepts.entries()) {
    for (const [f, file] of concept.files.entries()) {
      const other = listed.get(file.path)
      if (other !== undefined) {
        const under = other === concept.claim ? 'in this concept' : `under "${other}"`
        out.push(
          error(
            on('concepts', c, 'files', f, 'path'),
            `${file.path} is already listed ${under}: a file belongs to one concept, once`,
          ),
        )
      }
      listed.set(file.path, concept.claim)
      out.push(...lineProblems(file, diff, (i) => on('concepts', c, 'files', f, 'lines', i)))
    }
  }
  return out
}

/** One file's chosen lines: its own, of the record's kind, and in the file's order. */
function lineProblems(
  file: Guide['concepts'][number]['files'][number],
  diff: boolean,
  at: (i: number) => Place | null,
): Problem[] {
  const out: Problem[] = []
  let before: { index: number; last: number; raw: string } | null = null
  for (const [i, raw] of (file.lines ?? []).entries()) {
    const ref = parseHunkRef(raw)
    const first = ref.ranges?.[0]?.from ?? 1
    const why =
      ref.file !== file.path
        ? `"${raw}" is not in ${file.path}: a file's lines are its own`
        : diff && ref.source
          ? `"${raw}" is a source reference: in a record with a \`base\`, a guide's lines are hunk ids of the file, \`${file.path}#1:4-12\``
          : !diff && !ref.source
            ? `"${raw}" is a hunk id, and a snapshot has no diff: write a source reference, \`${file.path}:20-41\``
            : before !== null &&
                (ref.index < before.index ||
                  (ref.index === before.index && first <= before.last + 1))
              ? `"${raw}" does not come after "${before.raw}" with a line left out between: write a file's lines in its order, and lines that touch as one reference`
              : null
    if (why !== null) out.push(error(at(i), why))
    // A reference refused for what it names says nothing about the order of the rest.
    if (ref.file === file.path && diff !== ref.source) {
      before = { index: ref.index, last: ref.ranges?.at(-1)?.to ?? Infinity, raw }
    }
  }
  return out
}
