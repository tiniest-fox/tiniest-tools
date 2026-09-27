import path from 'node:path'
import type { AuditReport } from '../audit/audit.ts'
import { auditPage } from '../audit/audit.ts'
import { DEFECT_KINDS, DEFECT_MEANING } from '../audit/defects.ts'
import { asString, parseArgs } from '../lib/args.ts'
import { UsageError } from '../lib/errors.ts'
import { buildView } from '../view/model.ts'
import { buildPage } from './build.ts'

const USAGE = 'walkdown audit <record> --repo <dir> --out <dir>'

/** The report: each kind found, its defects under it, and the figure's PNG beside each. */
function printReport(record: string, out: string, report: AuditReport): void {
  const n = report.defects.length
  console.log(
    `\n${record}: ${report.pages} pages, ${report.shots.length} figures, ${n === 0 ? 'no defects' : `${n} defect${n === 1 ? '' : 's'}`}`,
  )
  for (const kind of DEFECT_KINDS) {
    const of = report.defects.filter((d) => d.kind === kind)
    if (of.length === 0) continue
    console.log(`\n${kind} — ${DEFECT_MEANING[kind]}`)
    for (const d of of) {
      const where =
        d.figure === null ? d.page : `${d.page} · figure ${d.figure.n} (${d.figure.type})`
      console.log(`  ${where}\n    ${d.detail}`)
      if (d.shot !== null) console.log(`    ${path.join(out, path.basename(d.shot))}`)
    }
  }
  console.log(`\nOne PNG per figure in ${out}`)
}

/**
 * Builds the page as `build` does, into `<out>/page.html`, and audits it. A defect is
 * reported, never fatal: this exits non-zero only when the record does not check or no
 * browser launches.
 */
export async function audit(argv: string[]): Promise<void> {
  const { flags, positional } = parseArgs(argv)
  const record = positional[0]
  const repo = asString(flags['repo'])
  const out = asString(flags['out'])
  if (record === undefined || repo === undefined || out === undefined) throw new UsageError(USAGE)
  const html = path.join(path.resolve(out), 'page.html')
  const embedded = buildPage({ record, repo, out: html })
  const report = await auditPage(
    html,
    buildView(embedded.record, embedded.hunks, embedded.payloads),
    path.resolve(out),
  )
  printReport(record, out, report)
}
