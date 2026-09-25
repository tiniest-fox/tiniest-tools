import fs from 'node:fs'
import YAML from 'yaml'
import type { z } from 'zod'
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
  return { ok: false, problems: parsed.error.issues.flatMap((issue) => problemsOf(issue, [])) }
}

/**
 * One zod issue as problems that name fields. An unknown key is named as a field of its
 * own, so a record written against an older format (`detail:`, `items:`) is told which
 * line to change. A body block is a string or a figure, and zod reports a bad figure as
 * "matched neither"; when only the figure branch got past the block's type, its own
 * issues are the ones that say what is wrong.
 */
function problemsOf(issue: z.core.$ZodIssue, prefix: readonly PropertyKey[]): Problem[] {
  const at = [...prefix, ...issue.path]
  if (issue.code === 'unrecognized_keys') {
    return issue.keys.map((key) => error(pathOf([...at, key]), 'not a field here'))
  }
  if (issue.code === 'invalid_union') {
    const near = issue.errors.filter(
      (branch) => !branch.every((i) => i.code === 'invalid_type' && i.path.length === 0),
    )
    const [only] = near
    if (near.length === 1 && only !== undefined) return only.flatMap((i) => problemsOf(i, at))
    // A figure's `type` that names no figure: zod's message lists the ones that exist.
    if (issue.errors.length === 0) return [error(pathOf(at), issue.message)]
    return [error(pathOf(at), 'a block is a markdown string, or a figure with a `type`')]
  }
  return [error(pathOf(at), issue.message)]
}

/** zod's path as YAML would name it: `claims[0].body[2].type`. */
function pathOf(segments: readonly PropertyKey[]): string {
  return segments
    .map((p, i) => (typeof p === 'number' ? `[${p}]` : i === 0 ? String(p) : `.${String(p)}`))
    .join('')
}
