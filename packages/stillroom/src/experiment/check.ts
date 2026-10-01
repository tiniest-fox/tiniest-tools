import path from 'node:path'
import type { Diagnostic } from '@tiniestfox/kit/report'
import { exhibitPath } from '../exhibit/files.ts'
import { columnsOf } from '../exhibit/table.ts'
import { FILES } from './format.ts'
import { loadExperiment, type Loaded } from './load.ts'
import type { Lens } from './model.ts'

/*
 * `check`: everything the loader found, and what only a look inside an exhibit can say —
 * a lens naming a column its exhibit does not have. The page would draw that column empty
 * and filter every row out, which reads as "nothing matched" rather than as a typo.
 */

export function checkExperiment(dir: string, name: string): Loaded {
  const loaded = loadExperiment(dir, name)
  const more: Diagnostic[] = []
  for (const take of loaded.view.phases.flatMap((p) => p.takes)) {
    const exhibitsDir = path.join(dir, take.phase, take.id, FILES.exhibits)
    const where = `${name}/${take.path}/${FILES.lenses}`
    for (const [exhibit, lenses] of Object.entries(take.lenses)) {
      const file = take.exhibits.find((e) => e.name === exhibit)
      const full = exhibitPath(exhibitsDir, exhibit)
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
  }
  return { view: loaded.view, problems: [...loaded.problems, ...more] }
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
