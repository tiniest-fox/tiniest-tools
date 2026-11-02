import path from 'node:path'
import type { AuditReport } from '../audit/audit.ts'
import { auditPage } from '../audit/audit.ts'
import { DEFECT_KINDS, DEFECT_MEANING } from '../audit/defects.ts'
import { asBoolean, asString, parseArgs } from '@tiniestfox/kit/args'
import {
  type Diagnostic,
  diagnostics,
  fields,
  heading,
  json,
  formatReport,
  section,
  summary,
} from '@tiniestfox/kit/report'
import { UsageError } from '@tiniestfox/kit/errors'
import { buildView } from '../view/model.ts'
import { buildPage } from './build.ts'

const USAGE =
  'audit takes the record, the repository that holds its change, and a directory for the page and its PNGs'

/** A defect as a warning: where on the page, what kind, and the figure's PNG under it. */
function toDiagnostic(d: AuditReport['defects'][number], out: string): Diagnostic {
  const figure = d.figure === null ? d.page : `${d.page} · figure ${d.figure.n} (${d.figure.type})`
  const where = d.state === null ? figure : `${figure} · ${d.state}`
  const shot = d.shot === null ? '' : `\n${path.join(out, path.basename(d.shot))}`
  return { level: 'warning', where, message: `${d.kind}: ${d.detail}${shot}` }
}

/** What was walked, each defect as a warning, and what each kind found means. */
function printReport(record: string, out: string, audited: AuditReport): void {
  const figures = audited.shots.filter((s) => s.state === null).length
  const states = audited.shots.length - figures
  const found = audited.defects.map((d) => toDiagnostic(d, out))
  const kinds = DEFECT_KINDS.filter((k) => audited.defects.some((d) => d.kind === k))
  const lines = [
    heading(
      record,
      `${audited.pages} pages`,
      `${figures} figures`,
      states === 0 ? null : `${states} more shots under other lenses and walks`,
    ),
  ]
  if (found.length > 0) lines.push('', ...diagnostics(found))
  if (kinds.length > 0)
    lines.push(...section('kinds', [], fields(kinds.map((k) => [k, DEFECT_MEANING[k]]))))
  lines.push('', summary(record, found, `one PNG per figure in ${out}`))
  console.log(formatReport(lines))
}

/**
 * Builds the page as `build` does, into `<out>/page.html`, and audits it. A defect is
 * reported, never fatal: this exits non-zero only when the record does not check or no
 * browser launches.
 */
export async function audit(argv: string[]): Promise<void> {
  const { flags, positional } = parseArgs(argv, { booleans: ['json'] })
  const record = positional[0]
  const repo = asString(flags['repo'])
  const out = asString(flags['out'])
  if (record === undefined || repo === undefined || out === undefined) throw new UsageError(USAGE)
  const html = path.join(path.resolve(out), 'page.html')
  const embedded = buildPage({ record, repo, out: html })
  const audited = await auditPage(
    html,
    buildView(embedded.record, embedded.hunks, embedded.payloads, embedded.files, embedded),
    path.resolve(out),
    (line) => console.error(line),
  )
  if (asBoolean(flags['json'])) {
    console.log(json({ record, out, ...audited }))
    return
  }
  printReport(record, out, audited)
}
