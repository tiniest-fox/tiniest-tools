import path from 'node:path'
import { syncSkill } from '@tiniestfox/kit/skill'
import { UsageError } from '@tiniestfox/kit/errors'
import { TEMPLATES } from '../lib/paths.ts'

/*
 * `walkdown init <dir>` writes the authoring skill into `<dir>` — the skill directory
 * itself, not a repository root, because this tool assumes nothing about where a host
 * keeps its skills (`.claude/skills/walkdown` and `.agents/skills/walkdown` are both
 * common). Run again, it rewrites only what differs, so the copy tracks the installed
 * version and a re-run on a current copy is silent.
 */

export interface InitResult {
  readonly dir: string
  readonly written: readonly string[]
  readonly removed: readonly string[]
}

export function writeSkill(dir: string): InitResult {
  return { dir, ...syncSkill(path.join(TEMPLATES, 'skill'), dir) }
}

export function init(argv: string[]): void {
  const dir = argv[0]
  if (dir === undefined || dir.startsWith('-')) {
    throw new UsageError(
      'walkdown init <dir> — the directory the skill is written into, e.g. .claude/skills/walkdown',
    )
  }
  const result = writeSkill(path.resolve(dir))
  if (result.written.length === 0 && result.removed.length === 0) {
    console.log(`${dir}: current`)
    return
  }
  for (const rel of result.written) console.log(`${dir}/${rel}  written`)
  for (const rel of result.removed) console.log(`${dir}/${rel}  removed — no longer shipped`)
}
