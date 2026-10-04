import fs from 'node:fs'
import path from 'node:path'
import { asBoolean, parseArgs } from '@tiniestfox/kit/args'
import { UsageError } from '@tiniestfox/kit/errors'
import { diagnostics, failed, formatReport, json, summary } from '@tiniestfox/kit/report'
import { checkExperiment } from '../experiment/check.ts'
import { NAME } from '../experiment/format.ts'
import { experimentsDir, rootOf } from '../experiment/place.ts'
import { checkCards } from '../serve/cards.ts'

export function check(argv: string[], cwd: string): void {
  const { flags, positional } = parseArgs(argv, { booleans: ['json'] })
  const [name, ...extra] = positional
  if (name === undefined || extra.length > 0 || !NAME.test(name))
    throw new UsageError('check wants one <experiment>')
  const dir = path.join(experimentsDir(rootOf(cwd)), name)
  if (!fs.existsSync(dir)) throw new UsageError(`no experiment ${name} in ${dir}`)
  const checked = checkExperiment(dir, name)
  const problems = [...checked.problems, ...checkCards(dir, name, checked)]
  if (asBoolean(flags['json'])) console.log(json(problems))
  else
    console.log(
      formatReport([
        ...diagnostics(problems),
        ...(problems.length > 0 ? [''] : []),
        summary(name, problems),
      ]),
    )
  if (failed(problems)) process.exitCode = 1
}
