import { diffHunks, fileAt } from '@tiniestfox/kit/diff'
import { linesOf, type Hunk } from '@tiniestfox/kit/hunk'
import { highlight, languageOf } from '@tiniestfox/kit/ui/highlight'
import type { Runs } from '@tiniestfox/kit/ui/syntax'
import { fileCode, type Code, type FileCode } from '../record/code.ts'
import type { FileStatus } from '../record/model.ts'

/*
 * The pull request's code read out of git: the diff from the merge base to the head, and
 * every changed file and every file a record names read whole at the head, so a range can
 * show unchanged lines around a change. Syntax colour is worked out here, on the server,
 * only when the page is going to draw it.
 */

export interface CodeOptions {
  /** Files to read beyond the ones the diff touches: those a record names. */
  readonly paths?: readonly string[]
  /** Colour each line's syntax, for the page. `check` and the staleness test need none. */
  readonly syntax?: boolean
}

/** The code between two commits, `base` being the merge base the diff runs from. */
export function readCode(
  repo: string,
  base: string,
  head: string,
  options: CodeOptions = {},
): Code {
  const byFile = new Map<string, Hunk[]>()
  for (const h of diffHunks(repo, base, head)) {
    const list = byFile.get(h.file) ?? []
    list.push(h)
    byFile.set(h.file, list)
  }
  const changed = [...byFile.keys()]
  const files = new Map<string, FileCode>()
  for (const path of new Set([...changed, ...(options.paths ?? [])])) {
    const file = fileOf(repo, { base, head }, path, byFile.get(path) ?? [], options.syntax === true)
    if (file !== null) files.set(path, file)
  }
  return { base, head, changed, files }
}

function fileOf(
  repo: string,
  at: { readonly base: string; readonly head: string },
  path: string,
  hunks: readonly Hunk[],
  syntax: boolean,
): FileCode | null {
  const headText = fileAt(repo, at.head, path)
  const oldText = hunks.length > 0 ? fileAt(repo, at.base, path) : headText
  if (headText === null && hunks.length === 0) return null
  const status: FileStatus =
    hunks.length === 0
      ? 'unchanged'
      : headText === null
        ? 'deleted'
        : oldText === null
          ? 'added'
          : 'modified'
  const lang = syntax ? languageOf(path) : null
  const runs = (text: string | null): Runs[] | null =>
    lang === null || text === null ? null : highlight(text, lang)
  return fileCode({
    path,
    status,
    hunks,
    head: headText === null ? null : linesOf(headText),
    headRuns: runs(headText),
    oldRuns: hunks.some((h) => h.lines.some((l) => l.startsWith('-'))) ? runs(oldText) : null,
  })
}
