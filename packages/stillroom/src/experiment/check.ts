import fs from 'node:fs'
import path from 'node:path'
import type { Diagnostic } from '@tiniestfox/kit/report'
import { pathIn } from '../exhibit/files.ts'
import { goldSetOf } from '../exhibit/gold.ts'
import { columnsOf } from '../exhibit/table.ts'
import { FILES, TAKE_OWN } from './format.ts'
import { loadExperiment, type Loaded } from './load.ts'
import { GOLD_COLUMNS, type ExhibitFile, type Lens, type TakeView } from './model.ts'

/*
 * `check`: everything the loader found, and what only a look inside an exhibit can say —
 * a lens naming a column its exhibit does not have. The page would draw that column empty
 * and filter every row out, which reads as "nothing matched" rather than as a typo. The same
 * holds for a gold set's columns and a join's key and answer.
 *
 * And what only the files' times can say: code changed after `how.md` was, so the
 * explanation may describe code the take no longer has. `take` keeps file times when it
 * copies, so a fresh take is not stale.
 */

export function checkExperiment(dir: string, name: string): Loaded {
  const loaded = loadExperiment(dir, name)
  const more: Diagnostic[] = []
  for (const take of loaded.view.phases.flatMap((p) => p.takes)) {
    const exhibitsDir = path.join(dir, take.phase, take.id, FILES.exhibits)
    const where = `${name}/${take.path}/${FILES.lenses}`
    for (const [exhibit, lenses] of Object.entries(take.lenses)) {
      const file = take.exhibits.find((e) => e.name === exhibit)
      const full = pathIn(exhibitsDir, exhibit)
      if (file === undefined || full === null) continue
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
    more.push(
      ...goldProblems(
        dir,
        name,
        take,
        loaded.view.phases.flatMap((p) => p.takes),
      ),
    )
    more.push(...staleHow(dir, name, take))
  }
  return { view: loaded.view, problems: [...loaded.problems, ...more] }
}

function tableAt(
  dir: string,
  take: TakeView,
  exhibit: string,
): { file: ExhibitFile; full: string } | null {
  const file = take.exhibits.find((e) => e.name === exhibit)
  const full = pathIn(path.join(dir, take.phase, take.id, FILES.exhibits), exhibit)
  return file === undefined || full === null ? null : { file, full }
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
  }
  return out
}

/**
 * The take's code: every file at its top level that is not one of stillroom's. A snippet
 * names some of them, but prose describes the rest, so any of them changing can leave the
 * explanation behind.
 */
const STILLROOM_FILES: ReadonlySet<string> = new Set([
  ...TAKE_OWN,
  FILES.how,
  FILES.lenses,
  FILES.inputs,
  FILES.inputNotes,
  FILES.gold,
])

function staleHow(dir: string, name: string, take: TakeView): Diagnostic[] {
  if (take.how === null) return []
  const takeDir = path.join(dir, take.phase, take.id)
  const how = fs.statSync(path.join(takeDir, FILES.how)).mtimeMs
  const snippets = take.how.parts.flatMap((p) => (p.kind === 'snippet' ? [p.file] : []))
  const code = fs
    .readdirSync(takeDir, { withFileTypes: true })
    .filter((e) => e.isFile() && !e.name.startsWith('.') && !STILLROOM_FILES.has(e.name))
    .map((e) => e.name)
  return [...new Set([...snippets, ...code])].flatMap((file) => {
    const full = pathIn(takeDir, file)
    if (full === null || !fs.existsSync(full) || fs.statSync(full).mtimeMs <= how) return []
    return [
      {
        level: 'warning',
        where: `${name}/${take.path}/${FILES.how}`,
        message: `${file} changed after ${FILES.how} was written: say how the code works now`,
      },
    ]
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
