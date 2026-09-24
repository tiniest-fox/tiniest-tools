import path from 'node:path'
import { hunksOf } from '../git/hunks.ts'
import { asString, parseArgs } from '../lib/args.ts'
import { UsageError } from '../lib/errors.ts'
import { formatProblem } from '../record/problems.ts'
import { buildView } from '../view/model.ts'
import { renderText } from '../view/text.ts'
import { checkRecord } from './check.ts'

export function read(argv: string[]): void {
  const { flags, positional } = parseArgs(argv)
  const file = positional[0]
  if (file === undefined) throw new UsageError('walkdown read <record.yaml> [--repo <dir>]')
  const repo = asString(flags['repo'])

  const checked = checkRecord(path.resolve(file))
  if (!checked.ok) {
    for (const p of checked.problems) console.log(`${p.level.padEnd(8)} ${formatProblem(p)}`)
    throw new Error(`${file} does not check; nothing to read`)
  }
  const hunks = repo === undefined ? null : hunksOf(path.resolve(repo), checked.record.commit).hunks
  process.stdout.write(renderText(buildView(checked.record, hunks), hunks))
}
