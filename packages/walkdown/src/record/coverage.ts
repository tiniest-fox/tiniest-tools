import type { CommitHunks } from '../git/hunks.ts'
import { indexHunks, resolveRef } from '../git/resolve.ts'
import type { Problem } from './problems.ts'
import { error, warning } from './problems.ts'
import type { Walkdown } from './schema.ts'
import type { Sources } from './source.ts'
import { placeOf } from './source.ts'
import { everyClaim, parseHunkRef } from './walk.ts'

/*
 * The half of `check` that needs the repository: every hunk id resolves, every slice fits,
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
    for (const [i, raw] of (claim.code ?? []).entries()) {
      const ref = parseHunkRef(raw)
      const found = resolveRef(byId, ref.id, ref.slice)
      if (!found.ok) problems.push(error(placeOf(sources, path, ['code', i]), found.reason))
      named.add(ref.id)
    }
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
