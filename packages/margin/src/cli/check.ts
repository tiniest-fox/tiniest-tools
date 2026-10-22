import { asBoolean, parseArgs } from '@tiniestfox/kit/args'
import type { Diagnostic } from '@tiniestfox/kit/report'
import { diagnostics, failed, formatReport, json, summary } from '@tiniestfox/kit/report'
import fs from 'node:fs'
import { cover, overlaps } from '../record/cover.ts'
import { glossaryProblems } from '../record/glossary.ts'
import { folderFiles, loadRecord } from '../record/load.ts'
import { toDiagnostic } from '../record/problems.ts'
import { readCode } from '../ref/code.ts'
import type { Target } from './target.ts'
import { targetOf } from './target.ts'

/*
 * `margin check` reads the record folder and lays it over the pull request's diff: every
 * problem at its file and line, notes that overlap among them, the glossary's words claimed
 * twice and its terms nothing uses, and as notes the changed lines
 * no group names, which the page puts under Other. `push` runs the same check and refuses on
 * an error.
 */

/** What the record says against the diff, as diagnostics. */
export function checkRecord(t: Target): Diagnostic[] {
  if (!fs.existsSync(t.dir)) {
    return [
      {
        level: 'error',
        where: null,
        message: `no record folder at ${t.dir}: write index.md there`,
      },
    ]
  }
  const loaded = loadRecord(folderFiles(t.dir))
  if (!loaded.ok) return loaded.problems.map(toDiagnostic)
  const paths = loaded.record.groups.flatMap((g) => g.pieces.map((p) => p.path))
  const code = readCode(t.repo, t.base, t.head, { paths })
  const covered = cover(loaded.record, code)
  return [
    ...covered.problems.map(toDiagnostic),
    ...overlaps(loaded.record, code).map(toDiagnostic),
    ...glossaryProblems(loaded.record).map(toDiagnostic),
    ...covered.uncovered.map(
      (u): Diagnostic => ({
        level: 'note',
        where: u.path,
        message: `changed lines no group names, left for Other: ${u.lines.join(', ')}`,
      }),
    ),
  ]
}

export async function check(argv: string[], cwd: string): Promise<void> {
  const { flags, positional } = parseArgs(argv, { booleans: ['json'] })
  const t = await targetOf(flags, positional, cwd, false)
  const found = checkRecord(t)
  if (asBoolean(flags['json'])) console.log(json(found))
  else
    console.log(
      formatReport([
        ...diagnostics(found),
        ...(found.length > 0 ? [''] : []),
        summary(t.dir, found),
      ]),
    )
  if (failed(found)) process.exitCode = 1
}
