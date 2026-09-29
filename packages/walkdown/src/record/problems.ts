import type { Diagnostic } from '@tiniestfox/kit/report'

/** Where a problem is: a claim file, a line in it, and the field that line holds. */
export interface Place {
  /** Relative to the record folder, `/`-joined: `walkthrough/m.composer.md`. */
  readonly file: string
  readonly line: number
  /** The field within the file, `code[1]`, or within a figure's fence, `steps[1]`; `''` for none. */
  readonly path: string
}

/** What `check` says about a record. An error fails it; a warning does not. */
export interface Problem {
  readonly level: 'error' | 'warning'
  /** `null` for what is about the commit as a whole: an uncovered hunk. */
  readonly at: Place | null
  readonly message: string
}

export const error = (at: Place | null, message: string): Problem => ({
  level: 'error',
  at,
  message,
})
export const warning = (at: Place | null, message: string): Problem => ({
  level: 'warning',
  at,
  message,
})

/** `walkthrough/m.composer.md:42  code[1]: no hunk …` — or the message alone. */
export function formatProblem(p: Problem): string {
  const d = toDiagnostic(p)
  return d.where === null ? d.message : `${d.where}  ${d.message}`
}

/** A problem as every tool reports one: where is its file and line, and a field leads the message. */
export function toDiagnostic(p: Problem): Diagnostic {
  if (p.at === null) return { level: p.level, where: null, message: p.message }
  const field = p.at.path === '' ? '' : `${p.at.path}: `
  return { level: p.level, where: `${p.at.file}:${p.at.line}`, message: `${field}${p.message}` }
}
