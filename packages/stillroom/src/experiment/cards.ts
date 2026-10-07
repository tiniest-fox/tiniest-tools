import { z } from 'zod'
import { asOf, KEPT, NAME } from './format.ts'
import { METRICS, SUMMARIES, type Metric, type Summary, type TextMark } from './model.ts'

/*
 * A take's `overview.yaml` and the experiment's `results.yaml`: an ordered list of cards, each
 * a kind from a fixed set, the fields of that kind, an optional title, and `wide: true` for a
 * card that runs across every column. Strict, as every file the agent writes is.
 *
 * No field takes a number. Every number a card draws is a count over every row of an exhibit,
 * a column summed up over them, a score against a gold set, or a take's measure, worked out
 * when the page asks, so a card never goes on stating a figure an exhibit no longer has. Nor is
 * there a ratio of two stats: that would be the start of an expression language. Prose is for what was learned, and
 * it is the one thing that can go stale, which is what `as-of` is for.
 *
 * A card names an exhibit as `<stage>/<take>/<exhibit>`, or `<stage>/kept/<exhibit>` to follow
 * the stage's kept take; in an overview, a bare name is the take's own exhibit.
 */

const text = z.string().min(1)
/** A row's key as the agent writes it: a CSV holds every cell as text, a JSONL key may be a number. */
const key = z.union([z.string().min(1), z.number()])

const counted = z.strictObject({ of: text, lens: text.optional() })

const scored = z.strictObject({
  exhibit: text,
  /** The column holding the answer; the gold join's `answer` when absent. */
  answer: text.optional(),
  lens: text.optional(),
  label: text.optional(),
})

/** One numeric column of an exhibit, through a lens or none, summed up one way. */
const summary = z.strictObject({
  of: text,
  lens: text.optional(),
  column: text,
  as: z.enum(SUMMARIES),
})

const stat = z
  .strictObject({
    label: text,
    count: counted.optional(),
    summary: summary.optional(),
    score: z
      .strictObject({
        of: text,
        answer: text.optional(),
        lens: text.optional(),
        split: text,
        metric: z.enum(METRICS),
      })
      .optional(),
    /** A take's measure, `<stage>/<take>` or `<stage>/kept`. */
    measure: text.optional(),
  })
  .refine(
    (s) => [s.count, s.summary, s.score, s.measure].filter((v) => v !== undefined).length === 1,
    { message: 'a stat has one of count, summary, score or measure' },
  )

/**
 * Chosen values, such as a threshold or a model, by a short label. A value may be a number,
 * as a row's key may, because a threshold is one; it is what was chosen, never a result, so
 * it has no exhibit to be worked out from and nothing to go stale against.
 */
const facts = z.record(text, z.union([text, z.number(), z.boolean()]))

const step = z.strictObject({
  name: text,
  title: text,
  line: text.optional(),
  count: counted.optional(),
  facts: facts.optional(),
  example: z
    .strictObject({
      of: text,
      key,
      /** The column `key` is matched in; the exhibit's first column when absent. */
      match: text.optional(),
      columns: z.array(text).min(1).optional(),
    })
    .optional(),
})

const shared = { title: text.optional(), wide: z.boolean().optional() }

const code = z
  .strictObject({
    kind: z.literal('code'),
    ...shared,
    /** A file of a take's own, read as it is now and held to `hash`, as a range in `files.yaml` is. */
    file: text.optional(),
    lines: z
      .union([
        z.number().int().positive(),
        z.string().regex(/^\d+(-\d+)?$/, { message: 'lines is <from>-<to>, such as 20-31' }),
      ])
      .optional(),
    hash: z
      .string({ message: 'hash is the text check printed, in quotes' })
      .regex(/^[0-9a-f]{8}$/, { message: 'hash is the eight characters check printed' })
      .optional(),
    /** Or one cell of an exhibit's row. */
    of: text.optional(),
    key: key.optional(),
    match: text.optional(),
    column: text.optional(),
    lang: text.optional(),
  })
  .superRefine((c, ctx) => {
    const bad = (message: string): void => {
      ctx.addIssue({ code: 'custom', message })
    }
    const file = c.file !== undefined
    const cell = c.of !== undefined
    if (file === cell)
      bad('a code card shows a file (file, lines) or a row’s cell (of, key, column)')
    else if (file && c.lines === undefined) bad('lines: a code card names the lines of its file')
    else if (file && [c.key, c.match, c.column].some((v) => v !== undefined))
      bad('key, match and column belong to a row’s cell, not a file')
    else if (cell && (c.key === undefined || c.column === undefined))
      bad('a row’s cell is named by of, key and column')
    else if (cell && [c.lines, c.hash].some((v) => v !== undefined))
      bad('lines and hash belong to a file, not a row’s cell')
  })

const card = z.discriminatedUnion(
  'kind',
  [
    z.strictObject({ kind: z.literal('stats'), ...shared, stats: z.array(stat).min(1) }),
    z
      .strictObject({
        kind: z.literal('bar'),
        ...shared,
        of: text,
        lens: text.optional(),
        /** Rows are counted by this column's value, or `column` summed up by it. */
        by: text,
        column: text.optional(),
        as: z.enum(SUMMARIES).optional(),
      })
      .refine((b) => (b.column === undefined) === (b.as === undefined), {
        message: 'a bar card sums up a column with both column and as, or counts rows with neither',
      }),
    z.strictObject({
      kind: z.literal('scores'),
      ...shared,
      /** One split; every split the gold set has when absent. */
      split: text.optional(),
      of: z.array(scored).min(1),
    }),
    z.strictObject({
      kind: z.literal('flow'),
      ...shared,
      steps: z.array(step).min(1),
      /** Forks and joins between steps by name; the steps joined in order when absent. */
      hops: z
        .array(
          z.strictObject({
            from: text,
            to: text,
            label: text.optional(),
            count: counted.optional(),
            facts: facts.optional(),
          }),
        )
        .min(1)
        .optional(),
      /** Named routes through the hops, each a reader can light. */
      paths: z
        .array(z.strictObject({ name: text, steps: z.array(text).min(1) }))
        .min(1)
        .optional(),
    }),
    z.strictObject({
      kind: z.literal('table'),
      ...shared,
      of: text,
      lens: text.optional(),
      /** The columns shown, in order, the key column always first; the lens's when absent. */
      columns: z.array(text).min(1).optional(),
    }),
    code,
    z.strictObject({
      kind: z.literal('findings'),
      ...shared,
      items: z.array(text).min(1),
      'as-of': asOf,
    }),
    z.strictObject({ kind: z.literal('text'), ...shared, text, 'as-of': asOf }),
  ],
  { error: 'kind is one of stats, bar, scores, flow, table, code, findings or text' },
)

export const cardsFile = z.strictObject({ cards: z.array(card) })
type CardEntry = z.infer<typeof card>

// ── the cards as the loader hands them on ──────────────────────────────────────────

/** An exhibit or file of a take, as a card names it; `take` may be `kept`. */
export interface Ref {
  readonly stage: string
  readonly take: string
  readonly name: string
}

export interface Counted {
  readonly of: Ref
  readonly lens: string | null
}

export interface Scored extends Counted {
  readonly answer: string | null
  readonly label: string | null
}

/** A column summed up one way, over the rows of an exhibit a lens or none lets through. */
export interface Summed extends Counted {
  readonly column: string
  readonly as: Summary
}

export type StatSpec = { readonly label: string } & (
  | { readonly kind: 'count'; readonly count: Counted }
  | { readonly kind: 'summary'; readonly summary: Summed }
  | {
      readonly kind: 'score'
      readonly score: Scored
      readonly split: string
      readonly metric: Metric
    }
  | { readonly kind: 'measure'; readonly stage: string; readonly take: string }
)

/** A chosen value by its label, in the order written. */
export interface Fact {
  readonly label: string
  readonly text: string
}

export interface StepSpec {
  readonly name: string
  readonly title: string
  readonly line: string | null
  readonly count: Counted | null
  readonly facts: readonly Fact[]
  readonly example: {
    readonly of: Ref
    readonly key: string
    readonly match: string | null
    readonly columns: readonly string[] | null
  } | null
}

export interface HopSpec {
  readonly from: string
  readonly to: string
  readonly label: string | null
  readonly count: Counted | null
  readonly facts: readonly Fact[]
}

export interface PathSpec {
  readonly name: string
  readonly steps: readonly string[]
}

/**
 * The agent's text: what it was written against, as `as-of` says it, `null` when unsaid; and
 * where it stands against the runs since.
 */
export interface Written {
  readonly asOf: readonly string[] | null
  readonly mark: TextMark
}

export type CardSpec = { readonly title: string | null; readonly wide: boolean } & (
  | { readonly kind: 'stats'; readonly stats: readonly StatSpec[] }
  | {
      readonly kind: 'bar'
      readonly count: Counted
      readonly by: string
      /** What each bar sums up instead of counting rows; `null` when it counts them. */
      readonly sum: { readonly column: string; readonly as: Summary } | null
    }
  | { readonly kind: 'scores'; readonly split: string | null; readonly of: readonly Scored[] }
  | {
      readonly kind: 'flow'
      readonly steps: readonly StepSpec[]
      /** Empty for steps joined in the order written. */
      readonly hops: readonly HopSpec[]
      readonly paths: readonly PathSpec[]
    }
  | { readonly kind: 'table'; readonly count: Counted; readonly columns: readonly string[] | null }
  | {
      readonly kind: 'code'
      readonly file: { readonly at: Ref; readonly from: number; readonly to: number } | null
      readonly hash: string | null
      readonly cell: {
        readonly of: Ref
        readonly key: string
        readonly match: string | null
        readonly column: string
        readonly lang: string | null
      } | null
    }
  | ({ readonly kind: 'findings'; readonly items: readonly string[] } & Written)
  | ({ readonly kind: 'text'; readonly text: string } & Written)
)

/** Which file the cards are from: a take's overview, whose bare names are its own, or Results. */
export type CardsOf = { readonly take: string; readonly stage: string } | null

/** `as-of` as a list, however the agent wrote it. */
export const stampsOf = (v: string | readonly string[] | undefined): readonly string[] | null =>
  v === undefined ? null : typeof v === 'string' ? [v] : v

/**
 * A name a card gives an exhibit or a file, as a take's part. A name is qualified when it
 * starts with one of the experiment's stages and a take; anything else is the overview's own
 * take's, which Results does not have.
 */
function refOf(written: string, stages: ReadonlySet<string>, own: CardsOf): Ref | string {
  const [stage = '', take = '', ...rest] = written.split('/')
  if (rest.length > 0 && stages.has(stage) && NAME.test(take)) {
    return { stage, take, name: rest.join('/') }
  }
  if (own === null) {
    return `${written}: Results names <stage>/<take>/<exhibit>, or <stage>/${KEPT}/<exhibit> for the kept take's`
  }
  return { stage: own.stage, take: own.take, name: written }
}

/** A take a stat's measure names: `<stage>/<take>` or `<stage>/kept`. */
function takeOf(
  written: string,
  stages: ReadonlySet<string>,
): { stage: string; take: string } | string {
  const [stage = '', take = '', ...rest] = written.split('/')
  if (rest.length === 0 && stages.has(stage) && NAME.test(take)) return { stage, take }
  return `${written}: a measure names a take, <stage>/<take> or <stage>/${KEPT}`
}

function linesOf(lines: number | string): { from: number; to: number } {
  const [from = 0, to = from] = String(lines).split('-').map(Number)
  return { from, to }
}

/** How one card's names are read, and where a name that cannot be one is said. */
class Reading {
  readonly stages: ReadonlySet<string>
  readonly own: CardsOf
  readonly problems: string[]
  /** The card's place in the file, from 0, as a path into it is written: `cards.0`. */
  readonly card: number

  constructor(stages: ReadonlySet<string>, own: CardsOf, problems: string[], place: number) {
    this.stages = stages
    this.own = own
    this.problems = problems
    this.card = place
  }

  at(field: string): string {
    return `cards.${this.card}${field === '' ? '' : `.${field}`}`
  }

  /** A name that cannot be read is said, and the card left to say it cannot draw. */
  ref(written: string, field: string): Ref {
    const r = refOf(written, this.stages, this.own)
    if (typeof r !== 'string') return r
    this.problems.push(`${this.at(field)}: ${r}`)
    return { stage: '', take: '', name: written }
  }

  counted(c: { of: string; lens?: string | undefined }, field: string): Counted {
    return { of: this.ref(c.of, field), lens: c.lens ?? null }
  }
}

type Entry<K extends CardEntry['kind']> = Extract<CardEntry, { kind: K }>

function statOf(n: Reading, s: Entry<'stats'>['stats'][number], j: number): StatSpec {
  const field = `stats.${j}`
  if (s.count !== undefined)
    return { label: s.label, kind: 'count', count: n.counted(s.count, `${field}.count`) }
  if (s.summary !== undefined) {
    const { column, as } = s.summary
    return {
      label: s.label,
      kind: 'summary',
      summary: { ...n.counted(s.summary, `${field}.summary`), column, as },
    }
  }
  if (s.score !== undefined) {
    return {
      label: s.label,
      kind: 'score',
      score: {
        ...n.counted(s.score, `${field}.score`),
        answer: s.score.answer ?? null,
        label: null,
      },
      split: s.score.split,
      metric: s.score.metric,
    }
  }
  const t = takeOf(s.measure ?? '', n.stages)
  if (typeof t !== 'string') return { label: s.label, kind: 'measure', ...t }
  n.problems.push(`${n.at(`${field}.measure`)}: ${t}`)
  return { label: s.label, kind: 'measure', stage: '', take: '' }
}

function stepOf(n: Reading, s: Entry<'flow'>['steps'][number], j: number): StepSpec {
  const field = `steps.${j}`
  return {
    name: s.name,
    title: s.title,
    line: s.line ?? null,
    count: s.count === undefined ? null : n.counted(s.count, `${field}.count`),
    facts: factsOf(s.facts),
    example:
      s.example === undefined
        ? null
        : {
            of: n.ref(s.example.of, `${field}.example`),
            key: String(s.example.key),
            match: s.example.match ?? null,
            columns: s.example.columns ?? null,
          },
  }
}

const factsOf = (written: Record<string, string | number | boolean> | undefined): Fact[] =>
  Object.entries(written ?? {}).map(([label, v]) => ({ label, text: String(v) }))

function hopOf(n: Reading, h: NonNullable<Entry<'flow'>['hops']>[number], j: number): HopSpec {
  return {
    from: h.from,
    to: h.to,
    label: h.label ?? null,
    count: h.count === undefined ? null : n.counted(h.count, `hops.${j}.count`),
    facts: factsOf(h.facts),
  }
}

/**
 * What makes a flow's hops and paths not a diagram stillroom draws: a name that is no step's,
 * a hop to itself or written twice, a loop, a step the first one never reaches, a path with a
 * step no hop leads to from the one before. A flow forks and joins and never loops, because
 * a take's logic is read once from top to bottom and a count on a loop would count a row
 * twice. Each is said at its field, `cards.2.hops.1.to`.
 */
function flowProblems(n: Reading, c: Entry<'flow'>): void {
  const say = (field: string, message: string): void => {
    n.problems.push(`${n.at(field)}: ${message}`)
  }
  const names = c.steps.map((s) => s.name)
  if (c.hops === undefined) {
    if (c.paths !== undefined)
      say('paths', 'a path lights a route through hops, and a flow without hops has one route')
    return
  }
  const known = new Set<string>()
  c.steps.forEach((s, j) => {
    if (known.has(s.name))
      say(`steps.${j}.name`, `${s.name} names another step too, so a hop cannot say which`)
    known.add(s.name)
  })
  const out = new Map<string, string[]>(names.map((name) => [name, []]))
  const written = new Set<string>()
  c.hops.forEach((h, j) => {
    const ends: readonly ['from' | 'to', string][] = [
      ['from', h.from],
      ['to', h.to],
    ]
    const missing = ends.filter(([, name]) => !known.has(name))
    for (const [end, name] of missing) say(`hops.${j}.${end}`, `${name} is not a step of this flow`)
    if (missing.length > 0) return
    const hop = `${h.from}\n${h.to}`
    if (h.from === h.to) say(`hops.${j}`, `a hop from ${h.from} to itself is a loop`)
    else if (written.has(hop)) say(`hops.${j}`, `${h.from} → ${h.to} is written twice`)
    else out.get(h.from)?.push(h.to)
    written.add(hop)
  })

  // Depth first from the first step: a hop to a step on the walk that reached it is a loop.
  const seen = new Set<string>()
  const walk: string[] = []
  const loops: string[] = []
  const visit = (name: string): void => {
    seen.add(name)
    walk.push(name)
    for (const to of out.get(name) ?? []) {
      const back = walk.indexOf(to)
      if (back !== -1) loops.push([...walk.slice(back), to].join(' → '))
      else if (!seen.has(to)) visit(to)
    }
    walk.pop()
  }
  const start = names[0]
  if (start !== undefined) visit(start)
  const unreached = names.filter((name) => !seen.has(name))
  // A step the start never reaches may still sit on a loop of its own.
  for (const name of unreached) if (!seen.has(name)) visit(name)
  for (const loop of loops)
    say('hops', `${loop} is a loop; a flow forks and joins but never goes back`)
  if (unreached.length > 0)
    say(
      'hops',
      `no hop from the first step, ${start ?? ''}, reaches ${unreached.join(', ')}; the first step is where the flow starts`,
    )

  const paths = new Set<string>()
  c.paths?.forEach((p, j) => {
    if (paths.has(p.name)) say(`paths.${j}.name`, `${p.name} names another path too`)
    paths.add(p.name)
    p.steps.forEach((name, k) => {
      if (!known.has(name)) say(`paths.${j}.steps.${k}`, `${name} is not a step of this flow`)
    })
    p.steps.slice(1).forEach((to, k) => {
      const from = p.steps[k] ?? ''
      if (known.has(from) && known.has(to) && !written.has(`${from}\n${to}`))
        say(
          `paths.${j}.steps.${k + 1}`,
          `no hop goes from ${from} to ${to}, so the path is not a route through the flow`,
        )
    })
  })
}

function codeOf(n: Reading, c: Entry<'code'>): Extract<CardSpec, { kind: 'code' }> {
  return {
    title: c.title ?? null,
    wide: c.wide === true,
    kind: 'code',
    file:
      c.file === undefined || c.lines === undefined
        ? null
        : { at: n.ref(c.file, 'file'), ...linesOf(c.lines) },
    hash: c.hash ?? null,
    cell:
      c.of === undefined || c.key === undefined || c.column === undefined
        ? null
        : {
            of: n.ref(c.of, 'of'),
            key: String(c.key),
            match: c.match ?? null,
            column: c.column,
            lang: c.lang ?? null,
          },
  }
}

/** Where a text card's words stand, worked out by the loader from `as-of` and the runs. */
export type Marker = (asOf: readonly string[] | null, at: string) => TextMark

function cardOf(n: Reading, c: CardEntry, mark: Marker): CardSpec {
  const base = { title: c.title ?? null, wide: c.wide === true }
  switch (c.kind) {
    case 'stats':
      return { ...base, kind: 'stats', stats: c.stats.map((s, j) => statOf(n, s, j)) }
    case 'bar':
      return {
        ...base,
        kind: 'bar',
        count: n.counted(c, 'of'),
        by: c.by,
        sum: c.column === undefined || c.as === undefined ? null : { column: c.column, as: c.as },
      }
    case 'scores':
      return {
        ...base,
        kind: 'scores',
        split: c.split ?? null,
        of: c.of.map((s, j) => ({
          of: n.ref(s.exhibit, `of.${j}.exhibit`),
          lens: s.lens ?? null,
          answer: s.answer ?? null,
          label: s.label ?? null,
        })),
      }
    case 'flow':
      flowProblems(n, c)
      return {
        ...base,
        kind: 'flow',
        steps: c.steps.map((s, j) => stepOf(n, s, j)),
        hops: (c.hops ?? []).map((h, j) => hopOf(n, h, j)),
        paths: (c.paths ?? []).map((p) => ({ name: p.name, steps: p.steps })),
      }
    case 'table':
      return { ...base, kind: 'table', count: n.counted(c, 'of'), columns: c.columns ?? null }
    case 'code':
      return codeOf(n, c)
    case 'findings': {
      const stamps = stampsOf(c['as-of'])
      return {
        ...base,
        kind: 'findings',
        items: c.items,
        asOf: stamps,
        mark: mark(stamps, n.at('')),
      }
    }
    case 'text': {
      const stamps = stampsOf(c['as-of'])
      return { ...base, kind: 'text', text: c.text, asOf: stamps, mark: mark(stamps, n.at('')) }
    }
    default:
      return c satisfies never
  }
}

/**
 * The cards of a file as the loader keeps them, every name made a take's part and each name
 * that cannot be one said at its path, `cards.2.of`; each text card marked.
 */
export function cardsOf(
  entries: readonly CardEntry[],
  stages: ReadonlySet<string>,
  own: CardsOf,
  mark: Marker,
): { cards: CardSpec[]; problems: string[] } {
  const problems: string[] = []
  const cards = entries.map((c, i) => cardOf(new Reading(stages, own, problems, i), c, mark))
  return { cards, problems }
}

/** The windows masonry is drawn at: its columns, and the narrowest window that has them. */
const WIDTHS = [
  { columns: 2, from: null },
  { columns: 3, from: 1280 },
  { columns: 4, from: 1760 },
] as const

/**
 * Narrow cards between two wide ones fill the columns side by side, so a band of fewer narrow
 * cards than there are columns leaves a column empty. Masonry keeps the agent's order rather
 * than moving cards to fill it, so each such band is said, with the window widths it shows at.
 * `after` is how many narrow cards follow the last one, as Results appends each stage's findings.
 */
export function emptyBands(wide: readonly boolean[], after = 0): string[] {
  const out: string[] = []
  let start = 0
  const close = (end: number, extra: number): void => {
    const n = end - start + extra
    const short = WIDTHS.filter((w) => n > 0 && n < w.columns)
    const first = short[0]
    if (first !== undefined) {
      const own = end - start
      const cards =
        own === 0
          ? `the stages' findings`
          : `${own === 1 ? `cards.${start}` : `cards.${start} to cards.${end - 1}`}${extra > 0 ? `, with the stages' findings after them,` : ''}`
      const at =
        first.from === null
          ? 'at every width'
          : `from ${first.from}px wide (${short.map((w) => w.columns).join(' and ')} columns)`
      out.push(
        `${cards}: ${n} narrow ${n === 1 ? 'card leaves' : 'cards leave'} a column empty ${at}; group narrow cards together, or put a wide card first or last`,
      )
    }
    start = end + 1
  }
  wide.forEach((w, i) => {
    if (w) close(i, 0)
  })
  close(wide.length, after)
  return out
}
