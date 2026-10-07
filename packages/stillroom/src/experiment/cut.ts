import fs from 'node:fs'
import path from 'node:path'
import { UsageError } from '@tiniestfox/kit/errors'
import type { z } from 'zod'
import { formatOf, pathIn } from '../exhibit/files.ts'
import { goldSetOf, type GoldSet } from '../exhibit/gold.ts'
import type { Row } from '../exhibit/table.ts'
import { FILES, goldFile } from './format.ts'
import { hashFile, hashText } from './hash.ts'
import type { RunKind } from './model.ts'
import type { Pipeline } from './pipeline.ts'
import { StepFailed, trialRows, valueText } from './steps.ts'
import { parseYaml, yamlProblem } from './yaml.ts'

/*
 * The cut a trial or labelled run makes to the pipeline's `rows` table. Everything it needs is
 * read before the first step runs, so a labelled run with no gold set to cut to is refused
 * rather than run for nothing.
 *
 * A labelled run keeps the rows the gold set labels, both splits: the page already filters by
 * split, and a run of one split would make the other's verdict a second run away. The gold set
 * is the one the take's `gold.yaml` joins name, so it is named once, where the page reads it.
 */

export interface Cut {
  readonly kind: Exclude<RunKind, 'full'>
  /** The table it cuts, keeping its name. */
  readonly table: string
  /**
   * What the cut depends on, beside the rows it is given: folded into the fingerprint of the
   * step whose table it cuts, so a full run never reuses a trial's rows.
   */
  readonly fingerprint: string
  readonly apply: (rows: readonly Row[]) => Row[]
}

interface Labels {
  /** `<stage>/<take>`, as the join names it. */
  readonly gold: string
  readonly key: string
  readonly set: GoldSet
  readonly hash: string
}

export function cutOf(
  kind: RunKind,
  pipeline: Pipeline,
  takeDir: string,
  experimentDir: string,
): Cut | null {
  if (kind === 'full') return null
  const table = pipeline.rows
  if (table === null) {
    throw new UsageError(
      `--${kind} cuts the table ${FILES.pipeline} names in rows, and it names none`,
    )
  }
  if (kind === 'trial') {
    return {
      kind,
      table,
      fingerprint: hashText(JSON.stringify({ kind, trial: pipeline.trial })),
      apply: (rows) => trialRows(rows, pipeline.trial),
    }
  }
  const labels = goldSetsOf(takeDir, experimentDir)
  return {
    kind,
    table,
    fingerprint: hashText(JSON.stringify({ kind, gold: labels.map((l) => [l.key, l.hash]) })),
    apply: (rows) => labelledRows(table, rows, labels),
  }
}

function labelledRows(table: string, rows: readonly Row[], labels: readonly Labels[]): Row[] {
  // Refused rather than cut to nothing: an empty table would run every step after it on no
  // rows and read as a take that found nothing.
  for (const l of labels) {
    if (rows.length > 0 && !rows.some((row) => l.key in row)) {
      throw new StepFailed(
        `${table} has no "${l.key}" column, the key of ${l.gold}'s gold set, so a labelled run cannot pick its rows`,
      )
    }
  }
  return rows.filter((row) => labels.some((l) => l.set.labels.has(valueText(row[l.key]))))
}

/** Every gold set the take's joins name, once each, or why a labelled run cannot have one. */
function goldSetsOf(takeDir: string, experimentDir: string): Labels[] {
  const own = goldYaml(takeDir, 'this take')
  const golds = [...new Set(Object.values(own?.joins ?? {}).map((j) => j.gold))]
  if (golds.length === 0) {
    throw new UsageError(
      `--labelled keeps the rows of the gold set this take's ${FILES.gold} joins to, and it joins to none`,
    )
  }
  return golds.map((gold) => {
    const file = goldYaml(path.join(experimentDir, gold), gold)
    if (file?.files === undefined || file.key === undefined) {
      throw new UsageError(`--labelled: ${gold} files no gold set`)
    }
    const full = pathIn(path.join(experimentDir, gold, FILES.exhibits), file.files)
    const format = formatOf(file.files)
    if (full === null || format === null || !fs.existsSync(full)) {
      throw new UsageError(`--labelled: ${gold} has no exhibit ${file.files}; has it been run?`)
    }
    const set = goldSetOf(full, format, file.key)
    if (set.missing.length > 0) {
      throw new UsageError(
        `--labelled: ${gold}'s ${file.files} has no ${set.missing.map((c) => `"${c}"`).join(', ')} column`,
      )
    }
    return { gold, key: file.key, set, hash: hashFile(full) }
  })
}

function goldYaml(dir: string, where: string): z.infer<typeof goldFile> | null {
  const file = path.join(dir, FILES.gold)
  if (!fs.existsSync(file)) return null
  const parsed = parseYaml(fs.readFileSync(file, 'utf8'))
  if (!parsed.ok) throw new UsageError(`${where}/${FILES.gold}: ${yamlProblem(parsed)}`)
  const result = goldFile.safeParse(parsed.value)
  if (!result.success) {
    throw new UsageError(
      `${where}/${FILES.gold}: ${result.error.issues.map((i) => i.message).join('; ')}`,
    )
  }
  return result.data
}
