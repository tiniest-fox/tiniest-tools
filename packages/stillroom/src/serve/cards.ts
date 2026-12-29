import fs from 'node:fs'
import path from 'node:path'
import { highlight } from '@tiniestfox/kit/ui/highlight'
import { spansOf } from '@tiniestfox/kit/ui/syntax'
import { pathIn } from '../exhibit/files.ts'
import { goldSetOf, textOf } from '../exhibit/gold.ts'
import { select } from '../exhibit/lens.ts'
import { numberOf, summaryOf } from '../exhibit/profile.ts'
import { scoresOf } from '../exhibit/score.ts'
import { readTable, type Table } from '../exhibit/table.ts'
import type { Diagnostic } from '@tiniestfox/kit/report'
import type {
  CardSpec,
  Counted,
  HopSpec,
  Ref,
  Scored,
  StatSpec,
  StepSpec,
  Summed,
} from '../experiment/cards.ts'
import { FILES, KEPT } from '../experiment/format.ts'
import { rangeHash } from '../experiment/hash.ts'
import { leftOutSays } from '../experiment/leftout.ts'
import type { Loaded } from '../experiment/load.ts'
import { linesOf } from '../experiment/method.ts'
import type {
  CardView,
  Cell,
  ExhibitFile,
  ExperimentView,
  FlowCount,
  FlowHop,
  FlowStep,
  Lens,
  ScoreLine,
  StatView,
  Summary,
  SyntaxRun,
  TableCard,
  TakeView,
} from '../experiment/model.ts'
import { syntaxOf } from './file.ts'
import { snippetOf } from './snippet.ts'

/*
 * An Overview's or Results' cards with their numbers: each count, summary, bar and score worked out
 * over every row of the exhibit it names, through a lens applied here, and each piece of
 * code coloured here, so the page draws values and runs nothing. `<stage>/kept` is worked out
 * from `stage.yaml` now, so a card follows the kept take whichever it is when the page asks.
 *
 * A card that cannot be drawn says why and draws nothing else, rather than a zero that reads
 * as a finding; `check` reports the same reasons, so the agent hears of them before the person
 * sees an empty card. A card on Results that cites a stage with no kept take is the one
 * expected case of that, and is only noted.
 */

/** Why part of a card cannot be drawn, and whether it is a mistake or only a state. */
export interface CardProblem {
  readonly level: 'warning' | 'note'
  /** The card's path in its file, `cards.2`, and the field's when it is one. */
  readonly at: string
  readonly message: string
}

const ratio = (a: number, b: number): number | null => (b === 0 ? null : a / b)

/** Bars a bar card draws; the rest of the values are summed into one line. */
const BARS = 12

class Unresolved extends Error {
  readonly level: CardProblem['level']

  constructor(message: string, level: CardProblem['level'] = 'warning') {
    super(message)
    this.level = level
  }
}

interface Found {
  readonly take: TakeView
  /** How a card names it: `flags.jsonl` in its own overview, `judge/kept → take-5 · …` otherwise. */
  readonly source: string
}

interface Exhibit extends Found {
  readonly file: ExhibitFile
  readonly full: string
  readonly table: () => Table
}

class Resolver {
  readonly dir: string
  readonly x: ExperimentView
  /** The overview's own take, `<stage>/<take>`; `null` on Results. */
  readonly own: string | null
  /** Each file read once per answer, however many cards name it. */
  readonly tables = new Map<string, Table>()

  constructor(dir: string, x: ExperimentView, own: string | null) {
    this.dir = dir
    this.x = x
    this.own = own
  }

  takeOf(stage: string, take: string): TakeView {
    const p = this.x.stages.find((q) => q.id === stage)
    if (p === undefined) throw new Unresolved(`no stage ${stage}`)
    const id = take === KEPT ? p.kept : take
    if (id === null)
      throw new Unresolved(`${stage} has no kept take yet, so this shows nothing`, 'note')
    const found = p.takes.find((t) => t.id === id)
    if (found === undefined) throw new Unresolved(`no take ${stage}/${id}`)
    return found
  }

  found(ref: Ref): Found {
    const take = this.takeOf(ref.stage, ref.take)
    const source =
      take.path === this.own
        ? ref.name
        : ref.take === KEPT
          ? `${ref.stage}/${KEPT} → ${take.id} · ${ref.name}`
          : `${take.path} · ${ref.name}`
    return { take, source }
  }

  exhibit(ref: Ref): Exhibit {
    const { take, source } = this.found(ref)
    const file = take.exhibits.find((e) => e.name === ref.name)
    const full = pathIn(path.join(this.dir, take.stage, take.id, FILES.exhibits), ref.name)
    if (file === undefined || full === null)
      throw new Unresolved(`${take.path} filed no exhibit ${ref.name}`)
    if (file.leftOut) throw new Unresolved(leftOutSays(`${take.path}'s ${ref.name}`), 'note')
    const { format } = file
    if (format === null) throw new Unresolved(`${ref.name} is not CSV or JSONL`)
    const table = (): Table => {
      const kept = this.tables.get(full)
      if (kept !== undefined) return kept
      const read = readTable(full, format)
      this.tables.set(full, read)
      return read
    }
    return { take, source, file, full, table }
  }

  lensOf(e: Exhibit, id: string | null): Lens | null {
    if (id === null) return null
    const lens = (e.take.lenses[e.file.name] ?? []).find((l) => l.id === id)
    if (lens === undefined)
      throw new Unresolved(`${e.take.path} has no lens ${id} on ${e.file.name}`)
    return lens
  }

  /** Rows of an exhibit through a lens or none, over every row. */
  counted(c: Counted): { e: Exhibit; lens: Lens | null; picked: number[]; source: string } {
    const e = this.exhibit(c.of)
    const lens = this.lensOf(e, c.lens)
    return {
      e,
      lens,
      picked: select(e.table(), lens),
      source: lens === null ? e.source : `${e.source} · ${lens.id}`,
    }
  }

  column(e: Exhibit, col: string): number {
    const i = e.table().columns.indexOf(col)
    if (i === -1) throw new Unresolved(`${e.file.name} has no column ${col}`)
    return i
  }

  /**
   * A column's numbers over the rows picked, a row with no value left out; a value that is not
   * a number is refused by its line, because summing round it would quietly describe fewer rows.
   */
  numbers(e: Exhibit, picked: readonly number[], col: string): number[] {
    const i = this.column(e, col)
    const rows = e.table().rows
    const out: number[] = []
    for (const n of picked) {
      const v = rows[n]?.[i] ?? null
      if (v === null || v === '') continue
      const x = numberOf(v, e.file.format === 'csv')
      if (x === null)
        throw new Unresolved(
          `${e.file.name}'s ${col} on row ${n + 1} is ${JSON.stringify(v)}, not a number, so it cannot be summed up`,
        )
      out.push(x)
    }
    return out
  }

  /** A column summed up over the rows a lens or none lets through. */
  summary(s: Summed): { v: number | null; of: string } {
    const { e, picked } = this.counted(s)
    return { v: summaryOf(this.numbers(e, picked, s.column), s.as), of: e.source }
  }

  /** The row whose `match` column, or else first column, holds `key`. */
  row(e: Exhibit, key: string, match: string | null): readonly Cell[] {
    const table = e.table()
    const i = match === null ? 0 : this.column(e, match)
    const found = table.rows.find((r) => textOf(r[i]) === key)
    if (found === undefined)
      throw new Unresolved(
        `${e.file.name} has no row whose ${table.columns[i] ?? 'first column'} is ${key}`,
      )
    return found
  }

  /** An answer's scores, and the gold set's exhibit they are against. */
  score(s: Scored): { line: ScoreLine; against: string } {
    const { e, picked, source } = this.counted(s)
    const join = e.take.joins[e.file.name]
    if (join === undefined)
      throw new Unresolved(
        `${e.file.name} joins to no gold set; name one in ${e.take.path}'s ${FILES.gold}`,
      )
    const answer = s.answer ?? join.answer
    if (answer === null)
      throw new Unresolved(`${e.file.name}'s join names no answer column; give the card an answer`)
    this.column(e, answer)
    const gold = this.x.stages.flatMap((p) => p.takes).find((t) => t.path === join.gold)
    const set = gold?.gold ?? null
    if (gold === undefined || set === null) throw new Unresolved(`${join.gold} files no gold set`)
    const goldFile = gold.exhibits.find((f) => f.name === set.files)
    const full = pathIn(path.join(this.dir, gold.stage, gold.id, FILES.exhibits), set.files)
    if (goldFile?.format === null || goldFile === undefined || full === null)
      throw new Unresolved(`${join.gold} has not filed ${set.files}`)
    if (goldFile.leftOut) throw new Unresolved(leftOutSays(`${join.gold}'s ${set.files}`), 'note')
    this.column(e, set.key)
    const { labels, unsplit } = goldSetOf(full, goldFile.format, set.key)
    const label = s.label ?? answer
    const scored = scoresOf(e.table(), picked, {
      labels,
      key: set.key,
      answer,
      positive: set.positive,
    })
    if ('twice' in scored) {
      const through = s.lens === null ? '' : ` through ${s.lens}`
      // A repeated call log has a line per send, so every key is twice: said by name, since
      // "narrow it" does not say to what.
      if (e.table().columns.includes('_repeat')) {
        throw new Unresolved(
          `${e.file.name} sends each row more than once, so ${scored.twice} has an answer per send${through}; score one send with a lens whose where is {col: _repeat, op: eq, value: 1}`,
        )
      }
      throw new Unresolved(
        `${e.file.name} has two rows for ${scored.twice}${through}, so its answer is not one; narrow it with a lens`,
      )
    }
    return {
      line: { label, source: `${source} · ${answer}`, scores: scored.scores, unsplit, error: null },
      against: set.files,
    }
  }
}

const message = (err: unknown): Unresolved =>
  err instanceof Unresolved ? err : new Unresolved(err instanceof Error ? err.message : String(err))

/** Runs `f`, or records why it cannot and returns `null`. */
function attempt<T>(problems: CardProblem[], at: string, f: () => T): T | null {
  try {
    return f()
  } catch (err) {
    const u = message(err)
    problems.push({ level: u.level, at, message: u.message })
    return null
  }
}

function statOf(r: Resolver, s: StatSpec, at: string, problems: CardProblem[]): StatView {
  const failed = (source: string): StatView => ({
    label: s.label,
    source,
    value: null,
    error: problems.at(-1)?.message ?? null,
  })
  if (s.kind === 'count') {
    const c = attempt(problems, at, () => r.counted(s.count))
    if (c === null) return failed(s.count.of.name)
    return {
      label: s.label,
      source: c.source,
      value: {
        kind: 'count',
        n: c.picked.length,
        of: c.lens === null ? null : c.e.table().rows.length,
      },
      error: null,
    }
  }
  if (s.kind === 'summary') {
    const { column, as, lens } = s.summary
    const got = attempt(problems, at, () => r.summary(s.summary))
    if (got === null) return failed(s.summary.of.name)
    return {
      label: s.label,
      source: lens === null ? got.of : `${got.of} · ${lens}`,
      value: { kind: 'summary', as, column, v: got.v, of: got.of, lens },
      error: null,
    }
  }
  if (s.kind === 'score') {
    const got = attempt(problems, at, () => r.score(s.score))
    const split = got?.line.scores.find((x) => x.split === s.split)
    if (got !== null && split === undefined)
      problems.push({ level: 'warning', at, message: `the gold set has no ${s.split} split` })
    if (got === null || split === undefined) return failed(s.score.of.name)
    if (s.metric !== 'accuracy' && split.classes !== null) {
      problems.push({
        level: 'warning',
        at,
        message: `${got.against} names no positive label, so it has no ${s.metric}; use accuracy, or list the positive labels in its ${FILES.gold}`,
      })
      return failed(s.score.of.name)
    }
    const v = s.metric === 'accuracy' ? ratio(split.right, split.keys) : split[s.metric]
    return {
      label: s.label,
      source: `${got.line.source} · ${s.split}`,
      value: {
        kind: 'score',
        metric: s.metric,
        v,
        right: split.right,
        keys: split.keys,
        against: got.against,
      },
      error: null,
    }
  }
  const take = attempt(problems, at, () => r.takeOf(s.stage, s.take))
  if (take === null) return failed(`${s.stage}/${s.take}`)
  if (take.measure === null) {
    problems.push({ level: 'warning', at, message: `${take.path} has no measure` })
    return failed(take.path)
  }
  return {
    label: s.label,
    source: s.take === KEPT ? `${s.stage}/${KEPT} → ${take.id}` : take.path,
    value: { kind: 'measure', measure: take.measure },
    error: null,
  }
}

/** A step's or hop's rows, said by its lens's name or else its exhibit's. */
function flowCount(
  r: Resolver,
  counting: Counted | null,
  at: string,
  problems: CardProblem[],
): FlowCount | null {
  if (counting === null) return null
  return attempt(problems, at, () => {
    const c = r.counted(counting)
    return { n: c.picked.length, says: c.lens?.name ?? c.e.file.name }
  })
}

function hopOf(r: Resolver, h: HopSpec, at: string, problems: CardProblem[]): FlowHop {
  const before = problems.length
  const count = flowCount(r, h.count, `${at}.count`, problems)
  return {
    from: h.from,
    to: h.to,
    label: h.label,
    count,
    facts: h.facts,
    error: problems.length > before ? (problems.at(-1)?.message ?? null) : null,
  }
}

function stepOf(r: Resolver, s: StepSpec, at: string, problems: CardProblem[]): FlowStep {
  const before = problems.length
  const count = flowCount(r, s.count, `${at}.count`, problems)
  const ex = s.example
  const example =
    ex === null
      ? null
      : attempt(problems, `${at}.example`, () => {
          const e = r.exhibit(ex.of)
          const row = r.row(e, ex.key, ex.match)
          const columns = ex.columns ?? e.table().columns
          for (const c of columns) r.column(e, c)
          const at2 = (c: string): Cell => row[e.table().columns.indexOf(c)] ?? null
          return { source: e.source, row: Object.fromEntries(columns.map((c) => [c, at2(c)])) }
        })
  return {
    name: s.name,
    title: s.title,
    line: s.line,
    count,
    facts: s.facts,
    example,
    error: problems.length > before ? (problems.at(-1)?.message ?? null) : null,
  }
}

/**
 * The rows of a bar card: rows counted by a column's value, or a column summed up by it,
 * largest first, past `BARS` folded into one line.
 */
function barsOf(
  r: Resolver,
  c: Extract<CardSpec, { kind: 'bar' }>,
): Pick<Extract<CardView, { kind: 'bar' }>, 'bars' | 'rest' | 'summary' | 'source'> {
  const { e, picked, source } = r.counted(c.count)
  const i = r.column(e, c.by)
  const rows = e.table().rows
  const groups = new Map<string, number[]>()
  for (const n of picked) {
    const v = textOf(rows[n]?.[i])
    const group = groups.get(v)
    if (group === undefined) groups.set(v, [n])
    else group.push(n)
  }
  const sum = c.sum
  if (sum === null) {
    const all = [...groups]
      .map(([label, ns]) => ({ label, n: ns.length }))
      .toSorted((a, b) => b.n - a.n || a.label.localeCompare(b.label))
    const rest = all.slice(BARS)
    return {
      bars: all.slice(0, BARS),
      rest: { values: rest.length, n: rest.reduce((a, b) => a + b.n, 0) },
      summary: null,
      source: `${source} · by ${c.by}`,
    }
  }
  const of = (ns: readonly number[], as: Summary): number | null =>
    summaryOf(r.numbers(e, ns, sum.column), as)
  // A value none of whose rows has a number has nothing to draw, rather than a bar at zero.
  const all = [...groups]
    .flatMap(([label, ns]) => {
      const v = of(ns, sum.as)
      return v === null ? [] : [{ label, n: v, rows: ns }]
    })
    .toSorted((a, b) => b.n - a.n || a.label.localeCompare(b.label))
  const rest = all.slice(BARS)
  return {
    bars: all.slice(0, BARS).map(({ label, n }) => ({ label, n })),
    rest: {
      values: rest.length,
      n:
        of(
          rest.flatMap((b) => b.rows),
          sum.as,
        ) ?? 0,
    },
    summary: {
      as: sum.as,
      column: sum.column,
      by: c.by,
      all: of(picked, sum.as),
      rows: picked.length,
    },
    source: `${source} · ${sum.as} of ${sum.column} by ${c.by}`,
  }
}

function tableOf(
  r: Resolver,
  c: Extract<CardSpec, { kind: 'table' }>,
): { table: TableCard; source: string } {
  const { e, lens, picked } = r.counted(c.count)
  const join = e.take.joins[e.file.name]
  const gold =
    e.take.gold?.files === e.file.name
      ? { from: e.take.path, answer: null, leftOut: false }
      : join === undefined
        ? null
        : { from: join.gold, answer: join.answer, leftOut: join.leftOut }
  return {
    table: {
      take: e.take.path,
      exhibit: e.file.name,
      lens,
      rows: picked.length,
      describe: e.file.columns,
      gold,
      columns: c.columns === null ? null : columnsOf(r, e, c.columns),
    },
    source: e.source,
  }
}

/**
 * The columns a table card names, each one there, with the exhibit's first column put first
 * when it is left out: the grid pins its key column, and a row is opened by its key.
 */
function columnsOf(r: Resolver, e: Exhibit, named: readonly string[]): string[] {
  for (const c of named) r.column(e, c)
  const key = e.table().columns[0]
  return key === undefined || named.includes(key)
    ? [...named.filter((c) => c === key), ...named.filter((c) => c !== key)]
    : [key, ...named]
}

const plain = (lines: readonly string[]): (readonly SyntaxRun[])[] =>
  lines.map((text) => (text === '' ? [] : [{ text, hue: null }]))

function codeOf(
  r: Resolver,
  c: Extract<CardSpec, { kind: 'code' }>,
  at: string,
  problems: CardProblem[],
): { lines: (readonly SyntaxRun[])[]; source: string } {
  if (c.file !== null) {
    const { at: ref, from, to } = c.file
    const { take, source } = r.found(ref)
    const file = take.files.find((f) => f.path === ref.name)
    if (file?.leftOut === true)
      throw new Unresolved(leftOutSays(`${take.path}'s ${ref.name}`), 'note')
    const full = pathIn(path.join(r.dir, take.stage, take.id), ref.name)
    if (file === undefined || full === null || !file.text)
      throw new Unresolved(`${take.path} has no text file ${ref.name}`)
    const all = linesOf(fs.readFileSync(full, 'utf8'))
    if (to > all.length || from > to)
      throw new Unresolved(
        `${ref.name} has ${all.length} lines, so ${from}-${to} is not a range of them`,
      )
    const lines = all.slice(from - 1, to)
    const now = rangeHash(lines)
    // Held to its hash as a range in files.yaml is, since an edit above it moves other lines under it.
    if (c.hash === null)
      problems.push({
        level: 'warning',
        at,
        message: `no hash on ${ref.name} ${from}-${to}; add hash: "${now}"`,
      })
    else if (c.hash !== now)
      problems.push({
        level: 'warning',
        at,
        message: `${ref.name} ${from}-${to} changed after the card was written: point it at the lines it means, then write hash: "${now}"`,
      })
    return {
      lines: syntaxOf(ref.name, lines),
      source: `${source} · ${from === to ? from : `${from}–${to}`}`,
    }
  }
  const cell = c.cell
  if (cell === null) throw new Unresolved('a code card shows a file or a row’s cell')
  const e = r.exhibit(cell.of)
  const row = r.row(e, cell.key, cell.match)
  const text = textOf(row[r.column(e, cell.column)])
  const source = `${e.source} · ${cell.key} · ${cell.column}`
  const lines = text.split('\n')
  if (cell.lang !== null) {
    const runs = highlight(text, cell.lang)
    return {
      lines: lines.map((l, i) =>
        l === '' ? [] : spansOf(l, runs?.[i]).map((s) => ({ text: s.text, hue: s.hue })),
      ),
      source,
    }
  }
  const guessed = snippetOf(text)
  return { lines: guessed.lang === null ? plain(lines) : [...guessed.lines], source }
}

function scoresCard(
  r: Resolver,
  c: Extract<CardSpec, { kind: 'scores' }>,
  at: string,
  problems: CardProblem[],
  error: () => string | null,
): Omit<Extract<CardView, { kind: 'scores' }>, 'title' | 'wide'> {
  const lines = c.of.map((s, i): ScoreLine => {
    const line = attempt(problems, `${at}.of.${i}`, () => r.score(s))?.line ?? null
    const label = s.label ?? s.answer ?? s.of.name
    if (line === null) {
      return {
        label,
        source: s.of.name,
        scores: [],
        unsplit: false,
        error: problems.at(-1)?.message ?? null,
      }
    }
    const scores = line.scores.filter((x) => c.split === null || x.split === c.split)
    if (scores.length === 0)
      problems.push({
        level: 'warning',
        at,
        message: `the gold set has no ${c.split ?? ''} split`,
      })
    return { ...line, label: s.label ?? line.label, scores }
  })
  // A card whose every answer failed draws nothing; one that failed in part draws the rest.
  const all = lines.every((l) => l.error !== null)
  return { kind: 'scores', source: c.split, error: all ? error() : null, lines }
}

/** One card, its numbers worked out, and what kept any part of it from being drawn. */
function cardOf(r: Resolver, c: CardSpec, at: string, problems: CardProblem[]): CardView {
  const base = { title: c.title, wide: c.wide }
  const before = problems.length
  const error = (): string | null =>
    problems.length > before ? (problems.at(-1)?.message ?? null) : null
  switch (c.kind) {
    case 'stats': {
      const stats = c.stats.map((s, i) => statOf(r, s, `${at}.stats.${i}`, problems))
      return { ...base, kind: 'stats', source: null, error: null, stats }
    }
    case 'bar': {
      const got = attempt(problems, at, () => barsOf(r, c))
      return {
        ...base,
        kind: 'bar',
        source: got?.source ?? null,
        error: error(),
        bars: got?.bars ?? [],
        rest: got?.rest ?? { values: 0, n: 0 },
        summary: got?.summary ?? null,
      }
    }
    case 'scores':
      return { ...base, ...scoresCard(r, c, at, problems, error) }
    case 'flow': {
      const steps = c.steps.map((s, i) => stepOf(r, s, `${at}.steps.${i}`, problems))
      const hops = c.hops.map((h, i) => hopOf(r, h, `${at}.hops.${i}`, problems))
      return { ...base, kind: 'flow', source: null, error: null, steps, hops, paths: c.paths }
    }
    case 'table': {
      const got = attempt(problems, at, () => tableOf(r, c))
      return {
        ...base,
        kind: 'table',
        source: got?.source ?? null,
        error: error(),
        table: got?.table ?? null,
      }
    }
    case 'code': {
      const got = attempt(problems, at, () => codeOf(r, c, at, problems))
      return {
        ...base,
        kind: 'code',
        source: got?.source ?? null,
        error: got === null ? error() : null,
        lines: got?.lines ?? [],
      }
    }
    case 'findings':
      return {
        ...base,
        kind: 'findings',
        source: null,
        error: null,
        items: c.items,
        mark: c.mark,
        unknowns: null,
        stage: null,
      }
    case 'text':
      return { ...base, kind: 'text', source: null, error: null, text: c.text, mark: c.mark }
    default:
      return c satisfies never
  }
}

/**
 * The cards of an overview, `own` being its take, or of Results, with `own` `null`. Each
 * problem names its card, as `check` reports it.
 */
export function resolveCards(
  dir: string,
  x: ExperimentView,
  cards: readonly CardSpec[],
  own: string | null,
): { cards: CardView[]; problems: CardProblem[] } {
  const r = new Resolver(dir, x, own)
  const problems: CardProblem[] = []
  const views = cards.map((c, i) => cardOf(r, c, `cards.${i}`, problems))
  return { cards: views, problems }
}

/**
 * What only working a card's numbers out can say: an exhibit, lens or column it names that is
 * not there, an answer two rows give, code that moved under its hash. The server works them
 * out the same way when the page asks, so what `check` says is what the card would show.
 * `check` adds these to what the loader found; they need every row, which the loader never reads.
 */
export function checkCards(dir: string, name: string, loaded: Loaded): Diagnostic[] {
  type Of = readonly [where: string, cards: readonly CardSpec[], own: string | null]
  const { overviews, results } = loaded.cards
  const files: Of[] = [
    ...[...overviews].map(
      ([take, cards]): Of => [`${name}/${take}/${FILES.overview}`, cards, take],
    ),
    ...(results === null ? [] : [[`${name}/${FILES.results}`, results, null] satisfies Of]),
  ]
  return files.flatMap(([where, cards, own]) =>
    resolveCards(dir, loaded.view, cards, own).problems.map(
      (p): Diagnostic => ({ level: p.level, where, message: `${p.at}: ${p.message}` }),
    ),
  )
}
