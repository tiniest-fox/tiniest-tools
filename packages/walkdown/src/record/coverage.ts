import type { RecordCode } from '../git/hunks.ts'
import { indexHunks, resolveRef } from '../git/resolve.ts'
import type { Problem } from './problems.ts'
import { error, warning } from './problems.ts'
import type { Claim, Walkdown } from './schema.ts'
import type { Segment } from './source.ts'
import type { Sources } from './source.ts'
import { placeOf } from './source.ts'
import { everyClaim, guideFiles, guideOf, hunkRefsOf, parseHunkRef, parseRange } from './walk.ts'

/*
 * The half of `check` that needs the repository: every hunk id and source reference
 * resolves, every slice fits, every annotation's lines are in the hunk or file its snippet
 * names, and each hunk of the diff that no claim names is a warning — never a failure. The
 * skill leaves what to do about an uncovered hunk to the author's judgement. A snapshot has
 * no diff, so nothing in it is uncovered.
 */
export function coverage(root: Walkdown, sources: Sources, code: RecordCode): Problem[] {
  const problems: Problem[] = []
  const byId = indexHunks([...code.hunks, ...code.sources])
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

  problems.push(...guideCoverage(root, sources, code, byId, named))

  const uncovered = code.hunks.filter((h) => !named.has(h.id))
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
        `${uncovered.length} of ${code.hunks.length} hunks uncovered, in ${files.length} file${files.length === 1 ? '' : 's'}`,
      ),
    )
  }
  return problems
}

/**
 * A guide against the commit. In a record with a `base`, each file it lists is one the diff
 * changes, and listing it accounts for all of that file's hunks, whichever lines were chosen:
 * choosing part of a file is the design, not a gap. A changed file no concept lists is a
 * warning, as a hunk nothing names is. In a snapshot, a file listed with no lines is read
 * whole, so it has to be a text file at `head`.
 */
function guideCoverage(
  root: Walkdown,
  sources: Sources,
  code: RecordCode,
  byId: ReadonlyMap<string, unknown>,
  named: Set<string>,
): Problem[] {
  const listed = guideFiles(root)
  const at = guideOf(root)?.index
  if (at === undefined) return []
  const out: Problem[] = []
  if (root.base === undefined) {
    for (const { file, fields } of listed) {
      if (file.lines === undefined && !byId.has(file.path)) {
        out.push(
          error(
            placeOf(sources, '', [...fields, 'path']),
            `no text file ${file.path} at this commit`,
          ),
        )
      }
    }
    return out
  }
  const changed = new Set(code.hunks.map((h) => h.file))
  for (const { file, fields } of listed) {
    if (!changed.has(file.path)) {
      out.push(
        error(
          placeOf(sources, '', [...fields, 'path']),
          `${file.path} is not a file this diff changes`,
        ),
      )
    }
  }
  const paths = new Set(listed.map((g) => g.file.path))
  for (const h of code.hunks) if (paths.has(h.file)) named.add(h.id)
  const outside = [...changed].filter((f) => !paths.has(f))
  if (outside.length > 0) {
    out.push(
      warning(
        placeOf(sources, '', ['body', at]),
        `${outside.length} changed file${outside.length === 1 ? ' is' : 's are'} in no concept of the guide: ${outside.join(', ')}`,
      ),
    )
  }
  return out
}

/**
 * An annotation on a snippet of a whole hunk, or a whole file, has no slice to be checked against until the hunk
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
