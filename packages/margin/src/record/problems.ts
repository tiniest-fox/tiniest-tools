import type { Diagnostic } from '@tiniestfox/kit/report'
import type { Place } from './model.ts'

/** What the loader and coverage say about a record. An error fails it. */
export interface Problem {
  readonly level: Diagnostic['level']
  /** Null for what is about the change as a whole. */
  readonly at: Place | null
  readonly message: string
}

export const error = (at: Place | null, message: string): Problem => ({
  level: 'error',
  at,
  message,
})

/** A problem as every tool reports one: where is its file and line, and a field leads the message. */
export function toDiagnostic(p: Problem): Diagnostic {
  if (p.at === null) return { level: p.level, where: null, message: p.message }
  const field = p.at.path === '' ? '' : `${p.at.path}: `
  return { level: p.level, where: `${p.at.file}:${p.at.line}`, message: `${field}${p.message}` }
}

/** `relay.md:12  pieces[0].lines[1]: …` — or the message alone. */
export function formatProblem(p: Problem): string {
  const d = toDiagnostic(p)
  return d.where === null ? d.message : `${d.where}  ${d.message}`
}
