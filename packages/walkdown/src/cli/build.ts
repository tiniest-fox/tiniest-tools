import fs from 'node:fs'
import path from 'node:path'
import {
  embedImages,
  namedHunks,
  PAGE_ASSETS,
  type PageAssets,
  readAssets,
  renderPage,
} from '../html/page.ts'
import { fenceSyntaxOf, syntaxOf, textSyntaxOf } from '../html/syntax.ts'
import { asString, parseArgs } from '@tiniestfox/kit/args'
import { UsageError } from '@tiniestfox/kit/errors'
import { formatReport } from '@tiniestfox/kit/report'
import { fileFacts } from '../git/resolve.ts'
import { coverage } from '../record/coverage.ts'
import type { Embedded } from '../record/embed.ts'
import type { Problem } from '../record/problems.ts'
import { guideOf } from '../record/walk.ts'
import { checkRecord, codeOf, printProblems } from './check.ts'

const USAGE = 'walkdown build <record> --repo <dir> --out <file.html>'

export interface BuildOptions {
  /** The record folder. */
  readonly record: string
  readonly repo: string
  readonly out: string
  /** Where the bundled script and stylesheet are read from. */
  readonly assets?: string
}

/** What a page is made of: the record as it embeds, and the bundle it is drawn by. */
export interface Prepared {
  readonly embedded: Embedded
  readonly bundle: PageAssets
}

/** A record checked as `check --repo` checks it: what its page embeds, or why there is none. */
export type Readied =
  | { readonly ok: true; readonly embedded: Embedded; readonly problems: readonly Problem[] }
  | { readonly ok: false; readonly problems: readonly Problem[] }

/**
 * Checks the record as `check --repo` does and gathers what its page embeds. The one way a
 * record becomes a page: `build` writes what this returns and `serve` serves it, so the two
 * cannot disagree about what a record holds. Throws only what `codeOf` throws, for a
 * repository or a ref git cannot read.
 */
export function prepareRecord({ record, repo }: Omit<BuildOptions, 'out' | 'assets'>): Readied {
  const checked = checkRecord(path.resolve(record))
  const code = checked.ok ? codeOf(repo, checked.record) : null
  const problems = [
    ...checked.problems,
    ...(checked.ok && code !== null ? coverage(checked.record, checked.sources, code) : []),
  ]
  // A published page with holes in it is worse than no page; a warning is not a hole.
  if (!checked.ok || code === null || problems.some((p) => p.level === 'error')) {
    return { ok: false, problems }
  }
  const hunks = namedHunks(checked.record, [...code.hunks, ...code.sources])
  const payloads = Object.fromEntries(checked.payloads)
  const embedded: Embedded = {
    record: embedImages(checked.record, path.resolve(record)),
    hunks,
    payloads,
    tables: Object.fromEntries(checked.tables),
    files: [...new Set(code.hunks.map((h) => h.file))],
    syntax: syntaxOf(hunks),
    data: Object.fromEntries(checked.data),
    texts: textSyntaxOf(checked.record),
    fences: fenceSyntaxOf(checked.record, payloads),
    // Counted here, where the whole diff is in hand: the page gets only the hunks named.
    ...(guideOf(checked.record) !== null && code.base !== null
      ? { facts: fileFacts(code.hunks) }
      : {}),
  }
  return { ok: true, embedded, problems }
}

/**
 * The record prepared, with the bundle it is drawn by, or throws once `check`'s lines are
 * printed. The bundled page is read before anything else, so a missing bundle costs no git call.
 */
export function preparePage({
  record,
  repo,
  assets = PAGE_ASSETS,
}: Omit<BuildOptions, 'out'>): Prepared {
  const bundle = readAssets(assets)
  const readied = prepareRecord({ record, repo })
  printProblems(readied.problems)
  if (!readied.ok) throw new Error(`${record} does not check; nothing built`)
  return { embedded: readied.embedded, bundle }
}

/** Writes a page, saying where and how large. */
export function writePage(out: string, html: string): void {
  fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true })
  fs.writeFileSync(out, html)
  console.log(formatReport([`${out}: ${Math.round(Buffer.byteLength(html) / 1024)} KB`]))
}

/**
 * Checks the record and writes the page, or writes nothing. Returns what the page embeds,
 * so `audit` walks the view the page draws.
 */
export function buildPage({ out, ...options }: BuildOptions): Embedded {
  const { embedded, bundle } = preparePage(options)
  writePage(out, renderPage(embedded, bundle))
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
