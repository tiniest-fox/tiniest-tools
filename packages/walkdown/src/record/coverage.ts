import type { CommitHunks } from '../git/hunks.ts'
import { indexHunks, resolveRef } from '../git/resolve.ts'
import type { Problem } from './problems.ts'
import { error, warning } from './problems.ts'
import type { Claim, Walkdown } from './schema.ts'
import type { Segment } from './source.ts'
import type { Sources } from './source.ts'
import { placeOf } from './source.ts'
import { everyClaim, hunkRefsOf, parseHunkRef, parseRange } from './walk.ts'

/*
 * The half of `check` that needs the repository: every hunk id resolves, every slice fits,
 * every annotation's lines are in the hunk its snippet names,
 * and each hunk the commit has that no claim names is a warning — never a failure. The
 * skill leaves what to do about an uncovered hunk to the author's judgement.
 */
export function coverage(root: Walkdown, sources: Sources, commit: CommitHunks): Problem[] {
  const problems: Problem[] = []
  if (commit.commit !== root.commit) {
    problems.push(
      error(
        placeOf(sources, '', ['commit']),
        `the record names ${root.commit}; the repository resolved ${commit.commit}`,
      ),
    )
  }
  const byId = indexHunks(commit.hunks)
  const named = new Set<string>()

  for (const { claim, path } of everyClaim(root)) {
    for (const { fields, raw } of hunkRefsOf(claim)) {
      const ref = parseHunkRef(raw)
      const found = resolveRef(byId, ref.id, ref.ranges)
      if (!found.ok) problems.push(error(placeOf(sources, path, fields), found.reason))
      named.add(ref.id)
    }
    problems.push(...annotationProblems(claim, byId, (fields) => placeOf(sources, path, fields)))
  }

  const uncovered = commit.hunks.filter((h) => !named.has(h.id))
  if (uncovered.length > 0) {
    const files = [...new Set(uncovered.map((h) => h.file))]
    for (const file of files) {
      const ids = uncovered.filter((h) => h.file === file)
      problems.push(
        warning(
          null,
          `no claim names ${ids.map((h) => h.id).join(', ')} (${ids.map((h) => h.header.replace(/ @@.*$/, ' @@')).join('; ')})`,
        ),
      )
    }
    problems.push(
      warning(
        null,
        `${uncovered.length} of ${commit.hunks.length} hunks uncovered, in ${files.length} file${files.length === 1 ? '' : 's'}`,
      ),
    )
  }
  return problems
}

/**
 * An annotation on a snippet of a whole hunk has no slice to be checked against until the hunk
 * is read: its lines have to be ones the hunk has. One on a sliced snippet was checked
 * against the slice already.
 */
function annotationProblems(
  claim: Claim,
  byId: ReadonlyMap<string, { readonly lines: readonly string[] }>,
  place: (fields: readonly Segment[]) => ReturnType<typeof placeOf>,
): Problem[] {
  const out: Problem[] = []
  for (const [b, block] of (claim.body ?? []).entries()) {
    if (typeof block === 'string' || block.type !== 'snippet') continue
    const only = block.code.length === 1 ? block.code[0] : undefined
    if (only === undefined) continue
    const ref = parseHunkRef(only)
    const hunk = byId.get(ref.id)
    if (hunk === undefined || ref.ranges !== null) continue
    for (const [i, annotation] of (block.annotations ?? []).entries()) {
      const range = parseRange(String(annotation.lines))
      if (range !== null && range.to > hunk.lines.length) {
        out.push(
          error(
            place(['body', b, 'annotations', i, 'lines']),
            `${ref.id} has ${hunk.lines.length} lines; ${annotation.lines} is outside them`,
          ),
        )
      }
    }
  }
  return out
}
