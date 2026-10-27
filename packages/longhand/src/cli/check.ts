// # `longhand check`
//
// `check` says where files break the comment convention, and **never fails**: every break still
// draws, so each is a warning saying what the reader does instead, and the command exits zero
// whatever it finds. The person wants a rule an agent follows, not a lint that blocks it.
//
// With no path it checks what the branch changed, the files an agent has just written, rather
// than the whole checkout, where every file written before the convention would warn.

import fs from 'node:fs'
import path from 'node:path'
import { asBoolean, asString, parseArgs } from '@tiniestfox/kit/args'
import { changedFiles } from '@tiniestfox/kit/diff'
import { UsageError } from '@tiniestfox/kit/errors'
import { diagnostics, type Diagnostic, formatReport, json, summary } from '@tiniestfox/kit/report'
import { checkFile } from '../read/check.ts'
import { readerOf } from '../read/file.ts'
import { baseOf, filesIn, rootOf } from '../serve/checkout.ts'

/** The files to check, each as the report names it and where it is. */
function filesOf(positional: readonly string[], cwd: string, ref: string): string[] {
  const root = rootOf(cwd)
  if (positional.length === 0) {
    if (root === null) throw new UsageError('outside a git checkout, check wants a <path>')
    const base = baseOf(root, ref)
    if (base === null) throw new UsageError(`HEAD shares no history with ${ref}; name a <path>`)
    return changedFiles(root, base.sha)
      .filter((c) => c.status !== 'deleted')
      .map((c) => path.join(root, c.path))
  }
  return positional.flatMap((p) => {
    const full = path.resolve(cwd, p)
    if (!fs.existsSync(full)) throw new UsageError(`no file or folder ${p}`)
    if (!fs.statSync(full).isDirectory()) return [full]
    const top = rootOf(full)
    if (top === null) throw new UsageError(`${p} is not in a git checkout, so name its files`)
    return filesIn(top)
      .map((f) => path.join(top, f))
      .filter((f) => f.startsWith(full + path.sep))
  })
}

/** The command: the TypeScript and CSS files named, or changed, and their warnings. */
export function check(argv: string[], cwd: string): void {
  const { flags, positional } = parseArgs(argv, { booleans: ['json'] })
  const ref = asString(flags['base']) ?? 'main'
  const files = filesOf(positional, cwd, ref).filter((f) => {
    const reader = readerOf(f)
    return reader === 'ts' || reader === 'css'
  })
  const found: Diagnostic[] = files.flatMap((full) => {
    const shown = path.relative(cwd, full)
    return checkFile(shown, fs.readFileSync(full, 'utf8')).map(
      (w): Diagnostic => ({
        level: 'warning',
        where: `${shown}:${w.line}`,
        message: w.message,
      }),
    )
  })
  if (asBoolean(flags['json'])) {
    console.log(json({ files: files.map((f) => path.relative(cwd, f)), warnings: found }))
    return
  }
  const subject = `${files.length} ${files.length === 1 ? 'file' : 'files'}`
  console.log(
    formatReport([
      ...diagnostics(found),
      ...(found.length > 0 ? [''] : []),
      summary(subject, found),
    ]),
  )
}
