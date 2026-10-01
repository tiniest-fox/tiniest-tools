import path from 'node:path'
import { asBoolean, asString, parseArgs } from '@tiniestfox/kit/args'
import { json } from '@tiniestfox/kit/report'
import { UsageError } from '@tiniestfox/kit/errors'
import { buildView } from '../view/model.ts'
import { renderText } from '../view/text.ts'
import { checkRecord, codeOf, printProblems } from './check.ts'

export function read(argv: string[]): void {
  const { flags, positional } = parseArgs(argv, { booleans: ['json'] })
  const file = positional[0]
  if (file === undefined) throw new UsageError('read takes the record folder to read')
  const repo = asString(flags['repo'])

  const checked = checkRecord(path.resolve(file))
  if (!checked.ok) {
    printProblems(checked.problems)
    throw new Error(`${file} does not check; nothing to read`)
  }
  const code = repo === undefined ? null : codeOf(repo, checked.record)
  const view = buildView(
    checked.record,
    code === null ? null : [...code.hunks, ...code.sources],
    Object.fromEntries(checked.payloads),
    undefined,
    { tables: Object.fromEntries(checked.tables), data: Object.fromEntries(checked.data) },
  )
  // The view model is what the text and the page are both drawn from, so it is the data.
  console.log(asBoolean(flags['json']) ? json(view) : renderText(view))
}
