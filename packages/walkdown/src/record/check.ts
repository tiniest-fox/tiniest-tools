import { languageAliasNames, languageNames } from '@shikijs/langs'
import type { DataTable } from './csv.ts'
import { isNumeric } from './csv.ts'
import type { FlowGraph, FlowHop } from '@tiniestfox/kit/flow/graph'
import { hopKey } from '@tiniestfox/kit/flow/graph'
import { flowGraph, stageBases, stageHops, stepKey } from './flow.ts'
import { termsOf, wordsOf } from '@tiniestfox/kit/glossary'
import { GLOSSARY_FILE, proseOf, usesOf } from './glossary.ts'
import { guideProblems } from './guide.ts'
import type { Problem } from './problems.ts'
import { error, warning } from './problems.ts'
import { markdownOf, markdownOfHeader, markdownOfPayload, markdownOfTable, refsIn } from './refs.ts'
import type {
  Claim,
  Figure,
  Flow,
  FlowStep,
  Payload,
  Walkdown,
  WalkTable,
  Walkthrough,
} from './schema.ts'
import type { PayloadSources, Segment, Sources, YamlSource } from './source.ts'
import { placeIn, placeOf } from './source.ts'
import type { HunkRef } from './walk.ts'
import {
  annotationSets,
  atlasClaims,
  everyClaim,
  flowOf,
  guideOf,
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
  /** Each data file a table names, by its path relative to the record folder. */
  readonly data: ReadonlyMap<string, DataTable>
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
    problems.push(...annotations(claim, place))
    problems.push(...textForms(claim, place, at === ''))
    problems.push(...dataTables(claim, place, loaded.data))
    problems.push(...compares(claim, place))
    problems.push(...atlases(claim, place))
    problems.push(
      ...guideProblems(claim, at, root, (path, fields) => placeOf(sources, path, fields)),
    )
    // With a guide the concepts are the top page's sections, and the guide's checks say so.
    if (guideOf(claim) === null) problems.push(...sections(claim, place))
  }

  problems.push(...deadRefs(markdownOfHeader(root), ids, (fields) => placeOf(sources, '', fields)))
  problems.push(...anchor(root, (fields) => placeOf(sources, '', fields)))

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
 * A record with a `base` is a diff, and says what it changed before and after; one without
 * is a snapshot of the code at `head`, which changed nothing, so it has no before, after or
 * kind of change. The schema takes each field alone, so the pairing is said here.
 */
function anchor(root: Walkdown, place: PlaceIn): Problem[] {
  if (root.base === undefined) {
    return (['before', 'after', 'change'] as const).flatMap((field) =>
      root[field] === undefined
        ? []
        : [
            error(
              place([field]),
              'only a record with a `base` has one: a snapshot describes code, not a change',
            ),
          ],
    )
  }
  const out = (['before', 'after'] as const).flatMap((field) =>
    root[field] === undefined
      ? [error(place([]), `a record with a \`base\` says what was so \`${field}\` the change`)]
      : [],
  )
  if (root.base === root.head) {
    out.push(
      error(
        place(['base']),
        'the same commit as `head`, so the diff is empty: leave it out for a snapshot',
      ),
    )
  }
  return out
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
 * A snippet's annotations are on one hunk id, each over lines its slice keeps. Whose claims
 * they name is checked with every other figure's annotations (`annotations`).
 */
function snippets(claim: Claim, place: PlaceIn): Problem[] {
  const out: Problem[] = []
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
      continue
    }
    for (const [i, annotation] of block.annotations.entries()) {
      const range = parseRange(String(annotation.lines))
      if (
        range !== null &&
        range.from <= range.to &&
        !keeps(parseHunkRef(only), range.from, range.to)
      ) {
        out.push(
          error(
            at('annotations', i, 'lines'),
            `${annotation.lines} is not all inside the slice "${only}"`,
          ),
        )
      }
    }
  }
  return out
}

/**
 * Every figure's annotations: each over lines its text draws, and each naming one of this
 * claim's own supporting claims that nothing else on the page draws. An annotation's claim is
 * drawn beside the lines in place of its row, as a flow's steps are, so one claim is drawn
 * beside one range, once. A snippet's lines are its hunk's, read with the repository
 * (`coverage.ts`).
 */
function annotations(claim: Claim, place: PlaceIn): Problem[] {
  const out: Problem[] = []
  const own = new Set((claim.claims ?? []).map((c) => c.id))
  const inFlow = flowClaims(claim)
  const entries = new Set(atlasClaims(claim))
  const annotated = new Set<string>()
  for (const set of annotationSets(claim)) {
    for (const [i, annotation] of set.annotations.entries()) {
      const at = (field: string) => place([...set.fields, i, field])
      const range = parseRange(String(annotation.lines))
      if (range === null || range.from > range.to) {
        out.push(error(at('lines'), `${annotation.lines} runs backwards`))
      } else if (set.lines !== null && range.to > set.lines) {
        out.push(
          error(
            at('lines'),
            `the text draws ${set.lines} line${set.lines === 1 ? '' : 's'}; ${annotation.lines} is outside them`,
          ),
        )
      }
      if (!own.has(annotation.claim)) {
        out.push(
          error(at('claim'), `"${annotation.claim}" is not one of this claim's supporting claims`),
        )
      } else if (inFlow.has(annotation.claim)) {
        out.push(error(at('claim'), `"${annotation.claim}" is already in this claim's flow`))
      } else if (entries.has(annotation.claim)) {
        out.push(error(at('claim'), `"${annotation.claim}" is already an entry of an atlas`))
      } else if (annotated.has(annotation.claim)) {
        out.push(error(at('claim'), `"${annotation.claim}" is already an annotation`))
      }
      annotated.add(annotation.claim)
    }
  }
  return out
}

const LANGUAGES: ReadonlySet<string> = new Set([...languageNames, ...languageAliasNames])

/** A language `build` can colour, or a problem at the field naming one it cannot. */
function langProblem(value: string | undefined, at: Place): Problem[] {
  if (value === undefined || LANGUAGES.has(value)) return []
  return [
    error(
      at,
      `"${value}" is not a language shiki knows: name it as shiki does, \`sql\`, \`json\`, \`ruby\`, or leave \`lang\` out for plain text`,
    ),
  ]
}

type Place = ReturnType<PlaceIn>

/**
 * An excerpt is one text or a before and an after, never both, and its whitespace is shown
 * only on one plain text, where nothing else is drawn over it.
 */
function excerptForm(e: Extract<Figure, { type: 'excerpt' }>, at: PlaceIn): Problem[] {
  const out: Problem[] = []
  const pair = e.before !== undefined || e.after !== undefined
  if (e.text !== undefined && pair) {
    out.push(
      error(
        at(['text']),
        'an excerpt is one `text`, or a `before` and an `after` drawn as a diff, never both',
      ),
    )
  } else if (e.text === undefined && !pair) {
    out.push(error(at([]), 'an excerpt has a `text`, or a `before` and an `after`'))
  } else if (pair && (e.before === undefined || e.after === undefined)) {
    const [has, lacks] =
      e.before === undefined ? ['an `after`', 'a `before`'] : ['a `before`', 'an `after`']
    out.push(
      error(at([]), `an excerpt with ${has} has ${lacks} too: the two are drawn as one diff`),
    )
  }
  const over = [
    ...(pair ? ['a `before` and an `after`'] : []),
    ...(e.lang === undefined ? [] : ['a `lang`']),
    ...(e.annotations === undefined ? [] : ['`annotations`']),
  ]
  if (e.whitespace !== undefined && over.length > 0) {
    out.push(
      error(
        at(['whitespace']),
        `whitespace is shown on one plain text, and this excerpt has ${over.join(' and ')}: for two texts with their whitespace shown, use \`before-after\``,
      ),
    )
  }
  return [...out, ...langProblem(e.lang, at(['lang']))]
}

/** Each case named once, and each block's language one `build` can colour. */
function casesForm(f: Extract<Figure, { type: 'cases' }>, at: PlaceIn): Problem[] {
  const out: Problem[] = []
  const names = new Set<string>()
  for (const [c, one] of f.cases.entries()) {
    if (names.has(one.name)) {
      out.push(error(at(['cases', c, 'name']), `"${one.name}" is already a case of this figure`))
    }
    names.add(one.name)
    one.blocks.forEach((text, k) =>
      out.push(...langProblem(text.lang, at(['cases', c, 'blocks', k, 'lang']))),
    )
  }
  return out
}

/**
 * A sketch outlines the whole change, so it sits on the top page, and each group links to
 * the code it stands for, which is its claim's `code`.
 */
function sketchForm(
  f: Extract<Figure, { type: 'sketch' }>,
  claim: Claim,
  top: boolean,
  at: PlaceIn,
): Problem[] {
  const out: Problem[] = []
  if (!top) {
    out.push(
      error(
        at([]),
        'a sketch outlines the whole change, so it goes in the root index.md’s body, not a supporting claim’s',
      ),
    )
  }
  const byId = new Map((claim.claims ?? []).map((c) => [c.id, c]))
  for (const [i, annotation] of f.annotations.entries()) {
    const group = byId.get(annotation.claim)
    if (group === undefined || (group.code ?? []).length > 0) continue
    out.push(
      error(
        at(['annotations', i, 'claim']),
        `"${annotation.claim}" has no \`code\`: a sketch’s group links to the real code it stands for, so give its claim the hunk ids or source references`,
      ),
    )
  }
  return out
}

/** The text figures' forms: an excerpt's, a before-after's language, cases, a sketch. */
function textForms(claim: Claim, place: PlaceIn, top: boolean): Problem[] {
  const out: Problem[] = []
  for (const [b, block] of (claim.body ?? []).entries()) {
    if (typeof block === 'string') continue
    const at: PlaceIn = (fields) => place(['body', b, ...fields])
    if (block.type === 'excerpt') out.push(...excerptForm(block, at))
    if (block.type === 'cases') out.push(...casesForm(block, at))
    if (block.type === 'sketch') out.push(...sketchForm(block, claim, top, at))
    if (block.type !== 'before-after') continue
    out.push(...langProblem(block.lang, at(['lang'])))
    if (block.lang !== undefined && block.whitespace !== undefined) {
      out.push(
        error(
          at(['whitespace']),
          'whitespace is shown on plain text: leave out `lang` or `whitespace`',
        ),
      )
    }
  }
  return out
}

/**
 * A table is written out or read from a data file, never both; a data file carries its
 * one-line note, and only it does; and a chart is drawn from the file's numeric columns.
 * A file the loader could not read is the loader's to name.
 */
function dataTables(claim: Claim, place: PlaceIn, data: ReadonlyMap<string, DataTable>): Problem[] {
  const out: Problem[] = []
  for (const [b, block] of (claim.body ?? []).entries()) {
    if (typeof block === 'string' || block.type !== 'table') continue
    const at: PlaceIn = (fields) => place(['body', b, ...fields])
    out.push(...tableForm(block, at))
    const table = block.data === undefined ? undefined : data.get(block.data)
    if (table === undefined || block.data === undefined || block.chart === undefined) continue
    out.push(...chartProblems(block.chart, block.data, table, at))
  }
  return out
}

/**
 * A comparison's rows each answer for every option, and every name is told from the others.
 * A decision has one chosen option, and only an option set aside says why it was: the page
 * draws `fails`, `because` and `cost` against the chosen one, so without one they draw nothing.
 */
function compares(claim: Claim, place: PlaceIn): Problem[] {
  const out: Problem[] = []
  for (const [b, block] of (claim.body ?? []).entries()) {
    if (typeof block === 'string' || block.type !== 'compare') continue
    out.push(...compareForm(block, (fields) => place(['body', b, ...fields])))
  }
  return out
}

function compareForm(f: Extract<Figure, { type: 'compare' }>, at: PlaceIn): Problem[] {
  const out: Problem[] = []
  const options = new Set<string>()
  for (const [o, option] of f.options.entries()) {
    if (options.has(option.name)) {
      out.push(
        error(at(['options', o, 'name']), `"${option.name}" is already an option of this figure`),
      )
    }
    options.add(option.name)
  }
  const aspects = new Set<string>()
  for (const [a, aspect] of f.aspects.entries()) {
    if (aspects.has(aspect.name)) {
      out.push(
        error(at(['aspects', a, 'name']), `"${aspect.name}" is already an aspect of this figure`),
      )
    }
    aspects.add(aspect.name)
    if (aspect.cells.length !== f.options.length) {
      out.push(
        error(
          at(['aspects', a, 'cells']),
          `${aspect.cells.length} cells for ${f.options.length} options: write one answer per option, in the order the options are written`,
        ),
      )
    }
  }
  for (const [i, s] of (f.shared ?? []).entries()) {
    if (aspects.has(s.name)) {
      out.push(error(at(['shared', i, 'name']), `"${s.name}" is already an aspect of this figure`))
    }
    aspects.add(s.name)
  }
  const picked = f.options.flatMap((o, i) => (o.chosen === true ? [i] : []))
  for (const o of picked.slice(1)) {
    out.push(error(at(['options', o, 'chosen']), 'a decision has one chosen option'))
  }
  const decision = picked.length > 0
  for (const [o, option] of f.options.entries()) {
    for (const field of ['fails', 'because'] as const) {
      if (option[field] === undefined) continue
      if (!decision) {
        out.push(
          error(
            at(['options', o, field]),
            `only an option set aside has \`${field}\`, and this figure compares peers: mark the option picked \`chosen: true\`, or leave this out`,
          ),
        )
      } else if (option.chosen === true) {
        out.push(
          error(
            at(['options', o, field]),
            `the chosen option was not set aside: leave \`${field}\` out`,
          ),
        )
      }
    }
    if (option.fails !== undefined && !f.aspects.some((a) => a.name === option.fails)) {
      out.push(
        error(
          at(['options', o, 'fails']),
          `"${option.fails}" is not an aspect of this figure: name one of ${f.aspects.map((a) => `"${a.name}"`).join(', ')}`,
        ),
      )
    }
  }
  if (f.cost !== undefined && !decision) {
    out.push(
      error(
        at(['cost']),
        'a cost is the chosen option’s, and this figure compares peers: mark the option picked `chosen: true`, or leave `cost` out',
      ),
    )
  }
  return out
}

/**
 * An atlas's entries are this claim's own supporting claims, each drawn once in the body, so
 * none is also a flow step, an annotation's claim or an entry of this atlas or another. Every
 * entry names a group or none does, since a rail with headings over some of its names would
 * read the rest as the last heading's; and a group's entries are written together, so the
 * rail's headings and the order `‹ n / N ›` steps through are one order. A value names one of
 * the atlas's attributes, as the card draws only those.
 */
function atlases(claim: Claim, place: PlaceIn): Problem[] {
  const out: Problem[] = []
  const own = new Set((claim.claims ?? []).map((c) => c.id))
  const drawn = { flow: flowClaims(claim), annotated: new Set(annotatedClaims(claim)) }
  const entered = new Set<string>()
  for (const [b, block] of (claim.body ?? []).entries()) {
    if (typeof block === 'string' || block.type !== 'atlas') continue
    const at = (...fields: Segment[]) => place(['body', b, ...fields])
    const attributes = new Set<string>()
    for (const [i, name] of (block.attributes ?? []).entries()) {
      if (attributes.has(name)) {
        out.push(error(at('attributes', i), `"${name}" is already an attribute of this atlas`))
      }
      attributes.add(name)
    }
    out.push(...entryClaims(block, own, drawn, entered, at))
    out.push(...entryGroups(block, at))
    out.push(...entryValues(block, attributes, at))
  }
  return out
}

type Atlas = Extract<Figure, { type: 'atlas' }>
type AtIn = (...fields: Segment[]) => Place

/** Each entry a supporting claim of this one that nothing else in the body draws, once. */
function entryClaims(
  block: Atlas,
  own: ReadonlySet<string>,
  drawn: { readonly flow: ReadonlySet<string>; readonly annotated: ReadonlySet<string> },
  entered: Set<string>,
  at: AtIn,
): Problem[] {
  const out: Problem[] = []
  for (const [e, entry] of block.entries.entries()) {
    const where = at('entries', e, 'claim')
    if (!own.has(entry.claim)) {
      out.push(error(where, `"${entry.claim}" is not one of this claim's supporting claims`))
    } else if (drawn.flow.has(entry.claim)) {
      out.push(error(where, `"${entry.claim}" is already in this claim's flow`))
    } else if (drawn.annotated.has(entry.claim)) {
      out.push(error(where, `"${entry.claim}" is already an annotation`))
    } else if (entered.has(entry.claim)) {
      out.push(error(where, `"${entry.claim}" is already an entry`))
    }
    entered.add(entry.claim)
  }
  return out
}

/** Each value under one of the atlas's attributes: the card draws only those. */
function entryValues(block: Atlas, attributes: ReadonlySet<string>, at: AtIn): Problem[] {
  const named =
    attributes.size === 0
      ? 'this atlas names no `attributes`'
      : `name one of ${[...attributes].map((a) => `"${a}"`).join(', ')}`
  return block.entries.flatMap((entry, e) =>
    Object.keys(entry.values ?? {}).flatMap((name) =>
      attributes.has(name)
        ? []
        : [
            error(
              at('entries', e, 'values', name),
              `"${name}" is not an attribute of this atlas: ${named}`,
            ),
          ],
    ),
  )
}

/** A group on every entry or on none, and each group's entries one after another. */
function entryGroups(block: Atlas, at: AtIn): Problem[] {
  const out: Problem[] = []
  const grouped = block.entries.filter((e) => e.group !== undefined).length
  const closed = new Set<string>()
  let open: string | undefined
  for (const [e, entry] of block.entries.entries()) {
    if (grouped > 0 && grouped < block.entries.length && entry.group === undefined) {
      out.push(
        error(
          at('entries', e),
          'some entries of this atlas name a `group` and this one does not: name one on every entry, or on none',
        ),
      )
    }
    if (entry.group === undefined || entry.group === open) continue
    if (closed.has(entry.group)) {
      out.push(
        error(
          at('entries', e, 'group'),
          `the entries of group "${entry.group}" are not written together: move this one up to the others`,
        ),
      )
    }
    if (open !== undefined) closed.add(open)
    open = entry.group
  }
  return out
}

/** A table's fields, as one written out or one read from a data file has them. */
function tableForm(table: Extract<Figure, { type: 'table' }>, at: PlaceIn): Problem[] {
  const out: Problem[] = []
  if (table.data === undefined) {
    if (table.columns === undefined || table.rows === undefined) {
      out.push(error(at([]), 'a table has its `columns` and `rows`, or reads them from `data`'))
    }
    for (const field of ['note', 'chart'] as const) {
      if (table[field] !== undefined) {
        out.push(error(at([field]), `only a table with \`data\` has a \`${field}\``))
      }
    }
    return out
  }
  for (const field of ['columns', 'rows'] as const) {
    if (table[field] !== undefined) {
      out.push(
        error(
          at([field]),
          `a table with \`data\` reads its ${field} from the file: leave this out`,
        ),
      )
    }
  }
  // A blank note says nothing about the file, so it is no note: placed at it, since it is written.
  if (table.note === undefined || table.note.trim() === '') {
    out.push(
      error(
        at([table.note === undefined ? 'data' : 'note']),
        'a table with `data` has a `note`: one line saying what the file holds, and how it was sampled if it is a sample',
      ),
    )
  } else if (table.note.includes('\n')) {
    out.push(error(at(['note']), 'a note is one line'))
  }
  return out
}

/** A chart's series, each a numeric column of its file, once; and a line drawn linear. */
function chartProblems(
  chart: NonNullable<Extract<Figure, { type: 'table' }>['chart']>,
  file: string,
  table: DataTable,
  at: PlaceIn,
): Problem[] {
  const out = chart.series.flatMap((name, i): Problem[] => {
    const col = table.columns.indexOf(name)
    const why =
      col < 0
        ? `"${name}" is not a heading of ${file}: its headings are ${table.columns.map((c) => `"${c}"`).join(', ')}`
        : !isNumeric(table, col)
          ? `"${name}" is not a column of numbers, so there is nothing to chart`
          : chart.series.indexOf(name) < i
            ? `"${name}" is already a series of this chart`
            : null
    return why === null ? [] : [error(at(['chart', 'series', i]), why)]
  })
  if (chart.kind === 'line' && chart.scale === 'log') {
    out.push(error(at(['chart', 'scale']), 'a line is drawn linear: `scale` is for bars'))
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
  const drawn = new Set([...flowClaims(claim), ...annotatedClaims(claim), ...atlasClaims(claim)])
  const claims = claim.claims ?? []
  const marks = claim.sections ?? []
  return marks.flatMap((mark, k) => {
    const under = claims.slice(mark.at, marks[k + 1]?.at ?? claims.length)
    if (under.some((c) => !drawn.has(c.id))) return []
    const why =
      under.length === 0
        ? 'no claim is listed under it'
        : 'the claims under it are drawn in the body, as flow steps, annotations or atlas entries, not as rows'
    return [error(place(['claims', mark.at + k]), `section "${mark.heading}" heads no row: ${why}`)]
  })
}

/** The claims a claim's figures annotate, drawn beside their lines rather than as rows. */
function annotatedClaims(claim: Claim): string[] {
  return annotationSets(claim).flatMap((set) => set.annotations.map((n) => n.claim))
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
    out.push(...flowProblems(claim, block, at, loaded))
  }
  return out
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
  out.push(...lensProblems(flow, steps, at, loaded))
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
  return [
    ...out,
    ...shapeProblems(flow, graph, at),
    ...spanProblems(flow, graph, at),
    ...payloadProblems(flow, graph, loaded),
  ]
}

/** A fork: a step with two or more forward hops out. A loop's hop back is not a way forward. */
const forwardOuts = (hops: readonly FlowHop[], id: string): FlowHop[] =>
  hops.filter((h) => h.from === id && !h.back)

/*
 * The forms a flow may not take, as errors: each one is a flow the column cannot read one
 * path at a time. A flow that forks has lenses, since a column reading every branch in turn
 * reads alternatives as a sequence. A fan is the exception: it is one value and everything
 * that reads it, all of it read at once. And a flow carries code or payloads, never both: the
 * two are two stories about each step, and the column cannot tell them as one.
 */
function shapeProblems(flow: Flow, graph: FlowGraph, at: PlaceIn): Problem[] {
  const out: Problem[] = []
  const fork = graph.order.find((id) => forwardOuts(graph.hops, id).length >= 2)
  if (fork !== undefined && graph.shape !== 'fan' && flow.lenses === undefined) {
    out.push(
      error(
        at(['hops']),
        `"${fork}" forks, and a flow that forks has \`lenses\`: one for each way through, so the column reads one path at a time`,
      ),
    )
  }
  const payload =
    flow.payload !== undefined || (flow.lenses ?? []).some((l) => l.payload !== undefined)
  if (Object.keys(flow.code ?? {}).length > 0 && payload) {
    out.push(
      error(
        at(['code']),
        'this flow has step code and a payload: a flow carries one or the other, never both. Keep the payload and move the code to the steps’ own pages, or keep the code and drop the payload',
      ),
    )
  }
  if (graph.shape === 'fan') return out
  for (const [i, lens] of (flow.lenses ?? []).entries()) {
    // A payload says which way each run went, and its stages are checked run by run.
    if (lens.payload !== undefined) continue
    const lit = (id: string) => lens.steps.includes(id)
    const taken = graph.hops.filter((h) =>
      lens.hops === undefined
        ? lit(h.from) && lit(h.to)
        : lens.hops.some((t) => t.from === h.from && t.to === h.to),
    )
    // Round a loop the lens may go another way on a later run, and nothing says which.
    if (taken.some((h) => h.back)) continue
    const both = graph.order.find((id) => forwardOuts(taken, id).length >= 2)
    if (both === undefined) continue
    const ways = forwardOuts(taken, both).map((h) => `"${h.to}"`)
    out.push(
      error(
        at(['lenses', i, lens.hops === undefined ? 'steps' : 'hops']),
        `the lens "${lens.name}" takes ${ways.join(' and ')} out of "${both}": a lens takes one way out of a fork, so give each its own lens${lens.hops === undefined ? ', or list the hops it takes as `hops` where a fork rejoins' : ''}`,
      ),
    )
  }
  return out
}

/**
 * Lenses over the flow's own steps, each named once. A flow with lenses has no payload of
 * its own: the whole flow is a lens only when none is written, and a payload follows the
 * lens it belongs to.
 */
function lensProblems(
  flow: Flow,
  steps: ReadonlySet<string>,
  at: PlaceIn,
  loaded: Loaded,
): Problem[] {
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
    out.push(...noteProblems(lens, loaded, (fields) => at(['lenses', i, 'again', ...fields])))
  }
  return out
}

/**
 * A lens's notes, each on a step its payload comes round a loop to again: a note is drawn
 * under that step's back-line, and a step reached once has none. A payload file that is
 * missing is the loader's to name, so its notes are not checked against it.
 */
function noteProblems(
  lens: NonNullable<Flow['lenses']>[number],
  loaded: Loaded,
  at: (fields: readonly Segment[]) => ReturnType<PlaceIn>,
): Problem[] {
  const notes = Object.keys(lens.again ?? {})
  if (notes.length === 0) return []
  if (lens.payload === undefined) {
    return [
      error(
        at([]),
        `the lens "${lens.name}" has no payload, so no run comes round to a step again: a note is for a step its payload reaches again round a loop`,
      ),
    ]
  }
  const payload = loaded.payloads.get(lens.payload)
  if (payload === undefined) return []
  const visits = (id: string) => payload.stages.filter((st) => st.step === id).length
  return notes.flatMap((id) =>
    visits(id) > 1
      ? []
      : [
          error(
            at([id]),
            `the payload of "${lens.name}" reaches "${id}" ${visits(id) === 0 ? 'never' : 'once'}: a note is for a step its payload reaches again round a loop`,
          ),
        ],
  )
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
    const back = (from: string | undefined, to: string | undefined) =>
      graph.hops.some((h) => h.back && h.from === from && h.to === to)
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
    /*
     * A run takes one way out of a fork: two stages handed on by the same stage are both
     * sides of it at once. A loop's second run reaches the fork as a stage of its own, so
     * it may go the other way. A fan is no fork: its readers all take the start's value,
     * from its stage when the payload has one there, so they share a base by design.
     */
    const both = (k: number): string | null => {
      const base = bases[k]
      if (graph.shape === 'fan' || typeof base !== 'number' || back(ids[base], ids[k])) return null
      const other = ids.findIndex(
        (id, j) => j < k && bases[j] === base && id !== ids[k] && !back(ids[base], id),
      )
      if (other < 0) return null
      return `"${ids[other]}" and "${ids[k]}" both follow the same stage at "${ids[base] ?? ''}": a payload takes one way out of a fork on each run, so give the other way its own lens`
    }
    for (const [k, id] of ids.entries()) {
      const problem = why(id, k) ?? both(k)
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
 * options narrow a cell or a field of its table.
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
