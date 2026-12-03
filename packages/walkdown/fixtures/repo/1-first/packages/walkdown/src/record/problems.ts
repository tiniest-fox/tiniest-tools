/** What `check` says about a record. An error fails it; a warning does not. */
export interface Problem {
  readonly level: 'error' | 'warning'
  /** The YAML path of the field concerned, `items[0].kind`, or `''` for the record. */
  readonly path: string
  readonly message: string
}

export const error = (path: string, message: string): Problem => ({ level: 'error', path, message })
export const warning = (path: string, message: string): Problem => ({
  level: 'warning',
  path,
  message,
})

/** `items[0].kind: schema is not supported yet` — or the message alone at the root. */
export function formatProblem(p: Problem): string {
  const path = p.path.replace(/\.$/, '')
  return path === '' ? p.message : `${path}: ${p.message}`
}
