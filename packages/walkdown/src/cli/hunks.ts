import path from 'node:path'
import { hunksOf } from '../git/hunks.ts'
import { asBoolean, asString, parseArgs } from '@tiniestfox/kit/args'
import { UsageError } from '@tiniestfox/kit/errors'

export function hunks(argv: string[]): void {
  const { flags, positional } = parseArgs(argv, { booleans: ['ids', 'json'] })
  const ref = positional[0]
  const repo = asString(flags['repo'])
  if (ref === undefined) throw new UsageError('walkdown hunks <base>..<head> --repo <dir>')
  if (repo === undefined)
    throw new UsageError('--repo <dir> is required: the repository the commits are in')

  const result = hunksOf(path.resolve(repo), ref)
  if (asBoolean(flags['json'])) {
    console.log(JSON.stringify(result, null, 2))
    return
  }
  console.log(`head ${result.head}`)
  console.log(
    result.base === null ? 'against the empty tree (a root commit)' : `base ${result.base}`,
  )
  console.log(`${result.hunks.length} hunks`)
  for (const hunk of result.hunks) {
    console.log('')
    console.log(`${hunk.id}  ${hunk.header}`)
    if (asBoolean(flags['ids'])) continue
    const width = String(hunk.lines.length).length
    hunk.lines.forEach((line, i) => console.log(`  ${String(i + 1).padStart(width)}  ${line}`))
  }
}
