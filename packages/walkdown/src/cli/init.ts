import path from 'node:path'
import { syncSkill } from '@tiniestfox/kit/skill'
import { UsageError } from '@tiniestfox/kit/errors'
import { TEMPLATES } from '../lib/paths.ts'

/*
 * `walkdown init [<dir>]` writes the authoring skill into `<dir>` — the skill directory
 * itself, not a repository root. Without one it is `.claude/skills/walkdown`, where Claude
 * Code looks and where atelier writes its own; a host that keeps skills elsewhere
 * (`.agents/skills/walkdown`) names the directory. Run again, it rewrites only what
 * differs, so the copy tracks the installed version and a re-run on a current copy is
 * silent.
 */

const DEFAULT_DIR = path.join('.claude', 'skills', 'walkdown')

export interface InitResult {
  readonly dir: string
  readonly written: readonly string[]
  readonly removed: readonly string[]
}

export function writeSkill(dir: string): InitResult {
  return { dir, ...syncSkill(path.join(TEMPLATES, 'skill'), dir) }
}

export function init(argv: string[], cwd: string): void {
  const named = argv[0]
  if (named?.startsWith('-') === true) throw new UsageError(`init takes a directory, not ${named}`)
  const dir = named ?? DEFAULT_DIR
  const result = writeSkill(path.resolve(cwd, dir))
  if (result.written.length === 0 && result.removed.length === 0) {
    console.log(`${dir}: current`)
    return
  }
  for (const rel of result.written) console.log(`${dir}/${rel}  written`)
  for (const rel of result.removed) console.log(`${dir}/${rel}  removed — no longer shipped`)
}
