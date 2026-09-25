import fs from 'node:fs'
import path from 'node:path'
import { hunksOf } from '../git/hunks.ts'
import { embedImages, namedHunks, PAGE_ASSETS, readAssets, renderPage } from '../html/page.ts'
import { asString, parseArgs } from '../lib/args.ts'
import { UsageError } from '../lib/errors.ts'
import { coverage } from '../record/coverage.ts'
import { checkRecord, printProblems } from './check.ts'

const USAGE = 'walkdown build <record.yaml> --repo <dir> --out <file.html>'

export interface BuildOptions {
  readonly file: string
  readonly repo: string
  readonly out: string
  /** Where the bundled script and stylesheet are read from. */
  readonly assets?: string
}

/**
 * Checks the record as `check --repo` does and writes the page, or writes nothing. The
 * bundled page is read before anything else, so a missing bundle costs no git call.
 */
export function buildPage({ file, repo, out, assets = PAGE_ASSETS }: BuildOptions): void {
  const bundle = readAssets(assets)
  const checked = checkRecord(path.resolve(file))
  const commit = checked.ok ? hunksOf(path.resolve(repo), checked.record.commit) : null
  const problems = [
    ...checked.problems,
    ...(checked.ok && commit !== null ? coverage(checked.record, commit) : []),
  ]
  printProblems(problems)
  // A published page with holes in it is worse than no page; a warning is not a hole.
  if (!checked.ok || commit === null || problems.some((p) => p.level === 'error')) {
    throw new Error(`${file} does not check; nothing built`)
  }
  const html = renderPage(
    {
      record: embedImages(checked.record, path.dirname(path.resolve(file))),
      hunks: namedHunks(checked.record, commit.hunks),
    },
    bundle,
  )
  fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true })
  fs.writeFileSync(out, html)
  console.log(`${out}: ${Math.round(Buffer.byteLength(html) / 1024)} KB`)
}

export function build(argv: string[]): void {
  const { flags, positional } = parseArgs(argv)
  const file = positional[0]
  const repo = asString(flags['repo'])
  const out = asString(flags['out'])
  if (file === undefined || repo === undefined || out === undefined) throw new UsageError(USAGE)
  buildPage({ file, repo, out })
}
