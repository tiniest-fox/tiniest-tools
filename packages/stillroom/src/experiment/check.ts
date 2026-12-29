import fs from 'node:fs'
import path from 'node:path'
import type { Diagnostic } from '@tiniestfox/kit/report'
import { pathIn } from '../exhibit/files.ts'
import { goldSetOf, textOf, type GoldSet } from '../exhibit/gold.ts'
import { columnsOf, readTable, recordsOf } from '../exhibit/table.ts'
import { FILES } from './format.ts'
import { loadExperiment, type Loaded } from './load.ts'
import { GOLD_COLUMNS, type ExhibitFile, type Lens, type TakeView } from './model.ts'
import { CALL_LOG_COLUMNS, callLineProblem, exhibitOf, readPipeline } from './pipeline.ts'

/*
 * `check`: everything the loader found, and what only a look inside an exhibit can say —
 * a lens naming a column its exhibit does not have. The page would draw that column empty
 * and filter every row out, which reads as "nothing matched" rather than as a typo. The same
 * holds for a gold set's columns and a join's key and answer, and for gold keys and labels the
 * joined rows never have.
 *
 * The same holds for a column `files.yaml` describes that its exhibit does not have: the
 * sentence would sit on no column.
 *
 * And what only the files' times can say: a file `files.yaml` describes changed after
 * `files.yaml` was, so its note may describe code the take no longer has. `take` keeps file
 * times when it copies, so a fresh take is not stale.
 *
 * And a recorded call log that is not one: `run` refuses a step whose table is not, but the
 * exhibit is a file, and the page would draw blocks from whatever it holds.
 */

export function checkExperiment(dir: string, name: string): Loaded {
  const loaded = loadExperiment(dir, name)
  const more: Diagnostic[] = []
  for (const take of loaded.view.stages.flatMap((p) => p.takes)) {
    const exhibitsDir = path.join(dir, take.stage, take.id, FILES.exhibits)
    const where = `${name}/${take.path}/${FILES.lenses}`
    for (const [exhibit, lenses] of Object.entries(take.lenses)) {
      const file = take.exhibits.find((e) => e.name === exhibit)
      const full = pathIn(exhibitsDir, exhibit)
      if (file === undefined || full === null || file.leftOut) continue
      if (file.format === null) {
        more.push({
          level: 'warning',
          where,
          message: `${exhibit}: only CSV and JSONL are drawn as tables, so its lenses are never shown`,
        })
        continue
      }
      const columns = new Set(columnsOf(full, file.format))
      for (const lens of lenses) more.push(...missingColumns(lens, columns, exhibit, where))
    }
    more.push(...describedColumns(dir, name, take))
    more.push(
      ...goldProblems(
        dir,
        name,
        take,
        loaded.view.stages.flatMap((p) => p.takes),
      ),
    )
    more.push(...staleNotes(dir, name, take))
    more.push(...recordedProblems(dir, name, take))
  }
  return { ...loaded, problems: [...loaded.problems, ...more] }
}

function tableAt(
  dir: string,
  take: TakeView,
  exhibit: string,
): { file: ExhibitFile; full: string } | null {
  const file = take.exhibits.find((e) => e.name === exhibit)
  const full = pathIn(path.join(dir, take.stage, take.id, FILES.exhibits), exhibit)
  return file === undefined || full === null || file.leftOut ? null : { file, full }
}

/** A gold set missing its fixed columns, labelled twice or split oddly; a join missing its columns. */
function goldProblems(
  dir: string,
  name: string,
  take: TakeView,
  takes: readonly TakeView[],
): Diagnostic[] {
  const where = `${name}/${take.path}/${FILES.gold}`
  const out: Diagnostic[] = []
  const say = (message: string): void => {
    out.push({ level: 'warning', where, message })
  }
  const own = take.gold === null ? null : tableAt(dir, take, take.gold.files)
  if (take.gold !== null && own !== null) {
    if (own.file.format === null) say(`${take.gold.files}: a gold set is a CSV or JSONL exhibit`)
    else {
      const set = goldSetOf(own.full, own.file.format, take.gold.key)
      for (const col of set.missing) say(`${take.gold.files}: a gold set needs a "${col}" column`)
      if (set.twice.length > 0)
        say(
          `${take.gold.files}: labelled more than once: ${set.twice.join(', ')}; the first is used`,
        )
      const odd = [...set.labels.values()].filter(
        (l) => l.split !== 'tune' && l.split !== 'holdout',
      )
      if (odd.length > 0)
        say(
          `${take.gold.files}: ${odd.length} labels have a ${GOLD_COLUMNS.split} other than tune or holdout, so no split filter shows them`,
        )
    }
  }
  for (const [exhibit, join] of Object.entries(take.joins)) {
    const at = tableAt(dir, take, exhibit)
    const gold = takes.find((t) => t.path === join.gold)?.gold
    if (at === null || gold === null || gold === undefined) continue
    if (at.file.format === null) {
      say(`${exhibit}: only CSV and JSONL are drawn as tables, so it is never joined`)
      continue
    }
    const columns = new Set(columnsOf(at.full, at.file.format))
    if (!columns.has(gold.key))
      say(`${exhibit}: joins on "${gold.key}", the gold set's key, which the file does not have`)
    if (join.answer !== null && !columns.has(join.answer))
      say(`${exhibit}: answer "${join.answer}" names a column the file does not have`)
    const goldTake = takes.find((t) => t.path === join.gold)
    const set = goldTake === undefined ? null : goldSetIn(dir, goldTake)
    // A trial holds a sample of the rows, so most labels match none of them by design. A
    // labelled run is checked: it holds every labelled row the table it cut has, so a label
    // no row matches is one the cut table never had.
    if (set === null || take.kind === 'trial' || !columns.has(gold.key)) continue
    const answer = join.answer !== null && columns.has(join.answer) ? join.answer : null
    for (const message of joinedProblems(at.full, at.file.format, gold.key, answer, set)) {
      say(`${exhibit}: ${message}`)
    }
  }
  return out
}

function goldSetIn(dir: string, take: TakeView): GoldSet | null {
  if (take.gold === null) return null
  const own = tableAt(dir, take, take.gold.files)
  if (own === null || own.file.format === null) return null
  const set = goldSetOf(own.full, own.file.format, take.gold.key)
  return set.missing.length > 0 ? null : set
}

const some = (items: readonly string[]): string =>
  items.length > 5 ? `${items.slice(0, 5).join(', ')}, …` : items.join(', ')

/**
 * What only the joined rows can say: labels whose key no row has, which the page would never
 * mark, and label values the answer never takes, so every row with one reads as disagreeing
 * — `true` beside `yes`, or `Keep` beside `keep`.
 */
function joinedProblems(
  file: string,
  format: NonNullable<ExhibitFile['format']>,
  key: string,
  answer: string | null,
  set: GoldSet,
): string[] {
  const table = readTable(file, format)
  const valuesOf = (col: string): Set<string> => {
    const i = table.columns.indexOf(col)
    return new Set(table.rows.map((row) => textOf(row[i])))
  }
  const out: string[] = []
  const keys = valuesOf(key)
  const unmatched = [...set.labels.keys()].filter((k) => !keys.has(k))
  if (unmatched.length > 0) {
    out.push(
      `${unmatched.length} of ${set.labels.size} gold keys match no row's "${key}", so they are never marked: ${some(unmatched)}`,
    )
  }
  if (answer !== null) {
    const answers = valuesOf(answer)
    // A label is never matched when no key filed under it has an answer the gold set accepts.
    const taken = new Map<string, boolean>()
    for (const l of set.labels.values()) {
      const any = [l.label, ...l.also].some((v) => answers.has(v))
      taken.set(l.label, (taken.get(l.label) ?? false) || any)
    }
    const never = [...taken].flatMap(([l, any]) => (any ? [] : [l]))
    if (never.length > 0) {
      out.push(
        `"${answer}" is never ${some(never.map((l) => `"${l}"`))}, a label the gold set uses, so a row labelled so always disagrees`,
      )
    }
  }
  return out
}

/**
 * A file `files.yaml` says something about that changed after `files.yaml` did. A range's hash
 * says exactly when its lines moved; a note has no hash, so the files' times are all there is.
 */
function staleNotes(dir: string, name: string, take: TakeView): Diagnostic[] {
  const takeDir = path.join(dir, take.stage, take.id)
  const filed = path.join(takeDir, FILES.files)
  if (!fs.existsSync(filed)) return []
  const written = fs.statSync(filed).mtimeMs
  return take.files.flatMap((f): Diagnostic[] => {
    if (f.leftOut || (f.note === null && f.ranges.length === 0)) return []
    const full = path.join(takeDir, f.path)
    if (fs.statSync(full).mtimeMs <= written) return []
    return [
      {
        level: 'warning',
        where: `${name}/${take.path}/${FILES.files}`,
        message: `${f.path} changed after ${FILES.files} was written: say what it does now`,
      },
    ]
  })
}

/** A column `files.yaml` describes that its exhibit does not have. */
function describedColumns(dir: string, name: string, take: TakeView): Diagnostic[] {
  const where = `${name}/${take.path}/${FILES.files}`
  const exhibitsDir = path.join(dir, take.stage, take.id, FILES.exhibits)
  return take.exhibits.flatMap((file): Diagnostic[] => {
    const full = pathIn(exhibitsDir, file.name)
    const described = Object.keys(file.columns)
    if (file.leftOut || file.format === null || full === null || described.length === 0) return []
    const columns = new Set(columnsOf(full, file.format))
    // stillroom's own sentences on a call log cover columns a log may not have, such as tokens.
    const theirs = described.filter((c) => !columns.has(c) && !(c in CALL_LOG_COLUMNS))
    return theirs.map((col) => ({
      level: 'warning',
      where,
      message: `${FILES.exhibits}/${file.name}: columns names "${col}", which the file does not have`,
    }))
  })
}

function missingColumns(
  lens: Lens,
  columns: ReadonlySet<string>,
  exhibit: string,
  where: string,
): Diagnostic[] {
  const sort = lens.sort === null ? [] : [lens.sort.col]
  const named = new Set([...lens.where.map((w) => w.col), ...sort, ...(lens.columns ?? [])])
  return [...named]
    .filter((col) => !columns.has(col))
    .map((col) => ({
      level: 'warning',
      where,
      message: `${exhibit}: lens ${lens.id} names column "${col}", which the file does not have`,
    }))
}

/** The most lines of one recorded call log that `check` names; the rest are counted. */
const NAMED_LINES = 3

/** Lines of a recorded call log that are not calls, so its blocks would count them wrong. */
function recordedProblems(dir: string, name: string, take: TakeView): Diagnostic[] {
  const takeDir = path.join(dir, take.stage, take.id)
  const steps = readPipeline(takeDir)?.pipeline?.steps ?? []
  return steps.flatMap((step): Diagnostic[] => {
    if (step.kind !== 'script' || step.recorded !== true) return []
    const exhibit = exhibitOf(step.writes)
    const file = path.join(takeDir, FILES.exhibits, exhibit)
    if (!fs.existsSync(file)) return []
    const where = `${name}/${take.path}/${FILES.exhibits}/${exhibit}`
    const { rows, bad } = recordsOf(file, 'jsonl')
    if (bad !== null) {
      return [{ level: 'error', where, message: `line ${bad} is not a JSON object` }]
    }
    const lines = rows.flatMap((row, i) => {
      const problem = callLineProblem(row)
      return problem === null ? [] : [`line ${i + 1} ${problem}`]
    })
    if (lines.length === 0) return []
    const more = lines.length - NAMED_LINES
    const named = lines.slice(0, NAMED_LINES).join('; ')
    return [
      {
        level: 'error',
        where,
        message: `a recorded call log: ${named}${more > 0 ? `; and ${more} more lines` : ''}`,
      },
    ]
  })
}
