import fs from 'node:fs'
import path from 'node:path'
import { hunksOf } from '../git/hunks.ts'
import { embedImages, namedHunks, PAGE_ASSETS, readAssets, renderPage } from '../html/page.ts'
import { syntaxOf } from '../html/syntax.ts'
import { asString, parseArgs } from '@tiniestfox/kit/args'
import { UsageError } from '@tiniestfox/kit/errors'
import { formatReport } from '@tiniestfox/kit/report'
import { coverage } from '../record/coverage.ts'
import type { Embedded } from '../record/embed.ts'
import { checkRecord, printProblems } from './check.ts'

const USAGE = 'walkdown build <record> --repo <dir> --out <file.html>'

export interface BuildOptions {
  /** The record folder. */
  readonly record: string
  readonly repo: string
  readonly out: string
  /** Where the bundled script and stylesheet are read from. */
  readonly assets?: string
}

/**
 * Checks the record as `check --repo` does and writes the page, or writes nothing. The
 * bundled page is read before anything else, so a missing bundle costs no git call.
 * Returns what the page embeds, so `audit` walks the view the page draws.
 */
export function buildPage({ record, repo, out, assets = PAGE_ASSETS }: BuildOptions): Embedded {
  const bundle = readAssets(assets)
  const checked = checkRecord(path.resolve(record))
  const commit = checked.ok ? hunksOf(path.resolve(repo), checked.record.commit) : null
  const problems = [
    ...checked.problems,
    ...(checked.ok && commit !== null ? coverage(checked.record, checked.sources, commit) : []),
  ]
  printProblems(problems)
  // A published page with holes in it is worse than no page; a warning is not a hole.
  if (!checked.ok || commit === null || problems.some((p) => p.level === 'error')) {
    throw new Error(`${record} does not check; nothing built`)
  }
  const hunks = namedHunks(checked.record, commit.hunks)
  const embedded: Embedded = {
    record: embedImages(checked.record, path.resolve(record)),
    hunks,
    payloads: Object.fromEntries(checked.payloads),
    files: [...new Set(commit.hunks.map((h) => h.file))],
    syntax: syntaxOf(hunks),
  }
  const html = renderPage(embedded, bundle)
  fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true })
  fs.writeFileSync(out, html)
  console.log(formatReport([`${out}: ${Math.round(Buffer.byteLength(html) / 1024)} KB`]))
  return embedded
}

export function build(argv: string[]): void {
  const { flags, positional } = parseArgs(argv)
  const record = positional[0]
  const repo = asString(flags['repo'])
  const out = asString(flags['out'])
  if (record === undefined || repo === undefined || out === undefined) throw new UsageError(USAGE)
  buildPage({ record, repo, out })
}
