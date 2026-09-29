import path from 'node:path'
import { hunksOf } from '../git/hunks.ts'
import { asString, parseArgs } from '@tiniestfox/kit/args'
import { UsageError } from '@tiniestfox/kit/errors'
import { buildView } from '../view/model.ts'
import { renderText } from '../view/text.ts'
import { checkRecord, printProblems } from './check.ts'

export function read(argv: string[]): void {
  const { flags, positional } = parseArgs(argv)
  const file = positional[0]
  if (file === undefined) throw new UsageError('walkdown read <record> [--repo <dir>]')
  const repo = asString(flags['repo'])

  const checked = checkRecord(path.resolve(file))
  if (!checked.ok) {
    printProblems(checked.problems)
    throw new Error(`${file} does not check; nothing to read`)
  }
  const hunks = repo === undefined ? null : hunksOf(path.resolve(repo), checked.record.commit).hunks
  process.stdout.write(
    renderText(buildView(checked.record, hunks, Object.fromEntries(checked.payloads))),
  )
}
