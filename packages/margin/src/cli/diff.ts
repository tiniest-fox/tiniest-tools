import { asBoolean, parseArgs } from '@tiniestfox/kit/args'
import { formatReport, json, section } from '@tiniestfox/kit/report'
import type { FileCode } from '../record/code.ts'
import { readCode } from '../ref/code.ts'
import { targetOf } from './target.ts'

/*
 * `margin diff` prints the pull request's diff as a record names it: every line numbered
 * on the head, a removed line by `old N`, so the agent writes ranges by reading them off.
 * It says where the record folder is, too, since that is the next thing the agent needs.
 */

const numbered = (file: FileCode): string[] => {
  const width = Math.max(4, ...file.rows.map((r) => String(r.new ?? r.old ?? '').length + 4))
  let last = -2
  const out: string[] = []
  for (const [i, r] of file.rows.entries()) {
    if (!r.inDiff) continue
    if (i !== last + 1) out.push('⋯')
    last = i
    const n = r.new === null ? `old ${r.old ?? ''}` : String(r.new)
    out.push(`${n.padStart(width)}  ${r.sign} ${r.text}`)
  }
  return out
}

export async function diff(argv: string[], cwd: string): Promise<void> {
  const { flags, positional } = parseArgs(argv, { booleans: ['json'] })
  const t = await targetOf(flags, positional, cwd, false)
  const code = readCode(t.repo, t.base, t.head)
  const files = code.changed.flatMap((p) => code.files.get(p) ?? [])
  if (asBoolean(flags['json'])) {
    console.log(json({ base: t.base, head: t.head, dir: t.dir, files }))
    return
  }
  const lines = [
    `${t.pr === null ? 'diff' : `#${t.pr.number} ${t.pr.title}`}  ·  ${t.base.slice(0, 10)}..${t.head.slice(0, 10)}`,
    `record folder  ${t.dir}`,
  ]
  for (const f of files) {
    const added = f.rows.filter((r) => r.sign === '+').length
    const removed = f.rows.filter((r) => r.sign === '-').length
    lines.push(...section(f.path, [f.status, `+${added} −${removed}`], numbered(f)))
  }
  console.log(formatReport(lines))
}
