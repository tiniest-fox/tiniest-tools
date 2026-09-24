import fs from 'node:fs'
import YAML from 'yaml'
import type { Problem } from './problems.ts'
import { error } from './problems.ts'
import type { Walkdown } from './schema.ts'
import { Walkdown as Schema } from './schema.ts'

export type Loaded = { ok: true; record: Walkdown } | { ok: false; problems: Problem[] }

/** The YAML on disk, parsed and validated. A failure is a list that names each field. */
export function loadRecord(file: string): Loaded {
  let raw: unknown
  try {
    raw = YAML.parse(fs.readFileSync(file, 'utf8'))
  } catch (err) {
    return {
      ok: false,
      problems: [error('', `not YAML: ${err instanceof Error ? err.message : String(err)}`)],
    }
  }
  return validate(raw)
}

/** The same check over a value already in memory — a specimen, or the JSON a page embeds. */
export function validate(raw: unknown): Loaded {
  const parsed = Schema.safeParse(raw)
  if (parsed.success) return { ok: true, record: parsed.data }
  // An unknown key is named as a field of its own, so a record written against an older
  // format (`here:`, an excerpt's `read:`) is told which line to delete.
  const problems = parsed.error.issues.flatMap((issue) =>
    issue.code === 'unrecognized_keys'
      ? issue.keys.map((key) => error(pathOf([...issue.path, key]), 'not a field here'))
      : [error(pathOf(issue.path), issue.message)],
  )
  return { ok: false, problems }
}

/** zod's path as YAML would name it: `items[0].detail[2].type`. */
function pathOf(segments: PropertyKey[]): string {
  return segments
    .map((p, i) => (typeof p === 'number' ? `[${p}]` : i === 0 ? String(p) : `.${String(p)}`))
    .join('')
}
