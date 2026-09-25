import path from 'node:path'
import { hunksOf } from '../git/hunks.ts'
import { asString, parseArgs } from '../lib/args.ts'
import { UsageError } from '../lib/errors.ts'
import { structural } from '../record/check.ts'
import { coverage } from '../record/coverage.ts'
import { loadRecord } from '../record/load.ts'
import type { Problem } from '../record/problems.ts'
import { formatProblem } from '../record/problems.ts'
import type { Walkdown } from '../record/schema.ts'
import type { Sources } from '../record/source.ts'

export type Checked =
  | { ok: true; record: Walkdown; sources: Sources; problems: Problem[] }
  | { ok: false; problems: Problem[] }

/**
 * Everything `check` knows without a repository: the schema, then what the schema cannot
 * say. `read` runs the same two, so a record `check` refuses is one `read` refuses too.
 */
export function checkRecord(folder: string): Checked {
  const loaded = loadRecord(folder)
  if (!loaded.ok) return loaded
  const problems = structural(loaded.record, loaded.sources)
  return problems.some((p) => p.level === 'error')
    ? { ok: false, problems }
    : { ok: true, record: loaded.record, sources: loaded.sources, problems }
}

/** Errors first, then warnings, one line each. `build` prints the same lines as `check`. */
export function printProblems(problems: readonly Problem[]): void {
  for (const p of problems.filter((q) => q.level === 'error')) {
    console.log(`error    ${formatProblem(p)}`)
  }
  for (const p of problems.filter((q) => q.level === 'warning')) {
    console.log(`warning  ${formatProblem(p)}`)
  }
}

export function check(argv: string[]): void {
  const { flags, positional } = parseArgs(argv)
  const file = positional[0]
  if (file === undefined) throw new UsageError('walkdown check <record> [--repo <dir>]')
  const repo = asString(flags['repo'])

  const checked = checkRecord(path.resolve(file))
  const problems = [...checked.problems]
  if (checked.ok && repo !== undefined) {
    problems.push(
      ...coverage(
        checked.record,
        checked.sources,
        hunksOf(path.resolve(repo), checked.record.commit),
      ),
    )
  }

  printProblems(problems)
  const errors = problems.filter((p) => p.level === 'error')
  const warnings = problems.filter((p) => p.level === 'warning')
  if (errors.length > 0) {
    console.log(`\n${file}: ${errors.length} error${errors.length === 1 ? '' : 's'}`)
    process.exitCode = 1
    return
  }
  const note = repo === undefined ? ' — hunk ids and coverage not checked; pass --repo <dir>' : ''
  console.log(
    `${warnings.length > 0 ? '\n' : ''}${file}: ok${warnings.length > 0 ? `, ${warnings.length} warning${warnings.length === 1 ? '' : 's'}` : ''}${note}`,
  )
}
