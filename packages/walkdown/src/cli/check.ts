import path from 'node:path'
import type { RecordCode } from '../git/hunks.ts'
import { recordCode } from '../git/hunks.ts'
import { asString, parseArgs } from '@tiniestfox/kit/args'
import { UsageError } from '@tiniestfox/kit/errors'
import type { Loaded } from '../record/check.ts'
import { structural } from '../record/check.ts'
import { coverage } from '../record/coverage.ts'
import { loadRecord } from '../record/load.ts'
import type { Walkdown } from '../record/schema.ts'
import { sourceFiles } from '../record/walk.ts'
import type { Problem } from '../record/problems.ts'
import { toDiagnostic } from '../record/problems.ts'
import { asBoolean } from '@tiniestfox/kit/args'
import { diagnostics, failed, json, formatReport, summary } from '@tiniestfox/kit/report'

export type Checked =
  | ({ ok: true; problems: Problem[] } & Loaded)
  | { ok: false; problems: Problem[] }

/**
 * Everything `check` knows without a repository: the schema, then what the schema cannot
 * say. `read` runs the same two, so a record `check` refuses is one `read` refuses too.
 */
export function checkRecord(folder: string): Checked {
  const loaded = loadRecord(folder)
  if (!loaded.ok) return loaded
  const problems = structural(loaded)
  return problems.some((p) => p.level === 'error')
    ? { ok: false, problems }
    : { ...loaded, problems }
}

/** The code a record resolves against in `repo`: `check --repo`, `read --repo` and `build` share it. */
export const codeOf = (repo: string, record: Walkdown): RecordCode =>
  recordCode(path.resolve(repo), record, sourceFiles(record))

/** Errors first, then warnings, one line each. `build` and `read` print the same lines as `check`. */
export function printProblems(problems: readonly Problem[]): void {
  if (problems.length > 0) console.log(formatReport(diagnostics(problems.map(toDiagnostic))))
}

export function check(argv: string[]): void {
  const { flags, positional } = parseArgs(argv, { booleans: ['json'] })
  const file = positional[0]
  if (file === undefined) throw new UsageError('check takes the record folder to check')
  const repo = asString(flags['repo'])

  const checked = checkRecord(path.resolve(file))
  const problems = [...checked.problems]
  if (checked.ok && repo !== undefined) {
    problems.push(...coverage(checked.record, checked.sources, codeOf(repo, checked.record)))
  }
  const found = problems.map(toDiagnostic)
  if (failed(found)) process.exitCode = 1
  const covered = repo !== undefined
  if (asBoolean(flags['json'])) {
    console.log(json({ record: file, ok: !failed(found), covered, diagnostics: found }))
    return
  }
  const note =
    covered || failed(found) ? undefined : 'hunk ids and coverage not checked; pass --repo <dir>'
  const lines = diagnostics(found)
  console.log(
    formatReport([...lines, ...(lines.length > 0 ? [''] : []), summary(file, found, note)]),
  )
}
