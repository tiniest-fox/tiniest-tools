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
  if (p.at === null) return p.message
  const field = p.at.path === '' ? '' : `${p.at.path}: `
  return `${p.at.file}:${p.at.line}  ${field}${p.message}`
}
