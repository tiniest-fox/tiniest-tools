import type { CommitHunks } from '../git/hunks.ts'
import { indexHunks, resolveRef } from '../git/resolve.ts'
import type { Problem } from './problems.ts'
import { error, warning } from './problems.ts'
import type { Walkdown } from './schema.ts'
import { everyItem, hunkRefsOf, parseHunkRef } from './walk.ts'

/*
 * The half of `check` that needs the repository: every hunk id resolves, every slice fits,
 * and each hunk the commit has that no element names is a warning — never a failure. The
 * skill leaves what to do about an uncovered hunk to the author's judgement.
 */
export function coverage(root: Walkdown, commit: CommitHunks): Problem[] {
  const problems: Problem[] = []
  if (commit.commit !== root.commit) {
    problems.push(
      error('commit', `the record names ${root.commit}; the repository resolved ${commit.commit}`),
    )
  }
  const byId = indexHunks(commit.hunks)
  const named = new Set<string>()

  for (const { item, path } of everyItem(root)) {
    for (const raw of hunkRefsOf(item)) {
      const ref = parseHunkRef(raw)
      const found = resolveRef(byId, ref.id, ref.slice)
      if (!found.ok) problems.push(error(`${path}hunks`, found.reason))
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
          '',
          `no element names ${ids.map((h) => h.id).join(', ')} (${ids.map((h) => h.header.replace(/ @@.*$/, ' @@')).join('; ')})`,
        ),
      )
    }
    problems.push(
      warning(
        '',
        `${uncovered.length} of ${commit.hunks.length} hunks uncovered, in ${files.length} file${files.length === 1 ? '' : 's'}`,
      ),
    )
  }
  return problems
}
